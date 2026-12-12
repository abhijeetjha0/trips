import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import {
  compressTripPhoto,
  isSupportedImageMagicBytes,
  MAX_PHOTO_BYTES,
  MAX_THUMB_BYTES,
} from '../compress';
import { extractDateFromFilename } from '../exif';

describe('compressTripPhoto & metadata preservation', () => {
  it('compresses images strictly under 500 KB while preserving EXIF metadata', async () => {
    const width = 1800;
    const height = 1200;
    const rawPixels = Buffer.alloc(width * height * 3);
    for (let i = 0; i < rawPixels.length; i += 1) {
      rawPixels[i] = (i * 73) % 256;
    }

    const rawJpegWithExif = await sharp(rawPixels, { raw: { width, height, channels: 3 } })
      .jpeg({ quality: 85 })
      .withExif({
        IFD0: { Make: 'Fujifilm', Model: 'X-T5' },
        IFD2: { DateTimeOriginal: '2026:10:12 06:45:00' },
      })
      .toBuffer();

    const result = await compressTripPhoto(rawJpegWithExif, {
      capturedAt: '2026-10-12T06:45:00.000Z',
      make: 'Fujifilm',
      model: 'X-T5',
      latitude: 32.2977,
      longitude: 78.0124,
    });

    expect(result.width).toBeLessThanOrEqual(1440);
    expect(result.avifBuffer.byteLength).toBeGreaterThan(0);
    expect(result.webpBuffer.byteLength).toBeGreaterThan(0);
    expect(result.avifBuffer.byteLength).toBeLessThanOrEqual(MAX_PHOTO_BYTES);
    expect(result.webpBuffer.byteLength).toBeLessThanOrEqual(MAX_PHOTO_BYTES);
    expect(result.avifThumbBuffer.byteLength).toBeLessThanOrEqual(MAX_THUMB_BYTES);
    expect(result.webpThumbBuffer.byteLength).toBeLessThanOrEqual(MAX_THUMB_BYTES);
    expect(result.compressedBytes).toBeLessThanOrEqual(MAX_PHOTO_BYTES);
    expect(result.blurDataUrl.startsWith('data:image/webp;base64,')).toBe(true);

    // Verify EXIF metadata is preserved in both compressed AVIF & WebP outputs
    const webpMeta = await sharp(result.webpBuffer).metadata();
    const avifMeta = await sharp(result.avifBuffer).metadata();
    expect(webpMeta.exif).toBeDefined();
    expect(avifMeta.exif).toBeDefined();
    expect(webpMeta.exif?.toString('ascii')).toContain('Fujifilm');
    expect(webpMeta.exif?.toString('ascii')).toContain('X-T5');
    expect(webpMeta.exif?.toString('ascii')).toContain('2026:10:12');
  });

  it('extracts dates from common camera/phone filenames', () => {
    expect(extractDateFromFilename('IMG_20261012_064500.jpg')).toBe('2026-10-12');
    expect(extractDateFromFilename('PXL_2025-11-23_trip.png')).toBe('2025-11-23');
    expect(extractDateFromFilename('vacation-photo.jpg')).toBeNull();
  });

  it('rejects SVG, HTML, and non-image buffers via magic bytes', async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    expect(isSupportedImageMagicBytes(svg)).toBe(false);
    await expect(compressTripPhoto(svg)).rejects.toThrow('Unsupported or unsafe image file format');

    const text = Buffer.from('not an image payload at all');
    expect(isSupportedImageMagicBytes(text)).toBe(false);
  });
});
