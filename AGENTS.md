# Project Agent Guidelines

## Project Overview

Abhijit's Trip Journeys is a folder-organized travel photo library and calendar journal built on Next.js App Router, Drizzle ORM, Neon Postgres, and Vercel Blob. Visitors browse trips by folder hierarchy and calendar date; the owner (`abhijeetjha0@gmail.com`) manages uploads and database cleanup from `/admin`.

## Tech Stack

- **Language**: TypeScript 5 (`strict` mode)
- **Framework**: Next.js 16 (App Router, React 19)
- **Styling**: Tailwind CSS v4 + CSS custom properties (`src/app/globals.css`)
- **Database**: Neon Serverless Postgres + Drizzle ORM (with Upstash Redis / `.data/trips-store.json` fallback)
- **Media**: `sharp` (< 500 KB output enforcement), `exifr`, `@vercel/blob`
- **Package Manager**: npm (`package-lock.json`)
- **Test Framework**: Vitest + React Testing Library (`vitest.config.ts`)

## Global Conventions

- Never commit secrets, hardcoded passcodes, or fake seed data. Production auth fails closed if `AUTH_SECRET` is missing.
- Keep public viewer pages free of internal compression metrics, raw byte ratios, or optimization marketing copy; storage metrics belong strictly in `/admin`.
- Every uploaded image variant served for display (`avifBuffer`, `webpBuffer`) must remain under 500 KB (`MAX_PHOTO_BYTES = 490_000`) and have EXIF/GPS metadata stripped from the encoded image file.
- Use native `<dialog>` elements with `showModal()` for modals and confirmations, and follow ESLint (`eslint.config.mjs`) and Prettier (`.prettierrc`) rules.
- Run `npm run lint` and `npm test` after making changes.

## Modular Guidelines

This project uses folder-scoped `AGENTS.md` files. Always check for and follow the nearest `AGENTS.md` when working inside a subdirectory.

## Directory Guide

| Directory | Purpose |
|---|---|
| `src/app/` | Next.js App Router pages, layout, global CSS, and API route handlers |
| `src/app/api/` | REST endpoints for public calendar/trips and authenticated admin operations |
| `src/components/` | React UI components (`journeys/`, `admin/`, `ui/`) |
| `src/db/` | Drizzle schema, Postgres bootstrap, KV/local fallbacks, and repository queries |
| `src/lib/` | Auth/security helpers, image compression/EXIF/storage, caching, and geocoding |
| `src/types/` | Shared TypeScript domain interfaces (`src/types/trips.ts`) |
