import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetMemoryLocalStore } from '@/db/local-store';
import {
  createMediaAssetRecord,
  createTripRecord,
  setVisitedMapUrl,
  syncPendingMediaToCalendar,
} from '@/db/repository';
import AdminPage from '../admin/page';
import PlacesMapPage from '../map/page';
import HomePage from '../page';
import StudioRedirectPage from '../studio/page';
import TripDetailPage from '../trips/[slug]/page';

let mockAuthed = false;
const redirectMock = vi.fn(() => {
  throw new Error('NEXT_REDIRECT');
});

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  redirect: () => redirectMock(),
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));

vi.mock('@/lib/auth/admin', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/auth/admin')>();
  return {
    ...actual,
    isAdminAuthenticated: async () => mockAuthed,
    getAdminSession: async () =>
      mockAuthed
        ? {
            sub: 'sub-1',
            email: 'abhijeetjha0@gmail.com',
            name: 'Abhijit',
            iat: 1000,
            exp: 9999999999,
            jti: 'jti-1',
          }
        : null,
  };
});

describe('App Router Server Pages', () => {
  beforeEach(() => {
    delete process.env.DATABASE_URL;
    mockAuthed = false;
    resetMemoryLocalStore();
    redirectMock.mockClear();
  });

  it('renders HomePage in empty state and populated folder state', async () => {
    const emptyJsx = await HomePage();
    const { unmount } = render(emptyJsx);
    expect(screen.getByText("Abhijit's Trip Library")).toBeInTheDocument();
    unmount();

    const trip = await createTripRecord({
      slug: 'spiti-autumn',
      title: 'Spiti Autumn',
      summary: 'High desert passes',
      destination: 'Kaza, Himachal',
      region: 'Himalayas',
      startDate: '2026-10-10',
      endDate: '2026-10-16',
      coverAvifUrl: '/uploads/spiti.avif',
      coverWebpUrl: '/uploads/spiti.webp',
      coverBlurDataUrl: 'data:image/webp;base64,AA==',
    });
    const asset = await createMediaAssetRecord({
      tripId: trip.id,
      momentId: null,
      originalFilename: 'spiti.jpg',
      avifUrl: '/uploads/spiti.avif',
      webpUrl: '/uploads/spiti.webp',
      avifThumbUrl: '/uploads/spiti-thumb.avif',
      webpThumbUrl: '/uploads/spiti-thumb.webp',
      blurDataUrl: 'data:image/webp;base64,AA==',
      width: 1200,
      height: 800,
      originalBytes: 1_000_000,
      compressedBytes: 90_000,
      capturedAt: '2026-10-12T06:45:00Z',
      calendarDate: '2026-10-12',
      exifLat: null,
      exifLng: null,
      cameraModel: null,
      syncStatus: 'pending',
    });
    await syncPendingMediaToCalendar({ assetIds: [asset.id], overridePlaceLabel: 'Kaza' });

    const populatedJsx = await HomePage();
    render(populatedJsx);
    expect(screen.getAllByText('Spiti Autumn').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('October 2026')).toBeInTheDocument();
  });

  it('renders TripDetailPage for valid slug and invokes notFound for missing slug', async () => {
    await createTripRecord({
      slug: 'spiti-high-altitude-loop',
      title: 'Spiti High-Altitude Loop',
      summary: 'High desert',
      destination: 'Kaza',
      region: 'Himalayas',
      startDate: '2026-10-10',
      endDate: '2026-10-16',
      coverAvifUrl: '',
      coverWebpUrl: '',
      coverBlurDataUrl: '',
    });

    const jsx = await TripDetailPage({
      params: Promise.resolve({ slug: 'spiti-high-altitude-loop' }),
    });
    render(jsx);
    expect(screen.getByText('Spiti High-Altitude Loop')).toBeInTheDocument();
    expect(screen.queryByText('AVIF Saved')).not.toBeInTheDocument();

    await expect(
      TripDetailPage({ params: Promise.resolve({ slug: 'does-not-exist' }) }),
    ).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('renders AdminPage in locked and unlocked states, and redirects /studio', async () => {
    const lockedJsx = await AdminPage({ searchParams: Promise.resolve({}) });
    const { unmount } = render(lockedJsx);
    expect(screen.getByText('Sign in to Trip Admin')).toBeInTheDocument();
    expect(screen.queryByText('abhijeetjha0@gmail.com')).not.toBeInTheDocument();
    expect(screen.queryByText(/restricted exclusively/i)).not.toBeInTheDocument();
    unmount();

    mockAuthed = true;
    const unlockedJsx = await AdminPage({});
    render(unlockedJsx);
    expect(screen.getByText('Trip Library Admin')).toBeInTheDocument();

    expect(() => StudioRedirectPage()).toThrow('NEXT_REDIRECT');
    expect(redirectMock).toHaveBeenCalled();
  });

  it('renders public /map page in empty and populated states without edit controls', async () => {
    const emptyMapJsx = await PlacesMapPage();
    const { unmount } = render(emptyMapJsx);
    expect(screen.getByText('Places Visited Map is not linked yet')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Save/i })).not.toBeInTheDocument();
    unmount();

    const mapUrl = 'https://www.google.com/maps/d/embed?mid=1AbCdEfGhIjKlMnOpQrStUvWxYz_012345';
    await setVisitedMapUrl(mapUrl);

    const populatedMapJsx = await PlacesMapPage();
    render(populatedMapJsx);
    expect(screen.getByTitle('All Places Visited — Google My Maps')).toHaveAttribute('src', mapUrl);
    expect(screen.queryByRole('button', { name: /Save/i })).not.toBeInTheDocument();
  });
});
