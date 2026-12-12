import { afterEach, describe, expect, it, vi } from 'vitest';
import { createInitialLocalStore } from '../local-store';
import { hasUpstashRedisConfigured, readRedisStore, writeRedisStore } from '../redis-store';

describe('Upstash Redis REST store', () => {
  afterEach(() => {
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    vi.restoreAllMocks();
  });

  it('detects configuration and seeds initial state when key is empty', async () => {
    expect(hasUpstashRedisConfigured()).toBe(false);

    process.env.UPSTASH_REDIS_REST_URL = 'https://mock.upstash.io';
    process.env.UPSTASH_REDIS_REST_TOKEN = 'tok_123';
    expect(hasUpstashRedisConfigured()).toBe(true);

    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ result: null }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ result: 'OK' }), { status: 200 }));

    const data = await readRedisStore();
    expect(data.trips.length).toBeGreaterThanOrEqual(4);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('reads existing store and writes updates via REST API', async () => {
    process.env.UPSTASH_REDIS_REST_URL = 'https://mock.upstash.io';
    process.env.UPSTASH_REDIS_REST_TOKEN = 'tok_123';

    const initial = createInitialLocalStore();
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ result: JSON.stringify(initial) }), { status: 200 }),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ result: 'OK' }), { status: 200 }));

    const loaded = await readRedisStore();
    expect(loaded.places.length).toBe(initial.places.length);
    await writeRedisStore(loaded);
  });
});
