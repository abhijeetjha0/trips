import { createMediaAssetRecord, syncPendingMediaToCalendar } from '@/db/repository';
import { jsonError, jsonOk } from '@/lib/api/responses';
import { isAdminAuthenticated } from '@/lib/auth/admin';
import { forbiddenCrossOriginResponse, isTrustedMutationRequest } from '@/lib/auth/security';
import { compressTripPhoto, isSupportedImageMagicBytes } from '@/lib/media/compress';
import {
  extractDateFromFilename,
  extractPhotoExif,
  parseFallbackDate,
} from '@/lib/media/exif';
import { storeCompressedMediaVariants } from '@/lib/media/storage';

const MAX_UPLOAD_BYTES = 4_200_000; // Safe margin beneath Vercel Hobby 4.5MB payload limit

function parseFiniteCoord(raw: string | undefined, min: number, max: number): number | null {
  if (!raw) return null;
  const val = Number(raw);
  if (!Number.isFinite(val) || val < min || val > max) return null;
  return Number(val.toFixed(6));
}

export async function POST(request: Request) {
  if (!isTrustedMutationRequest(request)) {
    return forbiddenCrossOriginResponse();
  }
  if (!(await isAdminAuthenticated())) {
    return jsonError('Admin authentication required.', 401);
  }

  const formData = await request.formData().catch(() => null);
  if (!formData) {
    return jsonError('Expected multipart/form-data payload.', 400);
  }

  const file = formData.get('file');
  if (!file || typeof file === 'string' || typeof file.arrayBuffer !== 'function') {
    return jsonError('Photo file field is required.', 400);
  }
  const filename = 'name' in file && typeof file.name === 'string' ? file.name : 'photo.jpg';
  if (
    file.type &&
    (!file.type.startsWith('image/') || file.type === 'image/svg+xml')
  ) {
    return jsonError('Only raster image files (JPEG, PNG, WebP, AVIF, HEIC) are supported.', 400);
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return jsonError('Image exceeds 4.2 MB upload limit.', 413);
  }

  const inputBuffer = Buffer.from(await file.arrayBuffer());
  if (!isSupportedImageMagicBytes(inputBuffer)) {
    return jsonError('Unsupported or unsafe image format.', 400);
  }

  const rawClientBytes = Number(formData.get('clientOriginalBytes') ?? file.size);
  const fallbackDate = formData.get('fallbackDate')?.toString() ?? null;
  const dateMode = formData.get('dateMode')?.toString() === 'calendar' ? 'calendar' : 'exif';
  const placeLabel = formData.get('placeLabel')?.toString() ?? undefined;
  const story = formData.get('story')?.toString() ?? undefined;
  const tripIdRaw = formData.get('tripId')?.toString();
  const tripId = tripIdRaw && /^\d+$/.test(tripIdRaw) ? Number(tripIdRaw) : null;
  const autoSync = formData.get('autoSync')?.toString() !== 'false';

  const clientExifDate = formData.get('exifDate')?.toString() ?? null;
  const clientExifCapturedAt = formData.get('exifCapturedAt')?.toString() ?? null;
  const clientExifLat = parseFiniteCoord(formData.get('exifLat')?.toString(), -90, 90);
  const clientExifLng = parseFiniteCoord(formData.get('exifLng')?.toString(), -180, 180);
  const clientCamera = formData.get('exifCamera')?.toString().trim() || null;
  const clientMake = formData.get('exifMake')?.toString().trim() || null;
  const clientModel = formData.get('exifModel')?.toString().trim() || null;

  const serverExif = await extractPhotoExif(inputBuffer, null);
  const filenameDate = extractDateFromFilename(filename);

  const chosenDateInput =
    dateMode === 'calendar' && fallbackDate && /^\d{4}-\d{2}-\d{2}/.test(fallbackDate)
      ? fallbackDate
      : (serverExif.calendarDate ?? clientExifDate ?? filenameDate ?? fallbackDate);

  const resolvedDates = parseFallbackDate(chosenDateInput);
  const resolvedCapturedAt =
    dateMode === 'exif' && (serverExif.capturedAt || clientExifCapturedAt)
      ? (serverExif.capturedAt ?? clientExifCapturedAt ?? resolvedDates.capturedAt)
      : resolvedDates.capturedAt;

  const resolvedLat = serverExif.latitude ?? clientExifLat;
  const resolvedLng = serverExif.longitude ?? clientExifLng;
  const resolvedCamera = serverExif.cameraModel ?? clientCamera;
  const resolvedMake = serverExif.make ?? clientMake;
  const resolvedModel = serverExif.model ?? clientModel;

  const compressed = await compressTripPhoto(inputBuffer, {
    capturedAt: resolvedCapturedAt,
    cameraModel: resolvedCamera,
    make: resolvedMake,
    model: resolvedModel,
    latitude: resolvedLat,
    longitude: resolvedLng,
    description: placeLabel?.trim() || story?.trim() || null,
  });

  const stored = await storeCompressedMediaVariants({
    filename,
    avifBuffer: compressed.avifBuffer,
    webpBuffer: compressed.webpBuffer,
    avifThumbBuffer: compressed.avifThumbBuffer,
    webpThumbBuffer: compressed.webpThumbBuffer,
  });

  const effectiveOriginalBytes =
    Number.isFinite(rawClientBytes) && rawClientBytes > compressed.originalBytes
      ? rawClientBytes
      : compressed.originalBytes;

  const asset = await createMediaAssetRecord({
    tripId,
    momentId: null,
    originalFilename: filename,
    avifUrl: stored.avifUrl,
    webpUrl: stored.webpUrl,
    avifThumbUrl: stored.avifThumbUrl,
    webpThumbUrl: stored.webpThumbUrl,
    blurDataUrl: compressed.blurDataUrl,
    width: compressed.width,
    height: compressed.height,
    originalBytes: effectiveOriginalBytes,
    compressedBytes: compressed.compressedBytes,
    capturedAt: resolvedCapturedAt,
    calendarDate: resolvedDates.calendarDate,
    exifLat: resolvedLat,
    exifLng: resolvedLng,
    cameraModel: resolvedCamera,
    syncStatus: 'pending',
  });

  const syncSummary = autoSync
    ? await syncPendingMediaToCalendar({
        assetIds: [asset.id],
        overridePlaceLabel: placeLabel,
        overrideStory: story,
        overrideTripId: tripId,
        overrideDate: resolvedDates.calendarDate,
      })
    : null;

  return jsonOk(
    {
      asset,
      photoBytes: compressed.compressedBytes,
      provider: stored.provider,
      syncSummary,
    },
    false,
    201,
  );
}
