import * as fs from 'fs';
import * as path from 'path';
import { exec } from 'child_process';
import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
  forwardRef,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AssetService } from '../assets/asset.service';
import { LlmConfigService } from '../../shared/ai/llm-config.service';
import { estimateVideoCostUsd } from '../../shared/ai/llm-usage-cost.util';
import { runWithLlmUsageContext } from '../../shared/ai/llm-usage.context';
import { LlmUsageService } from '../../shared/ai/llm-usage.service';
import {
  IMAGE_GENERATION_ADAPTER,
  ImageGenerationAdapterPort,
  ImageGenerationResult,
} from './adapters/image-generation.adapter.port';
import { AgentImageGenerationEntity } from './domain/agent-image-generation.entity';
import { buildBrandedImagePrompt } from './domain/image-branding.util';
import {
  buildFramePrompt,
  buildVideoGenerationPrompt,
  detectReelFrameCount,
  estimateSpeechDurationSeconds,
  fitNarrationBodyForDuration,
  formatGenerationError,
  isImageGenerationMetadata,
  isStaleProcessingGeneration,
  IMAGE_GENERATION_STALE_PROCESSING_MESSAGE,
  resolveGenerationMediaType,
  resolveVideoAspectRatio,
  resolveVideoDuration,
  resolveVideoDurationPolicy,
  splitNarrationIntoSegments,
  sanitizeSpanishNarrationScript,
  shouldGenerateVideoAudio,
  type GenerationMediaType,
  type ImageGenerationFrameMeta,
  type ImageGenerationMetadata,
} from './domain/image-generation.utils';
import {
  FFMPEG_UNAVAILABLE_MESSAGE,
  isFfmpegAvailable,
  resolveFfmpegPath,
} from './domain/video-ffmpeg.util';
import { ContentService } from '../content/content.service';
import {
  normalizeContentVisualFormat,
  visualFormatToFrameCount,
  visualFormatToMediaType,
} from '../content/domain/content-visual-format.util';
import {
  buildTitleOnlyVisualFallback,
  sanitizeVisualPromptForArt,
} from '../content/domain/visual-prompt.util';
import {
  getProductLogoAssetId,
} from '../product/domain/product-logo.metadata.util';
import { kitHasComposeImageRoles } from '../product/domain/product-media-kit.constants';
import { ProductMediaKitService } from '../product/product-media-kit.service';
import { ProductService } from '../product/product.service';
import { ImageBrandingService } from './image-branding.service';
import { compositeVisualTextOverlay } from '../community-manager/domain/visual-text-overlay.util';
import { resolveVisualBrandKit } from '../community-manager/domain/visual-brand-kit.util';
import { summarizeHeadline } from '../community-manager/domain/visual-template-render.util';
import {
  VIDEO_GENERATION_ADAPTER,
  VideoGenerationAdapterPort,
  VideoGenerationResult,
} from './adapters/video-generation.adapter.port';
import {
  resolveImageSizeForPlatform,
  resolveImageStyleForPlatform,
} from '../../shared/social/image-destination-formats.util';
import {
  ImageGenerationJobData,
  ImageGenerationWorkerService,
} from './workers/image-generation.worker';
import { VideoGenerationService } from './video-generation.service';

export interface GenerateImageOptions {
  style?: string;
  size?: string;
  productId?: string;
  contentId?: string;
  background?: boolean;
  forcedMediaType?: GenerationMediaType;
  forcedFrameCount?: number;
  artRecipeBasePrompt?: string;
  artRecipeId?: string;
  /** Skip logo overlay (e.g. art-kit-compose applies logo after compositing). */
  skipLogoOverlay?: boolean;
  visualHeadline?: string | null;
  visualSubline?: string | null;
  visualCta?: string | null;
}

export interface GenerateImageBufferOptions {
  size?: string;
  style?: string;
  productId?: string;
  skipLogoOverlay?: boolean;
  referenceImage?: {
    buffer: Buffer;
    mimeType?: string;
  };
}

export interface AttachVisualToContentOptions {
  artRecipeBasePrompt?: string;
  artRecipeId?: string;
  visualHeadline?: string | null;
  visualSubline?: string | null;
  visualCta?: string | null;
}

export interface GenerateImageResult {
  id: string;
  tenantId: string;
  prompt: string;
  assetId: string | null;
  imageUrl: string | null;
  status: string;
  contentId: string | null;
  productId: string | null;
  errorMessage: string | null;
  metadata?: ImageGenerationMetadata;
  createdAt: string;
  updatedAt: string;
}

@Injectable()
export class ImageGenerationService implements OnModuleInit {
  private readonly logger = new Logger(ImageGenerationService.name);

  async onModuleInit(): Promise<void> {
    const ffmpegPath = await resolveFfmpegPath();
    if (!ffmpegPath) {
      this.logger.warn(
        'FFmpeg no encontrado: la segmentación de video usará un solo clip truncado hasta instalar FFmpeg en API/worker',
      );
      return;
    }

    this.logger.log(`FFmpeg disponible en ${ffmpegPath}`);
  }

  constructor(
    @InjectRepository(AgentImageGenerationEntity)
    private readonly generations: Repository<AgentImageGenerationEntity>,
    @Inject(IMAGE_GENERATION_ADAPTER)
    private readonly adapter: ImageGenerationAdapterPort,
    @Inject(VIDEO_GENERATION_ADAPTER)
    private readonly videoAdapter: VideoGenerationAdapterPort,
    private readonly assetService: AssetService,
    private readonly contentService: ContentService,
    private readonly productService: ProductService,
    private readonly mediaKitService: ProductMediaKitService,
    private readonly imageBranding: ImageBrandingService,
    private readonly llmConfig: LlmConfigService,
    private readonly llmUsage: LlmUsageService,
    @Inject(forwardRef(() => ImageGenerationWorkerService))
    private readonly imageWorker: ImageGenerationWorkerService,
    private readonly videoGeneration: VideoGenerationService,
  ) {}

  async generate(
    tenantId: string,
    userId: string,
    prompt: string,
    options: GenerateImageOptions = {},
  ): Promise<GenerateImageResult> {
    const trimmed = prompt.trim();
    if (!trimmed) {
      throw new BadRequestException({ error: 'Prompt is required', code: 'VALIDATION_ERROR' });
    }

    const record = await this.generations.save(
      this.generations.create({
        tenantId,
        prompt: trimmed,
        status: 'processing',
        productId: options.productId ?? null,
        contentId: options.contentId ?? null,
        metadata: {
          intendedMediaType:
            options.forcedMediaType ??
            resolveGenerationMediaType(trimmed, {
              contentLinked: !!options.contentId,
            }),
          frameCount: 0,
          frames: [],
        },
      }),
    );

    if (options.background) {
      this.imageWorker.enqueue({
        generationId: record.id,
        tenantId,
        userId,
        size: options.size,
        style: options.style,
      });
      return this.toResult(record);
    }

    return runWithLlmUsageContext({ tenantId, userId }, () =>
      this.runGeneration(tenantId, userId, record, trimmed, options),
    );
  }

  async processQueuedGeneration(data: ImageGenerationJobData): Promise<void> {
    const record = await this.findOne(data.tenantId, data.generationId);
    if (!record || record.status !== 'processing') {
      return;
    }

    let forcedMediaType: GenerationMediaType | undefined;
    let forcedFrameCount: number | undefined;
    if (record.contentId) {
      const content = await this.contentService.findOne(data.tenantId, record.contentId);
      const visualFormat = normalizeContentVisualFormat(content.visualFormat);
      forcedMediaType = visualFormatToMediaType(visualFormat);
      forcedFrameCount = visualFormatToFrameCount(visualFormat);
    }

    try {
      await runWithLlmUsageContext({ tenantId: data.tenantId, userId: data.userId }, () =>
        this.runGeneration(data.tenantId, data.userId, record, record.prompt, {
          contentId: record.contentId ?? undefined,
          productId: record.productId ?? undefined,
          size: data.size,
          style: data.style,
          forcedMediaType,
          forcedFrameCount,
        }),
      );
    } catch (error) {
      this.logger.error(
        `Queued image generation ${record.id} failed: ${error instanceof Error ? error.message : error}`,
      );

      if (record.status === 'processing') {
        record.status = 'failed';
        record.errorMessage = formatGenerationError(error);
        await this.generations.save(record);
      }
    }
  }

  /** Generate a raw image buffer without persisting to content (internal compositing pipelines). */
  async generateImageBuffer(
    tenantId: string,
    userId: string,
    prompt: string,
    options: GenerateImageBufferOptions = {},
  ): Promise<Buffer> {
    const trimmed = prompt.trim();
    if (!trimmed) {
      throw new BadRequestException({ error: 'Prompt is required', code: 'VALIDATION_ERROR' });
    }

    // Los fondos de arte para composición deben ser 100% limpios de texto, logos y pantallas
    const cleanBackgroundPrompt = `${trimmed}. Clean background photography or textured artwork, absolutely zero text, no words, no letters, no logos, no brand marks, no phone screens, no devices.`;

    const result = await this.adapter.generateImage(cleanBackgroundPrompt, {
      size: options.size,
      style: options.style,
      referenceImage: options.referenceImage,
      allowText: false,
    });

    const { buffer } = await this.resolveImagePayload(result);

    if (options.productId && !options.skipLogoOverlay) {
      return this.applyLogoOverlay(tenantId, options.productId, buffer);
    }

    return buffer;
  }

  async attachVisualToContent(
    tenantId: string,
    userId: string,
    contentId: string,
    visualDescription: string,
    productId?: string,
    options?: AttachVisualToContentOptions,
  ): Promise<GenerateImageResult | null> {
    const trimmed = visualDescription.trim();
    if (!trimmed) {
      return null;
    }

    await this.assertAiGenerationAllowedForContent(tenantId, contentId);

    const content = await this.contentService.findOne(tenantId, contentId);
    const publishableBody = content.currentVersion?.body;
    const sanitizedPrompt = sanitizeVisualPromptForArt(trimmed, publishableBody) || trimmed;

    const metadataUpdate: { visualPrompt: string; artRecipeId?: string | null } = {
      visualPrompt: sanitizedPrompt,
    };
    if (options?.artRecipeId) {
      metadataUpdate.artRecipeId = options.artRecipeId;
    }

    if (
      sanitizedPrompt !== (content.visualPrompt ?? '') ||
      (options?.artRecipeId && options.artRecipeId !== (content.artRecipeId ?? ''))
    ) {
      await this.contentService.update(tenantId, userId, contentId, metadataUpdate);
    }

    const visualFormat = normalizeContentVisualFormat(content.visualFormat);
    const effectiveProductId = productId ?? content.productId ?? undefined;
    const size = resolveImageSizeForPlatform(
      content.platform,
      content.imageDestination === 'story' ? 'story' : 'feed',
    );
    const style = resolveImageStyleForPlatform(content.platform);

    return this.generate(
      tenantId,
      userId,
      await this.buildPromptForProduct(
        tenantId,
        sanitizedPrompt,
        effectiveProductId,
        visualFormat,
        options?.artRecipeBasePrompt,
        {
          visualHeadline: options?.visualHeadline ?? content.visualHeadline ?? undefined,
          visualSubline: options?.visualSubline ?? content.visualSubline ?? undefined,
          visualCta: options?.visualCta ?? content.visualCta ?? undefined,
        },
      ),
      {
        contentId,
        productId: effectiveProductId,
        size,
        style,
        background: true,
        forcedMediaType: visualFormatToMediaType(visualFormat),
        forcedFrameCount: visualFormatToFrameCount(visualFormat),
        artRecipeBasePrompt: options?.artRecipeBasePrompt,
        artRecipeId: options?.artRecipeId,
        visualHeadline: options?.visualHeadline ?? content.visualHeadline ?? undefined,
        visualSubline: options?.visualSubline ?? content.visualSubline ?? undefined,
        visualCta: options?.visualCta ?? content.visualCta ?? undefined,
      },
    );
  }

  private async buildContentBrandedPrompt(
    tenantId: string,
    content: {
      title: string;
      visualPrompt?: string | null;
      visualFormat?: string;
      productId?: string | null;
      artRecipeId?: string | null;
      visualHeadline?: string | null;
      visualSubline?: string | null;
      visualCta?: string | null;
    },
    publishableBody?: string,
    artRecipeBasePrompt?: string,
  ): Promise<string> {
    const branding = await this.resolveProductBranding(tenantId, content.productId ?? undefined);
    const visualDescription =
      sanitizeVisualPromptForArt(content.visualPrompt, publishableBody) ||
      buildTitleOnlyVisualFallback(content.title);

    return buildBrandedImagePrompt({
      productName: branding.productName,
      title: content.title,
      visualDescription,
      artRecipeBasePrompt,
      hasLogo: !!branding.logoAssetId,
      visualFormat: normalizeContentVisualFormat(content.visualFormat),
      visualHeadline: content.visualHeadline,
      visualSubline: content.visualSubline,
      visualCta: content.visualCta,
      allowNativeText: Boolean(content.visualHeadline || content.visualPrompt),
    });
  }

  private async buildPromptForProduct(
    tenantId: string,
    visualDescription: string,
    productId?: string,
    visualFormat = 'image',
    artRecipeBasePrompt?: string,
    options?: {
      visualHeadline?: string | null;
      visualSubline?: string | null;
      visualCta?: string | null;
    },
  ): Promise<string> {
    const branding = await this.resolveProductBranding(tenantId, productId);
    return buildBrandedImagePrompt({
      productName: branding.productName,
      visualDescription,
      artRecipeBasePrompt,
      hasLogo: !!branding.logoAssetId,
      visualFormat: normalizeContentVisualFormat(visualFormat),
      visualHeadline: options?.visualHeadline,
      visualSubline: options?.visualSubline,
      visualCta: options?.visualCta,
      allowNativeText: Boolean(options?.visualHeadline || visualDescription),
    });
  }

  private async resolveProductBranding(
    tenantId: string,
    productId?: string,
  ): Promise<{
    productName: string;
    logoAssetId: string | null;
    accentColor?: string | null;
    fontFamily?: string | null;
    tagline?: string | null;
  }> {
    if (!productId) {
      return { productName: 'Marca', logoAssetId: null };
    }

    try {
      const product = await this.productService.findOwnedEntity(tenantId, productId);
      const brandKit = resolveVisualBrandKit(product, null);
      const rawTagline =
        typeof product.metadata?.tagline === 'string'
          ? product.metadata.tagline.trim()
          : typeof product.metadata?.slogan === 'string'
            ? product.metadata.slogan.trim()
            : null;
      return {
        productName: product.name,
        logoAssetId: getProductLogoAssetId(product.metadata),
        accentColor: brandKit.accentColor || brandKit.primaryColor,
        fontFamily: brandKit.fontFamily ?? null,
        tagline: rawTagline || null,
      };
    } catch {
      return { productName: 'Marca', logoAssetId: null };
    }
  }

  private async applyLogoOverlay(
    tenantId: string,
    productId: string,
    imageBuffer: Buffer,
    options?: { placement?: 'top-left' | 'bottom-left' | 'top-right' },
  ): Promise<Buffer> {
    const branding = await this.resolveProductBranding(tenantId, productId);
    if (!branding.logoAssetId) {
      this.logger.warn(
        `Product ${productId} (${branding.productName}) has no logoAssetId — skipping overlay. Upload logo in product settings.`,
      );
      return imageBuffer;
    }
    try {
      return options
        ? await this.imageBranding.applyProductLogo(
            tenantId, imageBuffer, branding.logoAssetId, options,
          )
        : await this.imageBranding.applyProductLogo(
            tenantId, imageBuffer, branding.logoAssetId,
          );
    } catch (error) {
      this.logger.error(
        `Logo overlay failed for product ${productId} (asset ${branding.logoAssetId}): ${
          error instanceof Error ? error.message : error
        }`,
      );
      return imageBuffer;
    }
  }

  private async applyEditorialFooterOverlay(
    tenantId: string,
    productId: string,
    imageBuffer: Buffer,
  ): Promise<Buffer> {
    const branding = await this.resolveProductBranding(tenantId, productId);
    try {
      return await this.imageBranding.applyEditorialFooter(tenantId, imageBuffer, {
        productName: branding.productName,
        logoAssetId: branding.logoAssetId,
        tagline: branding.tagline,
        accentColor: branding.accentColor,
        fontFamily: branding.fontFamily,
      });
    } catch (error) {
      this.logger.error(
        `Editorial footer overlay failed for product ${productId}: ${
          error instanceof Error ? error.message : error
        }`,
      );
      return this.applyLogoOverlay(tenantId, productId, imageBuffer, {
        placement: 'bottom-left',
      });
    }
  }

  private async runGeneration(
    tenantId: string,
    userId: string,
    record: AgentImageGenerationEntity,
    prompt: string,
    options: GenerateImageOptions,
  ): Promise<GenerateImageResult> {
    const contentLinked = Boolean(options.contentId ?? record.contentId);
    const storedIntent = isImageGenerationMetadata(record.metadata)
      ? record.metadata.intendedMediaType
      : undefined;
    const mediaType =
      options.forcedMediaType ??
      resolveGenerationMediaType(prompt, {
        contentLinked,
        forced: storedIntent,
      });

    if (mediaType === 'video') {
      return this.runVideoGeneration(tenantId, userId, record, prompt, options);
    }

    return this.runImageGeneration(tenantId, userId, record, prompt, options, {
      contentLinked,
      forcedFrameCount: options.forcedFrameCount,
    });
  }

  private async runVideoGeneration(
    tenantId: string,
    userId: string,
    record: AgentImageGenerationEntity,
    prompt: string,
    options: GenerateImageOptions,
  ): Promise<GenerateImageResult> {
    return this.videoGeneration.runVideoGeneration(tenantId, userId, record, prompt, options);
  }

  private async runSegmentedVideoGeneration(
    tenantId: string,
    userId: string,
    record: AgentImageGenerationEntity,
    prompt: string,
    narrationBody: string,
    segmentDuration: number,
  ): Promise<GenerateImageResult> {
    return this.videoGeneration.runSegmentedVideoGeneration(
      tenantId, userId, record, prompt, narrationBody, segmentDuration,
    );
  }

  private async concatVideoClips(
    results: VideoGenerationResult[],
  ): Promise<VideoGenerationResult> {
    return this.videoGeneration.concatVideoClips(results);
  }

  private async runImageGeneration(
    tenantId: string,
    userId: string,
    record: AgentImageGenerationEntity,
    prompt: string,
    options: GenerateImageOptions,
    context: { contentLinked: boolean; forcedFrameCount?: number },
  ): Promise<GenerateImageResult> {
    const productId = await this.resolveEffectiveProductId(tenantId, options, record);

    if (productId && record.productId !== productId) {
      record.productId = productId;
      await this.generations.save(record);
    }

    try {
      const frameCount =
        context.forcedFrameCount ??
        detectReelFrameCount(prompt, {
          contentLinked: context.contentLinked,
          forcedFrameCount: context.forcedFrameCount,
        });
      const frames: ImageGenerationFrameMeta[] = [];
      const contentMeta = options.contentId
        ? await this.contentService.findOne(tenantId, options.contentId).catch(() => null)
        : null;

      for (let index = 0; index < frameCount; index += 1) {
        const framePrompt = buildFramePrompt(prompt, index, frameCount);
        const result = await this.adapter.generateImage(framePrompt, {
          size: options.size,
          style: options.style,
        });

        const asset = await this.uploadGeneratedImage(
          tenantId,
          prompt,
          index,
          frameCount,
          result,
          {
            productId,
            contentId: options.contentId ?? record.contentId ?? undefined,
            generationId: record.id,
            platform: contentMeta?.platform ?? null,
            visualHeadline: options.visualHeadline ?? contentMeta?.visualHeadline ?? undefined,
            visualSubline: options.visualSubline ?? contentMeta?.visualSubline ?? undefined,
            visualCta: options.visualCta ?? contentMeta?.visualCta ?? undefined,
            size: options.size,
          },
        );
        frames.push({ assetId: asset.id, index });
      }

      const primary = frames[0];
      const metadata: ImageGenerationMetadata = {
        mediaType: 'image',
        intendedMediaType: 'image',
        frameCount,
        frames,
      };

      record.imageUrl = primary ? `/api/v1/assets/${primary.assetId}/file` : null;
      record.assetId = primary?.assetId ?? null;
      record.metadata = metadata;
      record.status = 'completed';
      record.errorMessage = null;
      await this.generations.save(record);

      if (options.contentId && frames.length) {
        await this.attachAssetsToContent(
          tenantId,
          userId,
          options.contentId,
          frames.map((frame) => frame.assetId),
          'image',
        );
      }

      await this.recordMediaUsage({
        tenantId,
        userId,
        taskType: 'image_generation',
        modality: 'image',
        metadata: { frameCount, generationId: record.id },
      });

      return this.toResult(record);
    } catch (error) {
      this.logger.warn(`Image generation failed: ${error instanceof Error ? error.message : error}`);
      record.status = 'failed';
      record.errorMessage = formatGenerationError(error);
      const intendedMediaType: GenerationMediaType = 'image';
      record.metadata = isImageGenerationMetadata(record.metadata)
        ? { ...record.metadata, mediaType: 'image', intendedMediaType, frameCount: 0, frames: [] }
        : { intendedMediaType, mediaType: 'image', frameCount: 0, frames: [] };
      await this.generations.save(record);
      return this.toResult(record);
    }
  }

  private async uploadGeneratedImage(
    tenantId: string,
    prompt: string,
    index: number,
    frameCount: number,
    result: ImageGenerationResult,
    context: {
      productId?: string;
      contentId?: string;
      generationId?: string;
      platform?: string | null;
      visualHeadline?: string | null;
      visualSubline?: string | null;
      visualCta?: string | null;
      size?: string;
    } = {},
  ) {
    const { productId, contentId } = context;
    const { buffer: imageBuffer, contentType } = await this.resolveImagePayload(result);
    let finalBuffer = imageBuffer;

    let headline = context.visualHeadline?.trim();
    let subline = context.visualSubline?.trim();
    let cta = context.visualCta?.trim();

    if (contentId && (!headline || !subline || !cta)) {
      try {
        const content = await this.contentService.findOne(tenantId, contentId);
        if (!headline) {
          headline =
            content.visualHeadline?.trim() ||
            (content.currentVersion?.title
              ? summarizeHeadline(content.currentVersion.title, content.currentVersion.body ?? '', 8)
              : undefined);
        }
        if (!subline) {
          subline = content.visualSubline?.trim();
          if (!subline && content.currentVersion?.body) {
            const bodyLines = content.currentVersion.body
              .split('\n')
              .map((l) => l.replace(/^[#*`_👉•-]+\s*/, '').trim())
              .filter((l) => l.length > 10 && !l.startsWith('#') && !l.startsWith('http'));
            subline = bodyLines.find((l) => l !== headline)?.slice(0, 80);
          }
        }
        if (!cta) {
          cta = content.visualCta?.trim() || 'Conoce más';
        }
      } catch {
        // Ignore lookup error
      }
    }

    const isNativeCreative =
      /COMMERCIAL MARKETING AD POSTER|HEADLINE TYPOGRAPHY|CALL TO ACTION/i.test(prompt);

    if (headline && !isNativeCreative && (index === 0 || frameCount === 1)) {
      try {
        const product = productId
          ? await this.productService.findOwnedEntity(tenantId, productId).catch(() => null)
          : null;
        const brandKit = product ? resolveVisualBrandKit(product, null) : null;
        finalBuffer = await compositeVisualTextOverlay(finalBuffer, {
          headline,
          subline: subline ?? null,
          cta: cta ?? null,
          brandKit,
          size: (context.size as any) ?? '1024x1024',
          platform: context.platform ?? 'instagram',
        });
      } catch (err) {
        this.logger.warn(
          `Failed to composite text overlay on generated image: ${err instanceof Error ? err.message : err}`,
        );
      }
    }

    if (productId) {
      finalBuffer = isNativeCreative
        ? await this.applyEditorialFooterOverlay(tenantId, productId, finalBuffer)
        : await this.applyLogoOverlay(tenantId, productId, finalBuffer, { placement: 'top-left' });
    }

    const extension = contentType.split('/').pop() || 'png';
    const slug = prompt.slice(0, 32).replace(/[^a-zA-Z0-9]/g, '_');
    const suffix = frameCount > 1 ? `_frame${index + 1}` : '';
    const prefix = context.contentId ? `copiloto-${context.contentId.slice(0, 8)}` : slug || 'copiloto';
    const fileName = `${prefix}${suffix}.${extension}`;

    const fakeFile: Express.Multer.File = {
      buffer: finalBuffer,
      originalname: fileName,
      mimetype: finalBuffer === imageBuffer ? contentType : 'image/png',
      size: finalBuffer.length,
      fieldname: 'file',
      encoding: '7bit',
      stream: null as unknown as import('stream').Readable,
      destination: '',
      filename: fileName,
      path: '',
    };

    return this.assetService.upload(tenantId, fakeFile, undefined, undefined, {
      source: 'copilot-week',
      contentId: context.contentId ?? null,
      productId: productId ?? null,
      generationId: context.generationId ?? null,
      platform: context.platform ?? null,
      frameIndex: index,
      frameCount,
    });
  }

  private async resolveEffectiveProductId(
    tenantId: string,
    options: GenerateImageOptions,
    record: AgentImageGenerationEntity,
  ): Promise<string | undefined> {
    if (options.productId) {
      return options.productId;
    }

    if (record.productId) {
      return record.productId;
    }

    const contentId = options.contentId ?? record.contentId;
    if (!contentId) {
      return undefined;
    }

    try {
      const content = await this.contentService.findOne(tenantId, contentId);
      return content.productId ?? undefined;
    } catch {
      return undefined;
    }
  }

  private async uploadGeneratedVideo(
    tenantId: string,
    prompt: string,
    result: VideoGenerationResult,
  ) {
    return this.videoGeneration.uploadGeneratedVideo(tenantId, prompt, result);
  }

  private async resolveVideoPayload(
    result: VideoGenerationResult,
  ): Promise<{ buffer: Buffer; contentType: string }> {
    return this.videoGeneration.resolveVideoPayload(result);
  }

  private async resolveImagePayload(
    result: ImageGenerationResult,
  ): Promise<{ buffer: Buffer; contentType: string }> {
    if (result.imageBuffer?.length) {
      return {
        buffer: result.imageBuffer,
        contentType: result.mimeType ?? 'image/png',
      };
    }

    if (result.imageUrl) {
      const imageResponse = await fetch(result.imageUrl);
      if (!imageResponse.ok) {
        throw new Error(`Failed to download generated image: ${imageResponse.status}`);
      }

      return {
        buffer: Buffer.from(await imageResponse.arrayBuffer()),
        contentType: imageResponse.headers.get('content-type') || 'image/png',
      };
    }

    throw new Error('Adapter returned no image data');
  }

  private async attachAssetsToContent(
    tenantId: string,
    userId: string,
    contentId: string,
    assetIds: string[],
    mediaType: 'image' | 'video' = 'image',
  ): Promise<void> {
    const changeSummary =
      mediaType === 'video'
        ? 'Video generado por Image Generator'
        : assetIds.length > 1
          ? `Secuencia de ${assetIds.length} imágenes generada por Image Generator`
          : 'Imagen generada por Image Generator';

    await this.contentService.update(tenantId, userId, contentId, {
      assets: assetIds,
      changeSummary,
    });
  }

  async requiresKitVisualPipeline(tenantId: string, contentId: string): Promise<boolean> {
    const content = await this.contentService.findOne(tenantId, contentId);
    if (!content.productId) {
      return false;
    }

    const kit = await this.mediaKitService.listEntitiesForProduct(tenantId, content.productId);
    return kitHasComposeImageRoles(kit);
  }

  mapToGenerateImageResult(record: AgentImageGenerationEntity): GenerateImageResult {
    return this.toResult(record);
  }

  private toResult(record: AgentImageGenerationEntity): GenerateImageResult {
    return {
      id: record.id,
      tenantId: record.tenantId,
      prompt: record.prompt,
      assetId: record.assetId,
      imageUrl: record.imageUrl,
      status: record.status,
      contentId: record.contentId,
      productId: record.productId,
      errorMessage: record.errorMessage,
      metadata: isImageGenerationMetadata(record.metadata) ? record.metadata : undefined,
      createdAt: record.createdAt.toISOString(),
      updatedAt: record.updatedAt.toISOString(),
    };
  }

  private generationHasVisual(record: AgentImageGenerationEntity): boolean {
    if (record.assetId) {
      return true;
    }
    return isImageGenerationMetadata(record.metadata) && record.metadata.frames.length > 0;
  }

  async findByContentId(
    tenantId: string,
    contentId: string,
  ): Promise<AgentImageGenerationEntity | null> {
    const [record] = await this.generations.find({
      where: { tenantId, contentId },
      order: { createdAt: 'DESC' },
      take: 1,
    });

    return this.recoverStaleProcessingRecord(record);
  }

  private async recoverStaleProcessingRecord(
    record: AgentImageGenerationEntity | null,
  ): Promise<AgentImageGenerationEntity | null> {
    if (!record || !isStaleProcessingGeneration(record)) {
      return record;
    }

    record.status = 'failed';
    record.errorMessage = IMAGE_GENERATION_STALE_PROCESSING_MESSAGE;
    await this.generations.save(record);
    this.logger.warn(`Recovered stale image generation ${record.id} as failed`);

    return record;
  }

  private handleExistingGeneration(
    tenantId: string,
    userId: string,
    existing: AgentImageGenerationEntity,
  ): GenerateImageResult | Promise<GenerateImageResult> {
    if (existing.status === 'processing') {
      if (isStaleProcessingGeneration(existing)) {
        return this.retry(tenantId, userId, existing.id, { background: true });
      }
      return this.toResult(existing);
    }

    if (existing.status === 'completed' && this.generationHasVisual(existing)) {
      return this.toResult(existing);
    }

    return this.retry(tenantId, userId, existing.id, { background: true });
  }

  async generateForContent(
    tenantId: string,
    userId: string,
    contentId: string,
  ): Promise<GenerateImageResult> {
    await this.assertAiGenerationAllowedForContent(tenantId, contentId);

    const content = await this.contentService.findOne(tenantId, contentId);
    const version = content.currentVersion;
    if (!version) {
      throw new NotFoundException({ error: 'Content has no version', code: 'NOT_FOUND' });
    }

    const existing = await this.findByContentId(tenantId, contentId);
    if (existing) {
      return this.handleExistingGeneration(tenantId, userId, existing);
    }

    const visualFormat = normalizeContentVisualFormat(content.visualFormat);
    const prompt = await this.buildContentBrandedPrompt(
      tenantId,
      {
        title: version.title,
        visualPrompt: content.visualPrompt,
        visualFormat: content.visualFormat,
        productId: content.productId,
        visualHeadline: content.visualHeadline,
        visualSubline: content.visualSubline,
        visualCta: content.visualCta,
      },
      version.body,
    );
    const size = resolveImageSizeForPlatform(
      content.platform,
      content.imageDestination === 'story' ? 'story' : 'feed',
    );
    const style = resolveImageStyleForPlatform(content.platform);
    return this.generate(tenantId, userId, prompt, {
      contentId,
      productId: content.productId ?? undefined,
      size,
      style,
      background: true,
      forcedMediaType: visualFormatToMediaType(visualFormat),
      forcedFrameCount: visualFormatToFrameCount(visualFormat),
    });
  }

  async regenerateForContent(
    tenantId: string,
    userId: string,
    contentId: string,
  ): Promise<GenerateImageResult> {
    await this.assertAiGenerationAllowedForContent(tenantId, contentId);

    const existing = await this.findByContentId(tenantId, contentId);
    if (existing) {
      await this.refreshBrandedPrompt(tenantId, existing);
      return this.retry(tenantId, userId, existing.id, { background: true });
    }

    return this.generateForContent(tenantId, userId, contentId);
  }

  private async assertAiGenerationAllowedForContent(
    tenantId: string,
    contentId: string,
  ): Promise<void> {
    const content = await this.contentService.findOne(tenantId, contentId);
    if (!content.productId) {
      return;
    }

    if (
      content.visualTemplateId === 'ai-art' ||
      content.visualTemplateId === 'creative-scene' ||
      !content.visualTemplateId
    ) {
      return;
    }

    const kit = await this.mediaKitService.listEntitiesForProduct(tenantId, content.productId);
    if (!kitHasComposeImageRoles(kit)) {
      return;
    }

    this.logger.log(
      `assertAiGenerationAllowedForContent: product ${content.productId} has media kit, generating AI image as requested for ${contentId}`,
    );
  }

  async regenerate(
    tenantId: string,
    userId: string,
    id: string,
  ): Promise<GenerateImageResult> {
    const record = await this.findOne(tenantId, id);
    if (!record) {
      throw new NotFoundException({ error: 'Generation not found', code: 'NOT_FOUND' });
    }

    if (record.status === 'processing' && !isStaleProcessingGeneration(record)) {
      return this.toResult(record);
    }

    await this.refreshBrandedPrompt(tenantId, record);
    return this.retry(tenantId, userId, id, { background: true });
  }

  private async refreshBrandedPrompt(
    tenantId: string,
    record: AgentImageGenerationEntity,
  ): Promise<void> {
    if (!record.contentId) {
      return;
    }

    const content = await this.contentService.findOne(tenantId, record.contentId);
    const version = content.currentVersion;
    if (!version) {
      return;
    }

    record.prompt = await this.buildContentBrandedPrompt(
      tenantId,
      {
        title: version.title,
        visualPrompt: content.visualPrompt,
        visualFormat: content.visualFormat,
        productId: content.productId ?? record.productId,
        visualHeadline: content.visualHeadline,
        visualSubline: content.visualSubline,
        visualCta: content.visualCta,
      },
      version.body,
    );

    if (content.productId && !record.productId) {
      record.productId = content.productId;
    }

    await this.generations.save(record);
  }

  async list(tenantId: string, limit = 50): Promise<AgentImageGenerationEntity[]> {
    return this.generations.find({
      where: { tenantId },
      order: { createdAt: 'DESC' },
      take: limit,
    });
  }

  async findOne(tenantId: string, id: string): Promise<AgentImageGenerationEntity | null> {
    const record = await this.generations.findOne({ where: { id, tenantId } });
    return this.recoverStaleProcessingRecord(record);
  }

  async delete(tenantId: string, id: string): Promise<void> {
    const record = await this.findOne(tenantId, id);
    if (!record) {
      throw new NotFoundException({ error: 'Generation not found', code: 'NOT_FOUND' });
    }
    await this.generations.delete(id);
  }

  async retry(
    tenantId: string,
    userId: string,
    id: string,
    options: { background?: boolean; size?: string; style?: string } = {},
  ): Promise<GenerateImageResult> {
    const record = await this.findOne(tenantId, id);
    if (!record) {
      throw new NotFoundException({ error: 'Generation not found', code: 'NOT_FOUND' });
    }

    record.status = 'processing';
    record.imageUrl = null;
    record.assetId = null;
    record.errorMessage = null;
    let intendedMediaType: GenerationMediaType;
    if (record.contentId) {
      const content = await this.contentService.findOne(tenantId, record.contentId);
      intendedMediaType = visualFormatToMediaType(
        normalizeContentVisualFormat(content.visualFormat),
      );
    } else {
      intendedMediaType = resolveGenerationMediaType(record.prompt, { contentLinked: false });
    }
    record.metadata = {
      intendedMediaType,
      frameCount: 0,
      frames: [],
    };
    await this.generations.save(record);

    if (options.background) {
      this.imageWorker.enqueue({
        generationId: record.id,
        tenantId,
        userId,
        size: options.size,
        style: options.style,
      });
      return this.toResult(record);
    }

    return runWithLlmUsageContext({ tenantId, userId }, () =>
      this.runGeneration(tenantId, userId, record, record.prompt, {
        contentId: record.contentId ?? undefined,
        productId: record.productId ?? undefined,
        size: options.size,
        style: options.style,
      }),
    );
  }

  private async recordMediaUsage(params: {
    tenantId: string;
    userId: string;
    taskType: 'image_generation' | 'video_generation';
    modality: 'image' | 'video';
    metadata?: Record<string, unknown>;
    estimatedCostUsd?: number;
  }): Promise<void> {
    try {
      const resolved = await this.llmConfig.resolve(params.taskType);
      this.llmUsage.record({
        tenantId: params.tenantId,
        userId: params.userId,
        taskType: params.taskType,
        providerId: resolved.providerId,
        model: resolved.model,
        modality: params.modality,
        estimatedCostUsd: params.estimatedCostUsd,
        metadata: params.metadata,
      });
    } catch (error) {
      this.logger.warn(
        `Failed to record ${params.modality} usage: ${error instanceof Error ? error.message : error}`,
      );
    }
  }
}
