import { put } from '@vercel/blob';
import fs from 'node:fs/promises';
import path from 'node:path';

export interface StoredMediaUrls {
  avifUrl: string;
  webpUrl: string;
  avifThumbUrl: string;
  webpThumbUrl: string;
  provider: 'vercel-blob' | 'local';
}

function hasBlobToken(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN && process.env.BLOB_READ_WRITE_TOKEN.trim());
}

function sanitizeBaseName(filename: string): string {
  const stem = path.parse(filename).name.toLowerCase().replace(/[^a-z0-9-_]+/g, '-');
  return stem.replace(/^-+|-+$/g, '') || 'photo';
}

async function storeLocalAsset(relPath: string, data: Buffer): Promise<string> {
  const fullPath = path.join(process.cwd(), 'public', 'uploads', relPath);
  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.writeFile(fullPath, data);
  return `/uploads/${relPath}`;
}

async function storeBlobAsset(
  relPath: string,
  data: Buffer,
  contentType: string,
): Promise<string> {
  const blob = await put(`trips/${relPath}`, data, {
    access: 'public',
    contentType,
    cacheControlMaxAge: 31536000, // 1 year immutable edge/browser cache
    addRandomSuffix: false,
  });
  return blob.url;
}

export async function storeCompressedMediaVariants(params: {
  filename: string;
  avifBuffer: Buffer;
  webpBuffer: Buffer;
  avifThumbBuffer: Buffer;
  webpThumbBuffer: Buffer;
}): Promise<StoredMediaUrls> {
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const slug = sanitizeBaseName(params.filename);
  const prefix = `${stamp}-${slug}`;

  const files = {
    avif: `${prefix}.avif`,
    webp: `${prefix}.webp`,
    avifThumb: `${prefix}-thumb.avif`,
    webpThumb: `${prefix}-thumb.webp`,
  };

  if (hasBlobToken()) {
    const [avifUrl, webpUrl, avifThumbUrl, webpThumbUrl] = await Promise.all([
      storeBlobAsset(files.avif, params.avifBuffer, 'image/avif'),
      storeBlobAsset(files.webp, params.webpBuffer, 'image/webp'),
      storeBlobAsset(files.avifThumb, params.avifThumbBuffer, 'image/avif'),
      storeBlobAsset(files.webpThumb, params.webpThumbBuffer, 'image/webp'),
    ]);

    return {
      avifUrl,
      webpUrl,
      avifThumbUrl,
      webpThumbUrl,
      provider: 'vercel-blob',
    };
  }

  const [avifUrl, webpUrl, avifThumbUrl, webpThumbUrl] = await Promise.all([
    storeLocalAsset(files.avif, params.avifBuffer),
    storeLocalAsset(files.webp, params.webpBuffer),
    storeLocalAsset(files.avifThumb, params.avifThumbBuffer),
    storeLocalAsset(files.webpThumb, params.webpThumbBuffer),
  ]);

  return {
    avifUrl,
    webpUrl,
    avifThumbUrl,
    webpThumbUrl,
    provider: 'local',
  };
}
