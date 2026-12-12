import { NextResponse } from 'next/server';

interface RateBucket {
  timestamps: number[];
}

const rateBuckets = new Map<string, RateBucket>();

export function resetRateLimiterForTests(): void {
  rateBuckets.clear();
}

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    return forwarded.split(',')[0]?.trim() || 'unknown';
  }
  return request.headers.get('x-real-ip')?.trim() || 'unknown';
}

export function checkRateLimit(
  key: string,
  maxAttempts = 15,
  windowMs = 15 * 60 * 1000,
): { allowed: boolean; retryAfterSeconds: number } {
  const now = Date.now();
  const cutoff = now - windowMs;
  const bucket = rateBuckets.get(key) ?? { timestamps: [] };
  bucket.timestamps = bucket.timestamps.filter((t) => t > cutoff);

  if (bucket.timestamps.length >= maxAttempts) {
    const oldest = bucket.timestamps[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    rateBuckets.set(key, bucket);
    return { allowed: false, retryAfterSeconds };
  }

  bucket.timestamps.push(now);
  rateBuckets.set(key, bucket);
  return { allowed: true, retryAfterSeconds: 0 };
}

export function isTrustedMutationRequest(request: Request): boolean {
  const secFetchSite = request.headers.get('sec-fetch-site')?.toLowerCase();
  if (secFetchSite === 'cross-site') {
    return false;
  }

  const origin = request.headers.get('origin');
  if (!origin) {
    // Allow non-browser / test Requests without an Origin header when not cross-site
    return true;
  }

  let parsedOrigin: URL;
  try {
    parsedOrigin = new URL(origin);
  } catch {
    return false;
  }

  const expectedHosts = new Set<string>();
  const reqHost = request.headers.get('x-forwarded-host') || request.headers.get('host');
  if (reqHost) {
    expectedHosts.add(reqHost.split(',')[0].trim().toLowerCase());
  }

  try {
    const urlHost = new URL(request.url).host.toLowerCase();
    if (urlHost) expectedHosts.add(urlHost);
  } catch {
    // Ignore malformed request.url in unit test mocks
  }

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (siteUrl) {
    try {
      expectedHosts.add(new URL(siteUrl).host.toLowerCase());
    } catch {
      // Ignore invalid env URL
    }
  }

  const vercelUrl = process.env.VERCEL_URL?.trim();
  if (vercelUrl) {
    expectedHosts.add(vercelUrl.toLowerCase());
  }

  if (expectedHosts.size === 0) return true;
  return expectedHosts.has(parsedOrigin.host.toLowerCase());
}

export function getSafeSiteOrigin(request: Request): string {
  const reqUrl = new URL(request.url);
  const forwardedHost = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
  const host = forwardedHost || request.headers.get('host') || reqUrl.host;
  const forwardedProto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();

  if (host) {
    const isLocal = host.startsWith('localhost') || host.startsWith('127.0.0.1');
    const proto = forwardedProto || (isLocal ? 'http' : reqUrl.protocol.replace(':', '') || 'https');
    return `${proto}://${host}`;
  }

  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configured) {
    return configured.replace(/\/+$/, '');
  }

  if (process.env.VERCEL_URL?.trim()) {
    return `https://${process.env.VERCEL_URL.trim()}`;
  }

  return 'http://localhost:3000';
}

export function forbiddenCrossOriginResponse(): NextResponse {
  return NextResponse.json(
    { error: 'Cross-origin mutation request rejected.' },
    { status: 403 },
  );
}
