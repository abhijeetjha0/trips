import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import {
  compressTripPhoto,
  isSupportedImageMagicBytes,
  MAX_PHOTO_BYTES,
  MAX_THUMB_BYTES,
} from '../compress';

describe('compressTripPhoto & image validation', () => {
  it('compresses images strictly under 500 KB for both AVIF and WebP variants', async () => {
    // High-entropy noise image to exercise the iterative size cap loop
    const width = 1800;
    const height = 1200;
    const rawPixels = Buffer.alloc(width * height * 3);
    for (let i = 0; i < rawPixels.length; i += 1) {
      rawPixels[i] = (i * 73) % 256;
    }

    const rawPng = await sharp(rawPixels, { raw: { width, height, channels: 3 } })
      .png({ compressionLevel: 0 })
      .toBuffer();

    const result = await compressTripPhoto(rawPng);

    expect(result.width).toBeLessThanOrEqual(1440);
    expect(result.avifBuffer.byteLength).toBeGreaterThan(0);
    expect(result.webpBuffer.byteLength).toBeGreaterThan(0);
    expect(result.avifBuffer.byteLength).toBeLessThanOrEqual(MAX_PHOTO_BYTES);
    expect(result.webpBuffer.byteLength).toBeLessThanOrEqual(MAX_PHOTO_BYTES);
    expect(result.avifThumbBuffer.byteLength).toBeLessThanOrEqual(MAX_THUMB_BYTES);
    expect(result.webpThumbBuffer.byteLength).toBeLessThanOrEqual(MAX_THUMB_BYTES);
    expect(result.compressedBytes).toBeLessThanOrEqual(MAX_PHOTO_BYTES);
    expect(result.blurDataUrl.startsWith('data:image/webp;base64,')).toBe(true);
  });

  it('rejects SVG, HTML, and non-image buffers via magic bytes', async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    expect(isSupportedImageMagicBytes(svg)).toBe(false);
    await expect(compressTripPhoto(svg)).rejects.toThrow('Unsupported or unsafe image file format');

    const text = Buffer.from('not an image payload at all');
    expect(isSupportedImageMagicBytes(text)).toBe(false);
  });
});
