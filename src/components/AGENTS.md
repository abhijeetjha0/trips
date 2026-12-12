# UI Components — Agent Guidelines

## Purpose

Client and presentational components for the folder-style trip showcase, calendar explorer, and `/admin` control panel.

## Key Files

| File | Role |
|---|---|
| `journeys/JourneyShowcaseClient.tsx` | Folder tree + breadcrumb explorer, region/search filters, lightbox dialog, and calendar |
| `journeys/GenericCalendar.tsx` | Interactive monthly calendar fetching `/api/calendar/events` |
| `journeys/TripDetailClient.tsx` | Trip header, places visited, calendar-ordered moments, and photo preview dialog |
| `admin/AdminClient.tsx` | Google Sign-In gate, DB/media quota cards, calendar photo uploader, file manager, and delete modals |
| `ui/OptimizedPicture.tsx` | `<picture>` renderer with graceful empty-cover placeholder |
| `ui/SiteHeader.tsx` | Sticky header with responsive mobile drawer and `/admin` link |

## Conventions

- Do not display compression stats, byte savings, or format marketing on public viewer components (`journeys/` or `ui/`).
- Use native `<dialog>` with `showModal()` and spread `{...({ closedby: 'any' } as Record<string, string>)}` for TypeScript compatibility.
- Associate every form input with an explicit `<label htmlFor="...">`.
