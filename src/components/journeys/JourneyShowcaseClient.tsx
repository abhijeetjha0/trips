'use client';

import { Compass, MapPinned, Sparkles } from 'lucide-react';
import { useMemo, useState } from 'react';
import { DatePill, PlaceBadge } from '@/components/ui/Badges';
import { OptimizedPicture } from '@/components/ui/OptimizedPicture';
import { TransitionLink } from '@/components/ui/TransitionLink';
import { runWithViewTransition } from '@/components/ui/useViewTransition';
import type { CalendarMonthResponse, PlaceRecord, TripRecord } from '@/types/trips';
import { GenericCalendar } from './GenericCalendar';
import { TripCard } from './TripCard';

interface JourneyShowcaseClientProps {
  trips: TripRecord[];
  places: PlaceRecord[];
  initialCalendar: CalendarMonthResponse;
}

export function JourneyShowcaseClient({
  trips,
  places,
  initialCalendar,
}: JourneyShowcaseClientProps) {
  const [selectedRegion, setSelectedRegion] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState('');

  const regions = useMemo(() => {
    const unique = Array.from(new Set(trips.map((t) => t.region)));
    return ['All', ...unique];
  }, [trips]);

  const filteredTrips = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return trips.filter((trip) => {
      const regionMatch = selectedRegion === 'All' || trip.region === selectedRegion;
      if (!regionMatch) return false;
      if (!q) return true;
      return (
        trip.title.toLowerCase().includes(q) ||
        trip.destination.toLowerCase().includes(q) ||
        trip.summary.toLowerCase().includes(q)
      );
    });
  }, [trips, selectedRegion, searchQuery]);

  const featuredTrip = trips[0] ?? null;

  const handleRegionChange = (region: string) => {
    runWithViewTransition(() => {
      setSelectedRegion(region);
    });
  };

  return (
    <div className="space-y-10">
      {featuredTrip ? (
        <section
          aria-labelledby="hero-journey-heading"
          className="surface-card overflow-hidden"
        >
          <div className="grid items-stretch lg:grid-cols-[1.15fr_1fr]">
            <div className="relative aspect-[3/2] lg:aspect-auto lg:min-h-88">
              <OptimizedPicture
                avifUrl={featuredTrip.coverAvifUrl}
                webpUrl={featuredTrip.coverWebpUrl}
                blurDataUrl={featuredTrip.coverBlurDataUrl}
                width={featuredTrip.coverWidth}
                height={featuredTrip.coverHeight}
                alt={`${featuredTrip.title} in ${featuredTrip.destination}`}
                priority
              />
            </div>

            <div className="flex flex-col justify-between gap-6 p-5 sm:p-8">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold"
                    style={{
                      backgroundColor: 'var(--bg-elevated)',
                      color: 'var(--accent)',
                    }}
                  >
                    <Sparkles className="size-3.5" aria-hidden="true" />
                    Latest Journey
                  </span>
                  <DatePill startDate={featuredTrip.startDate} endDate={featuredTrip.endDate} />
                </div>

                <h1 id="hero-journey-heading" className="hero-display font-extrabold">
                  {featuredTrip.title}
                </h1>

                <p className="text-sm sm:text-base" style={{ color: 'var(--text-muted)' }}>
                  {featuredTrip.summary}
                </p>

                <div className="pt-1">
                  <PlaceBadge label={featuredTrip.destination} />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <TransitionLink
                  href={`/trips/${featuredTrip.slug}`}
                  focusTargetId="trip-detail-heading"
                  className="inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold transition-opacity hover:opacity-90"
                  style={{
                    backgroundColor: 'var(--accent)',
                    color: 'var(--accent-contrast)',
                  }}
                >
                  <Compass className="size-4" aria-hidden="true" />
                  Explore Journey
                </TransitionLink>
                <a
                  href="#calendar"
                  className="inline-flex items-center gap-2 rounded-full border px-4 py-2.5 text-sm font-medium"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-elevated)',
                  }}
                >
                  Jump to Calendar
                </a>
              </div>
            </div>
          </div>
        </section>
      ) : null}

      <GenericCalendar initialData={initialCalendar} />

      <section id="places" aria-labelledby="places-heading" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <MapPinned className="size-5" style={{ color: 'var(--accent)' }} aria-hidden="true" />
            <h2 id="places-heading" className="section-heading font-bold">
              Places &amp; Coordinates Logged
            </h2>
          </div>
          <span className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
            {places.length} places indexed from journey metadata
          </span>
        </div>

        <div className="flex flex-wrap gap-2">
          {places.map((place) => (
            <button
              key={place.id}
              type="button"
              onClick={() =>
                runWithViewTransition(() => {
                  setSelectedRegion('All');
                  setSearchQuery(place.city);
                })
              }
              className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-surface)',
              }}
            >
              <span className="font-semibold">{place.name}</span>
              <span style={{ color: 'var(--text-muted)' }}>
                · {place.city} ({place.visitCount})
              </span>
            </button>
          ))}
        </div>
      </section>

      <section aria-labelledby="trips-grid-heading" className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 id="trips-grid-heading" className="section-heading font-bold">
            All Trip Journeys ({filteredTrips.length})
          </h2>

          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="journey-search" className="sr-only">
              Filter trips by place or keyword
            </label>
            <input
              id="journey-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter place or title..."
              className="rounded-full border px-3.5 py-1.5 text-xs sm:text-sm"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-surface)',
              }}
            />

            <div className="flex flex-wrap gap-1.5">
              {regions.map((region) => {
                const active = selectedRegion === region;
                return (
                  <button
                    key={region}
                    type="button"
                    onClick={() => handleRegionChange(region)}
                    aria-pressed={active}
                    className="rounded-full border px-3 py-1 text-xs font-medium transition-colors"
                    style={{
                      borderColor: active ? 'var(--accent)' : 'var(--border-subtle)',
                      backgroundColor: active ? 'var(--accent)' : 'var(--bg-surface)',
                      color: active ? 'var(--accent-contrast)' : 'var(--text-primary)',
                    }}
                  >
                    {region}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="grid gap-5 md:grid-cols-2">
          {filteredTrips.map((trip) => (
            <TripCard key={trip.id} trip={trip} />
          ))}
        </div>

        {filteredTrips.length === 0 ? (
          <div
            className="surface-card p-8 text-center text-sm"
            style={{ color: 'var(--text-muted)' }}
          >
            No trips matched &ldquo;{searchQuery}&rdquo;.{' '}
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSelectedRegion('All');
              }}
              className="font-semibold underline"
              style={{ color: 'var(--accent)' }}
            >
              Reset filters
            </button>
          </div>
        ) : null}
      </section>
    </div>
  );
}
