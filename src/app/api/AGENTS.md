# API Routes — Agent Guidelines

## Purpose

REST API handlers under `src/app/api/` serving public trip/calendar data and protected `/admin` authentication, upload, sync, and deletion operations.

## Key Files

| File | Role |
|---|---|
| `admin/auth/route.ts` | Session status (`GET`), optional local access-key login (`POST`), and logout (`DELETE`) |
| `admin/auth/google/route.ts` | Initiates Google OAuth 2.0 + PKCE flow with signed transaction cookie |
| `admin/auth/google/callback/route.ts` | Verifies Google ID token, enforces email allowlist, sets `__Host-` session cookie |
| `admin/media/[id]/route.ts` | Deletes a single photo from DB and blob/local storage |
| `admin/trips/[id]/route.ts` | Deletes a trip folder and all cascading moments/media |
| `admin/library/route.ts` | Clears all library data (`{ confirm: 'DELETE_ALL' }`) |
| `media/upload/route.ts` | Validates magic bytes, compresses under 500 KB, stores variants, syncs to calendar |
| `trips/route.ts` | Public trip list (`GET`) and admin trip folder creation (`POST`) |
| `calendar/events/route.ts` | Public monthly calendar query (`GET`) |
| `calendar/sync/route.ts` | Admin pending media calendar sync (`POST`) |

## Conventions

- Every mutating admin endpoint (`POST`, `DELETE`, `PATCH`, `PUT`) must call `isTrustedMutationRequest(request)` and `isAdminAuthenticated()` before executing business logic.
- Use `jsonOk()` and `jsonError()` from `@/lib/api/responses` for consistent JSON envelopes.
- Mark admin auth responses with `Cache-Control: private, no-store`.
- Validate route params (`^\d+$` for numeric IDs) and MIME + magic bytes on uploads.
