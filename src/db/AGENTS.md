# Database Layer — Agent Guidelines

## Purpose

Persistence layer supporting Neon Serverless Postgres (via Drizzle ORM) with automatic fallback to Upstash Redis or `.data/trips-store.json` when `DATABASE_URL` is absent.

## Key Files

| File | Role |
|---|---|
| `schema.ts` | Drizzle PostgreSQL table definitions (`trips`, `places`, `moments`, `media_assets`, `calendar_sync_runs`) |
| `index.ts` | Neon HTTP Drizzle client and `hasDatabaseConfigured()` check |
| `bootstrap.ts` | Idempotent `CREATE TABLE IF NOT EXISTS` DDL bootstrap (no example seed insertion) |
| `local-store.ts` | Empty-initial JSON store fallback for local development and tests |
| `redis-store.ts` | Upstash REST Redis fallback when `UPSTASH_REDIS_REST_URL` is configured |
| `repository.ts` | All query, sync, storage-quota, and deletion operations with Next.js cache invalidation |

## Conventions

- Every mutation in `repository.ts` must work identically across Postgres, Redis, and local-store modes and call `invalidateJourneyCaches()` upon completion.
- Keep `bootstrap.ts` strictly schema-only — do not auto-seed placeholder trips or images.
- When deleting media assets or trips, always clean up stored files via `deleteStoredMediaVariants()` in `@/lib/media/storage`.
- Never interpolate user values into raw SQL; use Drizzle query builders or `neon` tagged templates.
