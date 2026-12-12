import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  images: {
    // We pre-compress uploads to AVIF + WebP via sharp and serve from Vercel Blob
    // with immutable CDN headers, keeping Vercel's Image Optimization quota at 0.
    unoptimized: true,
  },
  async headers() {
    return [
      {
        source: '/uploads/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
    ];
  },
};

export default nextConfig;
