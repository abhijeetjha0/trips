# Abhijit's Trip Journeys

A personal, folder-organized travel photo library and calendar journal built with Next.js App Router, Drizzle ORM, Neon Postgres, and Vercel Blob.

## Features

- **Location-Wise Trip Explorer (`/`, `/trips/[slug]`)**: Browse journeys organized by **Trip Location** (`Trip Locations / Location Name / YYYY-MM-DD / Photos`) with grid/list toggle, search, and native `<dialog>` photo previews.
- **Interactive Calendar View**: Explore trips and daily moments by month and day, automatically grouped from photo capture dates and locations.
- **Secured Admin Panel (`/admin`)**:
  - **Google Sign-In (OIDC + PKCE)** locked exclusively to `abhijeetjha0@gmail.com` (verified via RS256 Google JWKS signature, nonce, state, and email allowlist).
  - **Auto-Scanned Photo Metadata & Click-to-Pick**: Selecting photos automatically scans EXIF date, GPS, and camera metadata; clicking a photo picks its metadata into the upload form. If a photo's date is unknown or showing today, the panel autofills a best-guess date and asks the admin to tag or confirm the right date.
  - **Automatic Under-500 KB Sizing with Preserved Metadata**: Uploaded images are validated via magic bytes, encoded under 500 KB each, and preserve EXIF metadata inside the compressed image files.
  - **Storage Telemetry & DB Cleanup**: View photo count, total photo size, and live DB / media storage usage against free-tier limits (`512 MB` Neon Postgres / `1 GB` Vercel Blob), with delete controls for individual photos, Trip Locations, or clearing all library data.

## Tech Stack

- **Framework**: Next.js 16 (App Router, React 19, TypeScript)
- **Styling**: Tailwind CSS v4 + CSS custom properties (`light-dark()`)
- **Database**: Neon Serverless Postgres + Drizzle ORM (with Upstash Redis or local JSON store fallback when `DATABASE_URL` is unset)
- **Media Storage & Processing**: Vercel Blob (or local `public/uploads/` when `BLOB_READ_WRITE_TOKEN` is unset), `sharp`, `exifr`
- **Testing**: Vitest + React Testing Library

## Getting Started

1. **Install dependencies**:
   ```bash
   npm install
   ```

2. **Configure environment variables**:
   Copy `.env.example` to `.env.local` and fill in your credentials:
   ```bash
   cp .env.example .env.local
   ```
   - `AUTH_SECRET`: 32+ byte random hex string (`openssl rand -hex 32`). Required in production.
   - `GOOGLE_CLIENT_ID` & `GOOGLE_CLIENT_SECRET`: Google Cloud OAuth 2.0 Web Client credentials with authorized redirect URI:
     - Local: `http://localhost:3000/api/admin/auth/google/callback`
     - Production: `https://<your-domain>/api/admin/auth/google/callback`
   - `ADMIN_EMAIL`: Defaults to `abhijeetjha0@gmail.com`.
   - `ADMIN_ACCESS_KEY` *(optional, local convenience)*: 16+ character secret if you want key-based sign-in locally before configuring Google OAuth.
   - `DATABASE_URL` *(optional locally)*: Neon Postgres connection string. Without it, data persists in `.data/trips-store.json`.
   - `BLOB_READ_WRITE_TOKEN` *(optional locally)*: Vercel Blob token. Without it, uploaded images are stored in `public/uploads/`.

3. **Run development server**:
   ```bash
   npm run dev
   ```
   Open `http://localhost:3000` for the showcase and `http://localhost:3000/admin` for the admin panel.

## Available Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start Next.js dev server with Turbopack |
| `npm run build` | Build production bundle |
| `npm run start` | Start production server |
| `npm run lint` | Run ESLint and TypeScript typecheck (`tsc --noEmit`) |
| `npm run test` | Run Vitest unit and integration tests |
| `npm run test:coverage` | Run Vitest with V8 coverage report |
| `npm run db:push` | Push Drizzle schema to Neon Postgres |
| `npm run db:generate` | Generate Drizzle SQL migrations |

## Security Highlights

- Zero hardcoded fallback secrets; production fails closed if `AUTH_SECRET` is missing or short.
- Google OAuth 2.0 Authorization Code flow with PKCE (`S256`), signed `HttpOnly` `SameSite=Lax` transaction cookies, state/nonce verification, and cryptographic RS256 ID token verification against Google JWKS.
- Session cookies use `__Host-` prefix in production HTTPS (`HttpOnly`, `Secure`, `SameSite=Lax`, 12-hour expiry).
- Origin + `Sec-Fetch-Site` CSRF validation on all mutating admin endpoints, sliding-window rate limiting on auth endpoints, and `Clear-Site-Data` on sign-out.
- Server-side raster image magic-byte verification (rejects SVG/HTML payloads), `sharp` pixel limits, and full EXIF/GPS stripping from published image files.
- Strict security headers (`Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, `Cross-Origin-Resource-Policy`, and `HSTS` in production).

## License

MIT — see [LICENSE](./LICENSE).
