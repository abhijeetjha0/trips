import { createMediaAssetRecord, syncPendingMediaToCalendar } from '@/db/repository';
import { jsonError, jsonOk } from '@/lib/api/responses';
import { isStudioAuthenticated } from '@/lib/auth/studio';
import { compressTripPhoto } from '@/lib/media/compress';
import { extractPhotoExif, parseFallbackDate } from '@/lib/media/exif';
import { storeCompressedMediaVariants } from '@/lib/media/storage';

const MAX_UPLOAD_BYTES = 4_200_000; // Safe margin beneath Vercel Hobby 4.5MB serverless payload limit

export async function POST(request: Request) {
  if (!(await isStudioAuthenticated())) {
    return jsonError('Studio authentication required.', 401);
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
  if (file.type && !file.type.startsWith('image/')) {
    return jsonError('Only image files are supported.', 400);
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return jsonError('Image exceeds 4.2 MB upload limit. Please allow client pre-compression.', 413);
  }

  const rawClientBytes = Number(formData.get('clientOriginalBytes') ?? file.size);
  const fallbackDate = formData.get('fallbackDate')?.toString() ?? null;
  const placeLabel = formData.get('placeLabel')?.toString() ?? undefined;
  const story = formData.get('story')?.toString() ?? undefined;
  const tripIdRaw = formData.get('tripId')?.toString();
  const tripId = tripIdRaw && /^\d+$/.test(tripIdRaw) ? Number(tripIdRaw) : null;
  const autoSync = formData.get('autoSync')?.toString() !== 'false';

  const inputBuffer = Buffer.from(await file.arrayBuffer());
  const exif = await extractPhotoExif(inputBuffer, fallbackDate);
  const resolvedDates = exif.calendarDate
    ? { capturedAt: exif.capturedAt, calendarDate: exif.calendarDate }
    : parseFallbackDate(fallbackDate);

  const compressed = await compressTripPhoto(inputBuffer);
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
    capturedAt: resolvedDates.capturedAt,
    calendarDate: resolvedDates.calendarDate,
    exifLat: exif.latitude,
    exifLng: exif.longitude,
    cameraModel: exif.cameraModel,
    syncStatus: 'pending',
  });

  const syncSummary = autoSync
    ? await syncPendingMediaToCalendar({
        assetIds: [asset.id],
        overridePlaceLabel: placeLabel,
        overrideStory: story,
        overrideTripId: tripId,
      })
    : null;

  return jsonOk(
    {
      asset,
      compression: {
        originalBytes: effectiveOriginalBytes,
        compressedBytes: compressed.compressedBytes,
        savingsPercent:
          effectiveOriginalBytes > 0
            ? Math.max(
                0,
                Math.round(
                  ((effectiveOriginalBytes - compressed.compressedBytes) / effectiveOriginalBytes) *
                    100,
                ),
              )
            : 0,
        provider: stored.provider,
      },
      exif,
      syncSummary,
    },
    false,
    201,
  );
}
