import sharp, { type Sharp } from 'sharp';

export const MAX_PHOTO_BYTES = 490_000; // Strictly under 500 KB (both 500,000 B and 512,000 B)
export const MAX_THUMB_BYTES = 120_000;
const MAX_INPUT_PIXELS = 40_000_000; // Guard against image decompression bombs

export interface CompressedImageBundle {
  avifBuffer: Buffer;
  webpBuffer: Buffer;
  avifThumbBuffer: Buffer;
  webpThumbBuffer: Buffer;
  blurDataUrl: string;
  width: number;
  height: number;
  originalBytes: number;
  compressedBytes: number;
}

export function isSupportedImageMagicBytes(buf: Buffer): boolean {
  if (buf.byteLength < 12) return false;

  // Reject SVG / XML / HTML payloads (XSS risk)
  const headText = buf.subarray(0, 256).toString('utf8').trimStart().toLowerCase();
  if (
    headText.startsWith('<svg') ||
    headText.startsWith('<?xml') ||
    headText.startsWith('<!doctype html') ||
    headText.startsWith('<html')
  ) {
    return false;
  }

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return true;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return true;
  // GIF87a / GIF89a
  if (buf.subarray(0, 4).toString('ascii') === 'GIF8') return true;
  // WebP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return true;
  }
  // ISO BMFF (AVIF / HEIC / HEIF): ....ftyp
  if (buf.subarray(4, 8).toString('ascii') === 'ftyp') return true;

  return false;
}

async function encodeUnderLimit(
  oriented: Sharp,
  format: 'avif' | 'webp',
  dimSteps: number[],
  qualitySteps: number[],
  maxBytes: number,
): Promise<{ buffer: Buffer; width: number; height: number }> {
  let lastResult: { buffer: Buffer; width: number; height: number } | null = null;

  for (const maxDim of dimSteps) {
    const resized = oriented.clone().resize({
      width: maxDim,
      height: maxDim,
      fit: 'inside',
      withoutEnlargement: true,
    });

    for (const quality of qualitySteps) {
      const pipeline =
        format === 'avif'
          ? resized.clone().avif({ quality, effort: 4 })
          : resized.clone().webp({ quality, effort: 4 });

      const { data, info } = await pipeline.toBuffer({ resolveWithObject: true });
      lastResult = {
        buffer: data,
        width: info.width || maxDim,
        height: info.height || maxDim,
      };
      if (data.byteLength <= maxBytes) {
        return lastResult;
      }
    }
  }

  if (!lastResult) {
    throw new Error(`Failed to encode ${format} variant.`);
  }
  return lastResult;
}

export async function compressTripPhoto(input: Buffer): Promise<CompressedImageBundle> {
  if (!isSupportedImageMagicBytes(input)) {
    throw new Error('Unsupported or unsafe image file format.');
  }

  const originalBytes = input.byteLength;

  // Auto-orient according to EXIF; omitting .withMetadata() strips all EXIF/GPS/camera tags.
  const oriented = sharp(input, {
    failOn: 'none',
    limitInputPixels: MAX_INPUT_PIXELS,
  }).rotate();

  const [avifMain, webpMain, avifThumb, webpThumb, blurBuffer] = await Promise.all([
    encodeUnderLimit(oriented, 'avif', [1440, 1200, 960, 720], [58, 48, 38, 28, 20], MAX_PHOTO_BYTES),
    encodeUnderLimit(oriented, 'webp', [1440, 1200, 960, 720], [76, 64, 52, 40, 28], MAX_PHOTO_BYTES),
    encodeUnderLimit(oriented, 'avif', [480, 360], [52, 40, 28], MAX_THUMB_BYTES),
    encodeUnderLimit(oriented, 'webp', [480, 360], [72, 56, 42], MAX_THUMB_BYTES),
    oriented
      .clone()
      .resize({ width: 16, height: 16, fit: 'inside' })
      .webp({ quality: 35 })
      .toBuffer(),
  ]);

  const compressedBytes = Math.max(avifMain.buffer.byteLength, webpMain.buffer.byteLength);

  return {
    avifBuffer: avifMain.buffer,
    webpBuffer: webpMain.buffer,
    avifThumbBuffer: avifThumb.buffer,
    webpThumbBuffer: webpThumb.buffer,
    blurDataUrl: `data:image/webp;base64,${blurBuffer.toString('base64')}`,
    width: avifMain.width || webpMain.width || 1200,
    height: avifMain.height || webpMain.height || 800,
    originalBytes,
    compressedBytes,
  };
}
