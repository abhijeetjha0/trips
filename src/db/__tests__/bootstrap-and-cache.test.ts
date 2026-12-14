import { afterEach, describe, expect, it, vi } from 'vitest';
import { ensurePostgresSchema, resetPostgresBootstrapForTests } from '../bootstrap';
import { CACHE_TAGS, invalidateJourneyCaches, withJourneyCache } from '@/lib/cache';

const { sqlMock, selectResultMock, insertResultMock, revalidateTagMock, unstableCacheMock } =
  vi.hoisted(() => ({
    sqlMock: vi.fn(async () => []),
    selectResultMock: vi.fn<() => unknown[]>(() => []),
    insertResultMock: vi.fn<() => unknown[]>(() => [
      {
        id: 1,
        slug: 'spiti-high-altitude-loop',
        coordKey: '32.298,78.012',
        latitude: 32.2977,
        longitude: 78.0124,
      },
      {
        id: 2,
        slug: 'meghalaya-monsoon-cascades',
        coordKey: '32.475,77.617',
        latitude: 32.4751,
        longitude: 77.6169,
      },
      {
        id: 3,
        slug: 'rajasthan-forts-and-lakes',
        coordKey: '26.986,75.851',
        latitude: 26.9855,
        longitude: 75.8513,
      },
      {
        id: 4,
        slug: 'south-goa-coastal-drift',
        coordKey: '24.576,73.684',
        latitude: 24.5764,
        longitude: 73.6835,
      },
      { id: 5, slug: 'x', coordKey: '25.251,91.672', latitude: 25.2512, longitude: 91.6717 },
      { id: 6, slug: 'y', coordKey: '15.010,74.023', latitude: 15.01, longitude: 74.0232 },
    ]),
    revalidateTagMock: vi.fn(),
    unstableCacheMock: vi.fn((fn: (...args: unknown[]) => Promise<unknown>) => fn),
  }));

vi.mock('@neondatabase/serverless', () => ({
  neon: () => sqlMock,
}));

vi.mock('drizzle-orm/neon-http', () => ({
  drizzle: () => ({
    select: () => ({
      from: () => ({
        limit: () => Promise.resolve(selectResultMock()),
        then: (resolve: (v: unknown) => void) => Promise.resolve(selectResultMock()).then(resolve),
      }),
    }),
    insert: () => ({
      values: () => ({
        onConflictDoNothing: () => ({
          returning: () => Promise.resolve(insertResultMock()),
        }),
        returning: () => Promise.resolve(insertResultMock()),
        then: (resolve: (v: unknown) => void) => Promise.resolve(insertResultMock()).then(resolve),
      }),
    }),
  }),
}));

vi.mock('next/cache', () => ({
  revalidateTag: (tag: string, profile: string) => revalidateTagMock(tag, profile),
  unstable_cache: (
    fn: (...args: unknown[]) => Promise<unknown>,
    keyParts: string[],
    opts: { revalidate: number; tags: string[] },
  ) => {
    void keyParts;
    void opts;
    return unstableCacheMock(fn);
  },
}));

describe('Postgres bootstrap & Next.js cache helpers', () => {
  afterEach(() => {
    delete process.env.DATABASE_URL;
    resetPostgresBootstrapForTests();
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  it('creates schema tables and seeds empty Neon Postgres idempotently', async () => {
    process.env.DATABASE_URL = 'postgres://user:pass@ep-cool-host.neon.tech/trips';
    selectResultMock.mockReturnValueOnce([]);

    await ensurePostgresSchema();
    // Second call reuses the resolved bootstrap promise without re-running DDL
    await ensurePostgresSchema();

    expect(sqlMock).toHaveBeenCalledTimes(7);
  });

  it('resets bootstrap promise on error so transient failures can recover', async () => {
    process.env.DATABASE_URL = 'postgres://user:pass@ep-cool-host.neon.tech/trips';
    sqlMock.mockRejectedValueOnce(new Error('temporary connection reset'));

    await expect(ensurePostgresSchema()).rejects.toThrow('temporary connection reset');

    selectResultMock.mockReturnValueOnce([{ id: 1 }]);
    await expect(ensurePostgresSchema()).resolves.toBeUndefined();
  });

  it('wraps functions with unstable_cache and invalidates all tags in production runtime', async () => {
    vi.stubEnv('VITEST', '');
    vi.stubEnv('NODE_ENV', 'production');

    const fn = vi.fn(async (n: number) => n * 2);
    const wrapped = withJourneyCache(fn, ['test-key'], [CACHE_TAGS.trips]);
    const result = await wrapped(21);

    expect(result).toBe(42);
    expect(unstableCacheMock).toHaveBeenCalledTimes(1);

    invalidateJourneyCaches();
    expect(revalidateTagMock).toHaveBeenCalledWith(CACHE_TAGS.trips, 'max');
    expect(revalidateTagMock).toHaveBeenCalledWith(CACHE_TAGS.calendar, 'max');
    expect(revalidateTagMock).toHaveBeenCalledWith(CACHE_TAGS.places, 'max');
    expect(revalidateTagMock).toHaveBeenCalledWith(CACHE_TAGS.media, 'max');
    expect(revalidateTagMock).toHaveBeenCalledWith(CACHE_TAGS.settings, 'max');
  });
});
