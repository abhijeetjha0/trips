import sharp, { type Exif, type Sharp } from 'sharp';

export const MAX_PHOTO_BYTES = 490_000; // Strictly under 500 KB (both 500,000 B and 512,000 B)
export const MAX_THUMB_BYTES = 120_000;
const MAX_INPUT_PIXELS = 40_000_000; // Guard against image decompression bombs

export interface PhotoMetadataOverride {
  capturedAt?: string | null;
  cameraModel?: string | null;
  make?: string | null;
  model?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  description?: string | null;
}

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

function toExifDateTime(isoString: string): string | null {
  const dt = new Date(isoString);
  if (Number.isNaN(dt.getTime())) return null;
  const yyyy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  const hh = String(dt.getUTCHours()).padStart(2, '0');
  const min = String(dt.getUTCMinutes()).padStart(2, '0');
  const ss = String(dt.getUTCSeconds()).padStart(2, '0');
  return `${yyyy}:${mm}:${dd} ${hh}:${min}:${ss}`;
}

function toExifDms(decimal: number): string {
  const abs = Math.abs(decimal);
  const deg = Math.floor(abs);
  const minFloat = (abs - deg) * 60;
  const min = Math.floor(minFloat);
  const secScaled = Math.round((minFloat - min) * 60 * 100);
  return `${deg}/1 ${min}/1 ${secScaled}/100`;
}

function buildExifMergePayload(meta?: PhotoMetadataOverride): Exif | null {
  if (!meta) return null;

  const ifd0: Record<string, string> = {};
  const ifd2: Record<string, string> = {};
  const ifd3: Record<string, string> = {};

  if (meta.make) {
    ifd0.Make = meta.make;
  }
  if (meta.model) {
    ifd0.Model = meta.model;
  } else if (meta.cameraModel) {
    ifd0.Model = meta.cameraModel;
  }
  if (meta.description) {
    ifd0.ImageDescription = meta.description.slice(0, 200);
  }

  if (meta.capturedAt) {
    const exifDt = toExifDateTime(meta.capturedAt);
    if (exifDt) {
      ifd0.DateTime = exifDt;
      ifd2.DateTimeOriginal = exifDt;
      ifd2.DateTimeDigitized = exifDt;
    }
  }

  if (
    typeof meta.latitude === 'number' &&
    Number.isFinite(meta.latitude) &&
    typeof meta.longitude === 'number' &&
    Number.isFinite(meta.longitude)
  ) {
    ifd3.GPSLatitudeRef = meta.latitude >= 0 ? 'N' : 'S';
    ifd3.GPSLatitude = toExifDms(meta.latitude);
    ifd3.GPSLongitudeRef = meta.longitude >= 0 ? 'E' : 'W';
    ifd3.GPSLongitude = toExifDms(meta.longitude);
  }

  const exif: Exif = {};
  if (Object.keys(ifd0).length > 0) exif.IFD0 = ifd0;
  if (Object.keys(ifd2).length > 0) exif.IFD2 = ifd2;
  if (Object.keys(ifd3).length > 0) exif.IFD3 = ifd3;

  return Object.keys(exif).length > 0 ? exif : null;
}

async function encodeUnderLimit(
  oriented: Sharp,
  format: 'avif' | 'webp',
  dimSteps: number[],
  qualitySteps: number[],
  maxBytes: number,
  preserveExif: boolean,
  exifMerge: Exif | null,
): Promise<{ buffer: Buffer; width: number; height: number }> {
  let lastResult: { buffer: Buffer; width: number; height: number } | null = null;

  for (const maxDim of dimSteps) {
    let resized = oriented.clone().resize({
      width: maxDim,
      height: maxDim,
      fit: 'inside',
      withoutEnlargement: true,
    });

    if (preserveExif) {
      resized = resized.keepExif();
      if (exifMerge) {
        resized = resized.withExifMerge(exifMerge);
      }
    }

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

export async function compressTripPhoto(
  input: Buffer,
  metadataOverride?: PhotoMetadataOverride,
): Promise<CompressedImageBundle> {
  if (!isSupportedImageMagicBytes(input)) {
    throw new Error('Unsupported or unsafe image file format.');
  }

  const originalBytes = input.byteLength;
  const exifMerge = buildExifMergePayload(metadataOverride);

  // Auto-orient pixels while preserving EXIF metadata on compressed display outputs
  const oriented = sharp(input, {
    failOn: 'none',
    limitInputPixels: MAX_INPUT_PIXELS,
  }).rotate();

  const [avifMain, webpMain, avifThumb, webpThumb, blurBuffer] = await Promise.all([
    encodeUnderLimit(
      oriented,
      'avif',
      [1440, 1200, 960, 720],
      [58, 48, 38, 28, 20],
      MAX_PHOTO_BYTES,
      true,
      exifMerge,
    ),
    encodeUnderLimit(
      oriented,
      'webp',
      [1440, 1200, 960, 720],
      [76, 64, 52, 40, 28],
      MAX_PHOTO_BYTES,
      true,
      exifMerge,
    ),
    encodeUnderLimit(oriented, 'avif', [480, 360], [52, 40, 28], MAX_THUMB_BYTES, false, null),
    encodeUnderLimit(oriented, 'webp', [480, 360], [72, 56, 42], MAX_THUMB_BYTES, false, null),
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
