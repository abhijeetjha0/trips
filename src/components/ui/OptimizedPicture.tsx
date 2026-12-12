import type { CSSProperties } from 'react';

interface OptimizedPictureProps {
  avifUrl: string;
  webpUrl: string;
  alt: string;
  width: number;
  height: number;
  blurDataUrl?: string;
  priority?: boolean;
  className?: string;
  style?: CSSProperties;
  accentColor?: string;
}

export function OptimizedPicture({
  avifUrl,
  webpUrl,
  alt,
  width,
  height,
  blurDataUrl,
  priority = false,
  className = '',
  style,
  accentColor = '#0f766e',
}: OptimizedPictureProps) {
  if (!avifUrl && !webpUrl) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex h-full w-full items-center justify-center ${className}`}
        style={{
          aspectRatio: `${width} / ${height}`,
          background: `linear-gradient(135deg, ${accentColor}33, var(--bg-elevated))`,
          ...style,
        }}
      >
        <span className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
          No cover photo yet
        </span>
      </div>
    );
  }

  return (
    <picture className="block h-full w-full">
      {avifUrl ? <source srcSet={avifUrl} type="image/avif" /> : null}
      {webpUrl ? <source srcSet={webpUrl} type="image/webp" /> : null}
      <img
        src={webpUrl || avifUrl}
        alt={alt}
        width={width}
        height={height}
        decoding="async"
        loading={priority ? undefined : 'lazy'}
        fetchPriority={priority ? 'high' : undefined}
        className={`block h-full w-full object-cover ${className}`}
        style={{
          aspectRatio: `${width} / ${height}`,
          backgroundImage: blurDataUrl ? `url("${blurDataUrl}")` : undefined,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          ...style,
        }}
      />
    </picture>
  );
}
