'use client';

import { ArrowLeft, MapPin, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { DatePill, PlaceBadge } from '@/components/ui/Badges';
import { OptimizedPicture } from '@/components/ui/OptimizedPicture';
import { TransitionLink } from '@/components/ui/TransitionLink';
import { normalizeGoogleMyMapsUrl } from '@/lib/maps/mymaps';
import type { MediaAssetRecord, TripDetail } from '@/types/trips';
import { GoogleMyMapEmbed } from './GoogleMyMapEmbed';

export function TripDetailClient({ trip }: { trip: TripDetail }) {
  const [activeMedia, setActiveMedia] = useState<MediaAssetRecord | null>(null);
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const parsedMap = normalizeGoogleMyMapsUrl(trip.myMapUrl);
  const hasMap = parsedMap.ok && Boolean(parsedMap.url);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (activeMedia) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [activeMedia]);

  return (
    <div className="space-y-8">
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

      <section className="surface-card overflow-hidden">
        <div className="grid lg:grid-cols-[1.2fr_1fr]">
          <div className="relative aspect-[3/2] lg:aspect-auto lg:min-h-80">
            <OptimizedPicture
              avifUrl={trip.coverAvifUrl}
              webpUrl={trip.coverWebpUrl}
              blurDataUrl={trip.coverBlurDataUrl}
              width={trip.coverWidth}
              height={trip.coverHeight}
              alt={trip.title}
              accentColor={trip.accentColor}
              priority
            />
          </div>

          <div className="flex flex-col justify-between gap-5 p-5 sm:p-8">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold text-white"
                  style={{ backgroundColor: trip.accentColor }}
                >
                  <MapPin className="size-3.5" aria-hidden="true" />
                  Trip Location
                </span>
              </div>

              <h1
                id="trip-detail-heading"
                tabIndex={-1}
                className="hero-display font-extrabold outline-none"
              >
                {trip.title}
              </h1>

              <p className="text-sm sm:text-base" style={{ color: 'var(--text-muted)' }}>
                {trip.summary}
              </p>
            </div>

            <dl
              className="grid grid-cols-3 gap-3 rounded-2xl border p-3.5 text-center"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-elevated)' }}
            >
              <div>
                <dt className="text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
                  Moments
                </dt>
                <dd className="text-lg font-bold">{trip.moments.length}</dd>
              </div>
              <div>
                <dt className="text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
                  Places
                </dt>
                <dd className="text-lg font-bold">{trip.places.length}</dd>
              </div>
              <div>
                <dt className="text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
                  Photos
                </dt>
                <dd className="text-lg font-bold" style={{ color: 'var(--accent)' }}>
                  {trip.photosCount ?? trip.media.length}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      </section>

      {trip.places.length > 0 ? (
        <section aria-labelledby="trip-places-heading" className="space-y-3">
          <h2 id="trip-places-heading" className="section-heading font-bold">
            Places Visited
          </h2>
          <div className="flex flex-wrap gap-2">
            {trip.places.map((place) => (
              <div
                key={place.id}
                className="inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-surface)',
                }}
              >
                <MapPin
                  className="size-3.5"
                  style={{ color: 'var(--accent)' }}
                  aria-hidden="true"
                />
                <span className="font-semibold">{place.name}</span>
                <span style={{ color: 'var(--text-muted)' }}>
                  {place.city}, {place.country}
                </span>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {hasMap ? (
        <section aria-labelledby="trip-map-heading" className="space-y-3">
          <h2 id="trip-map-heading" className="section-heading font-bold">
            Trip Map
          </h2>
          <GoogleMyMapEmbed
            mapUrl={trip.myMapUrl}
            title={trip.title}
            accentColor={trip.accentColor}
          />
        </section>
      ) : null}

      <section aria-labelledby="moments-timeline-heading" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="moments-timeline-heading" className="section-heading font-bold">
            Calendar-Ordered Moments
          </h2>
        </div>

        {trip.moments.length === 0 ? (
          <div
            className="surface-card p-6 text-center text-sm"
            style={{ color: 'var(--text-muted)' }}
          >
            No moments added to this Trip Location yet.
          </div>
        ) : (
          <ol className="space-y-4">
            {trip.moments.map((moment) => (
              <li key={moment.id} className="surface-card p-4 sm:p-6">
                <div className="grid gap-5 md:grid-cols-[1.2fr_1fr]">
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <DatePill startDate={moment.calendarDate} />
                      <PlaceBadge label={moment.placeLabel} />
                    </div>
                    <h3 className="text-lg font-bold">{moment.title}</h3>
                    <p className="text-sm leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                      {moment.story}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-1">
                    {moment.media.map((asset) => (
                      <button
                        key={asset.id}
                        type="button"
                        onClick={() => setActiveMedia(asset)}
                        className="group relative overflow-hidden rounded-xl border text-left"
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
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>

      <dialog
        ref={dialogRef}
        {...({ closedby: 'any' } as Record<string, string>)}
        className="journey-dialog"
        aria-label={activeMedia?.originalFilename ?? 'Photo preview'}
        onClose={() => setActiveMedia(null)}
        onClick={(e) => {
          if (e.target === dialogRef.current) {
            setActiveMedia(null);
          }
        }}
      >
        {activeMedia ? (
          <div className="p-4 sm:p-5">
            <div className="mb-3 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-semibold">{activeMedia.originalFilename}</p>
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  {activeMedia.calendarDate ?? 'Unknown date'}
                  {activeMedia.cameraModel ? ` · ${activeMedia.cameraModel}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveMedia(null)}
                aria-label="Close photo preview"
                className="inline-flex size-8 items-center justify-center rounded-full border"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>
            <div className="overflow-hidden rounded-xl">
              <OptimizedPicture
                avifUrl={activeMedia.avifUrl}
                webpUrl={activeMedia.webpUrl}
                blurDataUrl={activeMedia.blurDataUrl}
                width={activeMedia.width}
                height={activeMedia.height}
                alt={activeMedia.originalFilename}
                priority
              />
            </div>
          </div>
        ) : null}
      </dialog>
    </div>
  );
}
