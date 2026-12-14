import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readLocalStore, resetMemoryLocalStore, writeLocalStore } from '../local-store';
import {
  clearAllLibraryData,
  createMediaAssetRecord,
  createTripRecord,
  deleteMediaAssetById,
  deleteTripById,
  getAdminOverview,
  getCalendarMonth,
  getTripBySlug,
  getVisitedMapUrl,
  listLibraryFolders,
  listPlaces,
  listPublishedTrips,
  setVisitedMapUrl,
  syncPendingMediaToCalendar,
  updateTripRecord,
} from '../repository';

describe('journey repository (local store mode)', () => {
  beforeEach(() => {
    delete process.env.DATABASE_URL;
    resetMemoryLocalStore();
  });

  it('starts empty with no example seed data', async () => {
    expect(await listPublishedTrips()).toEqual([]);
    expect(await listLibraryFolders()).toEqual([]);
    expect(await listPlaces()).toEqual([]);
    expect(await getTripBySlug('non-existent-slug')).toBeNull();
    expect(await getVisitedMapUrl()).toBeNull();
  });

  it('stores and clears the global Places Visited Google My Maps URL independently of trips', async () => {
    const mapUrl = 'https://www.google.com/maps/d/embed?mid=1AbCdEfGhIjKlMnOpQrStUvWxYz_012345';
    expect(await setVisitedMapUrl(mapUrl)).toBe(mapUrl);
    expect(await getVisitedMapUrl()).toBe(mapUrl);

    const overview = await getAdminOverview();
    expect(overview.visitedMapUrl).toBe(mapUrl);
    expect(overview.trips).toEqual([]);

    expect(await setVisitedMapUrl(null)).toBeNull();
    expect(await getVisitedMapUrl()).toBeNull();
  });

  it('creates trips, syncs photos by calendar, computes admin quotas, and deletes records', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          name: 'Pangong Lake Camp',
          address: { city: 'Leh', country: 'India' },
        }),
        { status: 200 },
      ),
    );

    const createdTrip = await createTripRecord({
      slug: 'ladakh-test',
      title: 'Ladakh Test',
      summary: 'High pass test',
      destination: 'Leh, Ladakh',
      region: 'Himalayas',
      startDate: '2026-09-09',
      endDate: '2026-09-12',
      coverAvifUrl: '',
      coverWebpUrl: '',
      coverBlurDataUrl: '',
    });
    expect(createdTrip.slug).toBe('ladakh-test');

    const updatedTrip = await updateTripRecord(createdTrip.id, {
      title: 'Ladakh Expedition',
      summary: 'Updated notes',
    });
    expect(updatedTrip?.title).toBe('Ladakh Expedition');
    expect(updatedTrip?.summary).toBe('Updated notes');
    expect(await updateTripRecord(9999, { title: 'Missing' })).toBeNull();

    const asset = await createMediaAssetRecord({
      tripId: createdTrip.id,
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

    const detail = await getTripBySlug('ladakh-test');
    expect(detail?.moments.length).toBe(1);
    expect(detail?.coverAvifUrl).toBe('/uploads/pangong.avif');

    const folders = await listLibraryFolders();
    expect(folders.length).toBe(1);

    const overview = await getAdminOverview();
    expect(overview.photoStats.totalPhotos).toBe(1);
    expect(overview.photoStats.totalPhotoBytes).toBe(90_000);
    expect(overview.storageQuota.db.usedBytes).toBeGreaterThan(0);

    // Delete single photo
    expect(await deleteMediaAssetById(asset.id)).toBe(true);
    expect(await deleteMediaAssetById(9999)).toBe(false);
    const afterPhotoDelete = await getAdminOverview();
    expect(afterPhotoDelete.photoStats.totalPhotos).toBe(0);

    // Delete trip folder
    expect(await deleteTripById(createdTrip.id)).toBe(true);
    expect(await deleteTripById(9999)).toBe(false);
    expect((await listPublishedTrips()).length).toBe(0);

    // Clear all library data
    const extra = await createTripRecord({
      slug: 'goa-clear',
      title: 'Goa',
      summary: 'Coast',
      destination: 'Goa',
      region: 'Coast',
      startDate: '2026-12-01',
      endDate: '2026-12-02',
      coverAvifUrl: '',
      coverWebpUrl: '',
      coverBlurDataUrl: '',
    });
    expect(extra.id).toBeGreaterThan(0);
    const cleared = await clearAllLibraryData();
    expect(cleared.deletedTrips).toBe(1);
    expect((await listPublishedTrips()).length).toBe(0);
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
      expect(store.trips).toEqual([]);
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
