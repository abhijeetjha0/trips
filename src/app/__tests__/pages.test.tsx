import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetMemoryLocalStore } from '@/db/local-store';
import HomePage from '../page';
import StudioPage from '../studio/page';
import TripDetailPage from '../trips/[slug]/page';

let mockAuthed = false;

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));

vi.mock('@/lib/auth/studio', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/auth/studio')>();
  return {
    ...actual,
    isStudioAuthenticated: async () => mockAuthed,
  };
});

describe('App Router Server Pages', () => {
  beforeEach(() => {
    delete process.env.DATABASE_URL;
    mockAuthed = false;
    resetMemoryLocalStore();
  });

  it('renders HomePage with seeded journeys and calendar', async () => {
    const jsx = await HomePage();
    render(jsx);
    expect(screen.getAllByText('South Goa Coastal Drift').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('December 2026')).toBeInTheDocument();
  });

  it('renders TripDetailPage for valid slug and invokes notFound for missing slug', async () => {
    const jsx = await TripDetailPage({ params: Promise.resolve({ slug: 'spiti-high-altitude-loop' }) });
    render(jsx);
    expect(screen.getByText('Spiti High-Altitude Loop')).toBeInTheDocument();

    await expect(
      TripDetailPage({ params: Promise.resolve({ slug: 'does-not-exist' }) }),
    ).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('renders StudioPage in locked and unlocked states', async () => {
    const lockedJsx = await StudioPage();
    const { unmount } = render(lockedJsx);
    expect(screen.getByText('Unlock Photo & Calendar Studio')).toBeInTheDocument();
    unmount();

    mockAuthed = true;
    const unlockedJsx = await StudioPage();
    render(unlockedJsx);
    expect(screen.getByText('Journey Studio & Calendar Sync')).toBeInTheDocument();
  });
});
