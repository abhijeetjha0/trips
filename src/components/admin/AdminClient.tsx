'use client';

import exifr from 'exifr';
import {
  AlertTriangle,
  CalendarDays,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Database,
  HardDrive,
  Image as ImageIcon,
  Lock,
  LogOut,
  Map as MapIcon,
  MapPin,
  PlusCircle,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { DatePill } from '@/components/ui/Badges';
import { OptimizedPicture } from '@/components/ui/OptimizedPicture';
import { GoogleMyMapEmbed } from '@/components/journeys/GoogleMyMapEmbed';
import { normalizeGoogleMyMapsUrl } from '@/lib/maps/mymaps';
import { extractDateFromFilename } from '@/lib/media/exif';
import type {
  AdminOverviewData,
  MediaAssetRecord,
  SyncRunSummary,
  TripRecord,
} from '@/types/trips';

export interface AdminInitialPayload extends Partial<AdminOverviewData> {
  authenticated: boolean;
  user?: { email: string; name: string; picture?: string | null };
  googleEnabled?: boolean;
  accessKeyEnabled?: boolean;
  allowedEmail?: string;
  oauthError?: string | null;
}

interface ScannedPhotoItem {
  id: string;
  file: File;
  previewUrl: string;
  scannedDate: string | null;
  autofilledDate: string;
  capturedAt: string | null;
  dateStatus: 'exif' | 'filename' | 'needs-confirmation';
  dateReason: string | null;
  latitude: number | null;
  longitude: number | null;
  cameraModel: string | null;
  make: string | null;
  model: string | null;
  exposureSummary: string | null;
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
  if (provider === 'local-uploads') return 'Local Uploads Storage';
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

async function scanPhotoMetadata(
  file: File,
  todayIso: string,
  fallbackCalendarDate: string,
): Promise<ScannedPhotoItem> {
  let exifDate: string | null = null;
  let capturedAt: string | null = null;
  let latitude: number | null = null;
  let longitude: number | null = null;
  let make: string | null = null;
  let model: string | null = null;
  let exposureSummary: string | null = null;

  try {
    const parsed = await exifr.parse(file, {
      gps: true,
      pick: [
        'DateTimeOriginal',
        'CreateDate',
        'ModifyDate',
        'Make',
        'Model',
        'ISO',
        'FNumber',
        'ExposureTime',
        'FocalLength',
        'latitude',
        'longitude',
      ],
    });

    const dt = parsed?.DateTimeOriginal ?? parsed?.CreateDate ?? parsed?.ModifyDate;
    if (dt instanceof Date && !Number.isNaN(dt.getTime())) {
      capturedAt = dt.toISOString();
      exifDate = capturedAt.slice(0, 10);
    } else if (typeof dt === 'string') {
      const normalized = new Date(dt.replace(/^(\d{4}):(\d{2}):(\d{2})/, '$1-$2-$3'));
      if (!Number.isNaN(normalized.getTime())) {
        capturedAt = normalized.toISOString();
        exifDate = capturedAt.slice(0, 10);
      }
    }

    if (typeof parsed?.latitude === 'number' && Number.isFinite(parsed.latitude)) {
      latitude = Number(parsed.latitude.toFixed(6));
    }
    if (typeof parsed?.longitude === 'number' && Number.isFinite(parsed.longitude)) {
      longitude = Number(parsed.longitude.toFixed(6));
    }
    make = typeof parsed?.Make === 'string' ? parsed.Make.trim() || null : null;
    model = typeof parsed?.Model === 'string' ? parsed.Model.trim() || null : null;

    const parts: string[] = [];
    if (typeof parsed?.FocalLength === 'number') parts.push(`${Math.round(parsed.FocalLength)}mm`);
    if (typeof parsed?.FNumber === 'number') parts.push(`f/${parsed.FNumber}`);
    if (typeof parsed?.ISO === 'number') parts.push(`ISO ${parsed.ISO}`);
    if (parts.length > 0) exposureSummary = parts.join(' · ');
  } catch {
    // Ignore client EXIF parse errors; filename & lastModified autofill still run
  }

  const cameraModel = [make, model].filter(Boolean).join(' ').trim() || null;
  const filenameDate = extractDateFromFilename(file.name);
  const lastModifiedIso =
    typeof file.lastModified === 'number' && file.lastModified > 0
      ? new Date(file.lastModified).toISOString().slice(0, 10)
      : null;

  let dateStatus: ScannedPhotoItem['dateStatus'] = 'needs-confirmation';
  let dateReason: string | null = null;
  let autofilledDate = fallbackCalendarDate;

  if (exifDate && exifDate !== todayIso) {
    dateStatus = 'exif';
    autofilledDate = exifDate;
  } else if (exifDate === todayIso) {
    dateStatus = 'needs-confirmation';
    autofilledDate = filenameDate && filenameDate !== todayIso ? filenameDate : todayIso;
    dateReason = 'Photo EXIF date is showing today. Confirm or tag the right calendar date.';
  } else if (filenameDate && filenameDate !== todayIso) {
    dateStatus = 'filename';
    autofilledDate = filenameDate;
  } else if (lastModifiedIso && lastModifiedIso !== todayIso) {
    dateStatus = 'needs-confirmation';
    autofilledDate = lastModifiedIso;
    dateReason = 'No EXIF capture date found; autofilled from file modified date. Please verify.';
  } else {
    dateStatus = 'needs-confirmation';
    autofilledDate = filenameDate ?? fallbackCalendarDate;
    dateReason =
      'Photo date is unknown or showing today. Autofilled — please tag the right date on the calendar.';
  }

  let previewUrl = '';
  try {
    if (typeof URL.createObjectURL === 'function') {
      previewUrl = URL.createObjectURL(file);
    }
  } catch {
    previewUrl = '';
  }

  return {
    id: `${file.name}-${file.size}-${file.lastModified}-${Math.random().toString(36).slice(2, 6)}`,
    file,
    previewUrl,
    scannedDate: exifDate ?? filenameDate,
    autofilledDate,
    capturedAt,
    dateStatus,
    dateReason,
    latitude,
    longitude,
    cameraModel,
    make,
    model,
    exposureSummary,
  };
}

async function prepareUploadFile(item: ScannedPhotoItem): Promise<File> {
  // Keep raw file under 3.5MB so server preserves full raw EXIF; larger files pre-shrink in browser
  if (item.file.size <= 3_500_000) {
    return item.file;
  }

  try {
    const bitmap = await createImageBitmap(item.file);
    const maxDim = 1600;
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return item.file;
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.84),
    );
    if (!blob) return item.file;

    return new File([blob], item.file.name.replace(/\.[^.]+$/, '.jpg'), {
      type: 'image/jpeg',
    });
  } catch {
    return item.file;
  }
}

export function AdminClient({ initial }: { initial: AdminInitialPayload }) {
  const [state, setState] = useState<AdminInitialPayload>(initial);
  const [accessKey, setAccessKey] = useState('');
  const [authError, setAuthError] = useState<string | null>(
    initial.oauthError ? (OAUTH_ERROR_COPY[initial.oauthError] ?? 'Sign-in failed.') : null,
  );
  const [signingIn, setSigningIn] = useState(false);
  const [uploadingPhotos, setUploadingPhotos] = useState(false);
  const [creatingLocation, setCreatingLocation] = useState(false);
  const [syncingDates, setSyncingDates] = useState(false);
  const [deletingRecord, setDeletingRecord] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Calendar Upload state
  const todayIso = new Date().toISOString().slice(0, 10);
  const [calYear, setCalYear] = useState(() => Number(todayIso.slice(0, 4)));
  const [calMonth, setCalMonth] = useState(() => Number(todayIso.slice(5, 7)));
  const [selectedCalendarDate, setSelectedCalendarDate] = useState(todayIso);
  const [dateEditedByAdmin, setDateEditedByAdmin] = useState(false);
  const [dateConfirmed, setDateConfirmed] = useState(false);

  // Scanned queue & click-to-pick state
  const [scannedItems, setScannedItems] = useState<ScannedPhotoItem[]>([]);
  const [pickedItemId, setPickedItemId] = useState<string | null>(null);
  const [placeLabel, setPlaceLabel] = useState('');
  const [story, setStory] = useState('');
  const [tripId, setTripId] = useState('');

  // New Trip Location state (no Start/End Date, no Destination/Region)
  const [newLocationName, setNewLocationName] = useState('');
  const [newLocationSummary, setNewLocationSummary] = useState('');
  const [newLocationMapUrl, setNewLocationMapUrl] = useState('');
  const [newLocationMapError, setNewLocationMapError] = useState<string | null>(null);
  const newLocationMapInputRef = useRef<HTMLInputElement | null>(null);

  // Edit Trip Location Google My Maps modal state
  const [editingMapTrip, setEditingMapTrip] = useState<TripRecord | null>(null);
  const [editMapUrl, setEditMapUrl] = useState('');
  const [editMapError, setEditMapError] = useState<string | null>(null);
  const [savingMap, setSavingMap] = useState(false);
  const mapDialogRef = useRef<HTMLDialogElement | null>(null);
  const editMapInputRef = useRef<HTMLInputElement | null>(null);

  // Trip Location navigation state
  const [activeTripLocationId, setActiveTripLocationId] = useState<number | 'unassigned' | null>(
    null,
  );
  const [activeDateGroup, setActiveDateGroup] = useState<string | null>(null);

  // Uploaded photo metadata inspector dialog & delete confirmation modal
  const [inspectedAsset, setInspectedAsset] = useState<MediaAssetRecord | null>(null);
  const inspectDialogRef = useRef<HTMLDialogElement | null>(null);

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

  useEffect(() => {
    const dialog = inspectDialogRef.current;
    if (!dialog) return;
    if (inspectedAsset) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [inspectedAsset]);

  useEffect(() => {
    const dialog = mapDialogRef.current;
    if (!dialog) return;
    if (editingMapTrip) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [editingMapTrip]);

  useEffect(() => {
    const onAuthChanged = (event: Event) => {
      const custom = event as CustomEvent<{ source?: string }>;
      if (custom.detail?.source === 'admin') return;
      void (async () => {
        try {
          const res = await fetch('/api/admin/auth', { cache: 'no-store' });
          if (res.ok) {
            const next = (await res.json()) as AdminInitialPayload;
            setState(next);
          }
        } catch {
          // Ignore transient network errors on auth sync
        }
      })();
    };
    window.addEventListener('admin-auth-changed', onAuthChanged);
    return () => {
      window.removeEventListener('admin-auth-changed', onAuthChanged);
    };
  }, []);

  const clearScannedItems = (items: ScannedPhotoItem[]) => {
    for (const item of items) {
      if (item.previewUrl && typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(item.previewUrl);
      }
    }
  };

  const applyScannedItemToForm = (item: ScannedPhotoItem) => {
    setPickedItemId(item.id);
    const chosenDate = item.autofilledDate;
    setSelectedCalendarDate(chosenDate);
    if (/^\d{4}-\d{2}-\d{2}$/.test(chosenDate)) {
      setCalYear(Number(chosenDate.slice(0, 4)));
      setCalMonth(Number(chosenDate.slice(5, 7)));
    }
    setDateEditedByAdmin(false);
    setDateConfirmed(item.dateStatus !== 'needs-confirmation');

    if (item.latitude != null && item.longitude != null && !placeLabel.trim()) {
      setPlaceLabel(`${item.latitude.toFixed(4)}, ${item.longitude.toFixed(4)}`);
    }
  };

  const handleFileSelect = async (filesList: FileList | null) => {
    clearScannedItems(scannedItems);
    const files = Array.from(filesList ?? []);
    if (files.length === 0) {
      setScannedItems([]);
      setPickedItemId(null);
      setDateConfirmed(false);
      return;
    }

    const scanned = await Promise.all(
      files.map((f) => scanPhotoMetadata(f, todayIso, selectedCalendarDate)),
    );
    setScannedItems(scanned);
    if (scanned[0]) {
      applyScannedItemToForm(scanned[0]);
    }
  };

  const pickMetadataFromUploadedAsset = (asset: MediaAssetRecord) => {
    if (asset.calendarDate && /^\d{4}-\d{2}-\d{2}$/.test(asset.calendarDate)) {
      setSelectedCalendarDate(asset.calendarDate);
      setCalYear(Number(asset.calendarDate.slice(0, 4)));
      setCalMonth(Number(asset.calendarDate.slice(5, 7)));
      setDateEditedByAdmin(true);
      setDateConfirmed(asset.calendarDate !== todayIso);
    }
    if (asset.tripId != null) {
      setTripId(String(asset.tripId));
    }
    if (asset.exifLat != null && asset.exifLng != null) {
      setPlaceLabel(`${asset.exifLat.toFixed(4)}, ${asset.exifLng.toFixed(4)}`);
    }
    setInspectedAsset(null);
    setStatusMessage(
      `Picked metadata from ${asset.originalFilename} (${asset.calendarDate ?? 'undated'}).`,
    );
  };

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
    setSigningIn(true);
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
      window.dispatchEvent(new CustomEvent('admin-auth-changed', { detail: { source: 'admin' } }));
    } finally {
      setSigningIn(false);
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
    window.dispatchEvent(new CustomEvent('admin-auth-changed', { detail: { source: 'admin' } }));
  };

  const needsDateReview = useMemo(
    () => scannedItems.some((item) => item.dateStatus === 'needs-confirmation'),
    [scannedItems],
  );

  const handleUpload = async (e: FormEvent) => {
    e.preventDefault();
    if (scannedItems.length === 0) return;
    if (needsDateReview && !dateConfirmed && selectedCalendarDate === todayIso) {
      setStatusMessage(
        'Please confirm the date or tag the right date on the calendar before uploading.',
      );
      return;
    }

    setUploadingPhotos(true);
    setStatusMessage(null);
    let uploadedCount = 0;
    let lastError: string | null = null;

    try {
      for (const item of scannedItems) {
        const uploadFile = await prepareUploadFile(item);
        const form = new FormData();
        form.append('file', uploadFile);
        form.append('clientOriginalBytes', String(item.file.size));
        form.append('fallbackDate', dateEditedByAdmin ? selectedCalendarDate : item.autofilledDate);
        form.append('dateMode', dateEditedByAdmin ? 'calendar' : 'exif');
        if (item.scannedDate) form.append('exifDate', item.scannedDate);
        if (item.capturedAt) form.append('exifCapturedAt', item.capturedAt);
        if (item.latitude != null) form.append('exifLat', String(item.latitude));
        if (item.longitude != null) form.append('exifLng', String(item.longitude));
        if (item.cameraModel) form.append('exifCamera', item.cameraModel);
        if (item.make) form.append('exifMake', item.make);
        if (item.model) form.append('exifModel', item.model);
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
          lastError = data.error ?? `Failed to upload ${item.file.name}.`;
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
          `Uploaded ${uploadedCount} photo${uploadedCount === 1 ? '' : 's'} to ${selectedCalendarDate} with metadata preserved (under 500 KB each).`,
        );
        clearScannedItems(scannedItems);
        setScannedItems([]);
        setPickedItemId(null);
        setDateConfirmed(false);
        if (fileInputRef.current) fileInputRef.current.value = '';
        setPlaceLabel('');
        setStory('');
      }
      await refreshOverview();
    } finally {
      setUploadingPhotos(false);
    }
  };

  const handleCalendarSync = async () => {
    setSyncingDates(true);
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
      setSyncingDates(false);
    }
  };

  const handleCreateTripLocation = async (e: FormEvent) => {
    e.preventDefault();
    setNewLocationMapError(null);

    let normalizedMapUrl: string | null = null;
    if (newLocationMapUrl.trim()) {
      const parsedMap = normalizeGoogleMyMapsUrl(newLocationMapUrl);
      if (!parsedMap.ok) {
        setNewLocationMapError(parsedMap.error);
        newLocationMapInputRef.current?.focus();
        return;
      }
      normalizedMapUrl = parsedMap.url;
    }

    setCreatingLocation(true);
    setStatusMessage(null);
    try {
      const res = await fetch('/api/trips', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: newLocationName,
          summary: newLocationSummary,
          myMapUrl: normalizedMapUrl,
        }),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        setStatusMessage(err.error ?? 'Could not create Trip Location.');
        return;
      }
      setNewLocationName('');
      setNewLocationSummary('');
      setNewLocationMapUrl('');
      setStatusMessage('Created new Trip Location.');
      await refreshOverview();
    } catch {
      setStatusMessage('Network error while creating Trip Location.');
    } finally {
      setCreatingLocation(false);
    }
  };

  const openMapDialog = (trip: TripRecord) => {
    setEditingMapTrip(trip);
    setEditMapUrl(trip.myMapUrl ?? '');
    setEditMapError(null);
  };

  const handleSaveTripMap = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingMapTrip) return;

    const parsed = normalizeGoogleMyMapsUrl(editMapUrl);
    if (!parsed.ok) {
      setEditMapError(parsed.error);
      editMapInputRef.current?.focus();
      return;
    }

    const targetTripId = editingMapTrip.id;
    const targetTitle = editingMapTrip.title;
    setSavingMap(true);
    setEditMapError(null);
    setStatusMessage(null);
    try {
      const res = await fetch(`/api/admin/trips/${targetTripId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ myMapUrl: parsed.url }),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        setEditMapError(err.error ?? 'Could not save Google My Maps URL.');
        return;
      }
      setEditingMapTrip((prev) => (prev?.id === targetTripId ? null : prev));
      setStatusMessage(
        parsed.url
          ? `Embedded Google My Map for "${targetTitle}".`
          : `Removed Google My Map from "${targetTitle}".`,
      );
      await refreshOverview();
    } catch {
      setEditMapError('Network error while saving Google My Maps URL.');
    } finally {
      setSavingMap(false);
    }
  };

  const handleRemoveTripMap = async () => {
    if (!editingMapTrip) return;
    const targetTripId = editingMapTrip.id;
    const targetTitle = editingMapTrip.title;
    setSavingMap(true);
    setEditMapError(null);
    setStatusMessage(null);
    try {
      const res = await fetch(`/api/admin/trips/${targetTripId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ myMapUrl: null }),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        setEditMapError(err.error ?? 'Could not remove Google My Maps URL.');
        return;
      }
      setEditingMapTrip((prev) => (prev?.id === targetTripId ? null : prev));
      setStatusMessage(`Removed Google My Map from "${targetTitle}".`);
      await refreshOverview();
    } catch {
      setEditMapError('Network error while removing Google My Maps URL.');
    } finally {
      setSavingMap(false);
    }
  };

  const executeConfirmedDelete = async () => {
    if (!pendingConfirm) return;
    const action = pendingConfirm;
    setPendingConfirm(null);
    setDeletingRecord(true);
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
          setStatusMessage(err.error ?? 'Could not delete Trip Location.');
          return;
        }
        if (activeTripLocationId === action.trip.id) {
          setActiveTripLocationId(null);
          setActiveDateGroup(null);
        }
        setStatusMessage(`Deleted Trip Location "${action.trip.title}" and its photos.`);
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
        setActiveTripLocationId(null);
        setActiveDateGroup(null);
        setStatusMessage(
          'Cleared all Trip Locations, moments, places, and photos from the database.',
        );
      }
      await refreshOverview();
    } finally {
      setDeletingRecord(false);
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

  const activeTripLocation = useMemo(
    () =>
      typeof activeTripLocationId === 'number'
        ? ((state.trips ?? []).find((t) => t.id === activeTripLocationId) ?? null)
        : null,
    [state.trips, activeTripLocationId],
  );

  const locationMedia = useMemo(() => {
    const all = state.media ?? [];
    if (activeTripLocationId === 'unassigned') {
      return all.filter((m) => m.tripId == null);
    }
    if (typeof activeTripLocationId === 'number') {
      return all.filter((m) => m.tripId === activeTripLocationId);
    }
    return [];
  }, [state.media, activeTripLocationId]);

  const dateSubgroups = useMemo(() => {
    const map = new Map<string, MediaAssetRecord[]>();
    for (const m of locationMedia) {
      const key = m.calendarDate ?? 'Undated';
      const arr = map.get(key) ?? [];
      arr.push(m);
      map.set(key, arr);
    }
    return Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [locationMedia]);

  const visibleFiles = useMemo(() => {
    if (!activeDateGroup) return [];
    return locationMedia.filter((m) => (m.calendarDate ?? 'Undated') === activeDateGroup);
  }, [locationMedia, activeDateGroup]);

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
            <strong className="font-semibold">
              {state.allowedEmail ?? 'abhijeetjha0@gmail.com'}
            </strong>
            .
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
            <form
              onSubmit={handleAccessKeyLogin}
              className="mt-5 space-y-3 border-t pt-5"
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
                disabled={signingIn}
                className="w-full rounded-xl border px-4 py-2.5 text-sm font-semibold transition-opacity hover:opacity-90 disabled:opacity-50"
                style={{
                  borderColor: 'var(--accent)',
                  color: 'var(--accent)',
                }}
              >
                {signingIn ? 'Verifying...' : 'Sign in with Access Key'}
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
          <div
            className="flex items-center gap-2 text-xs font-semibold"
            style={{ color: 'var(--accent)' }}
          >
            <ShieldCheck className="size-4" aria-hidden="true" />
            <span>Signed in as {state.user?.email ?? state.allowedEmail}</span>
          </div>
          <h1 className="section-heading mt-1 font-extrabold">Trip Library Admin</h1>
          <p className="mt-1 text-sm" style={{ color: 'var(--text-muted)' }}>
            Auto-scan photo metadata, pick dates on the calendar, organize by Trip Location, and
            manage database storage.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleCalendarSync()}
            disabled={syncingDates}
            className="inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold disabled:opacity-50"
            style={{
              backgroundColor: 'var(--accent)',
              color: 'var(--accent-contrast)',
            }}
          >
            <RefreshCw className="size-3.5" aria-hidden="true" />
            {syncingDates ? 'Syncing...' : 'Sync Pending Dates'}
          </button>
          <button
            type="button"
            onClick={() => setPendingConfirm({ type: 'clear-all' })}
            disabled={
              deletingRecord ||
              (state.photoStats?.totalPhotos === 0 && (state.trips?.length ?? 0) === 0)
            }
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
          <CheckCircle2
            className="size-4 shrink-0"
            style={{ color: 'var(--accent)' }}
            aria-hidden="true"
          />
          <span>{statusMessage}</span>
        </div>
      ) : null}

      {/* Admin-only Storage & Photo Count Overview */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="surface-card p-4">
          <div
            className="flex items-center justify-between text-xs"
            style={{ color: 'var(--text-muted)' }}
          >
            <span>Total Photos</span>
            <ImageIcon className="size-4" aria-hidden="true" />
          </div>
          <p className="mt-1.5 text-2xl font-bold">{state.photoStats?.totalPhotos ?? 0}</p>
          <p className="mt-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
            Across {state.trips?.length ?? 0} Trip Location{state.trips?.length === 1 ? '' : 's'}
          </p>
        </div>

        <div className="surface-card p-4">
          <div
            className="flex items-center justify-between text-xs"
            style={{ color: 'var(--text-muted)' }}
          >
            <span>Total Photo Size</span>
            <HardDrive className="size-4" aria-hidden="true" />
          </div>
          <p className="mt-1.5 text-2xl font-bold">
            {formatBytes(state.photoStats?.totalPhotoBytes ?? 0)}
          </p>
          <p className="mt-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
            Under 500 KB each · metadata preserved
          </p>
        </div>

        {dbQuota ? (
          <div className="surface-card p-4">
            <div
              className="flex items-center justify-between text-xs"
              style={{ color: 'var(--text-muted)' }}
            >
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
            <div
              className="flex items-center justify-between text-xs"
              style={{ color: 'var(--text-muted)' }}
            >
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

      {/* Add Photo by Calendar + Auto-Scan Metadata */}
      <section aria-labelledby="calendar-upload-heading" className="surface-card p-5 sm:p-6">
        <div
          className="flex flex-wrap items-center justify-between gap-3 border-b pb-4"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div>
            <div
              className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider"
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
                      setDateEditedByAdmin(true);
                      setDateConfirmed(iso !== todayIso);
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
              <div
                className="mt-4 space-y-2 border-t pt-4"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <p className="text-xs font-semibold">
                  Photos on {selectedCalendarDate} ({selectedDayPhotos.length}) — click to pick
                  metadata
                </p>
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
                      <button
                        type="button"
                        onClick={() => setInspectedAsset(asset)}
                        className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                      >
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
                          <p
                            className="truncate text-[11px]"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            {formatBytes(asset.compressedBytes)}
                            {asset.cameraModel ? ` · ${asset.cameraModel}` : ''}
                          </p>
                        </div>
                      </button>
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

          {/* Upload Form bound to selected Calendar Date & Auto-Scanned Metadata */}
          <form
            onSubmit={handleUpload}
            className="space-y-4 rounded-2xl border p-4 sm:p-5"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-elevated)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <UploadCloud
                  className="size-5"
                  style={{ color: 'var(--accent)' }}
                  aria-hidden="true"
                />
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
                onChange={(e) => void handleFileSelect(e.target.files)}
                className="mt-1.5 block w-full text-xs"
              />
            </div>

            {/* Auto-Scanned Photo Metadata Cards (Click to Pick) */}
            {scannedItems.length > 0 ? (
              <div className="space-y-2">
                <p
                  className="text-[11px] font-semibold uppercase tracking-wide"
                  style={{ color: 'var(--text-muted)' }}
                >
                  Auto-Scanned Metadata (click a photo to pick)
                </p>
                <div className="max-h-52 space-y-2 overflow-y-auto pr-1">
                  {scannedItems.map((item) => {
                    const isPicked = pickedItemId === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => applyScannedItemToForm(item)}
                        aria-pressed={isPicked}
                        className="flex w-full items-start gap-2.5 rounded-xl border p-2 text-left transition-colors"
                        style={{
                          borderColor: isPicked ? 'var(--accent)' : 'var(--border-subtle)',
                          backgroundColor: isPicked
                            ? 'color-mix(in srgb, var(--accent) 12%, var(--bg-surface))'
                            : 'var(--bg-surface)',
                        }}
                      >
                        {item.previewUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={item.previewUrl}
                            alt={item.file.name}
                            className="size-12 shrink-0 rounded-lg object-cover"
                          />
                        ) : (
                          <div
                            className="flex size-12 shrink-0 items-center justify-center rounded-lg"
                            style={{ backgroundColor: 'var(--bg-elevated)' }}
                          >
                            <ImageIcon className="size-4" aria-hidden="true" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1 space-y-0.5 text-[11px]">
                          <p className="truncate text-xs font-semibold">{item.file.name}</p>
                          <p style={{ color: 'var(--text-muted)' }}>
                            Date: <strong>{item.autofilledDate}</strong>{' '}
                            {item.dateStatus === 'exif'
                              ? '(EXIF)'
                              : item.dateStatus === 'filename'
                                ? '(from filename)'
                                : '(needs check)'}
                          </p>
                          {item.cameraModel || item.exposureSummary ? (
                            <p className="truncate" style={{ color: 'var(--text-muted)' }}>
                              <Camera className="mr-1 inline size-3" aria-hidden="true" />
                              {[item.cameraModel, item.exposureSummary].filter(Boolean).join(' · ')}
                            </p>
                          ) : null}
                          {item.latitude != null && item.longitude != null ? (
                            <p className="truncate" style={{ color: 'var(--accent)' }}>
                              <MapPin className="mr-1 inline size-3" aria-hidden="true" />
                              GPS: {item.latitude.toFixed(4)}, {item.longitude.toFixed(4)}
                            </p>
                          ) : null}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {/* Unknown or Today Date Warning & Confirmation */}
            {needsDateReview && selectedCalendarDate === todayIso ? (
              <div
                role="alert"
                className="space-y-2 rounded-xl border border-amber-500/50 bg-amber-500/10 p-3 text-xs"
              >
                <div className="flex items-start gap-2 font-semibold text-amber-700 dark:text-amber-300">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                  <span>
                    Photo date is unknown or showing today ({todayIso}). Autofilled — please tag the
                    right date on the calendar or confirm below.
                  </span>
                </div>
                <label className="flex items-center gap-2 font-medium">
                  <input
                    type="checkbox"
                    checked={dateConfirmed}
                    onChange={(e) => setDateConfirmed(e.target.checked)}
                  />
                  <span>Confirm {selectedCalendarDate} is the right date for this photo</span>
                </label>
              </div>
            ) : null}

            <div>
              <label htmlFor="calendar-target-date" className="block text-xs font-semibold">
                Date
              </label>
              <input
                id="calendar-target-date"
                type="date"
                value={selectedCalendarDate}
                onChange={(e) => {
                  const next = e.target.value;
                  setSelectedCalendarDate(next);
                  setDateEditedByAdmin(true);
                  setDateConfirmed(next !== todayIso);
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
              <label htmlFor="target-trip" className="block text-xs font-semibold">
                Trip Location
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
                <option value="">Auto-match by location</option>
                {state.trips?.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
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
              disabled={uploadingPhotos || scannedItems.length === 0}
              className="inline-flex w-full items-center justify-center gap-2.5 rounded-2xl px-6 py-4 text-base font-bold shadow-md transition-opacity hover:opacity-90 disabled:opacity-50"
              style={{
                backgroundColor: 'var(--accent)',
                color: 'var(--accent-contrast)',
              }}
            >
              <UploadCloud className="size-5" aria-hidden="true" />
              {uploadingPhotos
                ? 'Uploading...'
                : `Upload Photo${scannedItems.length > 1 ? 's' : ''} (${selectedCalendarDate})`}
            </button>
          </form>
        </div>
      </section>

      {/* Trip Locations Manager + Create Trip Location */}
      <div className="grid gap-6 lg:grid-cols-[1.45fr_1fr]">
        <section aria-labelledby="trip-locations-heading" className="surface-card p-5 sm:p-6">
          <div
            className="flex flex-wrap items-center justify-between gap-2 border-b pb-3"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div className="flex items-center gap-2">
              <MapPin className="size-5" style={{ color: 'var(--accent)' }} aria-hidden="true" />
              <h2 id="trip-locations-heading" className="text-lg font-bold">
                Trip Locations
              </h2>
            </div>

            {/* Breadcrumbs */}
            <nav
              aria-label="Trip Location breadcrumbs"
              className="flex flex-wrap items-center gap-1 text-xs"
            >
              <button
                type="button"
                onClick={() => {
                  setActiveTripLocationId(null);
                  setActiveDateGroup(null);
                }}
                className="rounded-md px-2 py-1 font-semibold hover:underline"
                style={{
                  color: activeTripLocationId === null ? 'var(--accent)' : 'var(--text-muted)',
                }}
              >
                Trip Locations
              </button>
              {activeTripLocation ? (
                <>
                  <span style={{ color: 'var(--text-muted)' }}>/</span>
                  <button
                    type="button"
                    onClick={() => setActiveDateGroup(null)}
                    className="rounded-md px-2 py-1 font-semibold hover:underline"
                    style={{
                      color: activeDateGroup === null ? 'var(--accent)' : 'var(--text-muted)',
                    }}
                  >
                    {activeTripLocation.title}
                  </button>
                </>
              ) : null}
              {activeTripLocationId === 'unassigned' ? (
                <>
                  <span style={{ color: 'var(--text-muted)' }}>/</span>
                  <button
                    type="button"
                    onClick={() => setActiveDateGroup(null)}
                    className="rounded-md px-2 py-1 font-semibold"
                    style={{ color: 'var(--accent)' }}
                  >
                    Unassigned
                  </button>
                </>
              ) : null}
              {activeDateGroup ? (
                <>
                  <span style={{ color: 'var(--text-muted)' }}>/</span>
                  <span
                    className="rounded-md px-2 py-1 font-semibold"
                    style={{ color: 'var(--accent)' }}
                  >
                    {activeDateGroup}
                  </span>
                </>
              ) : null}
            </nav>
          </div>

          {/* Level 1: Trip Locations */}
          {activeTripLocationId === null ? (
            <div className="mt-4 space-y-2">
              {(state.trips?.length ?? 0) === 0 && (state.media?.length ?? 0) === 0 ? (
                <div
                  className="rounded-xl border border-dashed p-8 text-center text-xs"
                  style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
                >
                  No Trip Locations yet. Create a Trip Location or upload photos on any calendar
                  date above.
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
                            setActiveTripLocationId(trip.id);
                            setActiveDateGroup(null);
                          }}
                          className="flex min-w-0 flex-1 items-center gap-3 text-left"
                        >
                          <MapPin
                            className="size-7 shrink-0"
                            style={{ color: trip.accentColor || 'var(--accent)' }}
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold">{trip.title}</p>
                            <p
                              className="truncate text-[11px]"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              {count} photo{count === 1 ? '' : 's'}
                              {trip.myMapUrl ? ' · Map embedded' : ''}
                            </p>
                          </div>
                        </button>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openMapDialog(trip)}
                            aria-label={`Edit Google My Map for ${trip.title}`}
                            title={trip.myMapUrl ? 'Edit Google My Map' : 'Embed Google My Map'}
                            className="inline-flex size-8 items-center justify-center rounded-lg transition-colors hover:bg-black/5 dark:hover:bg-white/10"
                            style={{
                              color: trip.myMapUrl ? 'var(--accent)' : 'var(--text-muted)',
                            }}
                          >
                            <MapIcon className="size-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingConfirm({ type: 'trip', trip })}
                            aria-label={`Delete Trip Location ${trip.title}`}
                            className="inline-flex size-8 items-center justify-center rounded-lg text-red-600 hover:bg-red-500/10 dark:text-red-400"
                          >
                            <Trash2 className="size-4" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    );
                  })}

                  {(state.media ?? []).some((m) => m.tripId == null) ? (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTripLocationId('unassigned');
                        setActiveDateGroup(null);
                      }}
                      className="flex items-center gap-3 rounded-xl border p-3 text-left"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        backgroundColor: 'var(--bg-elevated)',
                      }}
                    >
                      <MapPin
                        className="size-7 shrink-0"
                        style={{ color: 'var(--text-muted)' }}
                        aria-hidden="true"
                      />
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

          {/* Level 2: Dates inside Trip Location */}
          {activeTripLocationId !== null && activeDateGroup === null ? (
            <div className="mt-4 space-y-3">
              {activeTripLocation ? (
                <div
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-xs"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-elevated)',
                  }}
                >
                  <div className="flex items-center gap-2">
                    <MapIcon
                      className="size-4 shrink-0"
                      style={{
                        color: activeTripLocation.myMapUrl ? 'var(--accent)' : 'var(--text-muted)',
                      }}
                      aria-hidden="true"
                    />
                    <span style={{ color: 'var(--text-muted)' }}>
                      {activeTripLocation.myMapUrl
                        ? 'Google My Map embedded for this Trip Location'
                        : 'No Google My Map embedded yet'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => openMapDialog(activeTripLocation)}
                    className="rounded-full border px-3 py-1 text-xs font-semibold transition-colors hover:opacity-85"
                    style={{
                      borderColor: 'var(--accent)',
                      color: 'var(--accent)',
                    }}
                  >
                    {activeTripLocation.myMapUrl ? 'Edit Map' : 'Embed Map'}
                  </button>
                </div>
              ) : null}

              {dateSubgroups.length === 0 ? (
                <p className="py-6 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                  No photos in this Trip Location yet.
                </p>
              ) : (
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {dateSubgroups.map(([dateKey, items]) => (
                    <button
                      key={dateKey}
                      type="button"
                      onClick={() => setActiveDateGroup(dateKey)}
                      className="flex items-center justify-between gap-3 rounded-xl border p-3 text-left"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        backgroundColor: 'var(--bg-elevated)',
                      }}
                    >
                      <div className="flex items-center gap-3">
                        <CalendarDays
                          className="size-6 shrink-0"
                          style={{ color: 'var(--accent)' }}
                          aria-hidden="true"
                        />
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

          {/* Level 3: Photos inside Date */}
          {activeTripLocationId !== null && activeDateGroup !== null ? (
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
                  <button
                    type="button"
                    onClick={() => setInspectedAsset(asset)}
                    className="flex min-w-0 flex-1 items-center gap-3 text-left"
                  >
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
                  </button>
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

        {/* Create Trip Location (location-wise only, no Start/End Date, Destination, or Region) */}
        <form onSubmit={handleCreateTripLocation} className="surface-card space-y-4 p-5 sm:p-6">
          <div className="flex items-center gap-2">
            <PlusCircle className="size-5" style={{ color: 'var(--accent)' }} aria-hidden="true" />
            <h2 className="text-lg font-bold">New Trip Location</h2>
          </div>

          <div>
            <label htmlFor="trip-location-name" className="block text-xs font-semibold">
              Trip Location Name
            </label>
            <input
              id="trip-location-name"
              type="text"
              required
              value={newLocationName}
              onChange={(e) => setNewLocationName(e.target.value)}
              placeholder="e.g. Spiti Valley or South Goa"
              className="mt-1 w-full rounded-xl border px-3 py-2 text-xs"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-elevated)',
              }}
            />
          </div>

          <div>
            <label htmlFor="trip-location-summary" className="block text-xs font-semibold">
              Notes (optional)
            </label>
            <textarea
              id="trip-location-summary"
              rows={3}
              value={newLocationSummary}
              onChange={(e) => setNewLocationSummary(e.target.value)}
              placeholder="Short description for this Trip Location..."
              className="mt-1 w-full rounded-xl border px-3 py-2 text-xs"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-elevated)',
              }}
            />
          </div>

          <div>
            <label htmlFor="trip-location-map-url" className="block text-xs font-semibold">
              Google My Maps URL (optional)
            </label>
            <input
              ref={newLocationMapInputRef}
              id="trip-location-map-url"
              name="myMapUrl"
              type="text"
              inputMode="url"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              value={newLocationMapUrl}
              onChange={(e) => {
                setNewLocationMapUrl(e.target.value);
                if (newLocationMapError) setNewLocationMapError(null);
              }}
              aria-invalid={newLocationMapError ? 'true' : undefined}
              aria-describedby={
                newLocationMapError
                  ? 'trip-location-map-url-error trip-location-map-url-help'
                  : 'trip-location-map-url-help'
              }
              placeholder="https://www.google.com/maps/d/viewer?mid=..."
              className="mt-1 w-full rounded-xl border px-3 py-2 text-xs"
              style={{
                borderColor: newLocationMapError ? '#dc2626' : 'var(--border-subtle)',
                backgroundColor: 'var(--bg-elevated)',
              }}
            />
            <p
              id="trip-location-map-url-help"
              className="mt-1 text-[11px]"
              style={{ color: 'var(--text-muted)' }}
            >
              Paste a Google My Maps share link or &lt;iframe&gt; embed code (set sharing to anyone
              with link).
            </p>
            {newLocationMapError ? (
              <p
                id="trip-location-map-url-error"
                role="alert"
                className="mt-1 text-[11px] font-medium text-red-600 dark:text-red-400"
              >
                {newLocationMapError}
              </p>
            ) : null}
          </div>

          <button
            type="submit"
            disabled={creatingLocation}
            className="w-full rounded-xl border px-4 py-2.5 text-sm font-semibold transition-colors disabled:opacity-50"
            style={{
              borderColor: 'var(--accent)',
              color: 'var(--accent)',
            }}
          >
            {creatingLocation ? 'Creating...' : 'Create Trip Location'}
          </button>
        </form>
      </div>

      {/* Uploaded Photo Metadata Inspector & Click-to-Pick Dialog */}
      <dialog
        ref={inspectDialogRef}
        {...({ closedby: 'any' } as Record<string, string>)}
        className="journey-dialog"
        aria-labelledby="inspect-photo-title"
        onClose={() => setInspectedAsset(null)}
        onClick={(e) => {
          if (e.target === inspectDialogRef.current) {
            setInspectedAsset(null);
          }
        }}
      >
        {inspectedAsset ? (
          <div className="max-w-lg space-y-4 p-5 sm:p-6">
            <div className="flex items-center justify-between gap-4">
              <h1 id="inspect-photo-title" className="truncate text-base font-bold">
                {inspectedAsset.originalFilename}
              </h1>
              <button
                type="button"
                onClick={() => setInspectedAsset(null)}
                aria-label="Close photo metadata"
                className="inline-flex size-8 items-center justify-center rounded-full border"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>
            <div className="overflow-hidden rounded-xl">
              <OptimizedPicture
                avifUrl={inspectedAsset.avifUrl}
                webpUrl={inspectedAsset.webpUrl}
                blurDataUrl={inspectedAsset.blurDataUrl}
                width={inspectedAsset.width}
                height={inspectedAsset.height}
                alt={inspectedAsset.originalFilename}
              />
            </div>
            <dl
              className="grid grid-cols-2 gap-2 rounded-xl border p-3 text-xs"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-elevated)' }}
            >
              <div>
                <dt style={{ color: 'var(--text-muted)' }}>Calendar Date</dt>
                <dd className="font-semibold">{inspectedAsset.calendarDate ?? 'Unknown'}</dd>
              </div>
              <div>
                <dt style={{ color: 'var(--text-muted)' }}>Camera</dt>
                <dd className="font-semibold">{inspectedAsset.cameraModel ?? 'Not recorded'}</dd>
              </div>
              <div>
                <dt style={{ color: 'var(--text-muted)' }}>Coordinates</dt>
                <dd className="font-semibold">
                  {inspectedAsset.exifLat != null && inspectedAsset.exifLng != null
                    ? `${inspectedAsset.exifLat}, ${inspectedAsset.exifLng}`
                    : 'None'}
                </dd>
              </div>
              <div>
                <dt style={{ color: 'var(--text-muted)' }}>Stored Size</dt>
                <dd className="font-semibold">{formatBytes(inspectedAsset.compressedBytes)}</dd>
              </div>
            </dl>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => pickMetadataFromUploadedAsset(inspectedAsset)}
                className="rounded-xl px-4 py-2 text-xs font-semibold"
                style={{
                  backgroundColor: 'var(--accent)',
                  color: 'var(--accent-contrast)',
                }}
              >
                Pick Metadata for Upload
              </button>
            </div>
          </div>
        ) : null}
      </dialog>

      {/* Native accessible Google My Maps embed editor dialog */}
      <dialog
        ref={mapDialogRef}
        {...({ closedby: 'any' } as Record<string, string>)}
        className="journey-dialog w-full max-w-2xl"
        aria-labelledby="edit-map-dialog-title"
        onClose={() => {
          if (!savingMap) setEditingMapTrip(null);
        }}
        onClick={(e) => {
          if (e.target === mapDialogRef.current && !savingMap) {
            setEditingMapTrip(null);
          }
        }}
      >
        {editingMapTrip ? (
          <form onSubmit={handleSaveTripMap} className="space-y-4 p-5 sm:p-6">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <MapIcon className="size-5" style={{ color: 'var(--accent)' }} aria-hidden="true" />
                <h1 id="edit-map-dialog-title" className="text-base font-bold sm:text-lg">
                  Google My Maps Embed — {editingMapTrip.title}
                </h1>
              </div>
              <button
                type="button"
                disabled={savingMap}
                onClick={() => setEditingMapTrip(null)}
                aria-label="Close Google My Maps editor"
                className="inline-flex size-8 items-center justify-center rounded-full border disabled:opacity-50"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>

            <div>
              <label htmlFor="edit-trip-map-url" className="block text-xs font-semibold">
                Google My Maps URL or &lt;iframe&gt; Embed Code
              </label>
              <input
                ref={editMapInputRef}
                id="edit-trip-map-url"
                name="myMapUrl"
                type="text"
                inputMode="url"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                value={editMapUrl}
                onChange={(e) => {
                  setEditMapUrl(e.target.value);
                  if (editMapError) setEditMapError(null);
                }}
                aria-invalid={editMapError ? 'true' : undefined}
                aria-describedby={
                  editMapError ? 'edit-trip-map-error edit-trip-map-help' : 'edit-trip-map-help'
                }
                placeholder="https://www.google.com/maps/d/viewer?mid=..."
                className="mt-1.5 w-full rounded-xl border px-3 py-2 text-xs"
                style={{
                  borderColor: editMapError ? '#dc2626' : 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-elevated)',
                }}
              />
              <p
                id="edit-trip-map-help"
                className="mt-1 text-[11px]"
                style={{ color: 'var(--text-muted)' }}
              >
                Supports Google My Maps /viewer, /edit, or /embed links, or full &lt;iframe&gt;
                snippets. Make sure the map&apos;s Google sharing is enabled (&ldquo;Anyone with
                this link can view&rdquo;).
              </p>
              {editMapError ? (
                <p
                  id="edit-trip-map-error"
                  role="alert"
                  className="mt-1.5 text-xs font-medium text-red-600 dark:text-red-400"
                >
                  {editMapError}
                </p>
              ) : null}
            </div>

            {(() => {
              const preview = normalizeGoogleMyMapsUrl(editMapUrl);
              if (!preview.ok || !preview.url) return null;
              return (
                <div className="space-y-1.5">
                  <p
                    className="text-[11px] font-semibold uppercase tracking-wide"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    Live Map Preview
                  </p>
                  <GoogleMyMapEmbed
                    mapUrl={preview.url}
                    title={editingMapTrip.title}
                    accentColor={editingMapTrip.accentColor}
                    compact
                  />
                </div>
              );
            })()}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              {editingMapTrip.myMapUrl ? (
                <button
                  type="button"
                  disabled={savingMap}
                  onClick={() => void handleRemoveTripMap()}
                  className="rounded-xl border border-red-500/40 px-3.5 py-2 text-xs font-semibold text-red-600 hover:bg-red-500/10 disabled:opacity-50 dark:text-red-400"
                >
                  Remove Map
                </button>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={savingMap}
                  onClick={() => setEditingMapTrip(null)}
                  className="rounded-xl border px-4 py-2 text-xs font-semibold disabled:opacity-50"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingMap}
                  className="rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50"
                  style={{
                    backgroundColor: 'var(--accent)',
                    color: 'var(--accent-contrast)',
                  }}
                >
                  {savingMap ? 'Saving...' : 'Save Map'}
                </button>
              </div>
            </div>
          </form>
        ) : null}
      </dialog>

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
                  ? 'Delete Trip Location?'
                  : 'Clear entire database?'}
            </h1>
            <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
              {pendingConfirm.type === 'photo'
                ? `This permanently deletes "${pendingConfirm.asset.originalFilename}" from the database and media storage.`
                : pendingConfirm.type === 'trip'
                  ? `This permanently deletes "${pendingConfirm.trip.title}" along with all its moments and photos.`
                  : 'This permanently deletes all Trip Locations, moments, places, and photos from your database and storage.'}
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
