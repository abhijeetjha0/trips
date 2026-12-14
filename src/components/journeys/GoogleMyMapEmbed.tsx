'use client';

import { ExternalLink, Map as MapIcon } from 'lucide-react';
import { getGoogleMyMapsViewerUrl, normalizeGoogleMyMapsUrl } from '@/lib/maps/mymaps';

interface GoogleMyMapEmbedProps {
  mapUrl: string | null | undefined;
  title: string;
  accentColor?: string;
  compact?: boolean;
  tall?: boolean;
}

export function GoogleMyMapEmbed({
  mapUrl,
  title,
  accentColor,
  compact = false,
  tall = false,
}: GoogleMyMapEmbedProps) {
  const parsed = normalizeGoogleMyMapsUrl(mapUrl);
  if (!parsed.ok || !parsed.url) {
    return null;
  }

  const viewerUrl = getGoogleMyMapsViewerUrl(parsed.url);

  return (
    <div className="surface-card overflow-hidden">
      <div
        className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3"
        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-elevated)' }}
      >
        <div className="flex min-w-0 items-center gap-2">
          <MapIcon
            className="size-4 shrink-0"
            style={{ color: accentColor || 'var(--accent)' }}
            aria-hidden="true"
          />
          <span className="truncate text-xs font-semibold sm:text-sm">
            {title} — Interactive Map
          </span>
        </div>

        {viewerUrl ? (
          <a
            href={viewerUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors hover:opacity-85"
            style={{ borderColor: 'var(--border-subtle)', color: 'var(--accent)' }}
          >
            <span>Open in Google Maps</span>
            <span className="sr-only"> (opens in a new tab)</span>
            <ExternalLink className="size-3" aria-hidden="true" />
          </a>
        ) : null}
      </div>

      <div
        className={
          compact
            ? 'h-64 w-full sm:h-72'
            : tall
              ? 'h-[65vh] min-h-[420px] w-full'
              : 'h-80 w-full sm:h-[420px]'
        }
      >
        <iframe
          title={`${title} — Google My Maps`}
          src={parsed.url}
          loading="lazy"
          referrerPolicy="strict-origin-when-cross-origin"
          allowFullScreen
          className="h-full w-full border-0"
        />
      </div>
    </div>
  );
}
