'use client';

import { Compass, Lock, LogOut, Menu, ShieldCheck, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { ThemeToggle } from './ThemeToggle';
import { TransitionLink } from './TransitionLink';

interface SessionUser {
  email: string;
  name: string;
  picture?: string | null;
}

export function SiteHeader() {
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [sessionUser, setSessionUser] = useState<SessionUser | null>(null);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const profileContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    const loadSession = async () => {
      try {
        const res = await fetch('/api/admin/session', { cache: 'no-store' });
        if (!res.ok || !active) return;
        const body = (await res.json()) as { authenticated?: boolean; user?: SessionUser };
        if (!active) return;
        setSessionUser(body.authenticated && body.user ? body.user : null);
      } catch {
        // Ignore transient network errors when checking optional header avatar
      }
    };

    void loadSession();
    const handleAuthChange = () => {
      void loadSession();
    };
    window.addEventListener('admin-auth-changed', handleAuthChange);
    return () => {
      active = false;
      window.removeEventListener('admin-auth-changed', handleAuthChange);
    };
  }, []);

  useEffect(() => {
    if (!profileMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (profileContainerRef.current && !profileContainerRef.current.contains(e.target as Node)) {
        setProfileMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setProfileMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [profileMenuOpen]);

  const handleLogout = async () => {
    setProfileMenuOpen(false);
    setMobileOpen(false);
    await fetch('/api/admin/auth', { method: 'DELETE' }).catch(() => null);
    setSessionUser(null);
    window.dispatchEvent(new CustomEvent('admin-auth-changed', { detail: { source: 'header' } }));
    router.refresh();
  };

  const initialLetter = (sessionUser?.name || sessionUser?.email || 'A')
    .trim()
    .charAt(0)
    .toUpperCase();

  return (
    <header
      className="sticky top-0 z-40 border-b backdrop-blur-md"
      style={{
        borderColor: 'var(--border-subtle)',
        backgroundColor: 'color-mix(in srgb, var(--bg-canvas) 86%, transparent)',
      }}
    >
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
        <TransitionLink
          href="/"
          className="inline-flex items-center gap-2.5 font-semibold tracking-tight"
        >
          <span
            className="inline-flex size-8 items-center justify-center rounded-xl"
            style={{
              backgroundColor: 'var(--accent)',
              color: 'var(--accent-contrast)',
            }}
          >
            <Compass className="size-4" aria-hidden="true" />
          </span>
          <span className="text-sm sm:text-base">Abhijit&apos;s Journeys</span>
        </TransitionLink>

        <nav aria-label="Primary navigation" className="hidden items-center gap-5 text-sm md:flex">
          <TransitionLink href="/" className="font-medium hover:underline">
            Trip Locations
          </TransitionLink>
          <Link href="/#calendar" className="font-medium hover:underline">
            Calendar
          </Link>
          <Link href="/#places" className="font-medium hover:underline">
            Places
          </Link>
          <TransitionLink href="/map" className="font-medium hover:underline">
            Places Map
          </TransitionLink>
          {!sessionUser ? (
            <TransitionLink
              href="/admin"
              className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-surface)',
              }}
            >
              <Lock className="size-3.5" aria-hidden="true" />
              Admin
            </TransitionLink>
          ) : null}
        </nav>

        <div className="flex items-center gap-2">
          <ThemeToggle />

          {sessionUser ? (
            <div ref={profileContainerRef} className="relative">
              <button
                type="button"
                onClick={() => setProfileMenuOpen((prev) => !prev)}
                aria-label="Account menu"
                aria-expanded={profileMenuOpen}
                aria-haspopup="menu"
                className="inline-flex size-9 items-center justify-center overflow-hidden rounded-full border transition-colors"
                style={{
                  borderColor: profileMenuOpen ? 'var(--accent)' : 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-surface)',
                }}
              >
                {sessionUser.picture ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={sessionUser.picture}
                    alt={sessionUser.name || 'Profile'}
                    className="size-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <span
                    className="inline-flex size-full items-center justify-center text-xs font-bold"
                    style={{
                      backgroundColor: 'var(--accent)',
                      color: 'var(--accent-contrast)',
                    }}
                  >
                    {initialLetter}
                  </span>
                )}
              </button>

              {profileMenuOpen ? (
                <div
                  role="menu"
                  aria-label="Account options"
                  className="absolute right-0 mt-2 w-56 rounded-2xl border p-1.5 shadow-lg"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-surface)',
                  }}
                >
                  <div
                    className="border-b px-3 py-2 text-xs"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <p className="font-semibold">{sessionUser.name}</p>
                    <p className="truncate text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      {sessionUser.email}
                    </p>
                  </div>
                  <TransitionLink
                    href="/admin"
                    role="menuitem"
                    onClick={() => setProfileMenuOpen(false)}
                    className="mt-1 flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium transition-colors hover:bg-[var(--bg-elevated)]"
                  >
                    <ShieldCheck
                      className="size-4"
                      style={{ color: 'var(--accent)' }}
                      aria-hidden="true"
                    />
                    Admin
                  </TransitionLink>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => void handleLogout()}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-red-600 transition-colors hover:bg-red-500/10 dark:text-red-400"
                  >
                    <LogOut className="size-4" aria-hidden="true" />
                    Log out
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-expanded={mobileOpen}
            aria-controls="mobile-nav-drawer"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="inline-flex size-9 items-center justify-center rounded-full border md:hidden"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-surface)',
            }}
          >
            {mobileOpen ? (
              <X className="size-4" aria-hidden="true" />
            ) : (
              <Menu className="size-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {mobileOpen ? (
        <nav
          id="mobile-nav-drawer"
          aria-label="Mobile navigation"
          className="border-t px-4 py-3 md:hidden"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
        >
          <div className="flex flex-col gap-2 text-sm">
            <TransitionLink
              href="/"
              onClick={() => setMobileOpen(false)}
              className="rounded-lg px-2 py-2 font-medium"
            >
              Trip Locations
            </TransitionLink>
            <Link
              href="/#calendar"
              onClick={() => setMobileOpen(false)}
              className="rounded-lg px-2 py-2 font-medium"
            >
              Calendar Moments
            </Link>
            <Link
              href="/#places"
              onClick={() => setMobileOpen(false)}
              className="rounded-lg px-2 py-2 font-medium"
            >
              Places Visited
            </Link>
            <TransitionLink
              href="/map"
              onClick={() => setMobileOpen(false)}
              className="rounded-lg px-2 py-2 font-medium"
            >
              Places Map
            </TransitionLink>
            <TransitionLink
              href="/admin"
              onClick={() => setMobileOpen(false)}
              className="inline-flex items-center gap-2 rounded-lg px-2 py-2 font-semibold"
              style={{ color: 'var(--accent)' }}
            >
              <Lock className="size-4" aria-hidden="true" />
              Admin Panel
            </TransitionLink>
          </div>
        </nav>
      ) : null}
    </header>
  );
}
