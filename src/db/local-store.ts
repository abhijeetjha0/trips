import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  MediaAssetRecord,
  MomentRecord,
  PlaceRecord,
  SyncRunSummary,
  TripRecord,
} from '@/types/trips';
import {
  INITIAL_SYNC_RUN,
  SEED_MOMENTS,
  SEED_PLACES,
  SEED_TRIPS,
  buildSeedMediaAsset,
} from './seed-data';

export interface LocalStoreData {
  nextIds: {
    trips: number;
    places: number;
    moments: number;
    media: number;
    syncRuns: number;
  };
  trips: TripRecord[];
  places: PlaceRecord[];
  moments: Array<Omit<MomentRecord, 'media' | 'place'>>;
  mediaAssets: MediaAssetRecord[];
  syncRuns: SyncRunSummary[];
}

function getStorePath(): string {
  return path.join(process.cwd(), '.data', 'trips-store.json');
}

export function createInitialLocalStore(): LocalStoreData {
  const placesList: PlaceRecord[] = SEED_PLACES.map((p, idx) => ({
    ...p,
    id: idx + 1,
  }));

  const tripsList: TripRecord[] = SEED_TRIPS.map((t, idx) => ({
    ...t,
    id: idx + 1,
  }));

  const momentsList: Array<Omit<MomentRecord, 'media' | 'place'>> = [];
  const mediaList: MediaAssetRecord[] = [];

  SEED_MOMENTS.forEach((m, idx) => {
    const trip = tripsList.find((t) => t.slug === m.tripSlug) ?? null;
    const place = placesList.find((p) => p.coordKey === m.placeCoordKey) ?? null;
    const momentId = idx + 1;

    momentsList.push({
      id: momentId,
      tripId: trip?.id ?? null,
      placeId: place?.id ?? null,
      title: m.title,
      story: m.story,
      calendarDate: m.calendarDate,
      capturedAt: m.capturedAt,
      placeLabel: m.placeLabel,
      highlight: m.highlight,
      sortOrder: m.sortOrder,
    });

    const assetSeed = buildSeedMediaAsset(
      m.photoStem,
      m.capturedAt,
      m.calendarDate,
      place?.latitude ?? null,
      place?.longitude ?? null,
    );

    mediaList.push({
      ...assetSeed,
      id: idx + 1,
      tripId: trip?.id ?? null,
      momentId,
      createdAt: m.capturedAt,
    });
  });

  return {
    nextIds: {
      trips: tripsList.length + 1,
      places: placesList.length + 1,
      moments: momentsList.length + 1,
      media: mediaList.length + 1,
      syncRuns: 2,
    },
    trips: tripsList,
    places: placesList,
    moments: momentsList,
    mediaAssets: mediaList,
    syncRuns: [{ ...INITIAL_SYNC_RUN, id: 1 }],
  };
}

let memoryStore: LocalStoreData | null = null;

export function resetMemoryLocalStore(): void {
  memoryStore = createInitialLocalStore();
}

export async function readLocalStore(): Promise<LocalStoreData> {
  if (process.env.NODE_ENV === 'test' || process.env.VITEST) {
    if (!memoryStore) {
      memoryStore = createInitialLocalStore();
    }
    return memoryStore;
  }

  const filePath = getStorePath();
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    return JSON.parse(raw) as LocalStoreData;
  } catch {
    const initial = createInitialLocalStore();
    await writeLocalStore(initial);
    return initial;
  }
}

export async function writeLocalStore(data: LocalStoreData): Promise<void> {
  if (process.env.NODE_ENV === 'test' || process.env.VITEST) {
    memoryStore = data;
    return;
  }

  const filePath = getStorePath();
  try {
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, JSON.stringify(data, null, 2), 'utf8');
  } catch {
    // On read-only serverless filesystems when DATABASE_URL is absent, keep in-memory fallback
    memoryStore = data;
  }
}
