import { ArrowLeft, Map as MapIcon } from 'lucide-react';
import { GoogleMyMapEmbed } from '@/components/journeys/GoogleMyMapEmbed';
import { TransitionLink } from '@/components/ui/TransitionLink';
import { getVisitedMapUrl } from '@/db/repository';
import { normalizeGoogleMyMapsUrl } from '@/lib/maps/mymaps';

export const revalidate = 300;

export default async function PlacesMapPage() {
  const visitedMapUrl = await getVisitedMapUrl();
  const parsedMap = normalizeGoogleMyMapsUrl(visitedMapUrl);
  const hasMap = parsedMap.ok && Boolean(parsedMap.url);

  return (
    <div className="space-y-6">
      <div>
        <TransitionLink
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-semibold hover:underline"
          style={{ color: 'var(--accent)' }}
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          Back to Trip Locations &amp; Calendar
        </TransitionLink>
      </div>

      <section aria-labelledby="visited-map-page-heading" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div
              className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider"
              style={{ color: 'var(--accent)' }}
            >
              <MapIcon className="size-4" aria-hidden="true" />
              <span>Google My Maps</span>
            </div>
            <h1
              id="visited-map-page-heading"
              tabIndex={-1}
              className="hero-display font-extrabold outline-none"
            >
              Places Visited Map
            </h1>
            <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
              A single interactive map of all places visited across every journey.
            </p>
          </div>
        </div>

        {hasMap ? (
          <GoogleMyMapEmbed mapUrl={parsedMap.url} title="All Places Visited" tall />
        ) : (
          <div
            className="surface-card flex flex-col items-center justify-center gap-3 p-10 text-center"
            style={{ color: 'var(--text-muted)' }}
          >
            <MapIcon className="size-8" style={{ color: 'var(--accent)' }} aria-hidden="true" />
            <p className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
              Places Visited Map is not linked yet
            </p>
            <p className="max-w-md text-xs">
              Once the owner embeds their Google My Maps URL in Admin, all visited places will be
              viewable here.
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
