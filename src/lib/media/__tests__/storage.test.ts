import fs from 'node:fs/promises';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  deleteStoredMediaVariants,
  measureMediaStorageBytes,
  storeCompressedMediaVariants,
} from '../storage';

const { putMock, delMock, listMock } = vi.hoisted(() => ({
  putMock: vi.fn(),
  delMock: vi.fn(),
  listMock: vi.fn(),
}));

vi.mock('@vercel/blob', () => ({
  put: (...args: unknown[]) => putMock(...args),
  del: (...args: unknown[]) => delMock(...args),
  list: (...args: unknown[]) => listMock(...args),
}));

describe('media storage helpers', () => {
  afterEach(() => {
    delete process.env.BLOB_READ_WRITE_TOKEN;
    putMock.mockReset();
    delMock.mockReset();
    listMock.mockReset();
  });

  it('stores, measures, and deletes local files safely when BLOB_READ_WRITE_TOKEN is unset', async () => {
    delete process.env.BLOB_READ_WRITE_TOKEN;
    const result = await storeCompressedMediaVariants({
      filename: 'Test Photo!.jpg',
      avifBuffer: Buffer.from('avif'),
      webpBuffer: Buffer.from('webp'),
      avifThumbBuffer: Buffer.from('avif-t'),
      webpThumbBuffer: Buffer.from('webp-t'),
    });

    expect(result.provider).toBe('local');
    expect(result.avifUrl.startsWith('/uploads/')).toBe(true);

    const quota = await measureMediaStorageBytes(0);
    expect(quota.provider).toBe('local-uploads');
    expect(quota.usedBytes).toBeGreaterThan(0);

    // Path traversal outside /uploads must be ignored safely
    await deleteStoredMediaVariants([
      '/uploads/../../package.json',
      result.avifUrl,
      result.webpUrl,
      result.avifThumbUrl,
      result.webpThumbUrl,
    ]);

    const existsAfter = await fs
      .access(path.join(process.cwd(), 'public', result.avifUrl))
      .then(() => true)
      .catch(() => false);
    expect(existsAfter).toBe(false);
  });

  it('uploads, measures, and deletes variants in Vercel Blob when token is configured', async () => {
    process.env.BLOB_READ_WRITE_TOKEN = 'vercel_blob_rw_test';
    putMock.mockImplementation(async (pathname: string) => ({
      url: `https://abc.public.blob.vercel-storage.com/${pathname}`,
    }));
    listMock.mockResolvedValueOnce({
      blobs: [{ size: 120_000 }, { size: 80_000 }],
      hasMore: false,
    });
    delMock.mockResolvedValue(undefined);

    const result = await storeCompressedMediaVariants({
      filename: 'spiti.jpg',
      avifBuffer: Buffer.from('avif'),
      webpBuffer: Buffer.from('webp'),
      avifThumbBuffer: Buffer.from('avif-t'),
      webpThumbBuffer: Buffer.from('webp-t'),
    });

    expect(result.provider).toBe('vercel-blob');
    expect(putMock).toHaveBeenCalledTimes(4);

    const quota = await measureMediaStorageBytes(0);
    expect(quota.provider).toBe('vercel-blob');
    expect(quota.usedBytes).toBe(200_000);

    await deleteStoredMediaVariants([result.avifUrl, result.webpUrl]);
    expect(delMock).toHaveBeenCalledWith([result.avifUrl, result.webpUrl]);
  });
});
