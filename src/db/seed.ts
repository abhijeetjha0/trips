import { eq } from 'drizzle-orm';
import { getDb, hasDatabaseConfigured } from './index';
import { calendarSyncRuns, mediaAssets, moments, places, trips } from './schema';
import {
  INITIAL_SYNC_RUN,
  SEED_MOMENTS,
  SEED_PLACES,
  SEED_TRIPS,
  buildSeedMediaAsset,
} from './seed-data';
import { createInitialLocalStore, writeLocalStore } from './local-store';

export async function runSeed(): Promise<void> {
  if (!hasDatabaseConfigured()) {
    const initial = createInitialLocalStore();
    await writeLocalStore(initial);
    console.log(
      `Seeded local store (.data/trips-store.json): ${initial.trips.length} trips, ${initial.moments.length} moments, ${initial.places.length} places.`,
    );
    return;
  }

  const db = getDb();
  const existingTrips = await db.select().from(trips).limit(1);
  if (existingTrips.length > 0) {
    console.log('Database already seeded; skipping duplicate seed.');
    return;
  }

  const insertedPlaces = await db.insert(places).values(SEED_PLACES).returning();
  const placeByCoord = new Map(insertedPlaces.map((p) => [p.coordKey, p]));

  const insertedTrips = await db.insert(trips).values(SEED_TRIPS).returning();
  const tripBySlug = new Map(insertedTrips.map((t) => [t.slug, t]));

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

  const existingRuns = await db.select().from(calendarSyncRuns).where(eq(calendarSyncRuns.id, 1));
  if (existingRuns.length === 0) {
    await db.insert(calendarSyncRuns).values({
      ...INITIAL_SYNC_RUN,
      ranAt: new Date(INITIAL_SYNC_RUN.ranAt),
    });
  }

  console.log(
    `Seeded Neon Postgres: ${insertedTrips.length} trips, ${SEED_MOMENTS.length} moments, ${insertedPlaces.length} places.`,
  );
}

if (require.main === module) {
  runSeed()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Seed failed:', err);
      process.exit(1);
    });
}
