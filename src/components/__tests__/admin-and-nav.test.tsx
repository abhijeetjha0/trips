import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminClient } from '../admin/AdminClient';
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

describe('AdminClient, SiteHeader, and View Transitions', () => {
  beforeEach(() => {
    pushMock.mockReset();
    document.head.innerHTML = '<meta name="color-scheme" content="light dark">';
    HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
      this.setAttribute('open', '');
    });
    HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
      this.removeAttribute('open');
    });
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
        <TransitionLink href="/trips/spiti" focusTargetId="trip-detail-heading">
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
    fireEvent.click(screen.getByText('Admin Panel'));
    expect(screen.queryByRole('navigation', { name: 'Mobile navigation' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByText('Open Spiti'));
    expect(startVT).toHaveBeenCalled();
    expect(pushMock).toHaveBeenCalledWith('/trips/spiti');

    runWithViewTransition(() => {});
  });

  it('handles AdminClient Google/AccessKey login, calendar photo upload, folder browsing, delete modals, and sign out', async () => {
    const unlockedPayload = {
      authenticated: true,
      googleEnabled: true,
      accessKeyEnabled: true,
      allowedEmail: 'abhijeetjha0@gmail.com',
      user: { email: 'abhijeetjha0@gmail.com', name: 'Abhijit' },
      trips: [
        {
          id: 1,
          slug: 'spiti',
          title: 'Spiti',
          summary: 'Cold desert',
          destination: 'Kaza',
          region: 'Himalayas',
          startDate: '2026-12-10',
          endDate: '2026-12-16',
          coverAvifUrl: '/uploads/spiti.avif',
          coverWebpUrl: '/uploads/spiti.webp',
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
          avifUrl: '/uploads/spiti.avif',
          webpUrl: '/uploads/spiti.webp',
          avifThumbUrl: '/uploads/spiti-thumb.avif',
          webpThumbUrl: '/uploads/spiti-thumb.webp',
          blurDataUrl: 'data:image/webp;base64,AA==',
          width: 1200,
          height: 800,
          originalBytes: 3_000_000,
          compressedBytes: 60_000,
          capturedAt: '2026-12-10T06:45:00Z',
          calendarDate: '2026-12-10',
          exifLat: null,
          exifLng: null,
          cameraModel: 'X-T5',
          syncStatus: 'synced' as const,
          createdAt: '2026-12-10T06:45:00Z',
        },
      ],
      photoStats: { totalPhotos: 1, totalPhotoBytes: 60_000 },
      storageQuota: {
        db: { provider: 'neon-postgres', usedBytes: 1_048_576, limitBytes: 512 * 1024 * 1024 },
        media: { provider: 'vercel-blob', usedBytes: 240_000, limitBytes: 1024 * 1024 * 1024 },
      },
    };

    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: 'Invalid' }), { status: 401 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ authenticated: true }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(unlockedPayload), { status: 200 }));

    render(
      <AdminClient
        initial={{
          authenticated: false,
          googleEnabled: true,
          accessKeyEnabled: true,
          allowedEmail: 'abhijeetjha0@gmail.com',
        }}
      />,
    );

    expect(screen.getByRole('link', { name: /Sign in with Google/ })).toHaveAttribute(
      'href',
      '/api/admin/auth/google',
    );

    fireEvent.change(screen.getByLabelText('Admin Access Key'), { target: { value: 'bad' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in with Access Key' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Invalid'));

    fireEvent.change(screen.getByLabelText('Admin Access Key'), { target: { value: 'good-key' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in with Access Key' }));
    await waitFor(() => expect(screen.getByText('Trip Library Admin')).toBeInTheDocument());

    // Admin storage stats & no "Recent Compressed Assets"
    expect(screen.getByText('1.00 MB / 512.00 MB')).toBeInTheDocument();
    expect(screen.queryByText('Recent Compressed Assets')).not.toBeInTheDocument();

    // Select a calendar date and upload a photo
    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ photoBytes: 42_000 }), { status: 201 }),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify(unlockedPayload), { status: 200 }));

    fireEvent.change(screen.getByLabelText('Calendar Date'), { target: { value: '2026-12-10' } });
    const fileInput = screen.getByLabelText(/Select Photos/);
    const file = new File([new Uint8Array([1, 2, 3])], 'road.jpg', { type: 'image/jpeg' });
    fireEvent.change(fileInput, { target: { files: [file] } });
    fireEvent.submit(fileInput.closest('form')!);

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('under 500 KB'));

    // Browse folder -> date -> delete photo via confirmation modal
    fetchMock
      .mockResolvedValueOnce(new Response(JSON.stringify({ deleted: true }), { status: 200 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ...unlockedPayload,
            media: [],
            photoStats: { totalPhotos: 0, totalPhotoBytes: 0 },
          }),
          { status: 200 },
        ),
      );

    fireEvent.click(screen.getByRole('button', { name: /Spiti.*1 photo/ }));
    fireEvent.click(screen.getByRole('button', { name: /^2026-12-10/ }));
    fireEvent.click(screen.getAllByRole('button', { name: 'Delete spiti.jpg' })[0]);
    expect(screen.getByText('Delete photo?')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm Delete' }));

    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('Deleted spiti.jpg'),
    );

    // Sync, create trip folder, and sign out
    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ summary: { notes: 'Calendar synced.' } }), { status: 200 }),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify(unlockedPayload), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ trip: { id: 2 } }), { status: 201 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(unlockedPayload), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ authenticated: false }), { status: 200 }));

    fireEvent.click(screen.getByRole('button', { name: 'Sync Pending Dates' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Calendar synced.'));

    fireEvent.change(screen.getByLabelText('Trip Title'), { target: { value: 'Ladakh Loop' } });
    fireEvent.change(screen.getByLabelText('Destination'), { target: { value: 'Leh' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create Folder' }));
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('Created new trip folder.'),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(screen.getByText('Sign in to Trip Admin')).toBeInTheDocument());
  });
});
