'use client';

import exifr from 'exifr';
import {
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Database,
  Folder,
  FolderOpen,
  FolderPlus,
  HardDrive,
  Image as ImageIcon,
  Lock,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { DatePill } from '@/components/ui/Badges';
import { OptimizedPicture } from '@/components/ui/OptimizedPicture';
import type {
  AdminOverviewData,
  MediaAssetRecord,
  SyncRunSummary,
  TripRecord,
} from '@/types/trips';

export interface AdminInitialPayload extends Partial<AdminOverviewData> {
  authenticated: boolean;
  user?: { email: string; name: string };
  googleEnabled?: boolean;
  accessKeyEnabled?: boolean;
  allowedEmail?: string;
  oauthError?: string | null;
}

type ConfirmAction =
  | { type: 'photo'; asset: MediaAssetRecord }
  | { type: 'trip'; trip: TripRecord }
  | { type: 'clear-all' };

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

const OAUTH_ERROR_COPY: Record<string, string> = {
  unauthorized_email:
    'Access denied. Only the authorized owner Google account is permitted to sign in.',
  oauth_state_invalid:
    'Sign-in session expired or failed CSRF verification. Please try signing in again.',
  oauth_failed: 'Google Sign-In could not be verified. Please try again.',
  oauth_not_configured:
    'Google Sign-In is not configured yet. Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and AUTH_SECRET.',
  server_misconfigured:
    'Server AUTH_SECRET is missing or shorter than 16 characters. Configure it in your environment.',
  rate_limited: 'Too many sign-in attempts. Please wait a few minutes before retrying.',
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatQuotaLabel(provider: string): string {
  if (provider === 'neon-postgres') return 'Neon Postgres (Free Tier 512 MB)';
  if (provider === 'upstash-redis') return 'Upstash Redis (Free Tier 256 MB)';
  if (provider === 'vercel-blob') return 'Vercel Blob (Hobby 1 GB)';
  if (provider === 'local-uploads') return 'Local Uploads Folder';
  return 'Local JSON Store';
}

function buildCalendarCells(year: number, month: number): Array<string | null> {
  const firstDay = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const cells: Array<string | null> = [];

  for (let i = 0; i < firstDay; i += 1) cells.push(null);
  for (let d = 1; d <= daysInMonth; d += 1) {
    cells.push(`${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
  }
  return cells;
}

async function prepareClientUpload(file: File): Promise<{
  uploadFile: File;
  clientOriginalBytes: number;
  extractedDate: string | null;
  extractedLat: number | null;
  extractedLng: number | null;
  extractedCamera: string | null;
}> {
  const clientOriginalBytes = file.size;
  let extractedDate: string | null = null;
  let extractedLat: number | null = null;
  let extractedLng: number | null = null;
  let extractedCamera: string | null = null;

  try {
    const parsed = await exifr.parse(file, {
      gps: true,
      pick: [
        'DateTimeOriginal',
        'CreateDate',
        'ModifyDate',
        'Make',
        'Model',
        'latitude',
        'longitude',
      ],
    });
    const dt = parsed?.DateTimeOriginal ?? parsed?.CreateDate ?? parsed?.ModifyDate;
    if (dt instanceof Date && !Number.isNaN(dt.getTime())) {
      extractedDate = dt.toISOString().slice(0, 10);
    }
    if (typeof parsed?.latitude === 'number' && Number.isFinite(parsed.latitude)) {
      extractedLat = Number(parsed.latitude.toFixed(6));
    }
    if (typeof parsed?.longitude === 'number' && Number.isFinite(parsed.longitude)) {
      extractedLng = Number(parsed.longitude.toFixed(6));
    }
    const make = typeof parsed?.Make === 'string' ? parsed.Make.trim() : '';
    const model = typeof parsed?.Model === 'string' ? parsed.Model.trim() : '';
    extractedCamera = [make, model].filter(Boolean).join(' ').trim() || null;
  } catch {
    // Server also inspects EXIF when available
  }

  // Keep under Vercel's 4.5MB serverless body limit by shrinking oversized originals client-side
  if (file.size <= 3_500_000) {
    return {
      uploadFile: file,
      clientOriginalBytes,
      extractedDate,
      extractedLat,
      extractedLng,
      extractedCamera,
    };
  }

  try {
    const bitmap = await createImageBitmap(file);
    const maxDim = 1600;
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return {
        uploadFile: file,
        clientOriginalBytes,
        extractedDate,
        extractedLat,
        extractedLng,
        extractedCamera,
      };
    }
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.84),
    );
    if (!blob) {
      return {
        uploadFile: file,
        clientOriginalBytes,
        extractedDate,
        extractedLat,
        extractedLng,
        extractedCamera,
      };
    }

    const shrunk = new File([blob], file.name.replace(/\.[^.]+$/, '.jpg'), {
      type: 'image/jpeg',
    });
    return {
      uploadFile: shrunk,
      clientOriginalBytes,
      extractedDate,
      extractedLat,
      extractedLng,
      extractedCamera,
    };
  } catch {
    return {
      uploadFile: file,
      clientOriginalBytes,
      extractedDate,
      extractedLat,
      extractedLng,
      extractedCamera,
    };
  }
}

export function AdminClient({ initial }: { initial: AdminInitialPayload }) {
  const [state, setState] = useState<AdminInitialPayload>(initial);
  const [accessKey, setAccessKey] = useState('');
  const [authError, setAuthError] = useState<string | null>(
    initial.oauthError ? (OAUTH_ERROR_COPY[initial.oauthError] ?? 'Sign-in failed.') : null,
  );
  const [busy, setBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Calendar Upload state
  const todayIso = new Date().toISOString().slice(0, 10);
  const [calYear, setCalYear] = useState(() => Number(todayIso.slice(0, 4)));
  const [calMonth, setCalMonth] = useState(() => Number(todayIso.slice(5, 7)));
  const [selectedCalendarDate, setSelectedCalendarDate] = useState(todayIso);
  const [dateMode, setDateMode] = useState<'calendar' | 'exif'>('calendar');

  // Upload form state
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [placeLabel, setPlaceLabel] = useState('');
  const [story, setStory] = useState('');
  const [tripId, setTripId] = useState('');

  // New trip folder state
  const [newTripTitle, setNewTripTitle] = useState('');
  const [newTripDest, setNewTripDest] = useState('');
  const [newTripRegion, setNewTripRegion] = useState('');
  const [newTripStart, setNewTripStart] = useState(todayIso);
  const [newTripEnd, setNewTripEnd] = useState(todayIso);

  // File manager navigation state
  const [activeTripFolderId, setActiveTripFolderId] = useState<number | 'unassigned' | null>(null);
  const [activeDateFolder, setActiveDateFolder] = useState<string | null>(null);

  // Confirmation modal
  const [pendingConfirm, setPendingConfirm] = useState<ConfirmAction | null>(null);
  const confirmDialogRef = useRef<HTMLDialogElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const dialog = confirmDialogRef.current;
    if (!dialog) return;
    if (pendingConfirm) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [pendingConfirm]);

  const refreshOverview = async () => {
    const res = await fetch('/api/admin/auth', { cache: 'no-store' });
    if (res.ok) {
      const next = (await res.json()) as AdminInitialPayload;
      setState(next);
    }
  };

  const handleAccessKeyLogin = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setBusy(true);
    try {
      const res = await fetch('/api/admin/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accessKey }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setAuthError(body.error ?? 'Authentication failed.');
        return;
      }
      setAccessKey('');
      await refreshOverview();
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    await fetch('/api/admin/auth', { method: 'DELETE' });
    setState({
      authenticated: false,
      googleEnabled: state.googleEnabled,
      accessKeyEnabled: state.accessKeyEnabled,
      allowedEmail: state.allowedEmail,
    });
  };

  const handleUpload = async (e: FormEvent) => {
    e.preventDefault();
    if (selectedFiles.length === 0) return;
    setBusy(true);
    setStatusMessage(null);
    let uploadedCount = 0;
    let lastError: string | null = null;

    try {
      for (const file of selectedFiles) {
        const prepared = await prepareClientUpload(file);
        const form = new FormData();
        form.append('file', prepared.uploadFile);
        form.append('clientOriginalBytes', String(prepared.clientOriginalBytes));
        form.append('fallbackDate', selectedCalendarDate);
        form.append('dateMode', dateMode);
        if (prepared.extractedDate) form.append('exifDate', prepared.extractedDate);
        if (prepared.extractedLat != null) form.append('exifLat', String(prepared.extractedLat));
        if (prepared.extractedLng != null) form.append('exifLng', String(prepared.extractedLng));
        if (prepared.extractedCamera) form.append('exifCamera', prepared.extractedCamera);
        if (placeLabel.trim()) form.append('placeLabel', placeLabel.trim());
        if (story.trim()) form.append('story', story.trim());
        if (tripId) form.append('tripId', tripId);
        form.append('autoSync', 'true');

        const res = await fetch('/api/media/upload', { method: 'POST', body: form });
        const data = (await res.json().catch(() => ({}))) as {
          error?: string;
          photoBytes?: number;
        };

        if (!res.ok) {
          lastError = data.error ?? `Failed to upload ${file.name}.`;
          break;
        }
        uploadedCount += 1;
      }

      if (lastError) {
        setStatusMessage(
          uploadedCount > 0
            ? `Uploaded ${uploadedCount} photo(s), stopped on error: ${lastError}`
            : lastError,
        );
      } else {
        setStatusMessage(
          `Uploaded ${uploadedCount} photo${uploadedCount === 1 ? '' : 's'} to ${
            dateMode === 'calendar' ? selectedCalendarDate : 'calendar'
          } (each under 500 KB).`,
        );
        setSelectedFiles([]);
        if (fileInputRef.current) fileInputRef.current.value = '';
        setPlaceLabel('');
        setStory('');
      }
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
        setStatusMessage(err.error ?? 'Could not create trip folder.');
        return;
      }
      setNewTripTitle('');
      setNewTripDest('');
      setNewTripRegion('');
      setStatusMessage('Created new trip folder.');
      await refreshOverview();
    } finally {
      setBusy(false);
    }
  };

  const executeConfirmedDelete = async () => {
    if (!pendingConfirm) return;
    const action = pendingConfirm;
    setPendingConfirm(null);
    setBusy(true);
    setStatusMessage(null);

    try {
      if (action.type === 'photo') {
        const res = await fetch(`/api/admin/media/${action.asset.id}`, { method: 'DELETE' });
        if (!res.ok) {
          const err = (await res.json().catch(() => ({}))) as { error?: string };
          setStatusMessage(err.error ?? 'Could not delete photo.');
          return;
        }
        setStatusMessage(`Deleted ${action.asset.originalFilename} from database & storage.`);
      } else if (action.type === 'trip') {
        const res = await fetch(`/api/admin/trips/${action.trip.id}`, { method: 'DELETE' });
        if (!res.ok) {
          const err = (await res.json().catch(() => ({}))) as { error?: string };
          setStatusMessage(err.error ?? 'Could not delete trip folder.');
          return;
        }
        if (activeTripFolderId === action.trip.id) {
          setActiveTripFolderId(null);
          setActiveDateFolder(null);
        }
        setStatusMessage(`Deleted trip folder "${action.trip.title}" and its photos.`);
      } else if (action.type === 'clear-all') {
        const res = await fetch('/api/admin/library', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ confirm: 'DELETE_ALL' }),
        });
        if (!res.ok) {
          const err = (await res.json().catch(() => ({}))) as { error?: string };
          setStatusMessage(err.error ?? 'Could not clear database.');
          return;
        }
        setActiveTripFolderId(null);
        setActiveDateFolder(null);
        setStatusMessage('Cleared all trips, moments, places, and photos from the database.');
      }
      await refreshOverview();
    } finally {
      setBusy(false);
    }
  };

  const mediaByDate = useMemo(() => {
    const map = new Map<string, MediaAssetRecord[]>();
    for (const item of state.media ?? []) {
      const dateKey = item.calendarDate ?? 'undated';
      const list = map.get(dateKey) ?? [];
      list.push(item);
      map.set(dateKey, list);
    }
    return map;
  }, [state.media]);

  const calendarCells = useMemo(() => buildCalendarCells(calYear, calMonth), [calYear, calMonth]);
  const selectedDayPhotos = mediaByDate.get(selectedCalendarDate) ?? [];

  const activeTripFolder = useMemo(
    () => (typeof activeTripFolderId === 'number'
      ? (state.trips ?? []).find((t) => t.id === activeTripFolderId) ?? null
      : null),
    [state.trips, activeTripFolderId],
  );

  const folderMedia = useMemo(() => {
    const all = state.media ?? [];
    if (activeTripFolderId === 'unassigned') {
      return all.filter((m) => m.tripId == null);
    }
    if (typeof activeTripFolderId === 'number') {
      return all.filter((m) => m.tripId === activeTripFolderId);
    }
    return [];
  }, [state.media, activeTripFolderId]);

  const dateSubfolders = useMemo(() => {
    const map = new Map<string, MediaAssetRecord[]>();
    for (const m of folderMedia) {
      const key = m.calendarDate ?? 'Undated';
      const arr = map.get(key) ?? [];
      arr.push(m);
      map.set(key, arr);
    }
    return Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [folderMedia]);

  const visibleFiles = useMemo(() => {
    if (!activeDateFolder) return [];
    return folderMedia.filter((m) => (m.calendarDate ?? 'Undated') === activeDateFolder);
  }, [folderMedia, activeDateFolder]);

  const stepCalendarMonth = (delta: number) => {
    const next = new Date(Date.UTC(calYear, calMonth - 1 + delta, 1));
    setCalYear(next.getUTCFullYear());
    setCalMonth(next.getUTCMonth() + 1);
  };

  if (!state.authenticated) {
    return (
      <section className="mx-auto max-w-md py-8">
        <div className="surface-card p-6 sm:p-8">
          <div
            className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider"
            style={{ color: 'var(--accent)' }}
          >
            <ShieldCheck className="size-4" aria-hidden="true" />
            <span>Protected Admin Access</span>
          </div>
          <h1 className="section-heading mt-2 font-bold">Sign in to Trip Admin</h1>
          <p className="mt-2 text-sm" style={{ color: 'var(--text-muted)' }}>
            Access is restricted exclusively to{' '}
            <strong className="font-semibold">{state.allowedEmail ?? 'abhijeetjha0@gmail.com'}</strong>.
          </p>

          {authError ? (
            <p
              role="alert"
              className="mt-4 rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs font-medium text-red-600 dark:text-red-400"
            >
              {authError}
            </p>
          ) : null}

          {state.googleEnabled ? (
            <div className="mt-5">
              <a
                href="/api/admin/auth/google"
                className="inline-flex w-full items-center justify-center gap-2.5 rounded-xl px-4 py-2.5 text-sm font-semibold transition-opacity hover:opacity-90"
                style={{
                  backgroundColor: 'var(--accent)',
                  color: 'var(--accent-contrast)',
                }}
              >
                <Lock className="size-4" aria-hidden="true" />
                Sign in with Google
              </a>
            </div>
          ) : null}

          {state.accessKeyEnabled ? (
            <form onSubmit={handleAccessKeyLogin} className="mt-5 space-y-3 border-t pt-5"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <div>
                <label htmlFor="admin-access-key" className="block text-xs font-semibold">
                  Admin Access Key
                </label>
                <input
                  id="admin-access-key"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={accessKey}
                  onChange={(e) => setAccessKey(e.target.value)}
                  placeholder="Enter configured ADMIN_ACCESS_KEY"
                  className="mt-1.5 w-full rounded-xl border px-3.5 py-2 text-sm"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-elevated)',
                  }}
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-xl border px-4 py-2.5 text-sm font-semibold transition-opacity hover:opacity-90 disabled:opacity-50"
                style={{
                  borderColor: 'var(--accent)',
                  color: 'var(--accent)',
                }}
              >
                {busy ? 'Verifying...' : 'Sign in with Access Key'}
              </button>
            </form>
          ) : null}

          {!state.googleEnabled && !state.accessKeyEnabled ? (
            <div
              className="mt-5 rounded-xl border p-4 text-xs leading-relaxed"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-elevated)',
                color: 'var(--text-muted)',
              }}
            >
              <p className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                Authentication not configured
              </p>
              <p className="mt-1">
                Configure <code>GOOGLE_CLIENT_ID</code>, <code>GOOGLE_CLIENT_SECRET</code>, and{' '}
                <code>AUTH_SECRET</code> (or a local 16+ char <code>ADMIN_ACCESS_KEY</code>) in your
                environment to unlock Admin sign-in.
              </p>
            </div>
          ) : null}
        </div>
      </section>
    );
  }

  const dbQuota = state.storageQuota?.db;
  const mediaQuota = state.storageQuota?.media;
  const dbPct =
    dbQuota && dbQuota.limitBytes > 0
      ? Math.min(100, (dbQuota.usedBytes / dbQuota.limitBytes) * 100)
      : 0;
  const mediaPct =
    mediaQuota && mediaQuota.limitBytes > 0
      ? Math.min(100, (mediaQuota.usedBytes / mediaQuota.limitBytes) * 100)
      : 0;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider"
            style={{ color: 'var(--accent)' }}
          >
            <ShieldCheck className="size-4" aria-hidden="true" />
            <span>Signed in as {state.user?.email ?? state.allowedEmail}</span>
          </div>
          <h1 className="section-heading mt-1 font-extrabold">Trip Library Admin</h1>
          <p className="mt-1 text-sm" style={{ color: 'var(--text-muted)' }}>
            Upload photos by calendar date, organize trip folders, monitor database storage, and
            manage library records.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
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
            Sync Pending Dates
          </button>
          <button
            type="button"
            onClick={() => setPendingConfirm({ type: 'clear-all' })}
            disabled={busy || (state.photoStats?.totalPhotos === 0 && (state.trips?.length ?? 0) === 0)}
            className="inline-flex items-center gap-1.5 rounded-full border border-red-500/40 px-3.5 py-2 text-xs font-semibold text-red-600 transition-colors hover:bg-red-500/10 disabled:opacity-40 dark:text-red-400"
          >
            <Trash2 className="size-3.5" aria-hidden="true" />
            Clear DB
          </button>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-medium"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <LogOut className="size-3.5" aria-hidden="true" />
            Sign out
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

      {/* Admin-only Storage & Photo Count Overview */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="surface-card p-4">
          <div className="flex items-center justify-between text-xs" style={{ color: 'var(--text-muted)' }}>
            <span>Total Photos</span>
            <ImageIcon className="size-4" aria-hidden="true" />
          </div>
          <p className="mt-1.5 text-2xl font-bold">{state.photoStats?.totalPhotos ?? 0}</p>
          <p className="mt-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
            Across {state.trips?.length ?? 0} trip folder{state.trips?.length === 1 ? '' : 's'}
          </p>
        </div>

        <div className="surface-card p-4">
          <div className="flex items-center justify-between text-xs" style={{ color: 'var(--text-muted)' }}>
            <span>Total Photo Size</span>
            <HardDrive className="size-4" aria-hidden="true" />
          </div>
          <p className="mt-1.5 text-2xl font-bold">
            {formatBytes(state.photoStats?.totalPhotoBytes ?? 0)}
          </p>
          <p className="mt-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
            Every photo kept under 500 KB
          </p>
        </div>

        {dbQuota ? (
          <div className="surface-card p-4">
            <div className="flex items-center justify-between text-xs" style={{ color: 'var(--text-muted)' }}>
              <span>DB Storage</span>
              <Database className="size-4" aria-hidden="true" />
            </div>
            <p className="mt-1.5 text-lg font-bold">
              {formatBytes(dbQuota.usedBytes)} / {formatBytes(dbQuota.limitBytes)}
            </p>
            <div
              className="mt-2 h-1.5 w-full overflow-hidden rounded-full"
              style={{ backgroundColor: 'var(--bg-elevated)' }}
            >
              <div
                className="h-full rounded-full transition-all"
                style={{
                  width: `${Math.max(dbPct, dbQuota.usedBytes > 0 ? 2 : 0)}%`,
                  backgroundColor: dbPct > 85 ? '#dc2626' : 'var(--accent)',
                }}
              />
            </div>
            <p className="mt-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
              {formatQuotaLabel(dbQuota.provider)}
            </p>
          </div>
        ) : null}

        {mediaQuota ? (
          <div className="surface-card p-4">
            <div className="flex items-center justify-between text-xs" style={{ color: 'var(--text-muted)' }}>
              <span>Media Storage</span>
              <HardDrive className="size-4" aria-hidden="true" />
            </div>
            <p className="mt-1.5 text-lg font-bold">
              {formatBytes(mediaQuota.usedBytes)} / {formatBytes(mediaQuota.limitBytes)}
            </p>
            <div
              className="mt-2 h-1.5 w-full overflow-hidden rounded-full"
              style={{ backgroundColor: 'var(--bg-elevated)' }}
            >
              <div
                className="h-full rounded-full transition-all"
                style={{
                  width: `${Math.max(mediaPct, mediaQuota.usedBytes > 0 ? 2 : 0)}%`,
                  backgroundColor: mediaPct > 85 ? '#dc2626' : 'var(--accent)',
                }}
              />
            </div>
            <p className="mt-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
              {formatQuotaLabel(mediaQuota.provider)}
            </p>
          </div>
        ) : null}
      </div>

      {/* Add Photo by Calendar */}
      <section aria-labelledby="calendar-upload-heading" className="surface-card p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider"
              style={{ color: 'var(--accent)' }}
            >
              <CalendarDays className="size-4" aria-hidden="true" />
              <span>Calendar Photo Planner</span>
            </div>
            <h2 id="calendar-upload-heading" className="mt-1 text-lg font-bold">
              Add Photo by Calendar — {MONTH_NAMES[calMonth - 1]} {calYear}
            </h2>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => stepCalendarMonth(-1)}
              aria-label="Previous calendar month"
              className="inline-flex size-8 items-center justify-center rounded-full border"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-elevated)' }}
            >
              <ChevronLeft className="size-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => stepCalendarMonth(1)}
              aria-label="Next calendar month"
              className="inline-flex size-8 items-center justify-center rounded-full border"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-elevated)' }}
            >
              <ChevronRight className="size-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="mt-5 grid gap-6 lg:grid-cols-[1.2fr_1fr]">
          <div>
            <div
              className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold uppercase"
              style={{ color: 'var(--text-muted)' }}
            >
              {WEEKDAYS.map((day) => (
                <div key={day} className="py-1">
                  {day}
                </div>
              ))}
            </div>

            <div className="mt-1 grid grid-cols-7 gap-1.5">
              {calendarCells.map((iso, idx) => {
                if (!iso) {
                  return <div key={`empty-${idx}`} className="min-h-12" aria-hidden="true" />;
                }
                const dayNum = Number(iso.slice(8, 10));
                const dayPhotos = mediaByDate.get(iso) ?? [];
                const isSelected = selectedCalendarDate === iso;

                return (
                  <button
                    key={iso}
                    type="button"
                    onClick={() => {
                      setSelectedCalendarDate(iso);
                      setDateMode('calendar');
                    }}
                    aria-pressed={isSelected}
                    aria-label={`Select calendar date ${iso} (${dayPhotos.length} photos)`}
                    className="flex min-h-14 flex-col justify-between rounded-xl border p-1.5 text-left transition-colors"
                    style={{
                      borderColor: isSelected
                        ? 'var(--accent)'
                        : dayPhotos.length > 0
                          ? 'var(--border-subtle)'
                          : 'transparent',
                      backgroundColor: isSelected
                        ? 'color-mix(in srgb, var(--accent) 16%, var(--bg-surface))'
                        : dayPhotos.length > 0
                          ? 'var(--bg-elevated)'
                          : 'transparent',
                    }}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-semibold">{dayNum}</span>
                      {dayPhotos.length > 0 ? (
                        <span
                          className="inline-flex size-4 items-center justify-center rounded-full text-[10px] font-bold"
                          style={{
                            backgroundColor: 'var(--accent)',
                            color: 'var(--accent-contrast)',
                          }}
                        >
                          {dayPhotos.length}
                        </span>
                      ) : null}
                    </div>
                  </button>
                );
              })}
            </div>

            {selectedDayPhotos.length > 0 ? (
              <div className="mt-4 space-y-2 border-t pt-4" style={{ borderColor: 'var(--border-subtle)' }}>
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold">
                    Photos on {selectedCalendarDate} ({selectedDayPhotos.length})
                  </p>
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {selectedDayPhotos.map((asset) => (
                    <div
                      key={asset.id}
                      className="flex items-center justify-between gap-2 rounded-xl border p-2"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        backgroundColor: 'var(--bg-elevated)',
                      }}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div className="size-11 shrink-0 overflow-hidden rounded-lg">
                          <OptimizedPicture
                            avifUrl={asset.avifThumbUrl}
                            webpUrl={asset.webpThumbUrl}
                            blurDataUrl={asset.blurDataUrl}
                            width={asset.width}
                            height={asset.height}
                            alt={asset.originalFilename}
                          />
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold">{asset.originalFilename}</p>
                          <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                            {formatBytes(asset.compressedBytes)}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPendingConfirm({ type: 'photo', asset })}
                        aria-label={`Delete ${asset.originalFilename}`}
                        className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-red-600 hover:bg-red-500/10 dark:text-red-400"
                      >
                        <Trash2 className="size-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>

          {/* Upload Form bound to selected Calendar Date */}
          <form onSubmit={handleUpload} className="space-y-4 rounded-2xl border p-4 sm:p-5"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-elevated)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <UploadCloud className="size-5" style={{ color: 'var(--accent)' }} aria-hidden="true" />
                <h3 className="text-base font-bold">Upload Photos</h3>
              </div>
              <DatePill startDate={selectedCalendarDate} />
            </div>

            <div>
              <label htmlFor="photo-file" className="block text-xs font-semibold">
                Select Photos (JPEG, PNG, WebP, AVIF, HEIC)
              </label>
              <input
                ref={fileInputRef}
                id="photo-file"
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp,image/avif,image/heic,image/heif"
                required
                onChange={(e) => setSelectedFiles(Array.from(e.target.files ?? []))}
                className="mt-1.5 block w-full text-xs"
              />
              {selectedFiles.length > 0 ? (
                <p className="mt-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {selectedFiles.length} file{selectedFiles.length === 1 ? '' : 's'} selected —
                  automatically resized under 500 KB each.
                </p>
              ) : null}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="calendar-target-date" className="block text-xs font-semibold">
                  Calendar Date
                </label>
                <input
                  id="calendar-target-date"
                  type="date"
                  value={selectedCalendarDate}
                  onChange={(e) => {
                    const next = e.target.value;
                    setSelectedCalendarDate(next);
                    if (/^\d{4}-\d{2}-\d{2}$/.test(next)) {
                      setCalYear(Number(next.slice(0, 4)));
                      setCalMonth(Number(next.slice(5, 7)));
                    }
                  }}
                  className="mt-1 w-full rounded-xl border px-3 py-2 text-xs"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-surface)',
                  }}
                />
              </div>

              <div>
                <label htmlFor="date-mode" className="block text-xs font-semibold">
                  Date Assignment
                </label>
                <select
                  id="date-mode"
                  value={dateMode}
                  onChange={(e) => setDateMode(e.target.value === 'exif' ? 'exif' : 'calendar')}
                  className="mt-1 w-full rounded-xl border px-3 py-2 text-xs"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-surface)',
                  }}
                >
                  <option value="calendar">Use selected calendar date</option>
                  <option value="exif">Prefer photo EXIF date</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="target-trip" className="block text-xs font-semibold">
                Trip Folder
              </label>
              <select
                id="target-trip"
                value={tripId}
                onChange={(e) => setTripId(e.target.value)}
                className="mt-1 w-full rounded-xl border px-3 py-2 text-xs"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-surface)',
                }}
              >
                <option value="">Auto-match by date</option>
                {state.trips?.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title} ({t.startDate})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="place-label" className="block text-xs font-semibold">
                Place Label (optional)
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
                  backgroundColor: 'var(--bg-surface)',
                }}
              />
            </div>

            <div>
              <label htmlFor="moment-story" className="block text-xs font-semibold">
                Moment Note (optional)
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
                  backgroundColor: 'var(--bg-surface)',
                }}
              />
            </div>

            <button
              type="submit"
              disabled={busy || selectedFiles.length === 0}
              className="w-full rounded-xl px-4 py-2.5 text-sm font-semibold transition-opacity hover:opacity-90 disabled:opacity-50"
              style={{
                backgroundColor: 'var(--accent)',
                color: 'var(--accent-contrast)',
              }}
            >
              {busy ? 'Uploading...' : `Upload to ${selectedCalendarDate}`}
            </button>
          </form>
        </div>
      </section>

      {/* Folder File Manager + Create Trip Folder */}
      <div className="grid gap-6 lg:grid-cols-[1.45fr_1fr]">
        <section aria-labelledby="file-manager-heading" className="surface-card p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div className="flex items-center gap-2">
              <FolderOpen className="size-5" style={{ color: 'var(--accent)' }} aria-hidden="true" />
              <h2 id="file-manager-heading" className="text-lg font-bold">
                Library File Manager
              </h2>
            </div>

            {/* Breadcrumbs */}
            <nav aria-label="Folder breadcrumbs" className="flex flex-wrap items-center gap-1 text-xs">
              <button
                type="button"
                onClick={() => {
                  setActiveTripFolderId(null);
                  setActiveDateFolder(null);
                }}
                className="rounded-md px-2 py-1 font-semibold hover:underline"
                style={{ color: activeTripFolderId === null ? 'var(--accent)' : 'var(--text-muted)' }}
              >
                Library
              </button>
              {activeTripFolder ? (
                <>
                  <span style={{ color: 'var(--text-muted)' }}>/</span>
                  <button
                    type="button"
                    onClick={() => setActiveDateFolder(null)}
                    className="rounded-md px-2 py-1 font-semibold hover:underline"
                    style={{
                      color: activeDateFolder === null ? 'var(--accent)' : 'var(--text-muted)',
                    }}
                  >
                    {activeTripFolder.title}
                  </button>
                </>
              ) : null}
              {activeTripFolderId === 'unassigned' ? (
                <>
                  <span style={{ color: 'var(--text-muted)' }}>/</span>
                  <button
                    type="button"
                    onClick={() => setActiveDateFolder(null)}
                    className="rounded-md px-2 py-1 font-semibold"
                    style={{ color: 'var(--accent)' }}
                  >
                    Unassigned
                  </button>
                </>
              ) : null}
              {activeDateFolder ? (
                <>
                  <span style={{ color: 'var(--text-muted)' }}>/</span>
                  <span className="rounded-md px-2 py-1 font-semibold" style={{ color: 'var(--accent)' }}>
                    {activeDateFolder}
                  </span>
                </>
              ) : null}
            </nav>
          </div>

          {/* Folder Level 1: Trips */}
          {activeTripFolderId === null ? (
            <div className="mt-4 space-y-2">
              {(state.trips?.length ?? 0) === 0 && (state.media?.length ?? 0) === 0 ? (
                <div
                  className="rounded-xl border border-dashed p-8 text-center text-xs"
                  style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
                >
                  Your library is empty. Create a trip folder or upload photos on any calendar date
                  above.
                </div>
              ) : (
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {state.trips?.map((trip) => {
                    const count = (state.media ?? []).filter((m) => m.tripId === trip.id).length;
                    return (
                      <div
                        key={trip.id}
                        className="flex items-center justify-between gap-2 rounded-xl border p-3 transition-colors"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          backgroundColor: 'var(--bg-elevated)',
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setActiveTripFolderId(trip.id);
                            setActiveDateFolder(null);
                          }}
                          className="flex min-w-0 flex-1 items-center gap-3 text-left"
                        >
                          <Folder
                            className="size-8 shrink-0"
                            style={{ color: trip.accentColor || 'var(--accent)' }}
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold">{trip.title}</p>
                            <p className="truncate text-[11px]" style={{ color: 'var(--text-muted)' }}>
                              {trip.startDate} · {count} photo{count === 1 ? '' : 's'}
                            </p>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingConfirm({ type: 'trip', trip })}
                          aria-label={`Delete folder ${trip.title}`}
                          className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-red-600 hover:bg-red-500/10 dark:text-red-400"
                        >
                          <Trash2 className="size-4" aria-hidden="true" />
                        </button>
                      </div>
                    );
                  })}

                  {(state.media ?? []).some((m) => m.tripId == null) ? (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTripFolderId('unassigned');
                        setActiveDateFolder(null);
                      }}
                      className="flex items-center gap-3 rounded-xl border p-3 text-left"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        backgroundColor: 'var(--bg-elevated)',
                      }}
                    >
                      <Folder className="size-8 shrink-0" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
                      <div>
                        <p className="text-sm font-semibold">Unassigned Photos</p>
                        <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                          {(state.media ?? []).filter((m) => m.tripId == null).length} item(s)
                        </p>
                      </div>
                    </button>
                  ) : null}
                </div>
              )}
            </div>
          ) : null}

          {/* Folder Level 2: Dates inside Trip */}
          {activeTripFolderId !== null && activeDateFolder === null ? (
            <div className="mt-4 space-y-2">
              {dateSubfolders.length === 0 ? (
                <p className="py-6 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                  No photos in this folder yet.
                </p>
              ) : (
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {dateSubfolders.map(([dateKey, items]) => (
                    <button
                      key={dateKey}
                      type="button"
                      onClick={() => setActiveDateFolder(dateKey)}
                      className="flex items-center justify-between gap-3 rounded-xl border p-3 text-left"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        backgroundColor: 'var(--bg-elevated)',
                      }}
                    >
                      <div className="flex items-center gap-3">
                        <Folder className="size-7 shrink-0" style={{ color: 'var(--accent)' }} aria-hidden="true" />
                        <div>
                          <p className="text-sm font-semibold">{dateKey}</p>
                          <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                            {items.length} photo{items.length === 1 ? '' : 's'}
                          </p>
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : null}

          {/* Folder Level 3: Photos inside Date Folder */}
          {activeTripFolderId !== null && activeDateFolder !== null ? (
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {visibleFiles.map((asset) => (
                <div
                  key={asset.id}
                  className="flex items-center justify-between gap-3 rounded-xl border p-2.5"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-elevated)',
                  }}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="size-14 shrink-0 overflow-hidden rounded-lg">
                      <OptimizedPicture
                        avifUrl={asset.avifThumbUrl}
                        webpUrl={asset.webpThumbUrl}
                        blurDataUrl={asset.blurDataUrl}
                        width={asset.width}
                        height={asset.height}
                        alt={asset.originalFilename}
                      />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold">{asset.originalFilename}</p>
                      <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        {formatBytes(asset.compressedBytes)} · {asset.width}×{asset.height}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPendingConfirm({ type: 'photo', asset })}
                    aria-label={`Delete ${asset.originalFilename}`}
                    className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-red-600 hover:bg-red-500/10 dark:text-red-400"
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          ) : null}
        </section>

        {/* Create Trip Folder */}
        <form onSubmit={handleCreateTrip} className="surface-card space-y-4 p-5 sm:p-6">
          <div className="flex items-center gap-2">
            <FolderPlus className="size-5" style={{ color: 'var(--accent)' }} aria-hidden="true" />
            <h2 className="text-lg font-bold">New Trip Folder</h2>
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
            Create Folder
          </button>
        </form>
      </div>

      {/* Native accessible confirmation modal */}
      <dialog
        ref={confirmDialogRef}
        {...({ closedby: 'any' } as Record<string, string>)}
        className="journey-dialog"
        aria-labelledby="confirm-delete-title"
        onClose={() => setPendingConfirm(null)}
        onClick={(e) => {
          if (e.target === confirmDialogRef.current) {
            setPendingConfirm(null);
          }
        }}
      >
        {pendingConfirm ? (
          <div className="max-w-md space-y-4 p-5 sm:p-6">
            <h1 id="confirm-delete-title" className="text-lg font-bold">
              {pendingConfirm.type === 'photo'
                ? 'Delete photo?'
                : pendingConfirm.type === 'trip'
                  ? 'Delete trip folder?'
                  : 'Clear entire database?'}
            </h1>
            <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
              {pendingConfirm.type === 'photo'
                ? `This permanently deletes "${pendingConfirm.asset.originalFilename}" from the database and media storage.`
                : pendingConfirm.type === 'trip'
                  ? `This permanently deletes "${pendingConfirm.trip.title}" along with all its moments and photos.`
                  : 'This permanently deletes all trips, moments, places, and photos from your database and storage.'}
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                autoFocus
                onClick={() => setPendingConfirm(null)}
                className="rounded-xl border px-4 py-2 text-xs font-semibold"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void executeConfirmedDelete()}
                className="rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700"
              >
                Confirm Delete
              </button>
            </div>
          </div>
        ) : null}
      </dialog>
    </div>
  );
}
