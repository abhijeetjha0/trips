import { afterEach, describe, expect, it, vi } from 'vitest';
import { resetPostgresBootstrapForTests } from '../bootstrap';
import { getDb, hasDatabaseConfigured } from '../index';
import {
  createMediaAssetRecord,
  createTripRecord,
  getCalendarMonth,
  getStudioOverview,
  listPublishedTrips,
  syncPendingMediaToCalendar,
} from '../repository';

const { neonMock, selectRowsMock, insertReturnMock, updateWhereMock } = vi.hoisted(() => ({
  neonMock: vi.fn((conn?: string) => {
    void conn;
    return () => Promise.resolve([]);
  }),
  selectRowsMock: vi.fn(),
  insertReturnMock: vi.fn(),
  updateWhereMock: vi.fn(),
}));

vi.mock('@neondatabase/serverless', () => ({
  neon: (conn: string) => neonMock(conn),
}));

vi.mock('drizzle-orm/neon-http', () => ({
  drizzle: () => ({
    select: () => ({
      from: () => {
        const result = selectRowsMock();
        const chain = {
          orderBy: () => ({
            limit: () => Promise.resolve(result),
            then: (resolve: (v: unknown) => void) => Promise.resolve(result).then(resolve),
          }),
          where: () => ({
            limit: () => Promise.resolve(result),
            then: (resolve: (v: unknown) => void) => Promise.resolve(result).then(resolve),
          }),
          limit: () => Promise.resolve(result),
          then: (resolve: (v: unknown) => void) => Promise.resolve(result).then(resolve),
        };
        return chain;
      },
    }),
    insert: () => ({
      values: () => ({
        onConflictDoNothing: () => ({
          returning: () => Promise.resolve(insertReturnMock()),
        }),
        returning: () => Promise.resolve(insertReturnMock()),
      }),
    }),
    update: () => ({
      set: () => ({
        where: () => Promise.resolve(updateWhereMock()),
      }),
    }),
  }),
}));

describe('Postgres repository mode (mocked Neon Drizzle)', () => {
  afterEach(() => {
    delete process.env.DATABASE_URL;
    resetPostgresBootstrapForTests();
    vi.clearAllMocks();
  });

  it('throws when getDb() is called without DATABASE_URL and connects when configured', () => {
    delete process.env.DATABASE_URL;
    expect(hasDatabaseConfigured()).toBe(false);
    expect(() => getDb()).toThrow('DATABASE_URL is not configured');

    process.env.DATABASE_URL = 'postgres://user:pass@ep-cool-host.neon.tech/trips';
    expect(hasDatabaseConfigured()).toBe(true);
    expect(getDb()).toBeDefined();
  });

  it('reads trips, calendar, creates records, and runs calendar sync against Postgres', async () => {
    process.env.DATABASE_URL = 'postgres://user:pass@ep-cool-host.neon.tech/trips';

    const tripRow = {
      id: 1,
      slug: 'spiti',
      title: 'Spiti',
      summary: 'Valley',
      destination: 'Kaza',
      region: 'Himalayas',
      startDate: '2026-10-10',
      endDate: '2026-10-16',
      coverAvifUrl: '/seed/spiti.avif',
      coverWebpUrl: '/seed/spiti.webp',
      coverBlurDataUrl: 'data:image/webp;base64,AA==',
      coverWidth: 1200,
      coverHeight: 800,
      accentColor: '#0f766e',
      isPublished: true,
    };
    const placeRow = {
      id: 1,
      name: 'Key',
      city: 'Kaza',
      country: 'India',
      latitude: 32.2977,
      longitude: 78.0124,
      coordKey: '32.298,78.012',
      visitCount: 1,
    };
    const momentRow = {
      id: 1,
      tripId: 1,
      placeId: 1,
      title: 'Dawn',
      story: 'Morning',
      calendarDate: '2026-10-12',
      capturedAt: new Date('2026-10-12T06:00:00Z'),
      placeLabel: 'Key, Kaza',
      highlight: true,
      sortOrder: 1,
    };
    const mediaRow = {
      id: 1,
      tripId: 1,
      momentId: null,
      originalFilename: 'key.jpg',
      avifUrl: '/seed/spiti.avif',
      webpUrl: '/seed/spiti.webp',
      avifThumbUrl: '/seed/spiti-thumb.avif',
      webpThumbUrl: '/seed/spiti-thumb.webp',
      blurDataUrl: 'data:image/webp;base64,AA==',
      width: 1200,
      height: 800,
      originalBytes: 2_000_000,
      compressedBytes: 50_000,
      capturedAt: new Date('2026-10-12T06:00:00Z'),
      calendarDate: '2026-10-12',
      exifLat: 32.2977,
      exifLng: 78.0124,
      cameraModel: 'X-T5',
      syncStatus: 'pending',
      createdAt: new Date('2026-10-12T06:00:00Z'),
    };
    const runRow = {
      id: 1,
      syncedPhotosCount: 1,
      createdMomentsCount: 0,
      createdPlacesCount: 0,
      status: 'success',
      notes: 'Synced',
      ranAt: new Date('2026-10-12T07:00:00Z'),
    };

    let callCount = 0;
    selectRowsMock.mockImplementation(() => {
      callCount += 1;
      if (callCount === 1) return [tripRow]; // bootstrap check
      const mod = (callCount - 1) % 5;
      if (mod === 1) return [tripRow];
      if (mod === 2) return [placeRow];
      if (mod === 3) return [momentRow];
      if (mod === 4) return [mediaRow];
      return [runRow];
    });

    const trips = await listPublishedTrips();
    expect(trips[0].slug).toBe('spiti');
    const cal = await getCalendarMonth(2026, 10);
    expect(cal.totalMoments).toBe(1);
    const overview = await getStudioOverview();
    expect(overview.compressionStats.totalAssets).toBe(1);

    insertReturnMock.mockReturnValueOnce([mediaRow]);
    const insertedMedia = await createMediaAssetRecord({
      ...mediaRow,
      capturedAt: mediaRow.capturedAt.toISOString(),
      syncStatus: 'pending',
    });
    expect(insertedMedia.id).toBe(1);

    insertReturnMock.mockReturnValueOnce([tripRow]);
    const insertedTrip = await createTripRecord(tripRow);
    expect(insertedTrip.slug).toBe('spiti');

    // Sync pending media in Postgres branch
    selectRowsMock
      .mockReturnValueOnce([tripRow])
      .mockReturnValueOnce([placeRow])
      .mockReturnValueOnce([momentRow])
      .mockReturnValueOnce([mediaRow])
      .mockReturnValueOnce([runRow])
      .mockReturnValueOnce([placeRow])
      .mockReturnValueOnce([tripRow])
      .mockReturnValueOnce([]);
    insertReturnMock.mockReturnValueOnce([momentRow]).mockReturnValueOnce([runRow]);
    updateWhereMock.mockResolvedValue(undefined);

    const syncRes = await syncPendingMediaToCalendar({ assetIds: [1] });
    expect(syncRes.syncedPhotosCount).toBe(1);
  });
});
