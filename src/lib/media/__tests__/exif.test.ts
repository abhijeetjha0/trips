import { afterEach, describe, expect, it, vi } from 'vitest';
import { extractPhotoExif, formatCalendarDate, parseFallbackDate } from '../exif';

const { parseMock } = vi.hoisted(() => ({
  parseMock: vi.fn(),
}));

vi.mock('exifr', async (importOriginal) => {
  const actual = await importOriginal<typeof import('exifr')>();
  return {
    ...actual,
    default: {
      ...actual.default,
      parse: (...args: Parameters<typeof actual.default.parse>) => {
        if (parseMock.getMockImplementation()) {
          return parseMock(...args);
        }
        return actual.default.parse(...args);
      },
    },
  };
});

describe('exif helpers', () => {
  afterEach(() => {
    parseMock.mockReset();
  });

  it('formats UTC dates cleanly as YYYY-MM-DD', () => {
    expect(formatCalendarDate(new Date('2026-10-12T06:45:00.000Z'))).toBe('2026-10-12');
  });

  it('parses fallback dates or defaults to today', () => {
    const explicit = parseFallbackDate('2026-08-15T10:00:00Z');
    expect(explicit.calendarDate).toBe('2026-08-15');
    expect(explicit.capturedAt).toBe('2026-08-15T12:00:00.000Z');

    const defaulted = parseFallbackDate(null);
    expect(defaulted.calendarDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('extracts EXIF DateTimeOriginal, GPS coordinates, and camera model', async () => {
    parseMock.mockResolvedValueOnce({
      DateTimeOriginal: new Date('2026-11-21T08:30:00.000Z'),
      Make: 'Fujifilm',
      Model: 'X-T5',
      latitude: 26.9855123,
      longitude: 75.8513456,
    });

    const parsed = await extractPhotoExif(Buffer.from('jpeg'));
    expect(parsed.calendarDate).toBe('2026-11-21');
    expect(parsed.cameraModel).toBe('Fujifilm X-T5');
    expect(parsed.latitude).toBe(26.985512);
    expect(parsed.longitude).toBe(75.851346);
  });

  it('extracts string EXIF timestamps', async () => {
    parseMock.mockResolvedValueOnce({
      CreateDate: '2026:08:15 10:30:00',
    });

    const parsedStr = await extractPhotoExif(Buffer.from('jpeg'));
    expect(parsedStr.calendarDate).toBe('2026-08-15');
  });

  it('falls back gracefully on corrupt buffers or parse errors', async () => {
    parseMock.mockRejectedValueOnce(new Error('invalid exif'));
    const fallback = await extractPhotoExif(Buffer.from('bad'), '2026-05-02');
    expect(fallback.calendarDate).toBe('2026-05-02');

    const emptyBuf = Buffer.from('not-an-image');
    const noFallback = await extractPhotoExif(emptyBuf);
    expect(noFallback.calendarDate).toBeNull();
  });
});
