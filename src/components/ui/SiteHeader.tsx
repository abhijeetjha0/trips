'use client';

import { Compass, Menu, Upload, X } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { ThemeToggle } from './ThemeToggle';
import { TransitionLink } from './TransitionLink';

export function SiteHeader() {
  const [mobileOpen, setMobileOpen] = useState(false);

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
            Journeys
          </TransitionLink>
          <Link href="/#calendar" className="font-medium hover:underline">
            Calendar
          </Link>
          <Link href="/#places" className="font-medium hover:underline">
            Places
          </Link>
          <TransitionLink
            href="/studio"
            className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-surface)',
            }}
          >
            <Upload className="size-3.5" aria-hidden="true" />
            Studio &amp; Sync
          </TransitionLink>
        </nav>

        <div className="flex items-center gap-2">
          <ThemeToggle />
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
              Journeys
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
              href="/studio"
              onClick={() => setMobileOpen(false)}
              className="inline-flex items-center gap-2 rounded-lg px-2 py-2 font-semibold"
              style={{ color: 'var(--accent)' }}
            >
              <Upload className="size-4" aria-hidden="true" />
              Studio &amp; Photo Sync
            </TransitionLink>
          </div>
        </nav>
      ) : null}
    </header>
  );
}
