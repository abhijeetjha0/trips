'use client';

import {
  CalendarDays,
  ChevronRight,
  Compass,
  LayoutGrid,
  List,
  Lock,
  Map as MapIcon,
  MapPin,
  MapPinned,
  Sparkles,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { DatePill, PlaceBadge } from '@/components/ui/Badges';
import { OptimizedPicture } from '@/components/ui/OptimizedPicture';
import { TransitionLink } from '@/components/ui/TransitionLink';
import { runWithViewTransition } from '@/components/ui/useViewTransition';
import { normalizeGoogleMyMapsUrl } from '@/lib/maps/mymaps';
import type {
  CalendarMonthResponse,
  MediaAssetRecord,
  PlaceRecord,
  TripDetail,
  TripRecord,
} from '@/types/trips';
import { GenericCalendar } from './GenericCalendar';
import { GoogleMyMapEmbed } from './GoogleMyMapEmbed';

interface JourneyShowcaseClientProps {
  trips: TripRecord[];
  folders?: TripDetail[];
  places: PlaceRecord[];
  initialCalendar: CalendarMonthResponse;
}

export function JourneyShowcaseClient({
  trips,
  folders = [],
  places,
  initialCalendar,
}: JourneyShowcaseClientProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [activeTripSlug, setActiveTripSlug] = useState<string | null>(null);
  const [activeDateGroup, setActiveDateGroup] = useState<string | null>(null);
  const [previewMedia, setPreviewMedia] = useState<MediaAssetRecord | null>(null);
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (previewMedia) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [previewMedia]);

  const filteredTrips = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return trips;
    return trips.filter(
      (trip) => trip.title.toLowerCase().includes(q) || trip.summary.toLowerCase().includes(q),
    );
  }, [trips, searchQuery]);

  const locationLookup = useMemo(() => {
    const map = new Map<string, TripDetail>();
    for (const f of folders) {
      map.set(f.slug, f);
    }
    return map;
  }, [folders]);

  const activeLocation = activeTripSlug ? (locationLookup.get(activeTripSlug) ?? null) : null;

  const dateGroups = useMemo(() => {
    if (!activeLocation) return [];
    const map = new Map<
      string,
      {
        date: string;
        placeLabels: string[];
        moments: TripDetail['moments'];
        photos: MediaAssetRecord[];
      }
    >();
    for (const m of activeLocation.moments) {
      const existing = map.get(m.calendarDate) ?? {
        date: m.calendarDate,
        placeLabels: [],
        moments: [],
        photos: [],
      };
      existing.moments.push(m);
      if (m.placeLabel && !existing.placeLabels.includes(m.placeLabel)) {
        existing.placeLabels.push(m.placeLabel);
      }
      for (const photo of m.media) {
        existing.photos.push(photo);
      }
      map.set(m.calendarDate, existing);
    }
    return Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date));
  }, [activeLocation]);

  const activeDateBucket = useMemo(() => {
    if (!activeDateGroup) return null;
    return dateGroups.find((g) => g.date === activeDateGroup) ?? null;
  }, [dateGroups, activeDateGroup]);

  const featuredTrip = trips[0] ?? null;

  return (
    <div className="space-y-10">
      {featuredTrip ? (
        <section aria-labelledby="hero-journey-heading" className="surface-card overflow-hidden">
          <div className="grid items-stretch lg:grid-cols-[1.15fr_1fr]">
            <div className="relative aspect-[3/2] lg:aspect-auto lg:min-h-88">
              <OptimizedPicture
                avifUrl={featuredTrip.coverAvifUrl}
                webpUrl={featuredTrip.coverWebpUrl}
                blurDataUrl={featuredTrip.coverBlurDataUrl}
                width={featuredTrip.coverWidth}
                height={featuredTrip.coverHeight}
                alt={featuredTrip.title}
                accentColor={featuredTrip.accentColor}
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
                    Featured Trip Location
                  </span>
                </div>

                <h1 id="hero-journey-heading" className="hero-display font-extrabold">
                  {featuredTrip.title}
                </h1>

                <p className="text-sm sm:text-base" style={{ color: 'var(--text-muted)' }}>
                  {featuredTrip.summary}
                </p>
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
                  Explore Trip Location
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
      ) : (
        <section
          aria-labelledby="empty-library-heading"
          className="surface-card flex flex-col items-center justify-center gap-4 p-8 text-center sm:p-12"
        >
          <div
            className="inline-flex size-14 items-center justify-center rounded-2xl"
            style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--accent)' }}
          >
            <MapPinned className="size-7" aria-hidden="true" />
          </div>
          <div className="max-w-lg space-y-2">
            <h1 id="empty-library-heading" className="hero-display font-extrabold">
              Abhijit&apos;s Trip Library
            </h1>
            <p className="text-sm sm:text-base" style={{ color: 'var(--text-muted)' }}>
              No Trip Locations or photos have been uploaded yet. Sign in to the Admin panel to
              create Trip Locations and add photos by calendar date.
            </p>
          </div>
          <TransitionLink
            href="/admin"
            className="inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold transition-opacity hover:opacity-90"
            style={{
              backgroundColor: 'var(--accent)',
              color: 'var(--accent-contrast)',
            }}
          >
            <Lock className="size-4" aria-hidden="true" />
            Open Admin Panel
          </TransitionLink>
        </section>
      )}

      {/* Location-wise File Explorer UI */}
      <section aria-labelledby="trips-grid-heading" className="surface-card p-4 sm:p-6">
        <div
          className="flex flex-col gap-3 border-b pb-4 sm:flex-row sm:items-center sm:justify-between"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div>
            <div
              className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider"
              style={{ color: 'var(--accent)' }}
            >
              <MapPinned className="size-4" aria-hidden="true" />
              <span>Location Explorer</span>
            </div>
            <h2 id="trips-grid-heading" className="section-heading mt-1 font-bold">
              Trip Locations ({filteredTrips.length})
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="journey-search" className="sr-only">
              Filter Trip Locations
            </label>
            <input
              id="journey-search"
              type="search"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setActiveTripSlug(null);
                setActiveDateGroup(null);
              }}
              placeholder="Filter Trip Locations..."
              className="rounded-full border px-3.5 py-1.5 text-xs sm:text-sm"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-elevated)',
              }}
            />

            <div
              className="inline-flex rounded-full border p-0.5"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                aria-label="Grid view"
                aria-pressed={viewMode === 'grid'}
                className="inline-flex size-7 items-center justify-center rounded-full transition-colors"
                style={{
                  backgroundColor: viewMode === 'grid' ? 'var(--accent)' : 'transparent',
                  color: viewMode === 'grid' ? 'var(--accent-contrast)' : 'var(--text-muted)',
                }}
              >
                <LayoutGrid className="size-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                aria-label="List view"
                aria-pressed={viewMode === 'list'}
                className="inline-flex size-7 items-center justify-center rounded-full transition-colors"
                style={{
                  backgroundColor: viewMode === 'list' ? 'var(--accent)' : 'transparent',
                  color: viewMode === 'list' ? 'var(--accent-contrast)' : 'var(--text-muted)',
                }}
              >
                <List className="size-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>

        {/* Breadcrumb Bar */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <nav
            aria-label="Trip Location breadcrumbs"
            className="flex flex-wrap items-center gap-1 text-xs"
          >
            <button
              type="button"
              onClick={() => {
                setActiveTripSlug(null);
                setActiveDateGroup(null);
              }}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 font-semibold hover:underline"
              style={{
                backgroundColor: activeTripSlug === null ? 'var(--bg-elevated)' : 'transparent',
                color: activeTripSlug === null ? 'var(--accent)' : 'var(--text-muted)',
              }}
            >
              <MapPin className="size-3.5" aria-hidden="true" />
              Trip Locations
            </button>
            {activeLocation ? (
              <>
                <ChevronRight
                  className="size-3.5"
                  style={{ color: 'var(--text-muted)' }}
                  aria-hidden="true"
                />
                <button
                  type="button"
                  onClick={() => setActiveDateGroup(null)}
                  className="rounded-lg px-2 py-1 font-semibold hover:underline"
                  style={{
                    backgroundColor:
                      activeDateGroup === null ? 'var(--bg-elevated)' : 'transparent',
                    color: activeDateGroup === null ? 'var(--accent)' : 'var(--text-muted)',
                  }}
                >
                  {activeLocation.title}
                </button>
              </>
            ) : null}
            {activeDateBucket ? (
              <>
                <ChevronRight
                  className="size-3.5"
                  style={{ color: 'var(--text-muted)' }}
                  aria-hidden="true"
                />
                <span
                  className="rounded-lg px-2 py-1 font-semibold"
                  style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--accent)' }}
                >
                  {activeDateBucket.date}
                </span>
              </>
            ) : null}
          </nav>
        </div>

        {/* Explorer Body */}
        <div className="mt-5 grid gap-5 lg:grid-cols-[240px_1fr]">
          {/* Left Tree Sidebar */}
          <aside
            aria-label="Trip Location tree"
            className="rounded-2xl border p-3"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-elevated)',
            }}
          >
            <p
              className="px-2 pb-2 text-[11px] font-semibold uppercase tracking-wider"
              style={{ color: 'var(--text-muted)' }}
            >
              Trip Locations
            </p>
            {filteredTrips.length === 0 ? (
              <p className="px-2 py-3 text-xs" style={{ color: 'var(--text-muted)' }}>
                No Trip Locations found.
              </p>
            ) : (
              <ul className="space-y-1 text-xs">
                {filteredTrips.map((trip) => {
                  const isOpen = activeTripSlug === trip.slug;
                  const detail = locationLookup.get(trip.slug);
                  const dates = detail
                    ? Array.from(new Set(detail.moments.map((m) => m.calendarDate))).sort()
                    : [];

                  return (
                    <li key={trip.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTripSlug(isOpen ? null : trip.slug);
                          setActiveDateGroup(null);
                        }}
                        className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left font-medium transition-colors"
                        style={{
                          backgroundColor: isOpen
                            ? 'color-mix(in srgb, var(--accent) 14%, var(--bg-surface))'
                            : 'transparent',
                          color: isOpen ? 'var(--accent)' : 'var(--text-primary)',
                        }}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <MapPin className="size-4 shrink-0" aria-hidden="true" />
                          <span className="truncate">{trip.title}</span>
                        </span>
                        <span
                          className="shrink-0 text-[10px]"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {trip.photosCount ?? 0}
                        </span>
                      </button>

                      {isOpen && dates.length > 0 ? (
                        <ul
                          className="mt-1 ml-4 space-y-0.5 border-l pl-2"
                          style={{ borderColor: 'var(--border-subtle)' }}
                        >
                          {dates.map((d) => (
                            <li key={d}>
                              <button
                                type="button"
                                onClick={() => setActiveDateGroup(d)}
                                className="flex w-full items-center gap-1.5 rounded-md px-2 py-1 text-left text-[11px]"
                                style={{
                                  backgroundColor:
                                    activeDateGroup === d ? 'var(--bg-surface)' : 'transparent',
                                  fontWeight: activeDateGroup === d ? 600 : 400,
                                }}
                              >
                                <CalendarDays
                                  className="size-3 shrink-0"
                                  style={{ color: 'var(--accent)' }}
                                  aria-hidden="true"
                                />
                                <span>{d}</span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </aside>

          {/* Right Explorer Content */}
          <div className="min-w-0">
            {activeTripSlug === null ? (
              filteredTrips.length === 0 ? (
                <div
                  className="rounded-2xl border border-dashed p-8 text-center text-sm"
                  style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
                >
                  {searchQuery ? (
                    <>
                      No Trip Locations matched &ldquo;{searchQuery}&rdquo;.{' '}
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        className="font-semibold underline"
                        style={{ color: 'var(--accent)' }}
                      >
                        Reset filters
                      </button>
                    </>
                  ) : (
                    'No Trip Locations yet.'
                  )}
                </div>
              ) : viewMode === 'grid' ? (
                <div className="grid gap-4 sm:grid-cols-2">
                  {filteredTrips.map((trip) => (
                    <article
                      key={trip.id}
                      className="surface-card interactive-lift overflow-hidden"
                    >
                      <div className="relative aspect-[3/2] overflow-hidden">
                        <OptimizedPicture
                          avifUrl={trip.coverAvifUrl}
                          webpUrl={trip.coverWebpUrl}
                          blurDataUrl={trip.coverBlurDataUrl}
                          width={trip.coverWidth}
                          height={trip.coverHeight}
                          alt={trip.title}
                          accentColor={trip.accentColor}
                        />
                      </div>

                      <div className="space-y-3 p-4">
                        <div>
                          <h3 className="flex items-center gap-2 text-base font-bold">
                            <MapPin
                              className="size-4 shrink-0"
                              style={{ color: trip.accentColor || 'var(--accent)' }}
                              aria-hidden="true"
                            />
                            <span className="truncate">{trip.title}</span>
                          </h3>
                          <p
                            className="mt-1 line-clamp-2 text-xs leading-relaxed"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            {trip.summary}
                          </p>
                        </div>

                        <div
                          className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs"
                          style={{ borderColor: 'var(--border-subtle)' }}
                        >
                          <span
                            className="inline-flex items-center gap-1.5"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            <span>
                              {trip.momentsCount ?? 0} moments · {trip.photosCount ?? 0} photos
                            </span>
                            {(() => {
                              const parsedMap = normalizeGoogleMyMapsUrl(trip.myMapUrl);
                              if (!parsedMap.ok || !parsedMap.url) return null;
                              return (
                                <span
                                  className="inline-flex items-center gap-0.5 font-semibold"
                                  style={{ color: 'var(--accent)' }}
                                >
                                  · <MapIcon className="size-3" aria-hidden="true" /> Map
                                </span>
                              );
                            })()}
                          </span>
                          <div className="flex items-center gap-2">
                            {locationLookup.has(trip.slug) ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveTripSlug(trip.slug);
                                  setActiveDateGroup(null);
                                }}
                                className="rounded-full border px-2.5 py-1 text-[11px] font-semibold"
                                style={{ borderColor: 'var(--border-subtle)' }}
                              >
                                Browse Location
                              </button>
                            ) : null}
                            <TransitionLink
                              href={`/trips/${trip.slug}`}
                              focusTargetId="trip-detail-heading"
                              className="rounded-full px-2.5 py-1 text-[11px] font-semibold"
                              style={{
                                backgroundColor: 'var(--accent)',
                                color: 'var(--accent-contrast)',
                              }}
                            >
                              Open
                            </TransitionLink>
                          </div>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              ) : (
                <div
                  className="divide-y rounded-2xl border"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  {filteredTrips.map((trip) => (
                    <div
                      key={trip.id}
                      className="flex flex-wrap items-center justify-between gap-3 p-3.5"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          if (locationLookup.has(trip.slug)) {
                            setActiveTripSlug(trip.slug);
                            setActiveDateGroup(null);
                          }
                        }}
                        className="flex min-w-0 flex-1 items-center gap-3 text-left"
                      >
                        <MapPin
                          className="size-6 shrink-0"
                          style={{ color: trip.accentColor || 'var(--accent)' }}
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold">{trip.title}</p>
                          <p className="truncate text-xs" style={{ color: 'var(--text-muted)' }}>
                            {trip.summary}
                          </p>
                        </div>
                      </button>
                      <div className="flex items-center gap-3 text-xs">
                        <span style={{ color: 'var(--text-muted)' }}>
                          {trip.photosCount ?? 0} photos
                        </span>
                        <TransitionLink
                          href={`/trips/${trip.slug}`}
                          className="font-semibold hover:underline"
                          style={{ color: 'var(--accent)' }}
                        >
                          View Story →
                        </TransitionLink>
                      </div>
                    </div>
                  ))}
                </div>
              )
            ) : activeLocation && activeDateBucket === null ? (
              <div className="space-y-4">
                <div
                  className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border p-4"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-elevated)',
                  }}
                >
                  <div>
                    <h3 className="text-base font-bold">{activeLocation.title}</h3>
                    <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                      {activeLocation.summary}
                    </p>
                  </div>
                  <TransitionLink
                    href={`/trips/${activeLocation.slug}`}
                    className="rounded-full px-3.5 py-1.5 text-xs font-semibold"
                    style={{
                      backgroundColor: 'var(--accent)',
                      color: 'var(--accent-contrast)',
                    }}
                  >
                    Full Trip Story →
                  </TransitionLink>
                </div>

                {(() => {
                  const parsed = normalizeGoogleMyMapsUrl(activeLocation.myMapUrl);
                  if (!parsed.ok || !parsed.url) return null;
                  return (
                    <GoogleMyMapEmbed
                      mapUrl={parsed.url}
                      title={activeLocation.title}
                      accentColor={activeLocation.accentColor}
                      compact
                    />
                  );
                })()}

                {dateGroups.length === 0 ? (
                  <p className="py-8 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                    This Trip Location has no dated moments yet.
                  </p>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {dateGroups.map((group) => (
                      <button
                        key={group.date}
                        type="button"
                        onClick={() => setActiveDateGroup(group.date)}
                        className="flex items-center justify-between gap-3 rounded-2xl border p-3.5 text-left transition-colors hover:border-[var(--accent)]"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          backgroundColor: 'var(--bg-elevated)',
                        }}
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <CalendarDays
                            className="size-7 shrink-0"
                            style={{ color: activeLocation.accentColor || 'var(--accent)' }}
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <p className="text-sm font-semibold">{group.date}</p>
                            <p className="truncate text-xs" style={{ color: 'var(--text-muted)' }}>
                              {group.placeLabels[0] ?? activeLocation.title}
                            </p>
                          </div>
                        </div>
                        <span
                          className="shrink-0 text-xs font-medium"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {group.photos.length} photo{group.photos.length === 1 ? '' : 's'}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : activeDateBucket ? (
              <div className="space-y-4">
                {activeDateBucket.moments.map((moment) => (
                  <div
                    key={moment.id}
                    className="rounded-2xl border p-4"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-elevated)',
                    }}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <DatePill startDate={moment.calendarDate} />
                      <PlaceBadge label={moment.placeLabel} />
                    </div>
                    <h3 className="mt-2 text-base font-bold">{moment.title}</h3>
                    <p
                      className="mt-1 text-xs leading-relaxed"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {moment.story}
                    </p>
                    {moment.media.length > 0 ? (
                      <div className="mt-3 grid gap-3 sm:grid-cols-2 md:grid-cols-3">
                        {moment.media.map((asset) => (
                          <button
                            key={asset.id}
                            type="button"
                            onClick={() => setPreviewMedia(asset)}
                            className="overflow-hidden rounded-xl border text-left"
                            style={{ borderColor: 'var(--border-subtle)' }}
                          >
                            <div className="aspect-[3/2]">
                              <OptimizedPicture
                                avifUrl={asset.avifThumbUrl}
                                webpUrl={asset.webpThumbUrl}
                                blurDataUrl={asset.blurDataUrl}
                                width={asset.width}
                                height={asset.height}
                                alt={`${moment.title} — ${asset.originalFilename}`}
                              />
                            </div>
                          </button>
                        ))}
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        </div>
      </section>

      <GenericCalendar initialData={initialCalendar} />

      {places.length > 0 ? (
        <section id="places" aria-labelledby="places-heading" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <MapPinned className="size-5" style={{ color: 'var(--accent)' }} aria-hidden="true" />
              <h2 id="places-heading" className="section-heading font-bold">
                Places Logged
              </h2>
            </div>
            <span className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
              {places.length} place{places.length === 1 ? '' : 's'}
            </span>
          </div>

          <div className="flex flex-wrap gap-2">
            {places.map((place) => (
              <button
                key={place.id}
                type="button"
                onClick={() =>
                  runWithViewTransition(() => {
                    setSearchQuery(place.name);
                    setActiveTripSlug(null);
                    setActiveDateGroup(null);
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
      ) : null}

      <dialog
        ref={dialogRef}
        {...({ closedby: 'any' } as Record<string, string>)}
        className="journey-dialog"
        aria-label={previewMedia?.originalFilename ?? 'Photo preview'}
        onClose={() => setPreviewMedia(null)}
        onClick={(e) => {
          if (e.target === dialogRef.current) {
            setPreviewMedia(null);
          }
        }}
      >
        {previewMedia ? (
          <div className="p-4 sm:p-5">
            <div className="mb-3 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-semibold">{previewMedia.originalFilename}</p>
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  {previewMedia.calendarDate ?? 'Unknown date'}
                  {previewMedia.cameraModel ? ` · ${previewMedia.cameraModel}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewMedia(null)}
                aria-label="Close photo preview"
                className="inline-flex size-8 items-center justify-center rounded-full border"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>
            <div className="overflow-hidden rounded-xl">
              <OptimizedPicture
                avifUrl={previewMedia.avifUrl}
                webpUrl={previewMedia.webpUrl}
                blurDataUrl={previewMedia.blurDataUrl}
                width={previewMedia.width}
                height={previewMedia.height}
                alt={previewMedia.originalFilename}
                priority
              />
            </div>
          </div>
        ) : null}
      </dialog>
    </div>
  );
}
