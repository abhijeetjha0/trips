import crypto from 'node:crypto';
import { cookies } from 'next/headers';

const COOKIE_NAME = 'trips_studio_session';

export function getStudioSecret(): string {
  return process.env.STUDIO_SECRET?.trim() || 'abhijit-trips-dev';
}

export function createSessionToken(secret: string): string {
  return crypto.createHmac('sha256', secret).update('abhijit-trips-studio-v1').digest('hex');
}

export function verifyPasscode(candidate: string): boolean {
  const expected = getStudioSecret();
  const a = Buffer.from(candidate);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function isStudioAuthenticated(): Promise<boolean> {
  const store = await cookies();
  const token = store.get(COOKIE_NAME)?.value;
  if (!token) return false;
  const expected = createSessionToken(getStudioSecret());
  const a = Buffer.from(token);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function getStudioCookieName(): string {
  return COOKIE_NAME;
}
