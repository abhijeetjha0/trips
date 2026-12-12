'use client';

import { Camera, MapPin } from 'lucide-react';
import { DatePill } from '@/components/ui/Badges';
import { OptimizedPicture } from '@/components/ui/OptimizedPicture';
import { TransitionLink } from '@/components/ui/TransitionLink';
import type { TripRecord } from '@/types/trips';

export function TripCard({ trip }: { trip: TripRecord }) {
  return (
    <article className="trip-card-shell surface-card interactive-lift overflow-hidden">
      <TransitionLink
        href={`/trips/${trip.slug}`}
        focusTargetId="trip-detail-heading"
        className="trip-card-inner block h-full"
      >
        <div className="relative aspect-[3/2] overflow-hidden">
          <OptimizedPicture
            avifUrl={trip.coverAvifUrl}
            webpUrl={trip.coverWebpUrl}
            blurDataUrl={trip.coverBlurDataUrl}
            width={trip.coverWidth}
            height={trip.coverHeight}
            alt={`${trip.title} — ${trip.destination}`}
          />
          <span
            className="absolute top-3 left-3 rounded-full px-2.5 py-1 text-[11px] font-semibold text-white shadow-sm"
            style={{ backgroundColor: trip.accentColor }}
          >
            {trip.region}
          </span>
        </div>

        <div className="flex flex-col justify-between gap-3 p-4 sm:p-5">
          <div>
            <DatePill startDate={trip.startDate} endDate={trip.endDate} />
            <h3 className="mt-2.5 text-lg font-bold tracking-tight">{trip.title}</h3>
            <p className="mt-1 text-sm leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              {trip.summary}
            </p>
          </div>

          <div
            className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs font-medium"
            style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
          >
            <span className="inline-flex items-center gap-1">
              <MapPin className="size-3.5" style={{ color: 'var(--accent)' }} aria-hidden="true" />
              {trip.destination}
            </span>
            <span className="inline-flex items-center gap-1">
              <Camera className="size-3.5" aria-hidden="true" />
              {trip.momentsCount ?? 0} moments · {trip.photosCount ?? 0} photos
            </span>
          </div>
        </div>
      </TransitionLink>
    </article>
  );
}
