import { neon } from '@neondatabase/serverless';
import { asc, desc, eq, inArray } from 'drizzle-orm';
import { ensurePostgresSchema } from './bootstrap';
import { getDb, hasDatabaseConfigured } from './index';
import {
  createInitialLocalStore,
  readLocalStore,
  writeLocalStore,
  type LocalStoreData,
} from './local-store';
import { hasUpstashRedisConfigured, readRedisStore, writeRedisStore } from './redis-store';
import { calendarSyncRuns, mediaAssets, moments, places, trips } from './schema';
import { CACHE_TAGS, invalidateJourneyCaches, withJourneyCache } from '@/lib/cache';
import { makeCoordKey, reverseGeocodeCoordinates } from '@/lib/calendar/geocode';
import { deleteStoredMediaVariants, measureMediaStorageBytes } from '@/lib/media/storage';
import type {
  AdminOverviewData,
  CalendarDayBucket,
  CalendarMonthResponse,
  MediaAssetRecord,
  MomentRecord,
  PlaceRecord,
  StorageQuotaBucket,
  SyncRunSummary,
  TripDetail,
  TripRecord,
} from '@/types/trips';

const NEON_FREE_LIMIT_BYTES = 512 * 1024 * 1024; // 512 MB Neon free tier
const UPSTASH_FREE_LIMIT_BYTES = 256 * 1024 * 1024; // 256 MB Upstash free tier
const LOCAL_STORE_LIMIT_BYTES = 1024 * 1024 * 1024; // 1 GB local quota reference

function serializeDate(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : value;
}

function mapTripRow(t: typeof trips.$inferSelect): TripRecord {
  return {
    id: t.id,
    slug: t.slug,
    title: t.title,
    summary: t.summary,
    destination: t.destination,
    region: t.region,
    startDate: t.startDate,
    endDate: t.endDate,
    coverAvifUrl: t.coverAvifUrl,
    coverWebpUrl: t.coverWebpUrl,
    coverBlurDataUrl: t.coverBlurDataUrl,
    coverWidth: t.coverWidth,
    coverHeight: t.coverHeight,
    accentColor: t.accentColor,
    isPublished: t.isPublished,
    myMapUrl: t.myMapUrl ?? null,
  };
}

function mapMediaRow(row: typeof mediaAssets.$inferSelect): MediaAssetRecord {
  return {
    id: row.id,
    tripId: row.tripId,
    momentId: row.momentId,
    originalFilename: row.originalFilename,
    avifUrl: row.avifUrl,
    webpUrl: row.webpUrl,
    avifThumbUrl: row.avifThumbUrl,
    webpThumbUrl: row.webpThumbUrl,
    blurDataUrl: row.blurDataUrl,
    width: row.width,
    height: row.height,
    originalBytes: row.originalBytes,
    compressedBytes: row.compressedBytes,
    capturedAt: serializeDate(row.capturedAt),
    calendarDate: row.calendarDate,
    exifLat: row.exifLat,
    exifLng: row.exifLng,
    cameraModel: row.cameraModel,
    syncStatus: row.syncStatus === 'synced' ? 'synced' : 'pending',
    createdAt: serializeDate(row.createdAt) ?? new Date().toISOString(),
  };
}

function mapPlaceRow(row: typeof places.$inferSelect): PlaceRecord {
  return {
    id: row.id,
    name: row.name,
    city: row.city,
    country: row.country,
    latitude: row.latitude,
    longitude: row.longitude,
    coordKey: row.coordKey,
    visitCount: row.visitCount,
  };
}

function hydrateMoments(
  momentRows: Array<Omit<MomentRecord, 'media' | 'place'>>,
  mediaRows: MediaAssetRecord[],
  placeRows: PlaceRecord[],
): MomentRecord[] {
  const placeMap = new Map(placeRows.map((p) => [p.id, p]));
  const mediaByMoment = new Map<number, MediaAssetRecord[]>();
  for (const asset of mediaRows) {
    if (asset.momentId != null) {
      const list = mediaByMoment.get(asset.momentId) ?? [];
      list.push(asset);
      mediaByMoment.set(asset.momentId, list);
    }
  }

  return momentRows.map((m) => ({
    ...m,
    media: mediaByMoment.get(m.id) ?? [],
    place: m.placeId != null ? (placeMap.get(m.placeId) ?? null) : null,
  }));
}

async function readKvStore(): Promise<LocalStoreData> {
  return hasUpstashRedisConfigured() ? readRedisStore() : readLocalStore();
}

async function writeKvStore(data: LocalStoreData): Promise<void> {
  if (hasUpstashRedisConfigured()) {
    await writeRedisStore(data);
  } else {
    await writeLocalStore(data);
  }
}

async function fetchAllEntities(): Promise<{
  trips: TripRecord[];
  places: PlaceRecord[];
  moments: Array<Omit<MomentRecord, 'media' | 'place'>>;
  media: MediaAssetRecord[];
  syncRuns: SyncRunSummary[];
}> {
  if (!hasDatabaseConfigured()) {
    const local = await readKvStore();
    return {
      trips: local.trips.map((t) => ({ ...t, myMapUrl: t.myMapUrl ?? null })),
      places: local.places,
      moments: local.moments,
      media: local.mediaAssets,
      syncRuns: local.syncRuns,
    };
  }

  await ensurePostgresSchema();
  const db = getDb();
  const [tripRows, placeRows, momentRows, mediaRows, runRows] = await Promise.all([
    db.select().from(trips).orderBy(desc(trips.startDate)),
    db.select().from(places).orderBy(desc(places.visitCount)),
    db.select().from(moments).orderBy(asc(moments.calendarDate), asc(moments.sortOrder)),
    db.select().from(mediaAssets).orderBy(desc(mediaAssets.createdAt)),
    db.select().from(calendarSyncRuns).orderBy(desc(calendarSyncRuns.ranAt)).limit(10),
  ]);

  return {
    trips: tripRows.map(mapTripRow),
    places: placeRows.map(mapPlaceRow),
    moments: momentRows.map((m) => ({
      id: m.id,
      tripId: m.tripId,
      placeId: m.placeId,
      title: m.title,
      story: m.story,
      calendarDate: m.calendarDate,
      capturedAt: serializeDate(m.capturedAt),
      placeLabel: m.placeLabel,
      highlight: m.highlight,
      sortOrder: m.sortOrder,
    })),
    media: mediaRows.map(mapMediaRow),
    syncRuns: runRows.map((r) => ({
      id: r.id,
      syncedPhotosCount: r.syncedPhotosCount,
      createdMomentsCount: r.createdMomentsCount,
      createdPlacesCount: r.createdPlacesCount,
      status: r.status,
      notes: r.notes,
      ranAt: serializeDate(r.ranAt) ?? new Date().toISOString(),
    })),
  };
}

async function listPublishedTripsUncached(): Promise<TripRecord[]> {
  const all = await fetchAllEntities();
  return all.trips
    .filter((t) => t.isPublished)
    .sort((a, b) => b.id - a.id)
    .map((trip) => {
      const tripMoments = all.moments.filter((m) => m.tripId === trip.id);
      const uniquePlaces = new Set(tripMoments.map((m) => m.placeId).filter(Boolean));
      const tripPhotos = all.media.filter((a) => a.tripId === trip.id);
      return {
        ...trip,
        momentsCount: tripMoments.length,
        placesCount: uniquePlaces.size,
        photosCount: tripPhotos.length,
      };
    });
}

export const listPublishedTrips = withJourneyCache(
  listPublishedTripsUncached,
  ['published-trips'],
  [CACHE_TAGS.trips],
);

async function listLibraryFoldersUncached(): Promise<TripDetail[]> {
  const all = await fetchAllEntities();
  const published = all.trips.filter((t) => t.isPublished).sort((a, b) => b.id - a.id);

  return published.map((trip) => {
    const tripMomentsRaw = all.moments
      .filter((m) => m.tripId === trip.id)
      .sort((a, b) => a.calendarDate.localeCompare(b.calendarDate) || a.sortOrder - b.sortOrder);
    const tripMedia = all.media.filter((a) => a.tripId === trip.id);
    const hydratedMoments = hydrateMoments(tripMomentsRaw, tripMedia, all.places);
    const placeIds = new Set(tripMomentsRaw.map((m) => m.placeId).filter(Boolean));
    const tripPlaces = all.places.filter((p) => placeIds.has(p.id));

    return {
      ...trip,
      momentsCount: hydratedMoments.length,
      placesCount: tripPlaces.length,
      photosCount: tripMedia.length,
      moments: hydratedMoments,
      places: tripPlaces,
      media: tripMedia,
    };
  });
}

export const listLibraryFolders = withJourneyCache(
  listLibraryFoldersUncached,
  ['library-folders'],
  [CACHE_TAGS.trips, CACHE_TAGS.calendar, CACHE_TAGS.media],
);

async function getTripBySlugUncached(slug: string): Promise<TripDetail | null> {
  const all = await fetchAllEntities();
  const trip = all.trips.find((t) => t.slug === slug);
  if (!trip) return null;

  const tripMomentsRaw = all.moments
    .filter((m) => m.tripId === trip.id)
    .sort((a, b) => a.calendarDate.localeCompare(b.calendarDate) || a.sortOrder - b.sortOrder);
  const tripMedia = all.media.filter((a) => a.tripId === trip.id);
  const hydratedMoments = hydrateMoments(tripMomentsRaw, tripMedia, all.places);

  const placeIds = new Set(tripMomentsRaw.map((m) => m.placeId).filter(Boolean));
  const tripPlaces = all.places.filter((p) => placeIds.has(p.id));

  return {
    ...trip,
    momentsCount: hydratedMoments.length,
    placesCount: tripPlaces.length,
    photosCount: tripMedia.length,
    moments: hydratedMoments,
    places: tripPlaces,
    media: tripMedia,
  };
}

export const getTripBySlug = withJourneyCache(
  getTripBySlugUncached,
  ['trip-detail'],
  [CACHE_TAGS.trips, CACHE_TAGS.calendar],
);

async function getCalendarMonthUncached(
  year: number,
  month: number,
): Promise<CalendarMonthResponse> {
  const all = await fetchAllEntities();
  const monthPrefix = `${year}-${String(month).padStart(2, '0')}`;
  const tripMap = new Map(all.trips.map((t) => [t.id, t]));
  const hydratedAll = hydrateMoments(all.moments, all.media, all.places);

  const availableSet = new Set<string>();
  for (const m of hydratedAll) {
    if (m.calendarDate.length >= 7) {
      availableSet.add(m.calendarDate.slice(0, 7));
    }
  }

  const days: Record<string, CalendarDayBucket> = {};
  let totalMoments = 0;
  let totalPhotos = 0;
  const activePlaceIds = new Set<number>();

  for (const moment of hydratedAll) {
    if (!moment.calendarDate.startsWith(monthPrefix)) continue;

    const bucket =
      days[moment.calendarDate] ??
      ({
        date: moment.calendarDate,
        momentCount: 0,
        photoCount: 0,
        places: [],
        trips: [],
        moments: [],
        coverThumbAvif: null,
        coverThumbWebp: null,
        coverBlurDataUrl: null,
      } satisfies CalendarDayBucket);

    bucket.momentCount += 1;
    bucket.photoCount += moment.media.length;
    totalMoments += 1;
    totalPhotos += moment.media.length;

    if (moment.placeLabel && !bucket.places.includes(moment.placeLabel)) {
      bucket.places.push(moment.placeLabel);
    }
    if (moment.placeId != null) {
      activePlaceIds.add(moment.placeId);
    }

    if (moment.tripId != null) {
      const trip = tripMap.get(moment.tripId);
      if (trip && !bucket.trips.some((t) => t.id === trip.id)) {
        bucket.trips.push({
          id: trip.id,
          slug: trip.slug,
          title: trip.title,
          accentColor: trip.accentColor,
        });
      }
    }

    if (!bucket.coverThumbAvif && moment.media[0]) {
      bucket.coverThumbAvif = moment.media[0].avifThumbUrl;
      bucket.coverThumbWebp = moment.media[0].webpThumbUrl;
      bucket.coverBlurDataUrl = moment.media[0].blurDataUrl;
    }

    bucket.moments.push(moment);
    days[moment.calendarDate] = bucket;
  }

  return {
    year,
    month,
    days,
    totalMoments,
    totalPhotos,
    activePlaces: all.places.filter((p) => activePlaceIds.has(p.id)),
    availableMonths: Array.from(availableSet).sort().reverse(),
  };
}

export const getCalendarMonth = withJourneyCache(
  getCalendarMonthUncached,
  ['calendar-month'],
  [CACHE_TAGS.calendar, CACHE_TAGS.trips],
);

export async function getLatestCalendarMonth(): Promise<{ year: number; month: number }> {
  const all = await fetchAllEntities();
  let latestDate = '';
  for (const m of all.moments) {
    if (m.calendarDate && m.calendarDate > latestDate) {
      latestDate = m.calendarDate;
    }
  }
  const fallback = new Date().toISOString().slice(0, 10);
  const chosen = /^\d{4}-\d{2}/.test(latestDate) ? latestDate : fallback;
  return {
    year: Number(chosen.slice(0, 4)),
    month: Number(chosen.slice(5, 7)),
  };
}

async function listPlacesUncached(): Promise<PlaceRecord[]> {
  const all = await fetchAllEntities();
  return all.places.sort((a, b) => b.visitCount - a.visitCount);
}

export const listPlaces = withJourneyCache(
  listPlacesUncached,
  ['places-list'],
  [CACHE_TAGS.places],
);

async function measureDbStorageQuota(serializedFallbackBytes: number): Promise<StorageQuotaBucket> {
  if (hasDatabaseConfigured()) {
    try {
      const sql = neon(process.env.DATABASE_URL!);
      const rows =
        (await sql`SELECT pg_database_size(current_database())::bigint AS db_bytes`) as Array<{
          db_bytes: string | number;
        }>;
      const usedBytes = Number(rows[0]?.db_bytes ?? serializedFallbackBytes);
      return {
        provider: 'neon-postgres',
        usedBytes: Number.isFinite(usedBytes) ? usedBytes : serializedFallbackBytes,
        limitBytes: NEON_FREE_LIMIT_BYTES,
      };
    } catch {
      return {
        provider: 'neon-postgres',
        usedBytes: serializedFallbackBytes,
        limitBytes: NEON_FREE_LIMIT_BYTES,
      };
    }
  }

  if (hasUpstashRedisConfigured()) {
    return {
      provider: 'upstash-redis',
      usedBytes: serializedFallbackBytes,
      limitBytes: UPSTASH_FREE_LIMIT_BYTES,
    };
  }

  return {
    provider: 'local-store',
    usedBytes: serializedFallbackBytes,
    limitBytes: LOCAL_STORE_LIMIT_BYTES,
  };
}

export async function getAdminOverview(): Promise<AdminOverviewData> {
  const all = await fetchAllEntities();
  const totalPhotoBytes = all.media.reduce((sum, a) => sum + a.compressedBytes, 0);
  const hydratedMoments = hydrateMoments(all.moments, all.media, all.places);
  const serializedStoreBytes = Buffer.byteLength(JSON.stringify(all), 'utf8');

  const [dbQuota, mediaQuota] = await Promise.all([
    measureDbStorageQuota(serializedStoreBytes),
    measureMediaStorageBytes(totalPhotoBytes),
  ]);

  return {
    trips: all.trips.sort((a, b) => b.id - a.id),
    moments: hydratedMoments.sort((a, b) => b.calendarDate.localeCompare(a.calendarDate)),
    media: all.media.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    syncRuns: all.syncRuns.sort((a, b) => b.ranAt.localeCompare(a.ranAt)),
    places: all.places.sort((a, b) => b.visitCount - a.visitCount),
    photoStats: {
      totalPhotos: all.media.length,
      totalPhotoBytes,
    },
    storageQuota: {
      db: dbQuota,
      media: mediaQuota,
    },
  };
}

export async function createMediaAssetRecord(input: {
  tripId: number | null;
  momentId: number | null;
  originalFilename: string;
  avifUrl: string;
  webpUrl: string;
  avifThumbUrl: string;
  webpThumbUrl: string;
  blurDataUrl: string;
  width: number;
  height: number;
  originalBytes: number;
  compressedBytes: number;
  capturedAt: string | null;
  calendarDate: string | null;
  exifLat: number | null;
  exifLng: number | null;
  cameraModel: string | null;
  syncStatus: 'synced' | 'pending';
}): Promise<MediaAssetRecord> {
  if (!hasDatabaseConfigured()) {
    const store = await readKvStore();
    const record: MediaAssetRecord = {
      ...input,
      id: store.nextIds.media++,
      createdAt: new Date().toISOString(),
    };
    store.mediaAssets.push(record);
    await writeKvStore(store);
    invalidateJourneyCaches();
    return record;
  }

  await ensurePostgresSchema();
  const db = getDb();
  const [inserted] = await db
    .insert(mediaAssets)
    .values({
      ...input,
      capturedAt: input.capturedAt ? new Date(input.capturedAt) : null,
    })
    .returning();
  invalidateJourneyCaches();
  return mapMediaRow(inserted);
}

export async function createTripRecord(input: {
  slug: string;
  title: string;
  summary: string;
  destination: string;
  region: string;
  startDate: string;
  endDate: string;
  coverAvifUrl: string;
  coverWebpUrl: string;
  coverBlurDataUrl: string;
  coverWidth?: number;
  coverHeight?: number;
  accentColor?: string;
  myMapUrl?: string | null;
}): Promise<TripRecord> {
  if (!hasDatabaseConfigured()) {
    const store = await readKvStore();
    const record: TripRecord = {
      id: store.nextIds.trips++,
      slug: input.slug,
      title: input.title,
      summary: input.summary,
      destination: input.destination,
      region: input.region,
      startDate: input.startDate,
      endDate: input.endDate,
      coverAvifUrl: input.coverAvifUrl,
      coverWebpUrl: input.coverWebpUrl,
      coverBlurDataUrl: input.coverBlurDataUrl,
      coverWidth: input.coverWidth ?? 1200,
      coverHeight: input.coverHeight ?? 800,
      accentColor: input.accentColor ?? '#0f766e',
      isPublished: true,
      myMapUrl: input.myMapUrl ?? null,
    };
    store.trips.push(record);
    await writeKvStore(store);
    invalidateJourneyCaches();
    return record;
  }

  await ensurePostgresSchema();
  const db = getDb();
  const [inserted] = await db
    .insert(trips)
    .values({
      slug: input.slug,
      title: input.title,
      summary: input.summary,
      destination: input.destination,
      region: input.region,
      startDate: input.startDate,
      endDate: input.endDate,
      coverAvifUrl: input.coverAvifUrl,
      coverWebpUrl: input.coverWebpUrl,
      coverBlurDataUrl: input.coverBlurDataUrl,
      coverWidth: input.coverWidth ?? 1200,
      coverHeight: input.coverHeight ?? 800,
      accentColor: input.accentColor ?? '#0f766e',
      isPublished: true,
      myMapUrl: input.myMapUrl ?? null,
    })
    .returning();
  invalidateJourneyCaches();
  return mapTripRow(inserted);
}

/**
 * Updates editable Trip Location fields (title, summary, and/or Google My Maps embed URL).
 */
export async function updateTripRecord(
  tripId: number,
  updates: {
    title?: string;
    summary?: string;
    myMapUrl?: string | null;
  },
): Promise<TripRecord | null> {
  if (!hasDatabaseConfigured()) {
    const store = await readKvStore();
    const target = store.trips.find((t) => t.id === tripId);
    if (!target) return null;

    if (updates.title !== undefined) target.title = updates.title;
    if (updates.summary !== undefined) target.summary = updates.summary;
    if (updates.myMapUrl !== undefined) target.myMapUrl = updates.myMapUrl;

    await writeKvStore(store);
    invalidateJourneyCaches();
    return { ...target, myMapUrl: target.myMapUrl ?? null };
  }

  await ensurePostgresSchema();
  const db = getDb();
  const [existing] = await db.select().from(trips).where(eq(trips.id, tripId)).limit(1);
  if (!existing) return null;

  const setValues: Partial<typeof trips.$inferInsert> = {
    updatedAt: new Date(),
  };
  if (updates.title !== undefined) setValues.title = updates.title;
  if (updates.summary !== undefined) setValues.summary = updates.summary;
  if (updates.myMapUrl !== undefined) setValues.myMapUrl = updates.myMapUrl;

  const [updated] = await db.update(trips).set(setValues).where(eq(trips.id, tripId)).returning();

  invalidateJourneyCaches();
  return updated ? mapTripRow(updated) : null;
}

export async function syncPendingMediaToCalendar(options?: {
  assetIds?: number[];
  overridePlaceLabel?: string;
  overrideStory?: string;
  overrideTripId?: number | null;
  overrideDate?: string | null;
}): Promise<SyncRunSummary> {
  const all = await fetchAllEntities();
  const pendingAssets = all.media.filter((asset) => {
    if (options?.assetIds?.length) {
      return options.assetIds.includes(asset.id);
    }
    return asset.syncStatus === 'pending' || asset.momentId == null;
  });

  let createdMomentsCount = 0;
  let createdPlacesCount = 0;

  if (!hasDatabaseConfigured()) {
    const store = await readKvStore();

    for (const pending of pendingAssets) {
      const target = store.mediaAssets.find((a) => a.id === pending.id);
      if (!target) continue;

      const dateStr =
        options?.overrideDate?.slice(0, 10) ||
        target.calendarDate ||
        new Date(target.capturedAt ?? Date.now()).toISOString().slice(0, 10);
      target.calendarDate = dateStr;

      let place: PlaceRecord | null = null;
      if (target.exifLat != null && target.exifLng != null) {
        const key = makeCoordKey(target.exifLat, target.exifLng);
        place = store.places.find((p) => p.coordKey === key) ?? null;
        if (!place) {
          const resolved = await reverseGeocodeCoordinates(target.exifLat, target.exifLng);
          place = {
            id: store.nextIds.places++,
            name: options?.overridePlaceLabel?.trim() || resolved.name,
            city: resolved.city,
            country: resolved.country,
            latitude: target.exifLat,
            longitude: target.exifLng,
            coordKey: resolved.coordKey,
            visitCount: 1,
          };
          store.places.push(place);
          createdPlacesCount += 1;
        } else {
          place.visitCount += 1;
        }
      } else if (options?.overridePlaceLabel?.trim()) {
        const label = options.overridePlaceLabel.trim();
        place = store.places.find((p) => p.name.toLowerCase() === label.toLowerCase()) ?? null;
        if (!place) {
          place = {
            id: store.nextIds.places++,
            name: label,
            city: label,
            country: 'Journey Log',
            latitude: null,
            longitude: null,
            coordKey: null,
            visitCount: 1,
          };
          store.places.push(place);
          createdPlacesCount += 1;
        } else {
          place.visitCount += 1;
        }
      }

      const locationTitle =
        options?.overridePlaceLabel?.trim() || place?.name || place?.city || 'General Trips';
      const matchingTrip =
        (options?.overrideTripId != null
          ? store.trips.find((t) => t.id === options.overrideTripId)
          : null) ??
        (target.tripId != null ? store.trips.find((t) => t.id === target.tripId) : null) ??
        store.trips.find((t) => t.title.toLowerCase() === locationTitle.toLowerCase()) ??
        null;

      let resolvedTrip = matchingTrip;
      if (!resolvedTrip) {
        const slugBase = locationTitle
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '');
        const slug = slugBase || `trip-location-${store.nextIds.trips}`;
        resolvedTrip = store.trips.find((t) => t.slug === slug) ?? null;
        if (!resolvedTrip) {
          resolvedTrip = {
            id: store.nextIds.trips++,
            slug,
            title: locationTitle,
            summary: `${locationTitle} photo collection.`,
            destination: '',
            region: '',
            startDate: '',
            endDate: '',
            coverAvifUrl: target.avifUrl,
            coverWebpUrl: target.webpUrl,
            coverBlurDataUrl: target.blurDataUrl,
            coverWidth: target.width,
            coverHeight: target.height,
            accentColor: '#0f766e',
            isPublished: true,
            myMapUrl: null,
          };
          store.trips.push(resolvedTrip);
        }
      } else if (!resolvedTrip.coverAvifUrl) {
        resolvedTrip.coverAvifUrl = target.avifUrl;
        resolvedTrip.coverWebpUrl = target.webpUrl;
        resolvedTrip.coverBlurDataUrl = target.blurDataUrl;
        resolvedTrip.coverWidth = target.width;
        resolvedTrip.coverHeight = target.height;
      }

      const placeLabel = place
        ? `${place.name}, ${place.city}`
        : options?.overridePlaceLabel?.trim() || resolvedTrip.title;

      let moment = store.moments.find(
        (m) =>
          m.calendarDate === dateStr &&
          m.tripId === resolvedTrip.id &&
          m.placeId === (place?.id ?? null),
      );

      if (!moment) {
        moment = {
          id: store.nextIds.moments++,
          tripId: resolvedTrip.id,
          placeId: place?.id ?? null,
          title: options?.overridePlaceLabel?.trim()
            ? `${options.overridePlaceLabel.trim()} Moment`
            : place
              ? `${place.name}`
              : `Captured on ${dateStr}`,
          story:
            options?.overrideStory?.trim() ||
            `Captured on ${dateStr}${place ? ` at ${place.name}` : ''}.`,
          calendarDate: dateStr,
          capturedAt: target.capturedAt,
          placeLabel,
          highlight: true,
          sortOrder: store.moments.filter((m) => m.calendarDate === dateStr).length + 1,
        };
        store.moments.push(moment);
        createdMomentsCount += 1;
      }

      target.tripId = resolvedTrip.id;
      target.momentId = moment.id;
      target.syncStatus = 'synced';
    }

    const summary: SyncRunSummary = {
      id: store.nextIds.syncRuns++,
      syncedPhotosCount: pendingAssets.length,
      createdMomentsCount,
      createdPlacesCount,
      status: 'success',
      notes:
        pendingAssets.length > 0
          ? `Added ${pendingAssets.length} photo(s) to calendar moments.`
          : 'All photos already synced to calendar dates.',
      ranAt: new Date().toISOString(),
    };
    store.syncRuns.push(summary);
    await writeKvStore(store);
    invalidateJourneyCaches();
    return summary;
  }

  await ensurePostgresSchema();
  const db = getDb();

  for (const pending of pendingAssets) {
    const dateStr =
      options?.overrideDate?.slice(0, 10) ||
      pending.calendarDate ||
      new Date(pending.capturedAt ?? Date.now()).toISOString().slice(0, 10);

    let placeId: number | null = null;
    let placeDisplay: { name: string; city: string; country: string } | null = null;

    if (pending.exifLat != null && pending.exifLng != null) {
      const coordKey = makeCoordKey(pending.exifLat, pending.exifLng);
      const existing = await db.select().from(places).where(eq(places.coordKey, coordKey)).limit(1);
      if (existing[0]) {
        placeId = existing[0].id;
        placeDisplay = existing[0];
        await db
          .update(places)
          .set({ visitCount: existing[0].visitCount + 1 })
          .where(eq(places.id, existing[0].id));
      } else {
        const resolved = await reverseGeocodeCoordinates(pending.exifLat, pending.exifLng);
        const [insertedPlace] = await db
          .insert(places)
          .values({
            name: options?.overridePlaceLabel?.trim() || resolved.name,
            city: resolved.city,
            country: resolved.country,
            latitude: pending.exifLat,
            longitude: pending.exifLng,
            coordKey: resolved.coordKey,
            visitCount: 1,
          })
          .returning();
        placeId = insertedPlace.id;
        placeDisplay = insertedPlace;
        createdPlacesCount += 1;
      }
    } else if (options?.overridePlaceLabel?.trim()) {
      const label = options.overridePlaceLabel.trim();
      const [existingByName] = await db
        .select()
        .from(places)
        .where(eq(places.name, label))
        .limit(1);
      if (existingByName) {
        placeId = existingByName.id;
        placeDisplay = existingByName;
      } else {
        const [insertedPlace] = await db
          .insert(places)
          .values({
            name: label,
            city: label,
            country: 'Journey Log',
            visitCount: 1,
          })
          .returning();
        placeId = insertedPlace.id;
        placeDisplay = insertedPlace;
        createdPlacesCount += 1;
      }
    }

    const locationTitle =
      options?.overridePlaceLabel?.trim() ||
      placeDisplay?.name ||
      placeDisplay?.city ||
      'General Trips';

    const currentTrips = await db.select().from(trips);
    let targetTrip =
      (options?.overrideTripId != null
        ? currentTrips.find((t) => t.id === options.overrideTripId)
        : undefined) ??
      (pending.tripId != null ? currentTrips.find((t) => t.id === pending.tripId) : undefined) ??
      currentTrips.find((t) => t.title.toLowerCase() === locationTitle.toLowerCase());

    if (!targetTrip) {
      const slugBase = locationTitle
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
      const slug = slugBase || `trip-location-${Date.now().toString(36)}`;
      targetTrip = currentTrips.find((t) => t.slug === slug);
      if (!targetTrip) {
        const [insertedTrip] = await db
          .insert(trips)
          .values({
            slug,
            title: locationTitle,
            summary: `${locationTitle} photo collection.`,
            destination: '',
            region: '',
            startDate: '',
            endDate: '',
            coverAvifUrl: pending.avifUrl,
            coverWebpUrl: pending.webpUrl,
            coverBlurDataUrl: pending.blurDataUrl,
            coverWidth: pending.width,
            coverHeight: pending.height,
            accentColor: '#0f766e',
            isPublished: true,
          })
          .returning();
        targetTrip = insertedTrip;
      }
    } else if (!targetTrip.coverAvifUrl) {
      await db
        .update(trips)
        .set({
          coverAvifUrl: pending.avifUrl,
          coverWebpUrl: pending.webpUrl,
          coverBlurDataUrl: pending.blurDataUrl,
          coverWidth: pending.width,
          coverHeight: pending.height,
          updatedAt: new Date(),
        })
        .where(eq(trips.id, targetTrip.id));
    }

    const existingMoments = await db
      .select()
      .from(moments)
      .where(eq(moments.calendarDate, dateStr));
    let targetMoment = existingMoments.find(
      (m) => m.tripId === targetTrip.id && m.placeId === placeId,
    );

    if (!targetMoment) {
      const placeLabel = placeDisplay
        ? `${placeDisplay.name}, ${placeDisplay.city}`
        : options?.overridePlaceLabel?.trim() || targetTrip.title;

      const [insertedMoment] = await db
        .insert(moments)
        .values({
          tripId: targetTrip.id,
          placeId,
          title: options?.overridePlaceLabel?.trim()
            ? `${options.overridePlaceLabel.trim()} Moment`
            : placeDisplay
              ? placeDisplay.name
              : `Captured on ${dateStr}`,
          story:
            options?.overrideStory?.trim() ||
            `Captured on ${dateStr}${placeDisplay ? ` at ${placeDisplay.name}` : ''}.`,
          calendarDate: dateStr,
          capturedAt: pending.capturedAt ? new Date(pending.capturedAt) : null,
          placeLabel,
          highlight: true,
          sortOrder: existingMoments.length + 1,
        })
        .returning();
      targetMoment = insertedMoment;
      createdMomentsCount += 1;
    }

    await db
      .update(mediaAssets)
      .set({
        tripId: targetTrip.id,
        momentId: targetMoment.id,
        calendarDate: dateStr,
        syncStatus: 'synced',
      })
      .where(eq(mediaAssets.id, pending.id));
  }

  const [run] = await db
    .insert(calendarSyncRuns)
    .values({
      syncedPhotosCount: pendingAssets.length,
      createdMomentsCount,
      createdPlacesCount,
      status: 'success',
      notes:
        pendingAssets.length > 0
          ? `Added ${pendingAssets.length} photo(s) to calendar moments.`
          : 'All photos already synced to calendar dates.',
    })
    .returning();

  invalidateJourneyCaches();
  return {
    id: run.id,
    syncedPhotosCount: run.syncedPhotosCount,
    createdMomentsCount: run.createdMomentsCount,
    createdPlacesCount: run.createdPlacesCount,
    status: run.status,
    notes: run.notes,
    ranAt: serializeDate(run.ranAt) ?? new Date().toISOString(),
  };
}

export async function deleteMediaAssetById(assetId: number): Promise<boolean> {
  if (!hasDatabaseConfigured()) {
    const store = await readKvStore();
    const asset = store.mediaAssets.find((a) => a.id === assetId);
    if (!asset) return false;

    await deleteStoredMediaVariants([
      asset.avifUrl,
      asset.webpUrl,
      asset.avifThumbUrl,
      asset.webpThumbUrl,
    ]);

    store.mediaAssets = store.mediaAssets.filter((a) => a.id !== assetId);

    if (asset.momentId != null) {
      const remainingInMoment = store.mediaAssets.some((a) => a.momentId === asset.momentId);
      if (!remainingInMoment) {
        store.moments = store.moments.filter((m) => m.id !== asset.momentId);
      }
    }

    if (asset.tripId != null) {
      const trip = store.trips.find((t) => t.id === asset.tripId);
      if (trip && trip.coverAvifUrl === asset.avifUrl) {
        const replacement = store.mediaAssets.find((a) => a.tripId === trip.id);
        trip.coverAvifUrl = replacement?.avifUrl ?? '';
        trip.coverWebpUrl = replacement?.webpUrl ?? '';
        trip.coverBlurDataUrl = replacement?.blurDataUrl ?? '';
        trip.coverWidth = replacement?.width ?? 1200;
        trip.coverHeight = replacement?.height ?? 800;
      }
    }

    await writeKvStore(store);
    invalidateJourneyCaches();
    return true;
  }

  await ensurePostgresSchema();
  const db = getDb();
  const [asset] = await db.select().from(mediaAssets).where(eq(mediaAssets.id, assetId)).limit(1);
  if (!asset) return false;

  await deleteStoredMediaVariants([
    asset.avifUrl,
    asset.webpUrl,
    asset.avifThumbUrl,
    asset.webpThumbUrl,
  ]);

  await db.delete(mediaAssets).where(eq(mediaAssets.id, assetId));

  if (asset.momentId != null) {
    const siblings = await db
      .select({ id: mediaAssets.id })
      .from(mediaAssets)
      .where(eq(mediaAssets.momentId, asset.momentId))
      .limit(1);
    if (siblings.length === 0) {
      await db.delete(moments).where(eq(moments.id, asset.momentId));
    }
  }

  if (asset.tripId != null) {
    const [trip] = await db.select().from(trips).where(eq(trips.id, asset.tripId)).limit(1);
    if (trip && trip.coverAvifUrl === asset.avifUrl) {
      const [replacement] = await db
        .select()
        .from(mediaAssets)
        .where(eq(mediaAssets.tripId, trip.id))
        .limit(1);
      await db
        .update(trips)
        .set({
          coverAvifUrl: replacement?.avifUrl ?? '',
          coverWebpUrl: replacement?.webpUrl ?? '',
          coverBlurDataUrl: replacement?.blurDataUrl ?? '',
          coverWidth: replacement?.width ?? 1200,
          coverHeight: replacement?.height ?? 800,
          updatedAt: new Date(),
        })
        .where(eq(trips.id, trip.id));
    }
  }

  invalidateJourneyCaches();
  return true;
}

export async function deleteTripById(tripId: number): Promise<boolean> {
  if (!hasDatabaseConfigured()) {
    const store = await readKvStore();
    const exists = store.trips.some((t) => t.id === tripId);
    if (!exists) return false;

    const tripAssets = store.mediaAssets.filter((a) => a.tripId === tripId);
    await deleteStoredMediaVariants(
      tripAssets.flatMap((a) => [a.avifUrl, a.webpUrl, a.avifThumbUrl, a.webpThumbUrl]),
    );

    store.mediaAssets = store.mediaAssets.filter((a) => a.tripId !== tripId);
    store.moments = store.moments.filter((m) => m.tripId !== tripId);
    store.trips = store.trips.filter((t) => t.id !== tripId);

    await writeKvStore(store);
    invalidateJourneyCaches();
    return true;
  }

  await ensurePostgresSchema();
  const db = getDb();
  const [trip] = await db.select().from(trips).where(eq(trips.id, tripId)).limit(1);
  if (!trip) return false;

  const tripAssets = await db.select().from(mediaAssets).where(eq(mediaAssets.tripId, tripId));
  await deleteStoredMediaVariants(
    tripAssets.flatMap((a) => [a.avifUrl, a.webpUrl, a.avifThumbUrl, a.webpThumbUrl]),
  );

  if (tripAssets.length > 0) {
    await db.delete(mediaAssets).where(
      inArray(
        mediaAssets.id,
        tripAssets.map((a) => a.id),
      ),
    );
  }
  await db.delete(moments).where(eq(moments.tripId, tripId));
  await db.delete(trips).where(eq(trips.id, tripId));

  invalidateJourneyCaches();
  return true;
}

export async function clearAllLibraryData(): Promise<{
  deletedPhotos: number;
  deletedTrips: number;
}> {
  if (!hasDatabaseConfigured()) {
    const store = await readKvStore();
    const deletedPhotos = store.mediaAssets.length;
    const deletedTrips = store.trips.length;

    await deleteStoredMediaVariants(
      store.mediaAssets.flatMap((a) => [a.avifUrl, a.webpUrl, a.avifThumbUrl, a.webpThumbUrl]),
    );

    await writeKvStore(createInitialLocalStore());
    invalidateJourneyCaches();
    return { deletedPhotos, deletedTrips };
  }

  await ensurePostgresSchema();
  const db = getDb();
  const allAssets = await db.select().from(mediaAssets);
  const allTrips = await db.select({ id: trips.id }).from(trips);

  await deleteStoredMediaVariants(
    allAssets.flatMap((a) => [a.avifUrl, a.webpUrl, a.avifThumbUrl, a.webpThumbUrl]),
  );

  await db.delete(mediaAssets);
  await db.delete(moments);
  await db.delete(trips);
  await db.delete(places);
  await db.delete(calendarSyncRuns);

  invalidateJourneyCaches();
  return { deletedPhotos: allAssets.length, deletedTrips: allTrips.length };
}
