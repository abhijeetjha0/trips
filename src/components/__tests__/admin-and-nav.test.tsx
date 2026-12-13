import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import exifr from 'exifr';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminClient } from '../admin/AdminClient';
import { SiteHeader } from '../ui/SiteHeader';
import { TransitionLink } from '../ui/TransitionLink';
import { runWithViewTransition } from '../ui/useViewTransition';

const pushMock = vi.fn();
const refreshMock = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock, refresh: refreshMock }),
}));

vi.mock('exifr', () => ({
  default: {
    parse: vi.fn(),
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
    vi.mocked(exifr.parse).mockResolvedValue({
      DateTimeOriginal: new Date('2026-10-12T06:45:00Z'),
      Make: 'Fujifilm',
      Model: 'X-T5',
      latitude: 32.2977,
      longitude: 78.0124,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('toggles mobile navigation menu in SiteHeader, renders profile dropdown, and handles TransitionLink clicks', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            authenticated: true,
            user: {
              email: 'abhijeetjha0@gmail.com',
              name: 'Abhijit',
              picture: 'https://lh3.googleusercontent.com/a/avatar123',
            },
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ authenticated: false }), { status: 200 }),
      );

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

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Account menu' })).toBeInTheDocument(),
    );
    expect(screen.getByAltText('Abhijit')).toHaveAttribute(
      'src',
      'https://lh3.googleusercontent.com/a/avatar123',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Account menu' }));
    expect(screen.getByRole('menuitem', { name: 'Admin' })).toHaveAttribute('href', '/admin');
    fireEvent.click(screen.getByRole('menuitem', { name: 'Log out' }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith('/api/admin/auth', { method: 'DELETE' }),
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

  it('auto-scans photo metadata, prompts on unknown/today dates, handles Trip Locations and deletes', async () => {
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
          title: 'Spiti Valley',
          summary: 'Cold desert',
          destination: '',
          region: '',
          startDate: '',
          endDate: '',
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
          capturedAt: '2026-10-12T06:45:00Z',
          calendarDate: '2026-10-12',
          exifLat: 32.2977,
          exifLng: 78.0124,
          cameraModel: 'Fujifilm X-T5',
          syncStatus: 'synced' as const,
          createdAt: '2026-10-12T06:45:00Z',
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

    fireEvent.change(screen.getByLabelText('Admin Access Key'), { target: { value: 'bad' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in with Access Key' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Invalid'));

    fireEvent.change(screen.getByLabelText('Admin Access Key'), { target: { value: 'good-key' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in with Access Key' }));
    await waitFor(() => expect(screen.getByText('Trip Library Admin')).toBeInTheDocument());
    expect(screen.getByText('Signed in as abhijeetjha0@gmail.com').closest('div')).not.toHaveClass(
      'uppercase',
    );

    // Ensure no Start Date, End Date, Destination, Region, Date Assignment dropdown, or Folder wording exists
    expect(screen.queryByLabelText(/Start Date/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/End Date/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Destination/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Region/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Date Assignment/i)).not.toBeInTheDocument();
    expect(screen.getByLabelText('Date')).toBeInTheDocument();
    expect(screen.queryByText(/Folder/i)).not.toBeInTheDocument();

    // 1) Selecting a photo with unknown EXIF date prompts admin & autofills
    vi.mocked(exifr.parse).mockResolvedValueOnce({});
    const fileInput = screen.getByLabelText(/Select Photos/);
    const unknownDateFile = new File([new Uint8Array([1, 2, 3])], 'mystery.jpg', {
      type: 'image/jpeg',
    });
    fireEvent.change(fileInput, { target: { files: [unknownDateFile] } });

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(/Photo date is unknown or showing today/),
    );

    // 2) Selecting a photo with EXIF metadata auto-scans and allows click-to-pick
    const exifFile = new File([new Uint8Array([1, 2, 3])], 'road.jpg', { type: 'image/jpeg' });
    fireEvent.change(fileInput, { target: { files: [exifFile] } });

    await waitFor(() => expect(screen.getByText('road.jpg')).toBeInTheDocument());
    expect(screen.getAllByText(/Fujifilm X-T5/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/32\.2977, 78\.0124/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /road\.jpg/ }));

    fetchMock
      .mockResolvedValueOnce(new Response(JSON.stringify({ photoBytes: 42_000 }), { status: 201 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(unlockedPayload), { status: 200 }));

    fireEvent.submit(fileInput.closest('form')!);
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('with metadata preserved'),
    );

    // Browse Trip Location -> Date -> click photo to pick metadata or delete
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

    fireEvent.click(screen.getByRole('button', { name: /Spiti Valley.*1 photo/ }));
    fireEvent.click(screen.getByRole('button', { name: /^2026-10-12/ }));
    fireEvent.click(screen.getAllByRole('button', { name: 'Delete spiti.jpg' })[0]);
    expect(screen.getByText('Delete photo?')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm Delete' }));

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Deleted spiti.jpg'));

    // Create new Trip Location with Google My Maps validation + isolated "Creating..." state
    fireEvent.change(screen.getByLabelText('Trip Location Name'), {
      target: { value: 'Ladakh Valley' },
    });
    fireEvent.change(screen.getByLabelText('Notes (optional)'), {
      target: { value: 'High mountain passes' },
    });
    fireEvent.change(screen.getByLabelText('Google My Maps URL (optional)'), {
      target: { value: 'https://evil.example/not-a-map' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create Trip Location' }));
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(/URL must be a Google My Maps link/),
    );

    const validMapUrl =
      'https://www.google.com/maps/d/viewer?mid=1AbCdEfGhIjKlMnOpQrStUvWxYz_012345';
    fireEvent.change(screen.getByLabelText('Google My Maps URL (optional)'), {
      target: { value: validMapUrl },
    });

    let resolveCreate!: (res: Response) => void;
    fetchMock
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            resolveCreate = resolve;
          }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ...unlockedPayload,
            trips: [
              {
                ...unlockedPayload.trips[0],
                myMapUrl:
                  'https://www.google.com/maps/d/embed?mid=1AbCdEfGhIjKlMnOpQrStUvWxYz_012345',
              },
            ],
          }),
          { status: 200 },
        ),
      );

    fireEvent.click(screen.getByRole('button', { name: 'Create Trip Location' }));
    expect(screen.getByRole('button', { name: 'Creating...' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Uploading...' })).not.toBeInTheDocument();
    resolveCreate(new Response(JSON.stringify({ trip: { id: 2 } }), { status: 201 }));
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('Created new Trip Location.'),
    );

    // Return to Trip Locations root and open Google My Maps embed dialog for Spiti Valley
    fireEvent.click(screen.getByRole('button', { name: 'Trip Locations' }));
    fireEvent.click(screen.getByRole('button', { name: 'Edit Google My Map for Spiti Valley' }));
    expect(screen.getByText('Google My Maps Embed — Spiti Valley')).toBeInTheDocument();
    expect(screen.getByTitle('Spiti Valley — Google My Maps')).toHaveAttribute(
      'src',
      'https://www.google.com/maps/d/embed?mid=1AbCdEfGhIjKlMnOpQrStUvWxYz_012345',
    );

    fetchMock
      .mockResolvedValueOnce(new Response(JSON.stringify({ trip: { id: 1 } }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(unlockedPayload), { status: 200 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ authenticated: false }), { status: 200 }),
      );

    fireEvent.change(screen.getByLabelText(/Google My Maps URL or/i), {
      target: {
        value:
          '<iframe src="https://www.google.com/maps/d/embed?mid=1ZzYyXxWwVvUuTtSsRrQqPpOoNn_987654"></iframe>',
      },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save Map' }));
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent(
        'Embedded Google My Map for "Spiti Valley".',
      ),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(screen.getByText('Sign in to Trip Admin')).toBeInTheDocument());
  });
});
