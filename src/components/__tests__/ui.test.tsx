import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GenericCalendar } from '../journeys/GenericCalendar';
import { JourneyShowcaseClient } from '../journeys/JourneyShowcaseClient';
import { TripDetailClient } from '../journeys/TripDetailClient';
import { ThemeToggle } from '../ui/ThemeToggle';
import type { CalendarMonthResponse, PlaceRecord, TripDetail, TripRecord } from '@/types/trips';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

const samplePlaces: PlaceRecord[] = [
  {
    id: 1,
    name: 'Palolem Cove',
    city: 'Canacona',
    country: 'India',
    latitude: 15.01,
    longitude: 74.02,
    coordKey: '15.010,74.020',
    visitCount: 2,
  },
];

const sampleTrips: TripRecord[] = [
  {
    id: 1,
    slug: 'south-goa-coastal-drift',
    title: 'South Goa Coastal Drift',
    summary: 'Laterite cliffs and quiet coves.',
    destination: 'Palolem, Goa',
    region: 'Konkan Coast',
    startDate: '2026-12-04',
    endDate: '2026-12-07',
    coverAvifUrl: '/seed/goa.avif',
    coverWebpUrl: '/seed/goa.webp',
    coverBlurDataUrl: 'data:image/webp;base64,AA==',
    coverWidth: 1200,
    coverHeight: 800,
    accentColor: '#0369a1',
    isPublished: true,
    momentsCount: 1,
    placesCount: 1,
    photosCount: 1,
  },
];

const sampleCalendar: CalendarMonthResponse = {
  year: 2026,
  month: 12,
  totalMoments: 1,
  totalPhotos: 1,
  activePlaces: samplePlaces,
  availableMonths: ['2026-12', '2026-11'],
  days: {
    '2026-12-05': {
      date: '2026-12-05',
      momentCount: 1,
      photoCount: 1,
      places: ['Palolem Cove, Canacona'],
      trips: [{ id: 1, slug: 'south-goa-coastal-drift', title: 'South Goa Coastal Drift', accentColor: '#0369a1' }],
      coverThumbAvif: '/seed/goa-thumb.avif',
      coverThumbWebp: '/seed/goa-thumb.webp',
      coverBlurDataUrl: 'data:image/webp;base64,AA==',
      moments: [
        {
          id: 1,
          tripId: 1,
          placeId: 1,
          title: 'Low Tide Kayak',
          story: 'Paddled at 7 AM.',
          calendarDate: '2026-12-05',
          capturedAt: '2026-12-05T07:20:00Z',
          placeLabel: 'Palolem Cove, Canacona',
          highlight: true,
          sortOrder: 1,
          place: samplePlaces[0],
          media: [
            {
              id: 1,
              tripId: 1,
              momentId: 1,
              originalFilename: 'goa.jpg',
              avifUrl: '/seed/goa.avif',
              webpUrl: '/seed/goa.webp',
              avifThumbUrl: '/seed/goa-thumb.avif',
              webpThumbUrl: '/seed/goa-thumb.webp',
              blurDataUrl: 'data:image/webp;base64,AA==',
              width: 1200,
              height: 800,
              originalBytes: 2_000_000,
              compressedBytes: 60_000,
              capturedAt: '2026-12-05T07:20:00Z',
              calendarDate: '2026-12-05',
              exifLat: 15.01,
              exifLng: 74.02,
              cameraModel: 'X-T5',
              syncStatus: 'synced',
              createdAt: '2026-12-05T07:20:00Z',
            },
          ],
        },
      ],
    },
  },
};

describe('UI components', () => {
  beforeEach(() => {
    document.head.innerHTML = '<meta name="color-scheme" content="light dark">';
    localStorage.clear();
  });

  it('toggles light, dark, and system color schemes via meta tag and localStorage', () => {
    render(<ThemeToggle />);

    fireEvent.click(screen.getByRole('button', { name: 'Use dark theme' }));
    expect(document.querySelector('meta[name="color-scheme"]')?.getAttribute('content')).toBe('dark');
    expect(localStorage.getItem('color-scheme')).toBe('dark');

    fireEvent.click(screen.getByRole('button', { name: 'Use light theme' }));
    expect(document.querySelector('meta[name="color-scheme"]')?.getAttribute('content')).toBe('light');
    expect(localStorage.getItem('color-scheme')).toBe('light');

    fireEvent.click(screen.getByRole('button', { name: 'Use system theme' }));
    expect(document.querySelector('meta[name="color-scheme"]')?.getAttribute('content')).toBe('light dark');
    expect(localStorage.getItem('color-scheme')).toBeNull();

    // Multi-tab storage event sync
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'color-scheme', newValue: 'dark' }));
    });
    expect(document.querySelector('meta[name="color-scheme"]')?.getAttribute('content')).toBe('dark');
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'color-scheme', newValue: null }));
    });
    expect(document.querySelector('meta[name="color-scheme"]')?.getAttribute('content')).toBe('light dark');
  });

  it('renders GenericCalendar and loads previous month via /api/calendar/events', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          ...sampleCalendar,
          month: 11,
          days: {},
          totalMoments: 0,
          totalPhotos: 0,
          activePlaces: [],
        }),
        { status: 200 },
      ),
    );

    render(<GenericCalendar initialData={sampleCalendar} />);
    expect(screen.getByText('December 2026')).toBeInTheDocument();
    expect(screen.getByText('Low Tide Kayak')).toBeInTheDocument();

    // Select a day cell and a quick-jump month chip
    fireEvent.click(screen.getByRole('button', { name: /2026-12-05/ }));
    expect(screen.getByText('Low Tide Kayak')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Previous month' }));
    await waitFor(() => expect(screen.getByText('November 2026')).toBeInTheDocument());
  });

  it('filters JourneyShowcaseClient trips by place pill, region, and search query', () => {
    render(
      <JourneyShowcaseClient
        trips={sampleTrips}
        places={samplePlaces}
        initialCalendar={sampleCalendar}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Palolem Cove · Canacona/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Konkan Coast' }));

    const input = screen.getByPlaceholderText('Filter place or title...');
    fireEvent.change(input, { target: { value: 'Antarctica' } });
    expect(screen.getByText(/No trips matched/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }));
    expect(screen.getByText(/All Trip Journeys \(1\)/)).toBeInTheDocument();
  });

  it('renders TripDetailClient moments, compression savings, and lightbox dialog', () => {
    HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
      this.setAttribute('open', '');
    });
    HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
      this.removeAttribute('open');
    });

    const detail: TripDetail = {
      ...sampleTrips[0],
      places: samplePlaces,
      moments: sampleCalendar.days['2026-12-05'].moments,
      media: sampleCalendar.days['2026-12-05'].moments[0].media,
    };

    render(<TripDetailClient trip={detail} />);
    expect(screen.getByText('Low Tide Kayak')).toBeInTheDocument();
    expect(screen.getByText('97%')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Low Tide Kayak — goa\.jpg/ }));
    expect(screen.getByRole('button', { name: 'Close photo preview' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close photo preview' }));
  });
});
