import type {
  MediaAssetRecord,
  PlaceRecord,
  SyncRunSummary,
  TripRecord,
} from '@/types/trips';

export const SEED_PLACES: Omit<PlaceRecord, 'id'>[] = [
  {
    name: 'Key Monastery Ridge',
    city: 'Kaza',
    country: 'India',
    latitude: 32.2977,
    longitude: 78.0124,
    coordKey: '32.298,78.012',
    visitCount: 2,
  },
  {
    name: 'Chandratal Glacial Lake',
    city: 'Spiti Valley',
    country: 'India',
    latitude: 32.4751,
    longitude: 77.6169,
    coordKey: '32.475,77.617',
    visitCount: 1,
  },
  {
    name: 'Amer Stepwell & Ramparts',
    city: 'Jaipur',
    country: 'India',
    latitude: 26.9855,
    longitude: 75.8513,
    coordKey: '26.986,75.851',
    visitCount: 3,
  },
  {
    name: 'Lake Pichola Ghats',
    city: 'Udaipur',
    country: 'India',
    latitude: 24.5764,
    longitude: 73.6835,
    coordKey: '24.576,73.684',
    visitCount: 2,
  },
  {
    name: 'Nongriat Double-Decker Root Bridge',
    city: 'Cherrapunji',
    country: 'India',
    latitude: 25.2512,
    longitude: 91.6717,
    coordKey: '25.251,91.672',
    visitCount: 1,
  },
  {
    name: 'Palolem Crescent Cove',
    city: 'Canacona',
    country: 'India',
    latitude: 15.01,
    longitude: 74.0232,
    coordKey: '15.010,74.023',
    visitCount: 2,
  },
];

// Tiny warm gradient blur placeholder used for instant zero-CLS paint before AVIF/WebP loads
const DEFAULT_BLUR =
  'data:image/webp;base64,UklGRkIAAABXRUJQVlA4IDYAAADwAQCdASoQAAoAAUAmJYgCdLoAA3AA/v58Z/3/f2L+f+T/9f8J8f///4AAA=';

export const SEED_TRIPS: Omit<TripRecord, 'id'>[] = [
  {
    slug: 'spiti-high-altitude-loop',
    title: 'Spiti High-Altitude Loop',
    summary:
      'Seven days across cold desert passes, 14,000 ft monasteries, and starlit alpine lakes in Himachal.',
    destination: 'Spiti Valley, Himachal Pradesh',
    region: 'Himalayas',
    startDate: '2026-10-10',
    endDate: '2026-10-16',
    coverAvifUrl: '/seed/spiti.avif',
    coverWebpUrl: '/seed/spiti.webp',
    coverBlurDataUrl: DEFAULT_BLUR,
    coverWidth: 1200,
    coverHeight: 800,
    accentColor: '#0f766e',
    isPublished: true,
  },
  {
    slug: 'meghalaya-monsoon-cascades',
    title: 'Meghalaya Monsoon Cascades',
    summary:
      'Tracing mist-wrapped Khasi canyons, living root bridges, and emerald plunge pools across Sohra.',
    destination: 'Cherrapunji & Nongriat, Meghalaya',
    region: 'Northeast India',
    startDate: '2026-08-14',
    endDate: '2026-08-18',
    coverAvifUrl: '/seed/meghalaya.avif',
    coverWebpUrl: '/seed/meghalaya.webp',
    coverBlurDataUrl: DEFAULT_BLUR,
    coverWidth: 1200,
    coverHeight: 800,
    accentColor: '#15803d',
    isPublished: true,
  },
  {
    slug: 'rajasthan-forts-and-lakes',
    title: 'Rajasthan Forts & Lakes',
    summary:
      'Sandstone stepwells at dawn in Jaipur followed by golden-hour boat rides across Lake Pichola.',
    destination: 'Jaipur & Udaipur, Rajasthan',
    region: 'Western India',
    startDate: '2026-11-20',
    endDate: '2026-11-24',
    coverAvifUrl: '/seed/rajasthan.avif',
    coverWebpUrl: '/seed/rajasthan.webp',
    coverBlurDataUrl: DEFAULT_BLUR,
    coverWidth: 1200,
    coverHeight: 800,
    accentColor: '#b45309',
    isPublished: true,
  },
  {
    slug: 'south-goa-coastal-drift',
    title: 'South Goa Coastal Drift',
    summary:
      'Laterite cliffs, quiet palm coves, and espresso stops along the Konkan coast after the rains.',
    destination: 'Palolem & Agonda, Goa',
    region: 'Konkan Coast',
    startDate: '2026-12-04',
    endDate: '2026-12-07',
    coverAvifUrl: '/seed/goa.avif',
    coverWebpUrl: '/seed/goa.webp',
    coverBlurDataUrl: DEFAULT_BLUR,
    coverWidth: 1200,
    coverHeight: 800,
    accentColor: '#0369a1',
    isPublished: true,
  },
];

export interface SeedMomentInput {
  tripSlug: string;
  placeCoordKey: string;
  title: string;
  story: string;
  calendarDate: string;
  capturedAt: string;
  placeLabel: string;
  highlight: boolean;
  sortOrder: number;
  photoStem: string;
}

export const SEED_MOMENTS: SeedMomentInput[] = [
  {
    tripSlug: 'spiti-high-altitude-loop',
    placeCoordKey: '32.298,78.012',
    title: 'Morning Bells Above Key Monastery',
    story:
      'Crisp -2°C dawn overlooking the braided Spiti river valley as prayer flags snapped against deep cobalt skies.',
    calendarDate: '2026-10-12',
    capturedAt: '2026-10-12T06:45:00+05:30',
    placeLabel: 'Key Monastery Ridge, Kaza',
    highlight: true,
    sortOrder: 1,
    photoStem: 'spiti',
  },
  {
    tripSlug: 'spiti-high-altitude-loop',
    placeCoordKey: '32.475,77.617',
    title: 'Crescent Reflections at Chandratal',
    story:
      'Walked the wind-scoured moraine trail before dusk; the glacial basin turned mirror-still for fifteen minutes.',
    calendarDate: '2026-10-15',
    capturedAt: '2026-10-15T17:15:00+05:30',
    placeLabel: 'Chandratal Glacial Lake, Spiti Valley',
    highlight: true,
    sortOrder: 2,
    photoStem: 'spiti-lake',
  },
  {
    tripSlug: 'meghalaya-monsoon-cascades',
    placeCoordKey: '25.251,91.672',
    title: '3,500 Steps Into Nongriat',
    story:
      'Descended through cloud forests after morning rain to cross the centuries-old Ficus elastica living root bridge.',
    calendarDate: '2026-08-15',
    capturedAt: '2026-08-15T10:30:00+05:30',
    placeLabel: 'Nongriat Double-Decker Root Bridge, Cherrapunji',
    highlight: true,
    sortOrder: 1,
    photoStem: 'meghalaya',
  },
  {
    tripSlug: 'rajasthan-forts-and-lakes',
    placeCoordKey: '26.986,75.851',
    title: 'Geometric Shadows at Panna Meena Kund',
    story:
      'Arrived right as first light hit the symmetrical sandstone staircases before the morning heat built up.',
    calendarDate: '2026-11-21',
    capturedAt: '2026-11-21T07:10:00+05:30',
    placeLabel: 'Amer Stepwell & Ramparts, Jaipur',
    highlight: true,
    sortOrder: 1,
    photoStem: 'rajasthan',
  },
  {
    tripSlug: 'rajasthan-forts-and-lakes',
    placeCoordKey: '24.576,73.684',
    title: 'Lanterns Over Lake Pichola',
    story:
      'Watched the Aravalli silhouette shift from amber to indigo from the western ghat steps.',
    calendarDate: '2026-11-23',
    capturedAt: '2026-11-23T18:05:00+05:30',
    placeLabel: 'Lake Pichola Ghats, Udaipur',
    highlight: false,
    sortOrder: 2,
    photoStem: 'rajasthan-lake',
  },
  {
    tripSlug: 'south-goa-coastal-drift',
    placeCoordKey: '15.010,74.023',
    title: 'Low Tide Kayak Around Butterfly Island',
    story:
      'Paddled out at 7 AM from Palolem crescent with calm swells and sea eagles circling the headland.',
    calendarDate: '2026-12-05',
    capturedAt: '2026-12-05T07:20:00+05:30',
    placeLabel: 'Palolem Crescent Cove, Canacona',
    highlight: true,
    sortOrder: 1,
    photoStem: 'goa',
  },
  {
    tripSlug: 'south-goa-coastal-drift',
    placeCoordKey: '15.010,74.023',
    title: 'Cliffside Espresso & Journal Notes',
    story:
      'Wrapped the weekend sorting raw camera rolls and logging coordinates along Cabo de Rama ridge.',
    calendarDate: '2026-12-06',
    capturedAt: '2026-12-06T16:40:00+05:30',
    placeLabel: 'Palolem Crescent Cove, Canacona',
    highlight: false,
    sortOrder: 2,
    photoStem: 'goa-sunset',
  },
];

export function buildSeedMediaAsset(
  stem: string,
  capturedAt: string,
  calendarDate: string,
  lat: number | null,
  lng: number | null,
): Omit<MediaAssetRecord, 'id' | 'tripId' | 'momentId' | 'createdAt'> {
  return {
    originalFilename: `${stem}-raw.jpg`,
    avifUrl: `/seed/${stem}.avif`,
    webpUrl: `/seed/${stem}.webp`,
    avifThumbUrl: `/seed/${stem}-thumb.avif`,
    webpThumbUrl: `/seed/${stem}-thumb.webp`,
    blurDataUrl: DEFAULT_BLUR,
    width: 1200,
    height: 800,
    originalBytes: 3_450_000,
    compressedBytes: 68_400,
    capturedAt,
    calendarDate,
    exifLat: lat,
    exifLng: lng,
    cameraModel: 'Fujifilm X-T5',
    syncStatus: 'synced',
  };
}

export const INITIAL_SYNC_RUN: Omit<SyncRunSummary, 'id'> = {
  syncedPhotosCount: SEED_MOMENTS.length,
  createdMomentsCount: SEED_MOMENTS.length,
  createdPlacesCount: SEED_PLACES.length,
  status: 'success',
  notes: 'Initial EXIF metadata & calendar indexing complete.',
  ranAt: '2026-12-06T17:00:00.000Z',
};
