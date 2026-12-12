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
}: OptimizedPictureProps) {
  return (
    <picture className="block h-full w-full">
      <source srcSet={avifUrl} type="image/avif" />
      <source srcSet={webpUrl} type="image/webp" />
      <img
        src={webpUrl}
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
