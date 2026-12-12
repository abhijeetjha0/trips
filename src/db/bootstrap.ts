import { neon } from '@neondatabase/serverless';
import { getDb, hasDatabaseConfigured } from './index';
import { calendarSyncRuns, mediaAssets, moments, places, trips } from './schema';
import {
  INITIAL_SYNC_RUN,
  SEED_MOMENTS,
  SEED_PLACES,
  SEED_TRIPS,
  buildSeedMediaAsset,
} from './seed-data';

let bootstrapPromise: Promise<void> | null = null;

export function resetPostgresBootstrapForTests(): void {
  bootstrapPromise = null;
}

async function runSchemaBootstrap(): Promise<void> {
  if (!hasDatabaseConfigured()) return;

  const sql = neon(process.env.DATABASE_URL!);

  await sql`
    CREATE TABLE IF NOT EXISTS trips (
      id SERIAL PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      summary TEXT NOT NULL,
      destination TEXT NOT NULL,
      region TEXT NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      cover_avif_url TEXT NOT NULL,
      cover_webp_url TEXT NOT NULL,
      cover_blur_data_url TEXT NOT NULL,
      cover_width INTEGER NOT NULL DEFAULT 1200,
      cover_height INTEGER NOT NULL DEFAULT 800,
      accent_color TEXT NOT NULL DEFAULT '#0f766e',
      is_published BOOLEAN NOT NULL DEFAULT true,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS places (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      city TEXT NOT NULL,
      country TEXT NOT NULL,
      latitude DOUBLE PRECISION,
      longitude DOUBLE PRECISION,
      coord_key TEXT UNIQUE,
      visit_count INTEGER NOT NULL DEFAULT 1,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS moments (
      id SERIAL PRIMARY KEY,
      trip_id INTEGER REFERENCES trips(id) ON DELETE CASCADE,
      place_id INTEGER REFERENCES places(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      story TEXT NOT NULL,
      calendar_date TEXT NOT NULL,
      captured_at TIMESTAMPTZ,
      place_label TEXT NOT NULL,
      highlight BOOLEAN NOT NULL DEFAULT false,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS media_assets (
      id SERIAL PRIMARY KEY,
      trip_id INTEGER REFERENCES trips(id) ON DELETE SET NULL,
      moment_id INTEGER REFERENCES moments(id) ON DELETE SET NULL,
      original_filename TEXT NOT NULL,
      avif_url TEXT NOT NULL,
      webp_url TEXT NOT NULL,
      avif_thumb_url TEXT NOT NULL,
      webp_thumb_url TEXT NOT NULL,
      blur_data_url TEXT NOT NULL,
      width INTEGER NOT NULL,
      height INTEGER NOT NULL,
      original_bytes INTEGER NOT NULL,
      compressed_bytes INTEGER NOT NULL,
      captured_at TIMESTAMPTZ,
      calendar_date TEXT,
      exif_lat DOUBLE PRECISION,
      exif_lng DOUBLE PRECISION,
      camera_model TEXT,
      sync_status TEXT NOT NULL DEFAULT 'pending',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS calendar_sync_runs (
      id SERIAL PRIMARY KEY,
      synced_photos_count INTEGER NOT NULL DEFAULT 0,
      created_moments_count INTEGER NOT NULL DEFAULT 0,
      created_places_count INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'success',
      notes TEXT,
      ran_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  const db = getDb();
  const existing = await db.select({ id: trips.id }).from(trips).limit(1);
  if (existing.length > 0) return;

  const insertedPlaces = await db
    .insert(places)
    .values(SEED_PLACES)
    .onConflictDoNothing()
    .returning();
  const allPlaces = insertedPlaces.length > 0 ? insertedPlaces : await db.select().from(places);
  const placeByCoord = new Map(allPlaces.map((p) => [p.coordKey, p]));

  const insertedTrips = await db
    .insert(trips)
    .values(SEED_TRIPS)
    .onConflictDoNothing()
    .returning();
  const allTrips = insertedTrips.length > 0 ? insertedTrips : await db.select().from(trips);
  const tripBySlug = new Map(allTrips.map((t) => [t.slug, t]));

  for (const m of SEED_MOMENTS) {
    const trip = tripBySlug.get(m.tripSlug);
    const place = placeByCoord.get(m.placeCoordKey);
    const [moment] = await db
      .insert(moments)
      .values({
        tripId: trip?.id ?? null,
        placeId: place?.id ?? null,
        title: m.title,
        story: m.story,
        calendarDate: m.calendarDate,
        capturedAt: new Date(m.capturedAt),
        placeLabel: m.placeLabel,
        highlight: m.highlight,
        sortOrder: m.sortOrder,
      })
      .returning();

    const assetSeed = buildSeedMediaAsset(
      m.photoStem,
      m.capturedAt,
      m.calendarDate,
      place?.latitude ?? null,
      place?.longitude ?? null,
    );

    await db.insert(mediaAssets).values({
      ...assetSeed,
      tripId: trip?.id ?? null,
      momentId: moment.id,
      capturedAt: assetSeed.capturedAt ? new Date(assetSeed.capturedAt) : null,
    });
  }

  await db.insert(calendarSyncRuns).values({
    ...INITIAL_SYNC_RUN,
    ranAt: new Date(INITIAL_SYNC_RUN.ranAt),
  });
}

export async function ensurePostgresSchema(): Promise<void> {
  if (!hasDatabaseConfigured()) return;
  if (!bootstrapPromise) {
    bootstrapPromise = runSchemaBootstrap().catch((err) => {
      bootstrapPromise = null;
      throw err;
    });
  }
  await bootstrapPromise;
}
