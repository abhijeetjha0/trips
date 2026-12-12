import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { compressTripPhoto } from '../compress';

describe('compressTripPhoto', () => {
  it('compresses a large PNG into smaller AVIF, WebP, thumbnails, and blurDataUrl', async () => {
    const rawPng = await sharp({
      create: {
        width: 1600,
        height: 1200,
        channels: 3,
        background: { r: 22, g: 105, b: 122 },
      },
    })
      .png({ compressionLevel: 0 })
      .toBuffer();

    const result = await compressTripPhoto(rawPng);

    expect(result.width).toBeLessThanOrEqual(1280);
    expect(result.height).toBeLessThanOrEqual(1280);
    expect(result.avifBuffer.byteLength).toBeGreaterThan(0);
    expect(result.webpBuffer.byteLength).toBeGreaterThan(0);
    expect(result.avifThumbBuffer.byteLength).toBeGreaterThan(0);
    expect(result.webpThumbBuffer.byteLength).toBeGreaterThan(0);
    expect(result.compressedBytes).toBe(result.avifBuffer.byteLength);
    expect(result.compressedBytes).toBeLessThan(result.originalBytes);
    expect(result.savingsPercent).toBeGreaterThan(0);
    expect(result.blurDataUrl.startsWith('data:image/webp;base64,')).toBe(true);
  });
});
