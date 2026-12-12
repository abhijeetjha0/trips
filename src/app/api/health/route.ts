import { hasDatabaseConfigured } from '@/db';
import { hasUpstashRedisConfigured } from '@/db/redis-store';
import { jsonOk } from '@/lib/api/responses';

export async function GET() {
  const database = hasDatabaseConfigured()
    ? 'neon-postgres'
    : hasUpstashRedisConfigured()
      ? 'upstash-redis'
      : 'local-store';

  return jsonOk({
    ok: true,
    database,
    storage: process.env.BLOB_READ_WRITE_TOKEN ? 'vercel-blob' : 'local-uploads',
    timestamp: new Date().toISOString(),
  });
}
