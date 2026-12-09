import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { sanitizePublishableCopy } from '../../shared/domain/sanitize-publishable-copy.util';
import { AssetService } from '../assets/asset.service';
import { AssetEntity } from '../assets/infrastructure/typeorm/asset.entity';
import { ContentVersionEntity } from '../content/infrastructure/typeorm/content-version.entity';
import { ContentEntity } from '../content/infrastructure/typeorm/content.entity';
import {
  createInstagramMediaContainer,
  fetchInstagramMediaPermalink,
  getInstagramContainerStatus,
  InstagramGraphError,
  publishInstagramMediaContainer,
} from './domain/instagram-graph.client';
import { PublishInstagramContentResponseDto } from './dto/product-instagram.dto';
import { ProductInstagramService } from './product-instagram.service';

const INSTAGRAM_MAX_CAPTION_LENGTH = 2200;
const INSTAGRAM_MAX_CAROUSEL_ITEMS = 10;
const CONTAINER_POLL_INTERVAL_MS = 2000;
const IMAGE_CONTAINER_MAX_POLLS = 15;
const VIDEO_CONTAINER_MAX_POLLS = 45;

interface ResolvedMediaAsset {
  assetId: string;
  url: string;
  mimeType: string | null;
  isVideo: boolean;
}

@Injectable()
export class ProductInstagramPublishService {
  private readonly logger = new Logger(ProductInstagramPublishService.name);

  constructor(
    @InjectRepository(ContentEntity)
    private readonly contents: Repository<ContentEntity>,
    @InjectRepository(ContentVersionEntity)
    private readonly versions: Repository<ContentVersionEntity>,
    @InjectRepository(AssetEntity)
    private readonly assets: Repository<AssetEntity>,
    private readonly assetService: AssetService,
    private readonly instagramService: ProductInstagramService,
  ) {}

  async publishContent(
    tenantId: string,
    contentId: string,
  ): Promise<PublishInstagramContentResponseDto> {
    const content = await this.contents.findOne({ where: { id: contentId, tenantId } });
    if (!content) {
      throw new NotFoundException({ error: 'Contenido no encontrado', code: 'NOT_FOUND' });
    }

    if ((content.platform ?? '').trim().toLowerCase() !== 'instagram') {
      throw new BadRequestException({
        error: 'Este contenido no está dirigido a Instagram.',
        code: 'INVALID_PLATFORM',
      });
    }

    if (!content.productId) {
      throw new BadRequestException({
        error: 'El contenido no tiene un producto asociado.',
        code: 'MISSING_PRODUCT',
      });
    }

    if (content.publishedAt) {
      throw new BadRequestException({
        error: 'Este contenido ya fue publicado anteriormente.',
        code: 'ALREADY_PUBLISHED',
      });
    }

    const version = content.currentVersionId
      ? await this.versions.findOne({ where: { id: content.currentVersionId } })
      : null;
    if (!version) {
      throw new BadRequestException({
        error: 'El contenido no tiene versión actual.',
        code: 'INVALID_STATE',
      });
    }
    if (!version.signatureHash) {
      throw new BadRequestException({
        error: 'Debes aprobar el contenido antes de publicarlo en Instagram.',
        code: 'APPROVAL_REQUIRED',
      });
    }

    const { account, accessToken, igUserId, apiBase } =
      await this.instagramService.getUsableCredentials(tenantId, content.productId);

    const mediaAssets = await this.resolveMediaAssets(tenantId, version.assets);
    if (mediaAssets.length === 0) {
      throw new BadRequestException({
        error: 'Instagram requiere al menos una imagen o video adjunto para publicar.',
        code: 'MEDIA_REQUIRED',
      });
    }

    this.assertPubliclyAccessibleUrls(mediaAssets);

    const caption = this.buildCaption(version.body ?? '');
    const visualFormat = (content.visualFormat ?? 'image').trim().toLowerCase();
    const imageDestination = (content.imageDestination ?? 'feed').trim().toLowerCase();

    try {
      let creationId: string;
      let mediaFormat: PublishInstagramContentResponseDto['mediaFormat'];

      if (imageDestination === 'story') {
        mediaFormat = 'story';
        creationId = await this.createStoryContainer(igUserId, accessToken, mediaAssets[0], apiBase);
      } else if (visualFormat === 'carousel' && mediaAssets.length >= 2) {
        mediaFormat = 'carousel';
        creationId = await this.createCarouselContainer(
          igUserId,
          accessToken,
          mediaAssets.slice(0, INSTAGRAM_MAX_CAROUSEL_ITEMS),
          caption,
          apiBase,
        );
      } else if (
        mediaAssets[0].isVideo ||
        visualFormat === 'video' ||
        visualFormat === 'reel'
      ) {
        mediaFormat = 'reel';
        creationId = await this.createReelContainer(
          igUserId,
          accessToken,
          mediaAssets[0],
          caption,
          apiBase,
        );
      } else {
        mediaFormat = 'feed_image';
        creationId = await this.createFeedImageContainer(
          igUserId,
          accessToken,
          mediaAssets[0],
          caption,
          apiBase,
        );
      }

      const published = await publishInstagramMediaContainer({
        igUserId,
        creationId,
        accessToken,
        apiBase,
      });

      const permalink = await fetchInstagramMediaPermalink({
        mediaId: published.id,
        accessToken,
        apiBase,
      });

      const publishedAt = new Date();
      content.publishedAt = publishedAt;
      content.externalPostId = published.id;
      await this.contents.save(content);
      await this.instagramService.recordPublishSuccess(account);

      return {
        contentId: content.id,
        externalPostId: published.id,
        permalink,
        publishedAt: publishedAt.toISOString(),
        username: account.username,
        mediaFormat,
      };
    } catch (error) {
      await this.instagramService.recordPublishError(account, error);
      if (error instanceof BadRequestException) {
        throw error;
      }
      const message =
        error instanceof InstagramGraphError
          ? `Instagram API rechazó la publicación: ${error.message}`
          : error instanceof Error
            ? error.message
            : 'No se pudo publicar en Instagram';
      this.logger.error(`Instagram publish failed for content ${contentId}: ${message}`);
      throw new BadRequestException({
        error: message,
        code: 'INSTAGRAM_PUBLISH_FAILED',
      });
    }
  }

  private async createFeedImageContainer(
    igUserId: string,
    accessToken: string,
    media: ResolvedMediaAsset,
    caption: string,
    apiBase: string,
  ): Promise<string> {
    const { id } = await createInstagramMediaContainer({
      igUserId,
      accessToken,
      apiBase,
      payload: {
        image_url: media.url,
        ...(caption ? { caption } : {}),
      },
    });
    await this.waitForContainerReady(id, accessToken, IMAGE_CONTAINER_MAX_POLLS, apiBase);
    return id;
  }

  private async createStoryContainer(
    igUserId: string,
    accessToken: string,
    media: ResolvedMediaAsset,
    apiBase: string,
  ): Promise<string> {
    const payload: Record<string, string | boolean> = {
      media_type: 'STORIES',
      ...(media.isVideo ? { video_url: media.url } : { image_url: media.url }),
    };
    const { id } = await createInstagramMediaContainer({
      igUserId,
      accessToken,
      apiBase,
      payload,
    });
    await this.waitForContainerReady(
      id,
      accessToken,
      media.isVideo ? VIDEO_CONTAINER_MAX_POLLS : IMAGE_CONTAINER_MAX_POLLS,
      apiBase,
    );
    return id;
  }

  private async createReelContainer(
    igUserId: string,
    accessToken: string,
    media: ResolvedMediaAsset,
    caption: string,
    apiBase: string,
  ): Promise<string> {
    const { id } = await createInstagramMediaContainer({
      igUserId,
      accessToken,
      apiBase,
      payload: {
        media_type: 'REELS',
        video_url: media.url,
        ...(caption ? { caption } : {}),
      },
    });
    await this.waitForContainerReady(id, accessToken, VIDEO_CONTAINER_MAX_POLLS, apiBase);
    return id;
  }

  private async createCarouselContainer(
    igUserId: string,
    accessToken: string,
    items: ResolvedMediaAsset[],
    caption: string,
    apiBase: string,
  ): Promise<string> {
    const childIds: string[] = [];

    for (const item of items) {
      const payload: Record<string, string | boolean> = {
        is_carousel_item: true,
        ...(item.isVideo
          ? { media_type: 'VIDEO', video_url: item.url }
          : { image_url: item.url }),
      };
      const child = await createInstagramMediaContainer({
        igUserId,
        accessToken,
        apiBase,
        payload,
      });
      await this.waitForContainerReady(
        child.id,
        accessToken,
        item.isVideo ? VIDEO_CONTAINER_MAX_POLLS : IMAGE_CONTAINER_MAX_POLLS,
        apiBase,
      );
      childIds.push(child.id);
    }

    const parent = await createInstagramMediaContainer({
      igUserId,
      accessToken,
      apiBase,
      payload: {
        media_type: 'CAROUSEL',
        children: childIds.join(','),
        ...(caption ? { caption } : {}),
      },
    });
    await this.waitForContainerReady(parent.id, accessToken, IMAGE_CONTAINER_MAX_POLLS, apiBase);
    return parent.id;
  }

  private async waitForContainerReady(
    containerId: string,
    accessToken: string,
    maxPolls: number,
    apiBase: string,
  ): Promise<void> {
    for (let attempt = 0; attempt < maxPolls; attempt += 1) {
      const status = await getInstagramContainerStatus({ containerId, accessToken, apiBase });
      const code = status.status_code;
      if (code === 'FINISHED' || code === 'PUBLISHED') {
        return;
      }
      if (code === 'ERROR' || code === 'EXPIRED') {
        throw new BadRequestException({
          error: `Instagram no pudo procesar el archivo multimedia (estado: ${code}${status.status ? ` — ${status.status}` : ''}).`,
          code: 'INSTAGRAM_MEDIA_PROCESSING_FAILED',
        });
      }
      await new Promise((resolve) => setTimeout(resolve, CONTAINER_POLL_INTERVAL_MS));
    }

    throw new BadRequestException({
      error: 'Instagram tardó demasiado en procesar el archivo multimedia. Intenta nuevamente.',
      code: 'INSTAGRAM_MEDIA_TIMEOUT',
    });
  }

  private async resolveMediaAssets(
    tenantId: string,
    rawAssets: unknown,
  ): Promise<ResolvedMediaAsset[]> {
    const ids = this.extractAssetIds(rawAssets);
    const resolved: ResolvedMediaAsset[] = [];

    for (const assetId of ids) {
      const asset = await this.assets.findOne({ where: { id: assetId, tenantId } });
      if (!asset) continue;
      const externalUrl = await this.assetService.getExternalFileUrl(tenantId, assetId);
      const mimeType = asset.mimeType ?? null;
      const isVideo =
        Boolean(mimeType?.toLowerCase().startsWith('video/')) ||
        /\.(mp4|mov|m4v)(\?|$)/i.test(asset.name ?? externalUrl);
      resolved.push({
        assetId,
        url: externalUrl,
        mimeType,
        isVideo,
      });
    }

    return resolved;
  }

  private assertPubliclyAccessibleUrls(items: ResolvedMediaAsset[]): void {
    for (const item of items) {
      let parsed: URL;
      try {
        parsed = new URL(item.url);
      } catch {
        throw new BadRequestException({
          error: 'La URL del archivo multimedia no es válida para Instagram.',
          code: 'INVALID_MEDIA_URL',
        });
      }
      const host = parsed.hostname.toLowerCase();
      if (host === 'localhost' || host === '127.0.0.1' || host === '0.0.0.0') {
        throw new BadRequestException({
          error:
            'API_PUBLIC_URL apunta a localhost. Instagram requiere una URL pública HTTPS (ej. https://mkt-agency.kreoint.mx/api/v1).',
          code: 'MEDIA_URL_NOT_PUBLIC',
        });
      }
    }
  }

  private buildCaption(rawBody: string): string {
    const clean = sanitizePublishableCopy(rawBody).trim();
    if (clean.length <= INSTAGRAM_MAX_CAPTION_LENGTH) {
      return clean;
    }
    return `${clean.slice(0, INSTAGRAM_MAX_CAPTION_LENGTH - 1).trimEnd()}…`;
  }

  private extractAssetIds(assets: unknown): string[] {
    const list = Array.isArray(assets) ? assets : [];
    const ids: string[] = [];
    for (const asset of list) {
      if (typeof asset === 'string') {
        ids.push(asset);
      } else if (asset && typeof asset === 'object' && 'id' in asset) {
        ids.push(String((asset as { id: unknown }).id));
      }
    }
    return ids;
  }
}
