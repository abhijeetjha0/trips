import crypto from 'node:crypto';
import { cookies } from 'next/headers';

const PROD_SESSION_COOKIE = '__Host-trips_admin_session';
const DEV_SESSION_COOKIE = 'trips_admin_session';
const SESSION_TTL_SECONDS = 60 * 60 * 12; // 12 hours

let devEphemeralSecret: string | null = null;

export interface AdminSession {
  sub: string;
  email: string;
  name: string;
  picture?: string | null;
  iat: number;
  exp: number;
  jti: string;
}

export function getAllowedAdminEmail(): string {
  return (process.env.ADMIN_EMAIL?.trim() || 'abhijeetjha0@gmail.com').toLowerCase();
}

export function timingSafeEqualString(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

export function isAllowedAdminEmail(email: string | null | undefined): boolean {
  if (!email || typeof email !== 'string') return false;
  const normalized = email.trim().toLowerCase();
  if (!normalized.includes('@')) return false;
  return timingSafeEqualString(normalized, getAllowedAdminEmail());
}

export function getAuthSecret(): string | null {
  const configured =
    process.env.AUTH_SECRET?.trim() || process.env.STUDIO_SECRET?.trim() || '';

  if (configured.length >= 16) {
    return configured;
  }

  // Fail closed in production if AUTH_SECRET is missing or too short
  if (process.env.NODE_ENV === 'production' && !process.env.VITEST) {
    return null;
  }

  if (!devEphemeralSecret) {
    devEphemeralSecret = crypto.randomBytes(32).toString('hex');
  }
  return devEphemeralSecret;
}

export function isAccessKeyConfigured(): boolean {
  const key = process.env.ADMIN_ACCESS_KEY?.trim() || '';
  return key.length >= 16;
}

export function verifyAccessKey(candidate: string): boolean {
  const expected = process.env.ADMIN_ACCESS_KEY?.trim() || '';
  if (expected.length < 16 || !candidate) return false;
  return timingSafeEqualString(candidate, expected);
}

export function isSecureCookieEnv(): boolean {
  return process.env.NODE_ENV === 'production' && !process.env.VITEST;
}

export function getAdminCookieName(): string {
  return isSecureCookieEnv() ? PROD_SESSION_COOKIE : DEV_SESSION_COOKIE;
}

export function getSessionTtlSeconds(): number {
  return SESSION_TTL_SECONDS;
}

export function createAdminSessionToken(identity: {
  sub: string;
  email: string;
  name?: string;
  picture?: string | null;
}): string | null {
  const secret = getAuthSecret();
  if (!secret || !isAllowedAdminEmail(identity.email)) {
    return null;
  }

  const now = Math.floor(Date.now() / 1000);
  const payload: AdminSession = {
    sub: identity.sub,
    email: identity.email.trim().toLowerCase(),
    name: identity.name?.trim() || 'Abhijit',
    picture: identity.picture ?? null,
    iat: now,
    exp: now + SESSION_TTL_SECONDS,
    jti: crypto.randomBytes(16).toString('hex'),
  };

  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', secret)
    .update(encodedPayload)
    .digest('base64url');

  return `${encodedPayload}.${signature}`;
}

export function verifyAdminSessionToken(token: string | undefined): AdminSession | null {
  if (!token) return null;
  const secret = getAuthSecret();
  if (!secret) return null;

  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, providedSig] = parts;
  if (!encodedPayload || !providedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(encodedPayload)
    .digest('base64url');

  if (!timingSafeEqualString(providedSig, expectedSig)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8'),
    ) as AdminSession;
    const now = Math.floor(Date.now() / 1000);
    if (
      typeof parsed.exp !== 'number' ||
      parsed.exp <= now ||
      typeof parsed.iat !== 'number' ||
      parsed.iat > now + 60 ||
      !isAllowedAdminEmail(parsed.email)
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function getAdminSession(): Promise<AdminSession | null> {
  const store = await cookies();
  const token =
    store.get(getAdminCookieName())?.value ??
    store.get(PROD_SESSION_COOKIE)?.value ??
    store.get(DEV_SESSION_COOKIE)?.value;

  return verifyAdminSessionToken(token);
}

export async function isAdminAuthenticated(): Promise<boolean> {
  const session = await getAdminSession();
  return session !== null;
}

export function resetDevEphemeralSecretForTests(): void {
  devEphemeralSecret = null;
}
