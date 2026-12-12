import { createInitialLocalStore, type LocalStoreData } from './local-store';

const STORE_KEY = 'abhijit:trips:store:v1';

function getRedisCredentials(): { url: string; token: string } | null {
  const url =
    process.env.UPSTASH_REDIS_REST_URL?.trim() || process.env.KV_REST_API_URL?.trim() || '';
  const token =
    process.env.UPSTASH_REDIS_REST_TOKEN?.trim() || process.env.KV_REST_API_TOKEN?.trim() || '';
  if (!url || !token) return null;
  return { url, token };
}

export function hasUpstashRedisConfigured(): boolean {
  return getRedisCredentials() !== null;
}

async function runRedisCommand<T = unknown>(command: unknown[]): Promise<T> {
  const creds = getRedisCredentials();
  if (!creds) {
    throw new Error('Upstash Redis credentials are not configured.');
  }

  const res = await fetch(creds.url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${creds.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(command),
    cache: 'no-store',
  });

  if (!res.ok) {
    throw new Error(`Upstash Redis HTTP ${res.status}`);
  }

  const payload = (await res.json()) as { result: T; error?: string };
  if (payload.error) {
    throw new Error(payload.error);
  }
  return payload.result;
}

export async function readRedisStore(): Promise<LocalStoreData> {
  const raw = await runRedisCommand<string | null>(['GET', STORE_KEY]);
  if (typeof raw === 'string' && raw.length > 0) {
    return JSON.parse(raw) as LocalStoreData;
  }

  const initial = createInitialLocalStore();
  await writeRedisStore(initial);
  return initial;
}

export async function writeRedisStore(data: LocalStoreData): Promise<void> {
  await runRedisCommand(['SET', STORE_KEY, JSON.stringify(data)]);
}
