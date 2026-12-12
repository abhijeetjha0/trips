import type { Metadata, Viewport } from 'next';
import { SiteHeader } from '@/components/ui/SiteHeader';
import './globals.css';

export const metadata: Metadata = {
  title: "Abhijit's Trip Journeys — Calendar Moments & Places",
  description:
    'Calendar-wise travel moments, places, and compressed visual stories synced from photo metadata.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#faf8f5' },
    { media: '(prefers-color-scheme: dark)', color: '#0b1116' },
  ],
};

const FOUC_SCRIPT = `try{var s=localStorage.getItem("color-scheme");if(s==="light"||s==="dark"){document.querySelector('meta[name="color-scheme"]').setAttribute("content",s);}}catch(e){}`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <meta name="color-scheme" content="light dark" />
        <script dangerouslySetInnerHTML={{ __html: FOUC_SCRIPT }} />
      </head>
      <body className="flex min-h-dvh flex-col">
        <SiteHeader />
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </main>
        <footer
          className="mt-12 border-t px-4 py-6 text-center text-xs"
          style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
        >
          <p>
            Abhijit&apos;s Trip Journeys · Calendar-indexed moments &amp; places · Pre-compressed
            AVIF/WebP delivery
          </p>
        </footer>
      </body>
    </html>
  );
}
