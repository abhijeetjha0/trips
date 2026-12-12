import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StudioClient } from '../studio/StudioClient';
import { SiteHeader } from '../ui/SiteHeader';
import { TransitionLink } from '../ui/TransitionLink';
import { runWithViewTransition } from '../ui/useViewTransition';

const pushMock = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock }),
}));

vi.mock('exifr', () => ({
  default: {
    parse: vi.fn().mockResolvedValue({
      DateTimeOriginal: new Date('2026-12-10T10:00:00Z'),
    }),
  },
}));

describe('StudioClient, SiteHeader, and View Transitions', () => {
  beforeEach(() => {
    pushMock.mockReset();
    document.head.innerHTML = '<meta name="color-scheme" content="light dark">';
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('toggles mobile navigation menu in SiteHeader and handles TransitionLink clicks', () => {
    const startVT = vi.fn((cb: () => void) => {
      cb();
      return { finished: Promise.resolve() };
    });
    Object.defineProperty(document, 'startViewTransition', {
      value: startVT,
      configurable: true,
    });

    render(
      <div>
        <SiteHeader />
        <TransitionLink href="/trips/spiti-high-altitude-loop" focusTargetId="trip-detail-heading">
          Open Spiti
        </TransitionLink>
      </div>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Open navigation menu' }));
    expect(screen.getByRole('navigation', { name: 'Mobile navigation' })).toBeInTheDocument();
    fireEvent.click(screen.getByText('Calendar Moments'));
    expect(screen.queryByRole('navigation', { name: 'Mobile navigation' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Open navigation menu' }));
    fireEvent.click(screen.getByText('Places Visited'));
    expect(screen.queryByRole('navigation', { name: 'Mobile navigation' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Open navigation menu' }));
    fireEvent.click(screen.getByText('Studio & Photo Sync'));
    expect(screen.queryByRole('navigation', { name: 'Mobile navigation' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByText('Open Spiti'));
    expect(startVT).toHaveBeenCalled();
    expect(pushMock).toHaveBeenCalledWith('/trips/spiti-high-altitude-loop');

    runWithViewTransition(() => {});
  });

  it('handles StudioClient passcode login, photo upload, sync, trip creation, and logout', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: 'Invalid' }), { status: 401 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ authenticated: true }), { status: 200 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            authenticated: true,
            trips: [
              {
                id: 1,
                slug: 'spiti',
                title: 'Spiti',
                summary: 'Cold desert',
                destination: 'Kaza',
                region: 'Himalayas',
                startDate: '2026-10-10',
                endDate: '2026-10-16',
                coverAvifUrl: '/seed/spiti.avif',
                coverWebpUrl: '/seed/spiti.webp',
                coverBlurDataUrl: 'data:image/webp;base64,AA==',
                coverWidth: 1200,
                coverHeight: 800,
                accentColor: '#0f766e',
                isPublished: true,
              },
            ],
            media: [
              {
                id: 1,
                tripId: 1,
                momentId: 1,
                originalFilename: 'spiti.jpg',
                avifUrl: '/seed/spiti.avif',
                webpUrl: '/seed/spiti.webp',
                avifThumbUrl: '/seed/spiti-thumb.avif',
                webpThumbUrl: '/seed/spiti-thumb.webp',
                blurDataUrl: 'data:image/webp;base64,AA==',
                width: 1200,
                height: 800,
                originalBytes: 3_000_000,
                compressedBytes: 60_000,
                capturedAt: '2026-10-12T06:45:00Z',
                calendarDate: '2026-10-12',
                exifLat: null,
                exifLng: null,
                cameraModel: 'X-T5',
                syncStatus: 'synced',
                createdAt: '2026-10-12T06:45:00Z',
              },
            ],
            compressionStats: {
              totalAssets: 1,
              totalOriginalBytes: 3_000_000,
              totalCompressedBytes: 60_000,
              savedPercent: 98,
            },
          }),
          { status: 200 },
        ),
      );

    render(<StudioClient initial={{ authenticated: false }} />);

    fireEvent.change(screen.getByLabelText('Studio Passcode'), { target: { value: 'bad' } });
    fireEvent.click(screen.getByRole('button', { name: 'Unlock Studio' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Invalid'));

    fireEvent.change(screen.getByLabelText('Studio Passcode'), { target: { value: 'good' } });
    fireEvent.click(screen.getByRole('button', { name: 'Unlock Studio' }));
    await waitFor(() =>
      expect(screen.getByText('Journey Studio & Calendar Sync')).toBeInTheDocument(),
    );

    // Upload flow
    fetchMock
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            compression: { originalBytes: 500000, compressedBytes: 25000, savingsPercent: 95 },
            syncSummary: { notes: 'Indexed 1 photo(s) into calendar moments.' },
          }),
          { status: 201 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ authenticated: true, trips: [], media: [] }), { status: 200 }),
      );

    const fileInput = screen.getByLabelText(/Photo \(JPEG/);
    const file = new File([new Uint8Array([1, 2, 3])], 'road.jpg', { type: 'image/jpeg' });
    fireEvent.change(fileInput, { target: { files: [file] } });
    fireEvent.change(screen.getByLabelText(/Fallback Date/), { target: { value: '2026-10-12' } });
    fireEvent.change(screen.getByLabelText(/Attach to Trip/), { target: { value: '1' } });
    fireEvent.change(screen.getByLabelText(/Place Label/), { target: { value: 'Kaza Ridge' } });
    fireEvent.change(screen.getByLabelText(/Moment Story/), { target: { value: 'Sunrise pass' } });
    fireEvent.submit(fileInput.closest('form')!);

    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('95% smaller'),
    );

    // Sync button + Create trip + Lock
    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ summary: { notes: 'Calendar synced.' } }), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ authenticated: true, trips: [], media: [] }), { status: 200 }),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ trip: { id: 2 } }), { status: 201 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ authenticated: true, trips: [], media: [] }), { status: 200 }),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ authenticated: false }), { status: 200 }));

    fireEvent.click(screen.getByRole('button', { name: 'Sync Calendar Metadata' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Calendar synced.'));

    fireEvent.change(screen.getByLabelText('Trip Title'), { target: { value: 'Ladakh Loop' } });
    fireEvent.change(screen.getByLabelText('Destination'), { target: { value: 'Leh' } });
    fireEvent.change(screen.getByLabelText('Region'), { target: { value: 'Himalayas' } });
    fireEvent.change(screen.getByLabelText('Start Date'), { target: { value: '2026-09-01' } });
    fireEvent.change(screen.getByLabelText('End Date'), { target: { value: '2026-09-07' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create Trip' }));
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('New trip created'),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Lock' }));
    await waitFor(() =>
      expect(screen.getByText('Unlock Photo & Calendar Studio')).toBeInTheDocument(),
    );
  });

  it('pre-shrinks >3.8MB photos in browser and surfaces API errors cleanly', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: 'Too big' }), { status: 413 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: 'Sync err' }), { status: 500 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: 'Trip err' }), { status: 400 }));

    Object.defineProperty(globalThis, 'createImageBitmap', {
      value: vi.fn().mockResolvedValue({ width: 4000, height: 3000, close: vi.fn() }),
      configurable: true,
    });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage: vi.fn(),
    } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb) =>
      cb(new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' })),
    );

    render(
      <StudioClient
        initial={{
          authenticated: true,
          trips: [],
          media: [],
          compressionStats: {
            totalAssets: 0,
            totalOriginalBytes: 0,
            totalCompressedBytes: 0,
            savedPercent: 0,
          },
        }}
      />,
    );

    const largeFile = new File([new Uint8Array(4_000_000)], 'large.jpg', { type: 'image/jpeg' });
    const fileInput = screen.getByLabelText(/Photo \(JPEG/);
    fireEvent.change(fileInput, { target: { files: [largeFile] } });
    fireEvent.submit(fileInput.closest('form')!);
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Too big'));

    fireEvent.click(screen.getByRole('button', { name: 'Sync Calendar Metadata' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Sync err'));

    fireEvent.change(screen.getByLabelText('Trip Title'), { target: { value: 'Fail Trip' } });
    fireEvent.change(screen.getByLabelText('Destination'), { target: { value: 'Nowhere' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create Trip' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Trip err'));
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
