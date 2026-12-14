import { revalidateTag, unstable_cache } from 'next/cache';

export const CACHE_TAGS = {
  trips: 'trips',
  calendar: 'calendar',
  places: 'places',
  media: 'media',
  settings: 'settings',
} as const;

export function withJourneyCache<Args extends unknown[], Result>(
  fn: (...args: Args) => Promise<Result>,
  keyParts: string[],
  tags: string[],
): (...args: Args) => Promise<Result> {
  if (process.env.VITEST || process.env.NODE_ENV === 'test') {
    return fn;
  }
  const cached = unstable_cache(fn as (...args: unknown[]) => Promise<unknown>, keyParts, {
    revalidate: 300,
    tags,
  });
  return cached as (...args: Args) => Promise<Result>;
}

export function invalidateJourneyCaches(): void {
  if (process.env.VITEST || process.env.NODE_ENV === 'test') {
    return;
  }
  try {
    revalidateTag(CACHE_TAGS.trips, 'max');
    revalidateTag(CACHE_TAGS.calendar, 'max');
    revalidateTag(CACHE_TAGS.places, 'max');
    revalidateTag(CACHE_TAGS.media, 'max');
    revalidateTag(CACHE_TAGS.settings, 'max');
  } catch {
    // No-op outside Next.js request/runtime context
  }
}

export const PUBLIC_API_CACHE_HEADERS = {
  'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=3600',
};
