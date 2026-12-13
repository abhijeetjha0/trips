import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetMemoryLocalStore } from '@/db/local-store';
import { resetRateLimiterForTests } from '@/lib/auth/security';
import {
  DELETE as deleteAdminAuth,
  GET as getAdminAuth,
  POST as postAdminAuth,
} from '../admin/auth/route';
import { GET as getAdminSessionRoute } from '../admin/session/route';
import { GET as getGoogleAuth } from '../admin/auth/google/route';
import { GET as getGoogleCallback } from '../admin/auth/google/callback/route';
import { DELETE as deleteLibrary } from '../admin/library/route';
import { DELETE as deleteMedia } from '../admin/media/[id]/route';
import { DELETE as deleteTrip, PATCH as patchTrip } from '../admin/trips/[id]/route';
import { GET as getCalendar } from '../calendar/events/route';
import { POST as postCalendarSync } from '../calendar/sync/route';
import { GET as getHealth } from '../health/route';
import { POST as postMediaUpload } from '../media/upload/route';
import { GET as getTrips, POST as postTrip } from '../trips/route';
import { GET as getTripDetail } from '../trips/[slug]/route';

let mockAuthed = false;

vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) =>
      name.includes('admin_session') && mockAuthed ? { value: 'mocked' } : undefined,
  }),
}));

vi.mock('@/lib/auth/admin', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/auth/admin')>();
  return {
    ...actual,
    isAdminAuthenticated: async () => mockAuthed,
    getAdminSession: async () =>
      mockAuthed
        ? {
            sub: 'sub-1',
            email: 'abhijeetjha0@gmail.com',
            name: 'Abhijit',
            iat: 1000,
            exp: 9999999999,
            jti: 'jti-1',
          }
        : null,
  };
});

describe('API route handlers', () => {
  beforeEach(() => {
    delete process.env.DATABASE_URL;
    delete process.env.BLOB_READ_WRITE_TOKEN;
    delete process.env.ADMIN_ACCESS_KEY;
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
    mockAuthed = false;
    resetMemoryLocalStore();
    resetRateLimiterForTests();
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

  it('protects POST /api/trips, rejects cross-site mutations, and serves trip detail by slug', async () => {
    const listRes = await getTrips();
    expect(listRes.status).toBe(200);

    const crossOrigin = await postTrip(
      new Request('http://localhost/api/trips', {
        method: 'POST',
        headers: { 'sec-fetch-site': 'cross-site' },
        body: JSON.stringify({ title: 'Test' }),
      }),
    );
    expect(crossOrigin.status).toBe(403);

    const unauthPost = await postTrip(
      new Request('http://localhost/api/trips', {
        method: 'POST',
        body: JSON.stringify({ title: 'Test' }),
      }),
    );
    expect(unauthPost.status).toBe(401);

    mockAuthed = true;
    const badPost = await postTrip(
      new Request('http://localhost/api/trips', {
        method: 'POST',
        body: JSON.stringify({ title: '   ' }),
      }),
    );
    expect(badPost.status).toBe(400);

    const badMapPost = await postTrip(
      new Request('http://localhost/api/trips', {
        method: 'POST',
        body: JSON.stringify({
          title: 'Sikkim Ridge',
          myMapUrl: 'https://evil.example/map',
        }),
      }),
    );
    expect(badMapPost.status).toBe(400);

    const created = await postTrip(
      new Request('http://localhost/api/trips', {
        method: 'POST',
        body: JSON.stringify({
          title: 'Sikkim Ridge',
          summary: 'Mountain passes',
          myMapUrl: 'https://www.google.com/maps/d/viewer?mid=1AbCdEfGhIjKlMnOpQrStUvWxYz_012345',
        }),
      }),
    );
    expect(created.status).toBe(201);
    const createdBody = (await created.json()) as {
      trip: { id: number; slug: string; myMapUrl: string | null };
    };
    expect(createdBody.trip.myMapUrl).toBe(
      'https://www.google.com/maps/d/embed?mid=1AbCdEfGhIjKlMnOpQrStUvWxYz_012345',
    );

    const detail = await getTripDetail(
      new Request(`http://localhost/api/trips/${createdBody.trip.slug}`),
      { params: Promise.resolve({ slug: createdBody.trip.slug }) },
    );
    expect(detail.status).toBe(200);

    // PATCH /api/admin/trips/[id] auth, validation, update, and removal
    mockAuthed = false;
    const unauthPatch = await patchTrip(
      new Request(`http://localhost/api/admin/trips/${createdBody.trip.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ myMapUrl: null }),
      }),
      { params: Promise.resolve({ id: String(createdBody.trip.id) }) },
    );
    expect(unauthPatch.status).toBe(401);

    mockAuthed = true;
    const outOfRangePatch = await patchTrip(
      new Request('http://localhost/api/admin/trips/999999999999', {
        method: 'PATCH',
        body: JSON.stringify({ myMapUrl: null }),
      }),
      { params: Promise.resolve({ id: '999999999999' }) },
    );
    expect(outOfRangePatch.status).toBe(400);

    const badPatchUrl = await patchTrip(
      new Request(`http://localhost/api/admin/trips/${createdBody.trip.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ myMapUrl: 'javascript:alert(1)' }),
      }),
      { params: Promise.resolve({ id: String(createdBody.trip.id) }) },
    );
    expect(badPatchUrl.status).toBe(400);

    const okPatchMap = await patchTrip(
      new Request(`http://localhost/api/admin/trips/${createdBody.trip.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          myMapUrl:
            '<iframe src="https://www.google.com/maps/d/embed?mid=1ZzYyXxWwVvUuTtSsRrQqPpOoNn_987654&ehbc=2E312F"></iframe>',
        }),
      }),
      { params: Promise.resolve({ id: String(createdBody.trip.id) }) },
    );
    expect(okPatchMap.status).toBe(200);
    const patchedBody = (await okPatchMap.json()) as { trip: { myMapUrl: string | null } };
    expect(patchedBody.trip.myMapUrl).toBe(
      'https://www.google.com/maps/d/embed?mid=1ZzYyXxWwVvUuTtSsRrQqPpOoNn_987654&ehbc=2E312F',
    );

    const removePatchMap = await patchTrip(
      new Request(`http://localhost/api/admin/trips/${createdBody.trip.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ myMapUrl: null }),
      }),
      { params: Promise.resolve({ id: String(createdBody.trip.id) }) },
    );
    expect(removePatchMap.status).toBe(200);
    expect(
      ((await removePatchMap.json()) as { trip: { myMapUrl: string | null } }).trip.myMapUrl,
    ).toBeNull();

    const missing = await getTripDetail(new Request('http://localhost/api/trips/missing'), {
      params: Promise.resolve({ slug: 'missing' }),
    });
    expect(missing.status).toBe(404);
  });

  it('handles admin auth GET, POST access key, Google OAuth redirects, DELETE logout, and sync', async () => {
    const unauthGet = await getAdminAuth();
    expect(((await unauthGet.json()) as { authenticated: boolean }).authenticated).toBe(false);

    // Disabled access key returns 403
    const disabledPost = await postAdminAuth(
      new Request('http://localhost/api/admin/auth', {
        method: 'POST',
        body: JSON.stringify({ accessKey: 'anything' }),
      }),
    );
    expect(disabledPost.status).toBe(403);

    // Enabled access key validates timing-safely
    process.env.ADMIN_ACCESS_KEY = 'super-secure-local-admin-key-2026';
    const bad = await postAdminAuth(
      new Request('http://localhost/api/admin/auth', {
        method: 'POST',
        body: JSON.stringify({ accessKey: 'wrong-key' }),
      }),
    );
    expect(bad.status).toBe(401);

    const good = await postAdminAuth(
      new Request('http://localhost/api/admin/auth', {
        method: 'POST',
        body: JSON.stringify({ accessKey: 'super-secure-local-admin-key-2026' }),
      }),
    );
    expect(good.status).toBe(200);

    // Google OAuth unconfigured redirect
    const oauthInitUnconfigured = await getGoogleAuth(
      new Request('http://localhost/api/admin/auth/google'),
    );
    expect(oauthInitUnconfigured.status).toBe(302);
    expect(oauthInitUnconfigured.headers.get('location')).toContain('error=oauth_not_configured');

    // Google OAuth configured redirect + invalid callback state rejection
    process.env.GOOGLE_CLIENT_ID = 'gid-1';
    process.env.GOOGLE_CLIENT_SECRET = 'gsec-1';
    const oauthInit = await getGoogleAuth(new Request('http://localhost/api/admin/auth/google'));
    expect(oauthInit.status).toBe(302);
    expect(oauthInit.headers.get('location')).toContain('accounts.google.com');

    const badCb = await getGoogleCallback(
      new Request('http://localhost/api/admin/auth/google/callback?code=abc&state=bad'),
    );
    expect(badCb.status).toBe(302);
    expect(badCb.headers.get('location')).toContain('error=oauth_state_invalid');

    const unauthSync = await postCalendarSync(
      new Request('http://localhost/api/calendar/sync', { method: 'POST', body: '{}' }),
    );
    expect(unauthSync.status).toBe(401);

    const unauthSession = await getAdminSessionRoute();
    expect(((await unauthSession.json()) as { authenticated: boolean }).authenticated).toBe(false);

    mockAuthed = true;
    const authedSession = await getAdminSessionRoute();
    expect(((await authedSession.json()) as { authenticated: boolean }).authenticated).toBe(true);

    const authedGet = await getAdminAuth();
    expect(((await authedGet.json()) as { authenticated: boolean }).authenticated).toBe(true);

    const okSync = await postCalendarSync(
      new Request('http://localhost/api/calendar/sync', { method: 'POST', body: '{}' }),
    );
    expect(okSync.status).toBe(200);

    const out = await deleteAdminAuth(
      new Request('http://localhost/api/admin/auth', { method: 'DELETE' }),
    );
    expect(out.status).toBe(200);
    expect(out.headers.get('Clear-Site-Data')).toContain('cookies');
  });

  it('validates, shrinks under 500KB, uploads, and deletes media & library records', async () => {
    const unauth = await postMediaUpload(
      new Request('http://localhost/api/media/upload', { method: 'POST' }),
    );
    expect(unauth.status).toBe(401);

    mockAuthed = true;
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

    const svgPayload = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
    const svgReject = await postMediaUpload({
      headers: new Headers(),
      url: 'http://localhost/api/media/upload',
      formData: async () =>
        makeForm({
          file: {
            name: 'xss.svg',
            type: 'image/svg+xml',
            size: svgPayload.byteLength,
            arrayBuffer: async () => svgPayload.buffer,
          },
        }),
    } as unknown as Request);
    expect(svgReject.status).toBe(400);

    const tooBig = await postMediaUpload({
      headers: new Headers(),
      url: 'http://localhost/api/media/upload',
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
      headers: new Headers(),
      url: 'http://localhost/api/media/upload',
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
          dateMode: 'calendar',
          placeLabel: 'Pin Valley',
          story: 'High altitude valley',
        }),
    } as unknown as Request);
    expect(uploaded.status).toBe(201);
    const body = (await uploaded.json()) as {
      asset: { id: number; tripId: number; avifUrl: string };
      photoBytes: number;
    };
    expect(body.photoBytes).toBeLessThanOrEqual(490_000);

    // Delete individual photo via admin endpoint
    const delPhoto = await deleteMedia(
      new Request(`http://localhost/api/admin/media/${body.asset.id}`, { method: 'DELETE' }),
      { params: Promise.resolve({ id: String(body.asset.id) }) },
    );
    expect(delPhoto.status).toBe(200);

    // Verify local file was cleaned up on delete
    const existsAfter = await fs
      .access(path.join(process.cwd(), 'public', body.asset.avifUrl))
      .then(() => true)
      .catch(() => false);
    expect(existsAfter).toBe(false);

    // Delete trip folder & clear library
    const delTrip = await deleteTrip(
      new Request(`http://localhost/api/admin/trips/${body.asset.tripId}`, { method: 'DELETE' }),
      { params: Promise.resolve({ id: String(body.asset.tripId) }) },
    );
    expect(delTrip.status).toBe(200);

    const badClear = await deleteLibrary(
      new Request('http://localhost/api/admin/library', {
        method: 'DELETE',
        body: JSON.stringify({ confirm: 'nope' }),
      }),
    );
    expect(badClear.status).toBe(400);

    const okClear = await deleteLibrary(
      new Request('http://localhost/api/admin/library', {
        method: 'DELETE',
        body: JSON.stringify({ confirm: 'DELETE_ALL' }),
      }),
    );
    expect(okClear.status).toBe(200);
  });
});
