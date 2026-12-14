import {
  boolean,
  doublePrecision,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const trips = pgTable('trips', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  title: text('title').notNull(),
  summary: text('summary').notNull(),
  destination: text('destination').notNull(),
  region: text('region').notNull(),
  startDate: text('start_date').notNull(),
  endDate: text('end_date').notNull(),
  coverAvifUrl: text('cover_avif_url').notNull(),
  coverWebpUrl: text('cover_webp_url').notNull(),
  coverBlurDataUrl: text('cover_blur_data_url').notNull(),
  coverWidth: integer('cover_width').notNull().default(1200),
  coverHeight: integer('cover_height').notNull().default(800),
  accentColor: text('accent_color').notNull().default('#0f766e'),
  isPublished: boolean('is_published').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const places = pgTable('places', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  city: text('city').notNull(),
  country: text('country').notNull(),
  latitude: doublePrecision('latitude'),
  longitude: doublePrecision('longitude'),
  coordKey: text('coord_key').unique(),
  visitCount: integer('visit_count').notNull().default(1),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const moments = pgTable('moments', {
  id: serial('id').primaryKey(),
  tripId: integer('trip_id').references(() => trips.id, { onDelete: 'cascade' }),
  placeId: integer('place_id').references(() => places.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
  story: text('story').notNull(),
  calendarDate: text('calendar_date').notNull(),
  capturedAt: timestamp('captured_at', { withTimezone: true }),
  placeLabel: text('place_label').notNull(),
  highlight: boolean('highlight').notNull().default(false),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const mediaAssets = pgTable('media_assets', {
  id: serial('id').primaryKey(),
  tripId: integer('trip_id').references(() => trips.id, { onDelete: 'set null' }),
  momentId: integer('moment_id').references(() => moments.id, { onDelete: 'set null' }),
  originalFilename: text('original_filename').notNull(),
  avifUrl: text('avif_url').notNull(),
  webpUrl: text('webp_url').notNull(),
  avifThumbUrl: text('avif_thumb_url').notNull(),
  webpThumbUrl: text('webp_thumb_url').notNull(),
  blurDataUrl: text('blur_data_url').notNull(),
  width: integer('width').notNull(),
  height: integer('height').notNull(),
  originalBytes: integer('original_bytes').notNull(),
  compressedBytes: integer('compressed_bytes').notNull(),
  capturedAt: timestamp('captured_at', { withTimezone: true }),
  calendarDate: text('calendar_date'),
  exifLat: doublePrecision('exif_lat'),
  exifLng: doublePrecision('exif_lng'),
  cameraModel: text('camera_model'),
  syncStatus: text('sync_status').notNull().default('pending'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const calendarSyncRuns = pgTable('calendar_sync_runs', {
  id: serial('id').primaryKey(),
  syncedPhotosCount: integer('synced_photos_count').notNull().default(0),
  createdMomentsCount: integer('created_moments_count').notNull().default(0),
  createdPlacesCount: integer('created_places_count').notNull().default(0),
  status: text('status').notNull().default('success'),
  notes: text('notes'),
  ranAt: timestamp('ran_at', { withTimezone: true }).defaultNow().notNull(),
});

export const siteSettings = pgTable('site_settings', {
  key: text('key').primaryKey(),
  value: text('value'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});
