export interface PlaceRecord {
  id: number;
  name: string;
  city: string;
  country: string;
  latitude: number | null;
  longitude: number | null;
  coordKey: string | null;
  visitCount: number;
}

export interface MediaAssetRecord {
  id: number;
  tripId: number | null;
  momentId: number | null;
  originalFilename: string;
  avifUrl: string;
  webpUrl: string;
  avifThumbUrl: string;
  webpThumbUrl: string;
  blurDataUrl: string;
  width: number;
  height: number;
  originalBytes: number;
  compressedBytes: number;
  capturedAt: string | null;
  calendarDate: string | null;
  exifLat: number | null;
  exifLng: number | null;
  cameraModel: string | null;
  syncStatus: 'synced' | 'pending';
  createdAt: string;
}

export interface MomentRecord {
  id: number;
  tripId: number | null;
  placeId: number | null;
  title: string;
  story: string;
  calendarDate: string; // YYYY-MM-DD
  capturedAt: string | null;
  placeLabel: string;
  highlight: boolean;
  sortOrder: number;
  media: MediaAssetRecord[];
  place: PlaceRecord | null;
}

export interface TripRecord {
  id: number;
  slug: string;
  title: string;
  summary: string;
  destination: string;
  region: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  coverAvifUrl: string;
  coverWebpUrl: string;
  coverBlurDataUrl: string;
  coverWidth: number;
  coverHeight: number;
  accentColor: string;
  isPublished: boolean;
  momentsCount?: number;
  placesCount?: number;
  photosCount?: number;
}

export interface TripDetail extends TripRecord {
  moments: MomentRecord[];
  places: PlaceRecord[];
  media: MediaAssetRecord[];
}

export interface CalendarDayBucket {
  date: string; // YYYY-MM-DD
  momentCount: number;
  photoCount: number;
  places: string[];
  trips: Array<{ id: number; slug: string; title: string; accentColor: string }>;
  moments: MomentRecord[];
  coverThumbAvif: string | null;
  coverThumbWebp: string | null;
  coverBlurDataUrl: string | null;
}

export interface CalendarMonthResponse {
  year: number;
  month: number; // 1-12
  days: Record<string, CalendarDayBucket>;
  totalMoments: number;
  totalPhotos: number;
  activePlaces: PlaceRecord[];
  availableMonths: string[]; // YYYY-MM
}

export interface SyncRunSummary {
  id: number;
  syncedPhotosCount: number;
  createdMomentsCount: number;
  createdPlacesCount: number;
  status: string;
  notes: string | null;
  ranAt: string;
}

export interface StorageQuotaBucket {
  provider: string;
  usedBytes: number;
  limitBytes: number;
}

export interface AdminOverviewData {
  trips: TripRecord[];
  moments: MomentRecord[];
  media: MediaAssetRecord[];
  syncRuns: SyncRunSummary[];
  places: PlaceRecord[];
  visitedMapUrl?: string | null;
  photoStats: {
    totalPhotos: number;
    totalPhotoBytes: number;
  };
  storageQuota: {
    db: StorageQuotaBucket;
    media: StorageQuotaBucket;
  };
}
