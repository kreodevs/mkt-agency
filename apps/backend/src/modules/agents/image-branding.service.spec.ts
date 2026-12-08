import sharp from '@/shared/media/sharp.util';
import type { AssetService } from '../assets/asset.service';
import { ImageBrandingService } from './image-branding.service';

describe('ImageBrandingService.applyEditorialFooter', () => {
  const makeSolidPng = (width: number, height: number, rgb: { r: number; g: number; b: number }) =>
    sharp({
      create: {
        width,
        height,
        channels: 4,
        background: { ...rgb, alpha: 1 },
      },
    })
      .png()
      .toBuffer();

  it('composites a clean white editorial footer with centered logo and preserves canvas size', async () => {
    const darkCanvas = await makeSolidPng(1024, 1024, { r: 20, g: 20, b: 24 });
    const fakeLogo = await makeSolidPng(240, 120, { r: 236, g: 72, b: 153 });

    const assetService = {
      readFile: jest.fn().mockResolvedValue({
        buffer: fakeLogo,
        mimeType: 'image/png',
      }),
    } as unknown as AssetService;

    const service = new ImageBrandingService(assetService);
    const result = await service.applyEditorialFooter('tenant-1', darkCanvas, {
      productName: 'Alebrije MemoriA',
      logoAssetId: 'logo-1',
      tagline: 'Recuerdos sin esfuerzo',
      accentColor: '#ec4899',
    });

    const meta = await sharp(result).metadata();
    expect(meta.width).toBe(1024);
    expect(meta.height).toBe(1024);

    // Sample a pixel in the middle of the footer band (empty white space between logo and right text)
    const { data } = await sharp(result)
      .extract({ left: 500, top: 980, width: 1, height: 1 })
      .raw()
      .toBuffer({ resolveWithObject: true });
    expect(data[0]).toBe(255);
    expect(data[1]).toBe(255);
    expect(data[2]).toBe(255);

    // Top of the canvas remains untouched dark background
    const topSample = await sharp(result)
      .extract({ left: 500, top: 40, width: 1, height: 1 })
      .raw()
      .toBuffer({ resolveWithObject: true });
    expect(topSample.data[0]).toBe(20);
    expect(topSample.data[1]).toBe(20);
    expect(topSample.data[2]).toBe(24);
  });

  it('falls back gracefully to clean wordmark footer when no logoAssetId is provided', async () => {
    const darkCanvas = await makeSolidPng(1024, 1024, { r: 18, g: 18, b: 22 });
    const assetService = {
      readFile: jest.fn(),
    } as unknown as AssetService;

    const service = new ImageBrandingService(assetService);
    const result = await service.applyEditorialFooter('tenant-1', darkCanvas, {
      productName: 'Alebrije MemoriA',
      logoAssetId: null,
      accentColor: '#ec4899',
    });

    const meta = await sharp(result).metadata();
    expect(meta.width).toBe(1024);
    expect(meta.height).toBe(1024);
    expect(assetService.readFile).not.toHaveBeenCalled();
  });
});
