# Libraries & Utilities — Agent Guidelines

## Purpose

Core domain utilities for authentication, CSRF/rate-limit security, media compression/EXIF/storage, caching, and reverse geocoding.

## Key Files

| File | Role |
|---|---|
| `auth/admin.ts` | Signed session tokens, timing-safe comparisons, and `abhijeetjha0@gmail.com` allowlist |
| `auth/google.ts` | Google OAuth 2.0 + PKCE transaction signing and RS256 JWKS ID token verification |
| `auth/security.ts` | Origin / `Sec-Fetch-Site` CSRF guard, sliding-window rate limiter, safe site origin resolution |
| `media/compress.ts` | Magic-byte validation, SVG blocking, EXIF metadata preservation, and `< 500 KB` image encoding |
| `media/exif.ts` | Safe `exifr` date, GPS, and camera extraction with fallback parsing |
| `media/storage.ts` | Vercel Blob and local `public/uploads/` write, path-safe delete, and quota measurement |
| `cache.ts` | `withJourneyCache()` and `invalidateJourneyCaches()` wrappers |

## Conventions

- Never introduce default/hardcoded fallback secrets in `auth/`.
- Reject SVG/XML/HTML magic bytes in `isSupportedImageMagicBytes()`.
- Guard local file deletions in `storage.ts` with resolved prefix checks against `public/uploads/` to prevent path traversal.
