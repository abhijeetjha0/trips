'use client';

import { CalendarDays, Camera, ChevronLeft, ChevronRight, MapPin } from 'lucide-react';
import { useMemo, useState } from 'react';
import { DatePill, PlaceBadge } from '@/components/ui/Badges';
import { OptimizedPicture } from '@/components/ui/OptimizedPicture';
import { TransitionLink } from '@/components/ui/TransitionLink';
import { runWithViewTransition } from '@/components/ui/useViewTransition';
import type { CalendarDayBucket, CalendarMonthResponse } from '@/types/trips';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function buildCalendarCells(year: number, month: number): Array<string | null> {
  const firstDay = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const cells: Array<string | null> = [];

  for (let i = 0; i < firstDay; i += 1) {
    cells.push(null);
  }
  for (let d = 1; d <= daysInMonth; d += 1) {
    const iso = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    cells.push(iso);
  }
  return cells;
}

function firstActiveDate(calendar: CalendarMonthResponse): string | null {
  const keys = Object.keys(calendar.days).sort();
  return keys[0] ?? null;
}

export function GenericCalendar({ initialData }: { initialData: CalendarMonthResponse }) {
  const [calendar, setCalendar] = useState<CalendarMonthResponse>(initialData);
  const [selectedDate, setSelectedDate] = useState<string | null>(() =>
    firstActiveDate(initialData),
  );
  const [loading, setLoading] = useState(false);

  const cells = useMemo(
    () => buildCalendarCells(calendar.year, calendar.month),
    [calendar.year, calendar.month],
  );

  const activeBuckets = useMemo(
    () =>
      Object.values(calendar.days).sort((a, b) => a.date.localeCompare(b.date)),
    [calendar.days],
  );

  const selectedBucket: CalendarDayBucket | null = selectedDate
    ? (calendar.days[selectedDate] ?? null)
    : null;

  const navigateMonth = async (nextYear: number, nextMonth: number) => {
    setLoading(true);
    try {
      const res = await fetch(`/api/calendar/events?year=${nextYear}&month=${nextMonth}`);
      if (!res.ok) return;
      const data = (await res.json()) as CalendarMonthResponse;
      runWithViewTransition(() => {
        setCalendar(data);
        setSelectedDate(firstActiveDate(data));
      });
    } finally {
      setLoading(false);
    }
  };

  const stepMonth = (delta: number) => {
    const date = new Date(Date.UTC(calendar.year, calendar.month - 1 + delta, 1));
    void navigateMonth(date.getUTCFullYear(), date.getUTCMonth() + 1);
  };

  const selectDay = (isoDate: string) => {
    runWithViewTransition(() => {
      setSelectedDate(isoDate);
    });
  };

  return (
    <section
      id="calendar"
      aria-labelledby="calendar-heading"
      className="surface-card p-4 sm:p-6"
    >
      <div className="flex flex-col gap-4 border-b pb-4 sm:flex-row sm:items-center sm:justify-between"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider"
            style={{ color: 'var(--accent)' }}
          >
            <CalendarDays className="size-4" aria-hidden="true" />
            <span>Calendar Moments &amp; Places</span>
          </div>
          <h2 id="calendar-heading" className="section-heading mt-1 font-bold">
            {MONTH_NAMES[calendar.month - 1]} {calendar.year}
          </h2>
          <p className="mt-0.5 text-xs sm:text-sm" style={{ color: 'var(--text-muted)' }}>
            {calendar.totalMoments} moment{calendar.totalMoments === 1 ? '' : 's'} ·{' '}
            {calendar.totalPhotos} compressed photo{calendar.totalPhotos === 1 ? '' : 's'} ·{' '}
            {calendar.activePlaces.length} place{calendar.activePlaces.length === 1 ? '' : 's'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {calendar.availableMonths.slice(0, 5).map((ym) => {
            const [yStr, mStr] = ym.split('-');
            const y = Number(yStr);
            const m = Number(mStr);
            const isCurrent = y === calendar.year && m === calendar.month;
            return (
              <button
                key={ym}
                type="button"
                onClick={() => void navigateMonth(y, m)}
                aria-pressed={isCurrent}
                className="rounded-full border px-2.5 py-1 text-xs font-medium transition-colors"
                style={{
                  borderColor: isCurrent ? 'var(--accent)' : 'var(--border-subtle)',
                  backgroundColor: isCurrent ? 'var(--accent)' : 'var(--bg-elevated)',
                  color: isCurrent ? 'var(--accent-contrast)' : 'var(--text-primary)',
                }}
              >
                {MONTH_NAMES[m - 1]?.slice(0, 3)} {y}
              </button>
            );
          })}

          <div className="ml-auto flex items-center gap-1 sm:ml-2">
            <button
              type="button"
              onClick={() => stepMonth(-1)}
              aria-label="Previous month"
              disabled={loading}
              className="inline-flex size-8 items-center justify-center rounded-full border"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-elevated)',
              }}
            >
              <ChevronLeft className="size-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => stepMonth(1)}
              aria-label="Next month"
              disabled={loading}
              className="inline-flex size-8 items-center justify-center rounded-full border"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-elevated)',
              }}
            >
              <ChevronRight className="size-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      <div className="mt-5 grid gap-6 lg:grid-cols-[1.35fr_1fr]">
        <div>
          <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold uppercase tracking-wide"
            style={{ color: 'var(--text-muted)' }}
          >
            {WEEKDAYS.map((day) => (
              <div key={day} className="py-1.5">
                {day}
              </div>
            ))}
          </div>

          <div
            role="grid"
            aria-label={`Calendar for ${MONTH_NAMES[calendar.month - 1]} ${calendar.year}`}
            className="mt-1 grid grid-cols-7 gap-1 sm:gap-1.5"
          >
            {cells.map((iso, idx) => {
              if (!iso) {
                return <div key={`empty-${idx}`} className="min-h-12 sm:min-h-20" aria-hidden="true" />;
              }

              const dayNum = Number(iso.slice(8, 10));
              const bucket = calendar.days[iso];
              const isSelected = selectedDate === iso;

              return (
                <button
                  key={iso}
                  type="button"
                  onClick={() => selectDay(iso)}
                  aria-pressed={isSelected}
                  aria-label={
                    bucket
                      ? `${iso}: ${bucket.momentCount} moment(s) at ${bucket.places.join(', ')}`
                      : iso
                  }
                  className="group relative flex min-h-12 flex-col justify-between overflow-hidden rounded-xl border p-1.5 text-left transition-all sm:min-h-20 sm:p-2"
                  style={{
                    borderColor: isSelected
                      ? 'var(--accent)'
                      : bucket
                        ? 'var(--border-subtle)'
                        : 'transparent',
                    backgroundColor: isSelected
                      ? 'color-mix(in srgb, var(--accent) 14%, var(--bg-surface))'
                      : bucket
                        ? 'var(--bg-elevated)'
                        : 'transparent',
                  }}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className="text-xs font-semibold sm:text-sm"
                      style={{
                        color: bucket || isSelected ? 'var(--text-primary)' : 'var(--text-muted)',
                      }}
                    >
                      {dayNum}
                    </span>
                    {bucket ? (
                      <span
                        className="inline-flex size-4 items-center justify-center rounded-full text-[10px] font-bold sm:size-5"
                        style={{
                          backgroundColor: bucket.trips[0]?.accentColor ?? 'var(--accent)',
                          color: '#ffffff',
                        }}
                      >
                        {bucket.momentCount}
                      </span>
                    ) : null}
                  </div>

                  {bucket ? (
                    <div className="mt-1 hidden sm:block">
                      <p className="truncate text-[10px] font-medium" style={{ color: 'var(--text-muted)' }}>
                        {bucket.places[0] ?? 'Moment'}
                      </p>
                    </div>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>

        <aside
          aria-live="polite"
          className="flex flex-col justify-between rounded-2xl border p-4"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-elevated)',
          }}
        >
          {selectedBucket ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <DatePill startDate={selectedBucket.date} />
                <span className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                  {selectedBucket.photoCount} photo{selectedBucket.photoCount === 1 ? '' : 's'}
                </span>
              </div>

              {selectedBucket.places.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {selectedBucket.places.map((p) => (
                    <PlaceBadge key={p} label={p} />
                  ))}
                </div>
              ) : null}

              <div className="space-y-3">
                {selectedBucket.moments.map((moment) => (
                  <article
                    key={moment.id}
                    className="rounded-xl border p-3"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-surface)',
                    }}
                  >
                    {moment.media[0] ? (
                      <div className="mb-2.5 overflow-hidden rounded-lg">
                        <OptimizedPicture
                          avifUrl={moment.media[0].avifThumbUrl}
                          webpUrl={moment.media[0].webpThumbUrl}
                          blurDataUrl={moment.media[0].blurDataUrl}
                          width={moment.media[0].width}
                          height={moment.media[0].height}
                          alt={moment.title}
                        />
                      </div>
                    ) : null}
                    <h3 className="text-sm font-semibold">{moment.title}</h3>
                    <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                      {moment.story}
                    </p>
                  </article>
                ))}
              </div>

              {selectedBucket.trips[0] ? (
                <TransitionLink
                  href={`/trips/${selectedBucket.trips[0].slug}`}
                  className="inline-flex w-full items-center justify-center rounded-xl px-4 py-2.5 text-xs font-semibold transition-opacity hover:opacity-90"
                  style={{
                    backgroundColor: 'var(--accent)',
                    color: 'var(--accent-contrast)',
                  }}
                >
                  Open {selectedBucket.trips[0].title} →
                </TransitionLink>
              ) : null}
            </div>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center py-8 text-center">
              <Camera className="size-8" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
              <p className="mt-3 text-sm font-semibold">
                {activeBuckets.length > 0
                  ? 'Select a highlighted date'
                  : 'No moments logged this month'}
              </p>
              <p className="mt-1 max-w-xs text-xs" style={{ color: 'var(--text-muted)' }}>
                {activeBuckets.length > 0
                  ? 'Tap any numbered calendar day to view photos, stories, and places captured on that date.'
                  : 'Switch months above or upload new photos in Studio to auto-sync dates from EXIF metadata.'}
              </p>
              {activeBuckets.length > 0 ? (
                <div className="mt-4 flex flex-wrap justify-center gap-1.5">
                  {activeBuckets.map((b) => (
                    <button
                      key={b.date}
                      type="button"
                      onClick={() => selectDay(b.date)}
                      className="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        backgroundColor: 'var(--bg-surface)',
                      }}
                    >
                      <MapPin className="size-3" style={{ color: 'var(--accent)' }} aria-hidden="true" />
                      {b.date}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          )}
        </aside>
      </div>
    </section>
  );
}
