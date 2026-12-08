import { Injectable, Logger } from '@nestjs/common';
import type { Sharp } from 'sharp';
import sharp from '@/shared/media/sharp.util';
import { AssetService } from '../assets/asset.service';

export interface LogoOverlayOptions {
  placement?: 'top-left' | 'bottom-left' | 'top-right';
}

export interface EditorialFooterOptions {
  productName: string;
  logoAssetId?: string | null;
  tagline?: string | null;
  accentColor?: string | null;
  fontFamily?: string | null;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function sanitizeHexColor(hex?: string | null, fallback = '#ec4899'): string {
  const cleaned = hex?.trim();
  if (cleaned && /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(cleaned)) {
    return cleaned;
  }
  return fallback;
}

function sanitizeSvgFontFamily(fontFamily?: string | null): string {
  const raw = fontFamily?.trim() || 'Helvetica Neue, Arial, sans-serif';
  return escapeXml(raw.replace(/["']/g, ''));
}

function truncateLabel(text: string, maxChars: number): string {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxChars) {
    return normalized;
  }
  return `${normalized.slice(0, maxChars - 1).trimEnd()}…`;
}

@Injectable()
export class ImageBrandingService {
  private readonly logger = new Logger(ImageBrandingService.name);

  constructor(private readonly assets: AssetService) {}

  /** Rasterized logo PNG with drop shadow for video overlay (top-left placement). */
  async prepareLogoOverlayPng(
    tenantId: string,
    logoAssetId: string,
    targetWidth: number,
  ): Promise<Buffer> {
    const logoFile = await this.assets.readFile(tenantId, logoAssetId);
    const logoWidth = Math.max(96, Math.round(targetWidth));
    const rasterizedLogo = await this.rasterizeLogo(
      logoFile.buffer,
      logoFile.mimeType,
      logoWidth,
    );
    return this.withDropShadow(rasterizedLogo);
  }

  async applyProductLogo(
    tenantId: string,
    imageBuffer: Buffer,
    logoAssetId: string,
    options?: LogoOverlayOptions,
  ): Promise<Buffer> {
    const logoFile = await this.assets.readFile(tenantId, logoAssetId);
    const normalizedBase = await sharp(imageBuffer).ensureAlpha().png().toBuffer();
    const base = sharp(normalizedBase);
    const metadata = await base.metadata();
    const width = metadata.width ?? 1024;
    const height = metadata.height ?? 1024;

    const padding = Math.max(12, Math.round(Math.min(width, height) * 0.04));
    let logoWidth = Math.max(96, Math.round(Math.min(width, height) * 0.18));

    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        return await this.compositeLogo(
          base,
          width,
          height,
          logoFile.buffer,
          logoFile.mimeType,
          logoWidth,
          padding,
          options?.placement ?? 'top-left',
        );
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (message.includes('bounds') && attempt < 4) {
          logoWidth = Math.round(logoWidth * 0.75);
          this.logger.debug(
            `Retrying logo overlay for ${logoAssetId} at width ${logoWidth} (attempt ${attempt + 2})`,
          );
          continue;
        }
        throw error;
      }
    }

    throw new Error(`Logo overlay failed for asset ${logoAssetId}`);
  }

  /**
   * Renders a deterministic editorial footer band at the bottom of marketing ad creatives:
   * solid white strip, crisp brand accent top divider, vertically-centered official logo
   * on the left (or clean wordmark fallback), and tracked uppercase brand/tagline on the right.
   */
  async applyEditorialFooter(
    tenantId: string,
    imageBuffer: Buffer,
    options: EditorialFooterOptions,
  ): Promise<Buffer> {
    const normalizedBase = await sharp(imageBuffer).ensureAlpha().png().toBuffer();
    const base = sharp(normalizedBase);
    const metadata = await base.metadata();
    const width = metadata.width ?? 1024;
    const height = metadata.height ?? 1024;

    const footerH = Math.max(76, Math.min(168, Math.round(height * 0.105)));
    const accentH = Math.max(2, Math.round(height * 0.003));
    const innerH = Math.max(40, footerH - accentH);
    const footerTop = Math.max(0, height - footerH);
    const padX = Math.max(28, Math.round(width * 0.044));

    const accentColor = sanitizeHexColor(options.accentColor, '#ec4899');
    const fontFamily = sanitizeSvgFontFamily(options.fontFamily);
    const productName = options.productName?.trim() || 'Marca';
    const rawTagline = options.tagline?.trim() || '';

    let logoPng: Buffer | null = null;
    let logoH = 0;

    if (options.logoAssetId) {
      try {
        const logoFile = await this.assets.readFile(tenantId, options.logoAssetId);
        const maxLogoH = Math.max(36, Math.round(innerH * 0.66));
        const maxLogoW = Math.max(120, Math.round(width * 0.28));
        logoPng = await this.rasterizeLogoToBox(
          logoFile.buffer,
          logoFile.mimeType,
          maxLogoW,
          maxLogoH,
        );
        const logoMeta = await sharp(logoPng).metadata();
        logoH = logoMeta.height ?? maxLogoH;
      } catch (error) {
        this.logger.warn(
          `Editorial footer logo load failed for ${options.logoAssetId}; falling back to wordmark: ${
            error instanceof Error ? error.message : error
          }`,
        );
        logoPng = null;
      }
    }

    const centerY = accentH + innerH / 2;
    const rightTextRaw = rawTagline
      ? rawTagline.toUpperCase()
      : logoPng
        ? productName.toUpperCase()
        : '';
    const rightText = rightTextRaw ? truncateLabel(rightTextRaw, 42) : '';
    const wordmarkText = !logoPng ? truncateLabel(productName, 28) : '';

    const rightFontSize = Math.max(
      12,
      Math.min(20, Math.round(width * (rightText.length > 26 ? 0.014 : 0.0165))),
    );
    const wordmarkFontSize = Math.max(18, Math.min(30, Math.round(innerH * 0.34)));

    const svg = [
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${footerH}">`,
      `  <rect x="0" y="0" width="${width}" height="${footerH}" fill="#ffffff" />`,
      `  <rect x="0" y="0" width="${width}" height="${accentH}" fill="${accentColor}" />`,
      wordmarkText
        ? `  <text x="${padX}" y="${centerY}" fill="#111827" font-family='${fontFamily}' font-size="${wordmarkFontSize}" font-weight="700" dominant-baseline="central">${escapeXml(wordmarkText)}</text>`
        : '',
      rightText
        ? `  <text x="${width - padX}" y="${centerY}" fill="#1f2937" font-family='${fontFamily}' font-size="${rightFontSize}" font-weight="600" letter-spacing="2.4" text-anchor="end" dominant-baseline="central">${escapeXml(rightText)}</text>`
        : '',
      `</svg>`,
    ]
      .filter(Boolean)
      .join('\n');

    const layers: Array<{ input: Buffer; top: number; left: number }> = [
      { input: Buffer.from(svg), top: footerTop, left: 0 },
    ];

    if (logoPng) {
      const logoTop = footerTop + accentH + Math.max(0, Math.round((innerH - logoH) / 2));
      layers.push({ input: logoPng, top: logoTop, left: padX });
    }

    return base.composite(layers).png().toBuffer();
  }

  private async compositeLogo(
    base: Sharp,
    width: number,
    height: number,
    logoBuffer: Buffer,
    mimeType: string,
    logoWidth: number,
    padding: number,
    placement: 'top-left' | 'bottom-left' | 'top-right' = 'top-left',
  ): Promise<Buffer> {
    const rasterizedLogo = await this.rasterizeLogo(logoBuffer, mimeType, logoWidth);
    const logoWithShadow = await this.withDropShadow(rasterizedLogo);
    const logoMeta = await sharp(logoWithShadow).metadata();
    const logoW = logoMeta.width ?? logoWidth;
    const logoH = logoMeta.height ?? logoWidth;

    let left = padding;
    let top = padding;

    if (placement === 'bottom-left') {
      top = Math.max(0, height - logoH - padding);
      left = padding;
    } else if (placement === 'top-right') {
      left = Math.max(0, width - logoW - padding);
      top = padding;
    }

    if (top + logoH > height || left + logoW > width) {
      throw new Error(
        `Logo exceeds image bounds (${width}x${height}, logo ${logoW}x${logoH})`,
      );
    }

    return base
      .composite([{ input: logoWithShadow, top, left }])
      .png()
      .toBuffer();
  }

  /** Sombra suave para que el logo se lea sobre fondos claros u oscuros (sin placa blanca). */
  private async withDropShadow(logoPng: Buffer): Promise<Buffer> {
    const meta = await sharp(logoPng).metadata();
    const logoW = meta.width ?? 100;
    const logoH = meta.height ?? 100;
    const offset = Math.max(2, Math.round(Math.min(logoW, logoH) * 0.04));
    const pad = Math.max(4, offset * 2);
    const canvasW = logoW + pad * 2;
    const canvasH = logoH + pad * 2;

    const shadow = await sharp(logoPng)
      .ensureAlpha()
      .tint({ r: 0, g: 0, b: 0 })
      .linear(0.55, 0)
      .blur(3)
      .toBuffer();

    return sharp({
      create: {
        width: canvasW,
        height: canvasH,
        channels: 4,
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      },
    })
      .composite([
        { input: shadow, top: pad + offset, left: pad + offset },
        { input: logoPng, top: pad, left: pad },
      ])
      .png()
      .toBuffer();
  }

  private async rasterizeLogo(
    buffer: Buffer,
    mimeType: string,
    targetWidth: number,
  ): Promise<Buffer> {
    return this.rasterizeLogoToBox(buffer, mimeType, targetWidth);
  }

  private async rasterizeLogoToBox(
    buffer: Buffer,
    mimeType: string,
    maxWidth: number,
    maxHeight?: number,
  ): Promise<Buffer> {
    const isSvg =
      mimeType.includes('svg') ||
      buffer.slice(0, 256).toString('utf8').trimStart().startsWith('<');
    const resizeOptions = {
      width: maxWidth,
      ...(maxHeight ? { height: maxHeight } : {}),
      fit: 'inside' as const,
      withoutEnlargement: false,
    };

    try {
      const pipeline = isSvg ? sharp(buffer, { density: 300 }) : sharp(buffer);

      try {
        return await pipeline
          .trim({ threshold: 10 })
          .resize(resizeOptions)
          .ensureAlpha()
          .png()
          .toBuffer();
      } catch {
        return sharp(buffer)
          .resize(resizeOptions)
          .ensureAlpha()
          .png()
          .toBuffer();
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`Logo rasterization failed (${mimeType}): ${message}`);
    }
  }
}
