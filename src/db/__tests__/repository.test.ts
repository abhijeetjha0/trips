import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readLocalStore, resetMemoryLocalStore, writeLocalStore } from '../local-store';
import {
  createMediaAssetRecord,
  createTripRecord,
  getCalendarMonth,
  getStudioOverview,
  getTripBySlug,
  listPlaces,
  listPublishedTrips,
  syncPendingMediaToCalendar,
} from '../repository';

describe('journey repository (local store mode)', () => {
  beforeEach(() => {
    delete process.env.DATABASE_URL;
    resetMemoryLocalStore();
  });

  it('lists seeded published trips and fetches detail by slug', async () => {
    const trips = await listPublishedTrips();
    expect(trips.length).toBeGreaterThanOrEqual(4);
    expect(trips[0].slug).toBe('south-goa-coastal-drift');

    const detail = await getTripBySlug('spiti-high-altitude-loop');
    expect(detail).not.toBeNull();
    expect(detail?.moments.length).toBe(2);
    expect(detail?.places.length).toBe(2);

    const missing = await getTripBySlug('non-existent-slug');
    expect(missing).toBeNull();
  });

  it('groups calendar moments and places by month', async () => {
    const dec = await getCalendarMonth(2026, 12);
    expect(dec.totalMoments).toBe(2);
    expect(dec.days['2026-12-05']?.places[0]).toContain('Palolem');
    expect(dec.availableMonths).toContain('2026-12');
  });

  it('syncs uploaded pending photos into calendar moments and places', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          name: 'Pangong Lake Camp',
          address: { city: 'Leh', country: 'India' },
        }),
        { status: 200 },
      ),
    );

    const asset = await createMediaAssetRecord({
      tripId: null,
      momentId: null,
      originalFilename: 'pangong.jpg',
      avifUrl: '/uploads/pangong.avif',
      webpUrl: '/uploads/pangong.webp',
      avifThumbUrl: '/uploads/pangong-thumb.avif',
      webpThumbUrl: '/uploads/pangong-thumb.webp',
      blurDataUrl: 'data:image/webp;base64,AA==',
      width: 1200,
      height: 800,
      originalBytes: 3_000_000,
      compressedBytes: 90_000,
      capturedAt: '2026-09-10T09:00:00.000Z',
      calendarDate: '2026-09-10',
      exifLat: 33.759,
      exifLng: 78.667,
      cameraModel: 'Sony A7C',
      syncStatus: 'pending',
    });

    const summary = await syncPendingMediaToCalendar({ assetIds: [asset.id] });
    expect(summary.syncedPhotosCount).toBe(1);
    expect(summary.createdMomentsCount).toBe(1);
    expect(summary.createdPlacesCount).toBe(1);

    const sep = await getCalendarMonth(2026, 9);
    expect(sep.days['2026-09-10']?.momentCount).toBe(1);
    expect(sep.days['2026-09-10']?.places[0]).toContain('Pangong Lake Camp');

    const overview = await getStudioOverview();
    expect(overview.compressionStats.savedPercent).toBeGreaterThan(90);

    const createdTrip = await createTripRecord({
      slug: 'ladakh-test',
      title: 'Ladakh Test',
      summary: 'High pass test',
      destination: 'Leh, Ladakh',
      region: 'Himalayas',
      startDate: '2026-09-09',
      endDate: '2026-09-12',
      coverAvifUrl: '/seed/spiti.avif',
      coverWebpUrl: '/seed/spiti.webp',
      coverBlurDataUrl: 'data:image/webp;base64,AA==',
    });
    expect(createdTrip.slug).toBe('ladakh-test');
    expect((await listPlaces()).length).toBeGreaterThan(0);

    // Also verify manual place label fallback when photo has no GPS EXIF
    const noGpsAsset = await createMediaAssetRecord({
      tripId: null,
      momentId: null,
      originalFilename: 'manual.jpg',
      avifUrl: '/uploads/manual.avif',
      webpUrl: '/uploads/manual.webp',
      avifThumbUrl: '/uploads/manual-thumb.avif',
      webpThumbUrl: '/uploads/manual-thumb.webp',
      blurDataUrl: 'data:image/webp;base64,AA==',
      width: 1000,
      height: 750,
      originalBytes: 1_500_000,
      compressedBytes: 55_000,
      capturedAt: '2026-06-15T12:00:00.000Z',
      calendarDate: '2026-06-15',
      exifLat: null,
      exifLng: null,
      cameraModel: null,
      syncStatus: 'pending',
    });

    const manualSync = await syncPendingMediaToCalendar({
      assetIds: [noGpsAsset.id],
      overridePlaceLabel: 'Coorg Mist',
      overrideStory: 'Coffee estate walk',
    });
    expect(manualSync.createdPlacesCount).toBe(1);
    expect(manualSync.createdMomentsCount).toBe(1);
  });

  it('persists local store JSON to disk when running outside Vitest flag', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'trips-store-'));
    const origVitest = process.env.VITEST;
    const origEnv = process.env.NODE_ENV;
    delete process.env.VITEST;
    (process.env as Record<string, string | undefined>).NODE_ENV = 'development';
    const cwdSpy = vi.spyOn(process, 'cwd').mockReturnValue(tmpDir);

    try {
      const store = await readLocalStore();
      expect(store.trips.length).toBeGreaterThanOrEqual(4);
      store.syncRuns.push({
        id: 99,
        syncedPhotosCount: 0,
        createdMomentsCount: 0,
        createdPlacesCount: 0,
        status: 'success',
        notes: 'disk check',
        ranAt: new Date().toISOString(),
      });
      await writeLocalStore(store);
      const reread = await readLocalStore();
      expect(reread.syncRuns.some((r) => r.id === 99)).toBe(true);
    } finally {
      cwdSpy.mockRestore();
      process.env.VITEST = origVitest;
      (process.env as Record<string, string | undefined>).NODE_ENV = origEnv;
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});
