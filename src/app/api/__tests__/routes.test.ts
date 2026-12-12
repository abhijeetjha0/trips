import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetMemoryLocalStore } from '@/db/local-store';
import { GET as getCalendar } from '../calendar/events/route';
import { POST as postCalendarSync } from '../calendar/sync/route';
import { GET as getHealth } from '../health/route';
import { POST as postMediaUpload } from '../media/upload/route';
import {
  DELETE as deleteStudioAuth,
  GET as getStudioAuth,
  POST as postStudioAuth,
} from '../studio/auth/route';
import { GET as getTrips, POST as postTrip } from '../trips/route';
import { GET as getTripDetail } from '../trips/[slug]/route';

let mockCookieAuthed = false;

vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === 'trips_studio_session' && mockCookieAuthed ? { value: 'mocked' } : undefined,
  }),
}));

vi.mock('@/lib/auth/studio', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/auth/studio')>();
  return {
    ...actual,
    isStudioAuthenticated: async () => mockCookieAuthed,
  };
});

describe('API route handlers', () => {
  beforeEach(() => {
    delete process.env.DATABASE_URL;
    delete process.env.BLOB_READ_WRITE_TOKEN;
    mockCookieAuthed = false;
    resetMemoryLocalStore();
  });

  it('returns health status', async () => {
    const res = await getHealth();
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; database: string };
    expect(body.ok).toBe(true);
    expect(body.database).toBe('local-store');
  });

  it('validates calendar query params and returns cached calendar buckets', async () => {
    const badYear = await getCalendar(
      new Request('http://localhost/api/calendar/events?year=1800&month=12'),
    );
    expect(badYear.status).toBe(400);

    const badMonth = await getCalendar(
      new Request('http://localhost/api/calendar/events?year=2026&month=15'),
    );
    expect(badMonth.status).toBe(400);

    const ok = await getCalendar(
      new Request('http://localhost/api/calendar/events?year=2026&month=12'),
    );
    expect(ok.status).toBe(200);
    expect(ok.headers.get('Cache-Control')).toContain('s-maxage=300');
  });

  it('protects POST /api/trips and serves trip detail by slug', async () => {
    const listRes = await getTrips();
    expect(listRes.status).toBe(200);

    const unauthPost = await postTrip(
      new Request('http://localhost/api/trips', {
        method: 'POST',
        body: JSON.stringify({ title: 'Test' }),
      }),
    );
    expect(unauthPost.status).toBe(401);

    mockCookieAuthed = true;
    const badPost = await postTrip(
      new Request('http://localhost/api/trips', {
        method: 'POST',
        body: JSON.stringify({ title: 'Incomplete' }),
      }),
    );
    expect(badPost.status).toBe(400);

    const created = await postTrip(
      new Request('http://localhost/api/trips', {
        method: 'POST',
        body: JSON.stringify({
          title: 'Sikkim Ridge',
          destination: 'Gangtok, Sikkim',
          startDate: '2026-07-01',
          endDate: '2026-07-05',
        }),
      }),
    );
    expect(created.status).toBe(201);

    const detail = await getTripDetail(
      new Request('http://localhost/api/trips/spiti-high-altitude-loop'),
      { params: Promise.resolve({ slug: 'spiti-high-altitude-loop' }) },
    );
    expect(detail.status).toBe(200);

    const missing = await getTripDetail(new Request('http://localhost/api/trips/missing'), {
      params: Promise.resolve({ slug: 'missing' }),
    });
    expect(missing.status).toBe(404);
  });

  it('handles studio auth GET, POST, DELETE and calendar sync', async () => {
    const unauthGet = await getStudioAuth();
    expect(((await unauthGet.json()) as { authenticated: boolean }).authenticated).toBe(false);

    const bad = await postStudioAuth(
      new Request('http://localhost/api/studio/auth', {
        method: 'POST',
        body: JSON.stringify({ passcode: 'wrong' }),
      }),
    );
    expect(bad.status).toBe(401);

    const good = await postStudioAuth(
      new Request('http://localhost/api/studio/auth', {
        method: 'POST',
        body: JSON.stringify({ passcode: 'abhijit-trips-dev' }),
      }),
    );
    expect(good.status).toBe(200);

    const unauthSync = await postCalendarSync(
      new Request('http://localhost/api/calendar/sync', { method: 'POST', body: '{}' }),
    );
    expect(unauthSync.status).toBe(401);

    mockCookieAuthed = true;
    const authedGet = await getStudioAuth();
    expect(((await authedGet.json()) as { authenticated: boolean }).authenticated).toBe(true);

    const okSync = await postCalendarSync(
      new Request('http://localhost/api/calendar/sync', { method: 'POST', body: '{}' }),
    );
    expect(okSync.status).toBe(200);

    const out = await deleteStudioAuth();
    expect(out.status).toBe(200);
  });

  it('validates and compresses multipart uploads on POST /api/media/upload', async () => {
    const unauth = await postMediaUpload(new Request('http://localhost/api/media/upload', { method: 'POST' }));
    expect(unauth.status).toBe(401);

    mockCookieAuthed = true;
    const nonMultipart = await postMediaUpload(
      new Request('http://localhost/api/media/upload', { method: 'POST', body: 'text' }),
    );
    expect(nonMultipart.status).toBe(400);

    const pngBuf = await sharp({
      create: { width: 400, height: 300, channels: 3, background: { r: 20, g: 90, b: 120 } },
    })
      .png({ compressionLevel: 0 })
      .toBuffer();

    const makeForm = (entries: Record<string, unknown>) =>
      ({
        get: (key: string) => entries[key] ?? null,
      }) as unknown as FormData;

    const badType = await postMediaUpload({
      formData: async () =>
        makeForm({
          file: {
            name: 'notes.txt',
            type: 'text/plain',
            size: 5,
            arrayBuffer: async () => new ArrayBuffer(5),
          },
        }),
    } as unknown as Request);
    expect(badType.status).toBe(400);

    const tooBig = await postMediaUpload({
      formData: async () =>
        makeForm({
          file: {
            name: 'huge.png',
            type: 'image/png',
            size: 4_300_000,
            arrayBuffer: async () => new ArrayBuffer(0),
          },
        }),
    } as unknown as Request);
    expect(tooBig.status).toBe(413);

    const uploaded = await postMediaUpload({
      formData: async () =>
        makeForm({
          file: {
            name: 'valley.png',
            type: 'image/png',
            size: pngBuf.byteLength,
            arrayBuffer: async () =>
              pngBuf.buffer.slice(pngBuf.byteOffset, pngBuf.byteOffset + pngBuf.byteLength),
          },
          fallbackDate: '2026-10-13',
          placeLabel: 'Pin Valley',
          story: 'High altitude valley',
        }),
    } as unknown as Request);
    expect(uploaded.status).toBe(201);
    const body = (await uploaded.json()) as {
      asset: { avifUrl: string; webpUrl: string; avifThumbUrl: string; webpThumbUrl: string };
      compression: { compressedBytes: number; originalBytes: number };
    };
    expect(body.compression.compressedBytes).toBeLessThan(body.compression.originalBytes);

    // Clean up local uploaded files
    const urls = [
      body.asset.avifUrl,
      body.asset.webpUrl,
      body.asset.avifThumbUrl,
      body.asset.webpThumbUrl,
    ];
    await Promise.all(
      urls.map((u) => fs.rm(path.join(process.cwd(), 'public', u), { force: true })),
    );
  });
});
