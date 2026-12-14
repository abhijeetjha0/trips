import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  MediaAssetRecord,
  MomentRecord,
  PlaceRecord,
  SyncRunSummary,
  TripRecord,
} from '@/types/trips';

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
  visitedMapUrl?: string | null;
}

function getStorePath(): string {
  return path.join(process.cwd(), '.data', 'trips-store.json');
}

export function createInitialLocalStore(): LocalStoreData {
  return {
    nextIds: {
      trips: 1,
      places: 1,
      moments: 1,
      media: 1,
      syncRuns: 1,
    },
    trips: [],
    places: [],
    moments: [],
    mediaAssets: [],
    syncRuns: [],
    visitedMapUrl: null,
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
