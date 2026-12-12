'use client';

import exifr from 'exifr';
import { CheckCircle2, Lock, LogOut, RefreshCw, Sparkles, UploadCloud } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { DatePill } from '@/components/ui/Badges';
import { OptimizedPicture } from '@/components/ui/OptimizedPicture';
import type { MediaAssetRecord, PlaceRecord, SyncRunSummary, TripRecord } from '@/types/trips';

interface StudioOverviewPayload {
  authenticated: boolean;
  trips?: TripRecord[];
  media?: MediaAssetRecord[];
  syncRuns?: SyncRunSummary[];
  places?: PlaceRecord[];
  compressionStats?: {
    totalAssets: number;
    totalOriginalBytes: number;
    totalCompressedBytes: number;
    savedPercent: number;
  };
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function prepareClientUpload(file: File): Promise<{
  uploadFile: File;
  clientOriginalBytes: number;
  extractedDate: string | null;
}> {
  const clientOriginalBytes = file.size;
  let extractedDate: string | null = null;

  try {
    const parsed = await exifr.parse(file, {
      pick: ['DateTimeOriginal', 'CreateDate', 'ModifyDate'],
    });
    const dt = parsed?.DateTimeOriginal ?? parsed?.CreateDate ?? parsed?.ModifyDate;
    if (dt instanceof Date && !Number.isNaN(dt.getTime())) {
      extractedDate = dt.toISOString().slice(0, 10);
    }
  } catch {
    // Ignore client EXIF parse failures; server will also inspect
  }

  // Keep raw file under 3.8MB if already small so server keeps full EXIF GPS + camera tags
  if (file.size <= 3_800_000) {
    return { uploadFile: file, clientOriginalBytes, extractedDate };
  }

  // Pre-downscale huge phone photos in-browser so uploads never exceed Vercel Hobby's 4.5MB body cap
  try {
    const bitmap = await createImageBitmap(file);
    const maxDim = 1800;
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return { uploadFile: file, clientOriginalBytes, extractedDate };
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.86),
    );
    if (!blob) return { uploadFile: file, clientOriginalBytes, extractedDate };

    const shrunk = new File([blob], file.name.replace(/\.[^.]+$/, '.jpg'), {
      type: 'image/jpeg',
    });
    return { uploadFile: shrunk, clientOriginalBytes, extractedDate };
  } catch {
    return { uploadFile: file, clientOriginalBytes, extractedDate };
  }
}

export function StudioClient({ initial }: { initial: StudioOverviewPayload }) {
  const [state, setState] = useState<StudioOverviewPayload>(initial);
  const [passcode, setPasscode] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fallbackDate, setFallbackDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [placeLabel, setPlaceLabel] = useState('');
  const [story, setStory] = useState('');
  const [tripId, setTripId] = useState('');

  const [newTripTitle, setNewTripTitle] = useState('');
  const [newTripDest, setNewTripDest] = useState('');
  const [newTripRegion, setNewTripRegion] = useState('');
  const [newTripStart, setNewTripStart] = useState(() => new Date().toISOString().slice(0, 10));
  const [newTripEnd, setNewTripEnd] = useState(() => new Date().toISOString().slice(0, 10));

  const refreshOverview = async () => {
    const res = await fetch('/api/studio/auth');
    if (res.ok) {
      const next = (await res.json()) as StudioOverviewPayload;
      setState(next);
    }
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setBusy(true);
    try {
      const res = await fetch('/api/studio/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setAuthError(body.error ?? 'Authentication failed.');
        return;
      }
      setPasscode('');
      await refreshOverview();
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    await fetch('/api/studio/auth', { method: 'DELETE' });
    setState({ authenticated: false });
  };

  const handleUpload = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedFile) return;
    setBusy(true);
    setStatusMessage(null);
    try {
      const { uploadFile, clientOriginalBytes, extractedDate } =
        await prepareClientUpload(selectedFile);

      const form = new FormData();
      form.append('file', uploadFile);
      form.append('clientOriginalBytes', String(clientOriginalBytes));
      form.append('fallbackDate', extractedDate ?? fallbackDate);
      if (placeLabel.trim()) form.append('placeLabel', placeLabel.trim());
      if (story.trim()) form.append('story', story.trim());
      if (tripId) form.append('tripId', tripId);
      form.append('autoSync', 'true');

      const res = await fetch('/api/media/upload', { method: 'POST', body: form });
      const data = (await res.json()) as {
        error?: string;
        compression?: { originalBytes: number; compressedBytes: number; savingsPercent: number };
        syncSummary?: { notes?: string };
      };

      if (!res.ok) {
        setStatusMessage(data.error ?? 'Upload failed.');
        return;
      }

      setStatusMessage(
        `Uploaded & compressed ${formatBytes(data.compression?.originalBytes ?? 0)} → ${formatBytes(data.compression?.compressedBytes ?? 0)} (${data.compression?.savingsPercent ?? 0}% smaller). ${data.syncSummary?.notes ?? ''}`,
      );
      setSelectedFile(null);
      setPlaceLabel('');
      setStory('');
      await refreshOverview();
    } finally {
      setBusy(false);
    }
  };

  const handleCalendarSync = async () => {
    setBusy(true);
    setStatusMessage(null);
    try {
      const res = await fetch('/api/calendar/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = (await res.json()) as { summary?: SyncRunSummary; error?: string };
      if (!res.ok) {
        setStatusMessage(data.error ?? 'Calendar sync failed.');
        return;
      }
      setStatusMessage(data.summary?.notes ?? 'Calendar synced.');
      await refreshOverview();
    } finally {
      setBusy(false);
    }
  };

  const handleCreateTrip = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setStatusMessage(null);
    try {
      const res = await fetch('/api/trips', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: newTripTitle,
          destination: newTripDest,
          region: newTripRegion || 'Journey',
          startDate: newTripStart,
          endDate: newTripEnd,
        }),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        setStatusMessage(err.error ?? 'Could not create trip.');
        return;
      }
      setNewTripTitle('');
      setNewTripDest('');
      setNewTripRegion('');
      setStatusMessage('New trip created and ready for calendar photo syncing.');
      await refreshOverview();
    } finally {
      setBusy(false);
    }
  };

  if (!state.authenticated) {
    return (
      <section className="mx-auto max-w-md py-8">
        <div className="surface-card p-6 sm:p-8">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider"
            style={{ color: 'var(--accent)' }}
          >
            <Lock className="size-4" aria-hidden="true" />
            <span>Owner Studio</span>
          </div>
          <h1 className="section-heading mt-2 font-bold">Unlock Photo &amp; Calendar Studio</h1>
          <p className="mt-2 text-sm" style={{ color: 'var(--text-muted)' }}>
            Enter your studio passcode (<code>STUDIO_SECRET</code>) to upload compressed photos and
            sync EXIF dates &amp; coordinates to the calendar.
          </p>

          <form onSubmit={handleLogin} className="mt-5 space-y-4">
            <div>
              <label htmlFor="studio-passcode" className="block text-xs font-semibold">
                Studio Passcode
              </label>
              <input
                id="studio-passcode"
                type="password"
                required
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder="Enter STUDIO_SECRET"
                className="mt-1.5 w-full rounded-xl border px-3.5 py-2 text-sm"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-elevated)',
                }}
              />
            </div>
            {authError ? (
              <p role="alert" className="text-xs font-medium text-red-500">
                {authError}
              </p>
            ) : null}
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl px-4 py-2.5 text-sm font-semibold transition-opacity hover:opacity-90 disabled:opacity-50"
              style={{
                backgroundColor: 'var(--accent)',
                color: 'var(--accent-contrast)',
              }}
            >
              {busy ? 'Unlocking...' : 'Unlock Studio'}
            </button>
          </form>
        </div>
      </section>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="section-heading font-extrabold">Journey Studio &amp; Calendar Sync</h1>
          <p className="mt-1 text-sm" style={{ color: 'var(--text-muted)' }}>
            Uploads automatically pre-shrink &gt;3.8 MB photos in browser, transcode to AVIF + WebP
            on server, and index EXIF dates/GPS onto the calendar.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handleCalendarSync()}
            disabled={busy}
            className="inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold"
            style={{
              backgroundColor: 'var(--accent)',
              color: 'var(--accent-contrast)',
            }}
          >
            <RefreshCw className="size-3.5" aria-hidden="true" />
            Sync Calendar Metadata
          </button>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-medium"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <LogOut className="size-3.5" aria-hidden="true" />
            Lock
          </button>
        </div>
      </div>

      {statusMessage ? (
        <div
          role="status"
          className="flex items-center gap-2 rounded-2xl border p-4 text-sm font-medium"
          style={{
            borderColor: 'var(--accent)',
            backgroundColor: 'var(--bg-elevated)',
          }}
        >
          <CheckCircle2 className="size-4 shrink-0" style={{ color: 'var(--accent)' }} aria-hidden="true" />
          <span>{statusMessage}</span>
        </div>
      ) : null}

      {state.compressionStats ? (
        <div className="grid gap-4 sm:grid-cols-4">
          <div className="surface-card p-4">
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Compressed Photos
            </p>
            <p className="mt-1 text-2xl font-bold">{state.compressionStats.totalAssets}</p>
          </div>
          <div className="surface-card p-4">
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Original Raw Size
            </p>
            <p className="mt-1 text-2xl font-bold">
              {formatBytes(state.compressionStats.totalOriginalBytes)}
            </p>
          </div>
          <div className="surface-card p-4">
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Cached AVIF Size
            </p>
            <p className="mt-1 text-2xl font-bold">
              {formatBytes(state.compressionStats.totalCompressedBytes)}
            </p>
          </div>
          <div className="surface-card p-4">
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Total Bandwidth Saved
            </p>
            <p className="mt-1 text-2xl font-bold" style={{ color: 'var(--accent)' }}>
              {state.compressionStats.savedPercent}%
            </p>
          </div>
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        <form onSubmit={handleUpload} className="surface-card space-y-4 p-5 sm:p-6">
          <div className="flex items-center gap-2">
            <UploadCloud className="size-5" style={{ color: 'var(--accent)' }} aria-hidden="true" />
            <h2 className="text-lg font-bold">Upload &amp; Auto-Compress Photo</h2>
          </div>

          <div>
            <label htmlFor="photo-file" className="block text-xs font-semibold">
              Photo (JPEG, PNG, WebP, HEIC/AVIF)
            </label>
            <input
              id="photo-file"
              type="file"
              accept="image/*"
              required
              onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
              className="mt-1.5 block w-full text-xs"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="fallback-date" className="block text-xs font-semibold">
                Fallback Date (if no EXIF)
              </label>
              <input
                id="fallback-date"
                type="date"
                value={fallbackDate}
                onChange={(e) => setFallbackDate(e.target.value)}
                className="mt-1 w-full rounded-xl border px-3 py-2 text-xs"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-elevated)',
                }}
              />
            </div>
            <div>
              <label htmlFor="target-trip" className="block text-xs font-semibold">
                Attach to Trip (optional)
              </label>
              <select
                id="target-trip"
                value={tripId}
                onChange={(e) => setTripId(e.target.value)}
                className="mt-1 w-full rounded-xl border px-3 py-2 text-xs"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-elevated)',
                }}
              >
                <option value="">Auto-match by calendar date</option>
                {state.trips?.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title} ({t.startDate})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="place-label" className="block text-xs font-semibold">
              Place Label (optional — overrides GPS reverse-geocode)
            </label>
            <input
              id="place-label"
              type="text"
              value={placeLabel}
              onChange={(e) => setPlaceLabel(e.target.value)}
              placeholder="e.g. Pangong Tso Ridge, Ladakh"
              className="mt-1 w-full rounded-xl border px-3 py-2 text-xs"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-elevated)',
              }}
            />
          </div>

          <div>
            <label htmlFor="moment-story" className="block text-xs font-semibold">
              Moment Story (optional)
            </label>
            <textarea
              id="moment-story"
              rows={2}
              value={story}
              onChange={(e) => setStory(e.target.value)}
              placeholder="Write a quick note for this calendar day..."
              className="mt-1 w-full rounded-xl border px-3 py-2 text-xs"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-elevated)',
              }}
            />
          </div>

          <button
            type="submit"
            disabled={busy || !selectedFile}
            className="w-full rounded-xl px-4 py-2.5 text-sm font-semibold transition-opacity hover:opacity-90 disabled:opacity-50"
            style={{
              backgroundColor: 'var(--accent)',
              color: 'var(--accent-contrast)',
            }}
          >
            {busy ? 'Compressing & Syncing...' : 'Compress, Store & Sync to Calendar'}
          </button>
        </form>

        <form onSubmit={handleCreateTrip} className="surface-card space-y-4 p-5 sm:p-6">
          <div className="flex items-center gap-2">
            <Sparkles className="size-5" style={{ color: 'var(--accent)' }} aria-hidden="true" />
            <h2 className="text-lg font-bold">Create Trip Bucket</h2>
          </div>

          <div>
            <label htmlFor="trip-title" className="block text-xs font-semibold">
              Trip Title
            </label>
            <input
              id="trip-title"
              type="text"
              required
              value={newTripTitle}
              onChange={(e) => setNewTripTitle(e.target.value)}
              placeholder="e.g. Ladakh Autumn Pass"
              className="mt-1 w-full rounded-xl border px-3 py-2 text-xs"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-elevated)',
              }}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="trip-dest" className="block text-xs font-semibold">
                Destination
              </label>
              <input
                id="trip-dest"
                type="text"
                required
                value={newTripDest}
                onChange={(e) => setNewTripDest(e.target.value)}
                placeholder="Leh & Nubra, Ladakh"
                className="mt-1 w-full rounded-xl border px-3 py-2 text-xs"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-elevated)',
                }}
              />
            </div>
            <div>
              <label htmlFor="trip-region" className="block text-xs font-semibold">
                Region
              </label>
              <input
                id="trip-region"
                type="text"
                value={newTripRegion}
                onChange={(e) => setNewTripRegion(e.target.value)}
                placeholder="Himalayas"
                className="mt-1 w-full rounded-xl border px-3 py-2 text-xs"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-elevated)',
                }}
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="trip-start" className="block text-xs font-semibold">
                Start Date
              </label>
              <input
                id="trip-start"
                type="date"
                required
                value={newTripStart}
                onChange={(e) => setNewTripStart(e.target.value)}
                className="mt-1 w-full rounded-xl border px-3 py-2 text-xs"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-elevated)',
                }}
              />
            </div>
            <div>
              <label htmlFor="trip-end" className="block text-xs font-semibold">
                End Date
              </label>
              <input
                id="trip-end"
                type="date"
                required
                value={newTripEnd}
                onChange={(e) => setNewTripEnd(e.target.value)}
                className="mt-1 w-full rounded-xl border px-3 py-2 text-xs"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-elevated)',
                }}
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl border px-4 py-2.5 text-sm font-semibold transition-colors"
            style={{
              borderColor: 'var(--accent)',
              color: 'var(--accent)',
            }}
          >
            Create Trip
          </button>
        </form>
      </div>

      {state.media && state.media.length > 0 ? (
        <section className="space-y-3">
          <h2 className="text-lg font-bold">Recent Compressed Assets</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {state.media.slice(0, 9).map((asset) => (
              <div key={asset.id} className="surface-card overflow-hidden p-3">
                <div className="aspect-[3/2] overflow-hidden rounded-lg">
                  <OptimizedPicture
                    avifUrl={asset.avifThumbUrl}
                    webpUrl={asset.webpThumbUrl}
                    blurDataUrl={asset.blurDataUrl}
                    width={asset.width}
                    height={asset.height}
                    alt={asset.originalFilename}
                  />
                </div>
                <div className="mt-2.5 flex items-center justify-between gap-2 text-xs">
                  <span className="truncate font-semibold">{asset.originalFilename}</span>
                  <DatePill startDate={asset.calendarDate ?? 'No date'} />
                </div>
                <p className="mt-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {formatBytes(asset.originalBytes)} → {formatBytes(asset.compressedBytes)} ·{' '}
                  {asset.syncStatus}
                </p>
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
