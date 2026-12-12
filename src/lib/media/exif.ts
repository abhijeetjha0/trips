import exifr from 'exifr';

export interface ParsedPhotoMetadata {
  capturedAt: string | null;
  calendarDate: string | null;
  latitude: number | null;
  longitude: number | null;
  cameraModel: string | null;
  make: string | null;
  model: string | null;
}

export function formatCalendarDate(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function extractDateFromFilename(filename: string): string | null {
  const isoMatch = /(?:^|[^0-9])((?:19|20)\d{2})[-_.]?(0[1-9]|1[0-2])[-_.]?(0[1-9]|[12]\d|3[01])(?:[^0-9]|$)/.exec(
    filename,
  );
  if (!isoMatch) return null;
  const candidate = `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  const parsed = new Date(`${candidate}T12:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || formatCalendarDate(parsed) !== candidate) {
    return null;
  }
  return candidate;
}

export function parseFallbackDate(fallbackDate?: string | null): {
  capturedAt: string;
  calendarDate: string;
} {
  if (fallbackDate && /^\d{4}-\d{2}-\d{2}/.test(fallbackDate)) {
    const cleanDate = fallbackDate.slice(0, 10);
    return {
      capturedAt: `${cleanDate}T12:00:00.000Z`,
      calendarDate: cleanDate,
    };
  }
  const now = new Date();
  return {
    capturedAt: now.toISOString(),
    calendarDate: formatCalendarDate(now),
  };
}

export async function extractPhotoExif(
  buffer: Buffer,
  fallbackDate?: string | null,
): Promise<ParsedPhotoMetadata> {
  try {
    const parsed = await exifr.parse(buffer, {
      gps: true,
      pick: [
        'DateTimeOriginal',
        'CreateDate',
        'ModifyDate',
        'Make',
        'Model',
        'latitude',
        'longitude',
      ],
    });

    const rawDate =
      parsed?.DateTimeOriginal ?? parsed?.CreateDate ?? parsed?.ModifyDate ?? null;

    let capturedAt: string | null = null;
    let calendarDate: string | null = null;

    if (rawDate instanceof Date && !Number.isNaN(rawDate.getTime())) {
      capturedAt = rawDate.toISOString();
      calendarDate = formatCalendarDate(rawDate);
    } else if (typeof rawDate === 'string') {
      const normalized = new Date(rawDate.replace(/^(\d{4}):(\d{2}):(\d{2})/, '$1-$2-$3'));
      if (!Number.isNaN(normalized.getTime())) {
        capturedAt = normalized.toISOString();
        calendarDate = formatCalendarDate(normalized);
      }
    }

    if (!calendarDate && fallbackDate) {
      const fb = parseFallbackDate(fallbackDate);
      capturedAt = fb.capturedAt;
      calendarDate = fb.calendarDate;
    }

    const lat =
      typeof parsed?.latitude === 'number' && Number.isFinite(parsed.latitude)
        ? Number(parsed.latitude.toFixed(6))
        : null;
    const lng =
      typeof parsed?.longitude === 'number' && Number.isFinite(parsed.longitude)
        ? Number(parsed.longitude.toFixed(6))
        : null;

    const make = typeof parsed?.Make === 'string' ? parsed.Make.trim() : null;
    const model = typeof parsed?.Model === 'string' ? parsed.Model.trim() : null;
    const cameraModel = [make, model].filter(Boolean).join(' ').trim() || null;

    return {
      capturedAt,
      calendarDate,
      latitude: lat,
      longitude: lng,
      cameraModel,
      make: make || null,
      model: model || null,
    };
  } catch {
    if (fallbackDate) {
      const fb = parseFallbackDate(fallbackDate);
      return {
        capturedAt: fb.capturedAt,
        calendarDate: fb.calendarDate,
        latitude: null,
        longitude: null,
        cameraModel: null,
        make: null,
        model: null,
      };
    }
    return {
      capturedAt: null,
      calendarDate: null,
      latitude: null,
      longitude: null,
      cameraModel: null,
      make: null,
      model: null,
    };
  }
}
