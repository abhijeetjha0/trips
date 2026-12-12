import sharp from 'sharp';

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
  savingsPercent: number;
}

const DISPLAY_MAX_DIMENSION = 1280;
const THUMB_MAX_DIMENSION = 480;

export async function compressTripPhoto(input: Buffer): Promise<CompressedImageBundle> {
  const originalBytes = input.byteLength;

  // Auto-orient according to EXIF, strip all heavy metadata for privacy & size savings.
  const oriented = sharp(input, { failOn: 'none' }).rotate();
  const displayPipeline = oriented.clone().resize({
    width: DISPLAY_MAX_DIMENSION,
    height: DISPLAY_MAX_DIMENSION,
    fit: 'inside',
    withoutEnlargement: true,
  });

  const { data: displayRaw, info } = await displayPipeline
    .clone()
    .toFormat('png')
    .toBuffer({ resolveWithObject: true })
    .catch(async () => {
      // Fallback for edge formats: decode via raw pixel buffer
      return displayPipeline.clone().toBuffer({ resolveWithObject: true });
    });

  void displayRaw;

  const [avifBuffer, webpBuffer, avifThumbBuffer, webpThumbBuffer, blurBuffer] = await Promise.all([
    displayPipeline.clone().avif({ quality: 58, effort: 4 }).toBuffer(),
    displayPipeline.clone().webp({ quality: 76, effort: 4 }).toBuffer(),
    oriented
      .clone()
      .resize({
        width: THUMB_MAX_DIMENSION,
        height: THUMB_MAX_DIMENSION,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .avif({ quality: 52, effort: 4 })
      .toBuffer(),
    oriented
      .clone()
      .resize({
        width: THUMB_MAX_DIMENSION,
        height: THUMB_MAX_DIMENSION,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: 72, effort: 4 })
      .toBuffer(),
    oriented
      .clone()
      .resize({ width: 16, height: 16, fit: 'inside' })
      .webp({ quality: 35 })
      .toBuffer(),
  ]);

  const compressedBytes = avifBuffer.byteLength;
  const savingsPercent =
    originalBytes > 0
      ? Math.max(0, Math.round(((originalBytes - compressedBytes) / originalBytes) * 100))
      : 0;

  return {
    avifBuffer,
    webpBuffer,
    avifThumbBuffer,
    webpThumbBuffer,
    blurDataUrl: `data:image/webp;base64,${blurBuffer.toString('base64')}`,
    width: info.width || 1200,
    height: info.height || 800,
    originalBytes,
    compressedBytes,
    savingsPercent,
  };
}
