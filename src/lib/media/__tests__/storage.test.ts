import fs from 'node:fs/promises';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { storeCompressedMediaVariants } from '../storage';

const { putMock } = vi.hoisted(() => ({
  putMock: vi.fn(),
}));

vi.mock('@vercel/blob', () => ({
  put: (...args: unknown[]) => putMock(...args),
}));

describe('storeCompressedMediaVariants', () => {
  afterEach(async () => {
    delete process.env.BLOB_READ_WRITE_TOKEN;
    putMock.mockReset();
  });

  it('stores variants locally when BLOB_READ_WRITE_TOKEN is unset', async () => {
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
    expect(result.webpUrl.endsWith('.webp')).toBe(true);

    // Clean up generated local test files
    const urls = [result.avifUrl, result.webpUrl, result.avifThumbUrl, result.webpThumbUrl];
    await Promise.all(
      urls.map((u) => fs.rm(path.join(process.cwd(), 'public', u), { force: true })),
    );
  });

  it('uploads immutable variants to Vercel Blob when token is configured', async () => {
    process.env.BLOB_READ_WRITE_TOKEN = 'vercel_blob_rw_test';
    putMock.mockImplementation(async (pathname: string) => ({
      url: `https://blob.vercel-storage.com/${pathname}`,
    }));

    const result = await storeCompressedMediaVariants({
      filename: 'spiti.jpg',
      avifBuffer: Buffer.from('avif'),
      webpBuffer: Buffer.from('webp'),
      avifThumbBuffer: Buffer.from('avif-t'),
      webpThumbBuffer: Buffer.from('webp-t'),
    });

    expect(result.provider).toBe('vercel-blob');
    expect(putMock).toHaveBeenCalledTimes(4);
    expect(result.avifUrl).toContain('https://blob.vercel-storage.com/trips/');
  });
});
