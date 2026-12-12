import { del, list, put } from '@vercel/blob';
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

function getUploadsRoot(): string {
  return path.resolve(process.cwd(), 'public', 'uploads');
}

async function storeLocalAsset(relPath: string, data: Buffer): Promise<string> {
  const fullPath = path.join(getUploadsRoot(), relPath);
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
    cacheControlMaxAge: 31536000,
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

function isTrustedBlobUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return (
      parsed.protocol === 'https:' &&
      parsed.hostname.endsWith('.public.blob.vercel-storage.com')
    );
  } catch {
    return false;
  }
}

export async function deleteStoredMediaVariants(urls: string[]): Promise<void> {
  const uniqueUrls = Array.from(new Set(urls.filter(Boolean)));
  const uploadsRoot = getUploadsRoot();
  const blobUrls: string[] = [];
  const localRemovals: Promise<void>[] = [];

  for (const url of uniqueUrls) {
    if (url.startsWith('/uploads/')) {
      const rel = url.slice('/uploads/'.length);
      const resolved = path.resolve(uploadsRoot, rel);
      if (resolved.startsWith(`${uploadsRoot}${path.sep}`)) {
        localRemovals.push(fs.rm(resolved, { force: true }));
      }
    } else if (isTrustedBlobUrl(url)) {
      blobUrls.push(url);
    }
  }

  await Promise.allSettled(localRemovals);

  if (blobUrls.length > 0 && hasBlobToken()) {
    await del(blobUrls).catch(() => {
      // Best-effort cleanup if a blob was already deleted
    });
  }
}

export async function measureMediaStorageBytes(fallbackBytes: number): Promise<{
  provider: 'vercel-blob' | 'local-uploads';
  usedBytes: number;
  limitBytes: number;
}> {
  const ONE_GB = 1024 * 1024 * 1024;
  if (hasBlobToken()) {
    try {
      let total = 0;
      let cursor: string | undefined;
      do {
        const res = await list({ prefix: 'trips/', cursor, limit: 1000 });
        for (const blob of res.blobs) {
          total += blob.size;
        }
        cursor = res.hasMore ? res.cursor : undefined;
      } while (cursor);
      return { provider: 'vercel-blob', usedBytes: total, limitBytes: ONE_GB };
    } catch {
      return { provider: 'vercel-blob', usedBytes: fallbackBytes, limitBytes: ONE_GB };
    }
  }

  try {
    const uploadsRoot = getUploadsRoot();
    const entries = await fs.readdir(uploadsRoot, { withFileTypes: true });
    let total = 0;
    for (const entry of entries) {
      if (entry.isFile()) {
        const stat = await fs.stat(path.join(uploadsRoot, entry.name));
        total += stat.size;
      }
    }
    return { provider: 'local-uploads', usedBytes: total, limitBytes: ONE_GB };
  } catch {
    return { provider: 'local-uploads', usedBytes: fallbackBytes, limitBytes: ONE_GB };
  }
}
