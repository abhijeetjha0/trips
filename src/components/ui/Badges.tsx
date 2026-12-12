import { Calendar, MapPin } from 'lucide-react';

export function PlaceBadge({ label }: { label: string }) {
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium"
      style={{
        borderColor: 'var(--border-subtle)',
        backgroundColor: 'var(--bg-elevated)',
        color: 'var(--text-primary)',
      }}
    >
      <MapPin className="size-3 shrink-0" style={{ color: 'var(--accent)' }} aria-hidden="true" />
      <span className="truncate">{label}</span>
    </span>
  );
}

export function DatePill({ startDate, endDate }: { startDate: string; endDate?: string }) {
  const label = endDate && endDate !== startDate ? `${startDate} → ${endDate}` : startDate;
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium"
      style={{
        backgroundColor: 'var(--bg-elevated)',
        color: 'var(--text-muted)',
      }}
    >
      <Calendar className="size-3 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}
