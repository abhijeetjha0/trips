import { NextResponse } from 'next/server';
import { getAdminOverview } from '@/db/repository';
import { jsonError, jsonOk } from '@/lib/api/responses';
import {
  createAdminSessionToken,
  getAdminCookieName,
  getAdminSession,
  getAllowedAdminEmail,
  getSessionTtlSeconds,
  isAccessKeyConfigured,
  isSecureCookieEnv,
  verifyAccessKey,
} from '@/lib/auth/admin';
import { isGoogleOAuthConfigured } from '@/lib/auth/google';
import {
  checkRateLimit,
  forbiddenCrossOriginResponse,
  getClientIp,
  isTrustedMutationRequest,
} from '@/lib/auth/security';

export async function GET() {
  const session = await getAdminSession();
  const googleEnabled = isGoogleOAuthConfigured();
  const accessKeyEnabled = isAccessKeyConfigured();
  const allowedEmail = getAllowedAdminEmail();

  if (!session) {
    return NextResponse.json(
      {
        authenticated: false,
        googleEnabled,
        accessKeyEnabled,
        allowedEmail,
      },
      {
        status: 200,
        headers: { 'Cache-Control': 'private, no-store' },
      },
    );
  }

  const overview = await getAdminOverview();
  return NextResponse.json(
    {
      authenticated: true,
      user: { email: session.email, name: session.name, picture: session.picture ?? null },
      googleEnabled,
      accessKeyEnabled,
      allowedEmail,
      ...overview,
    },
    {
      status: 200,
      headers: { 'Cache-Control': 'private, no-store' },
    },
  );
}

export async function POST(request: Request) {
  if (!isTrustedMutationRequest(request)) {
    return forbiddenCrossOriginResponse();
  }

  const limit = checkRateLimit(`admin-login:${getClientIp(request)}`, 10, 15 * 60 * 1000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: `Too many sign-in attempts. Retry in ${limit.retryAfterSeconds}s.` },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } },
    );
  }

  if (!isAccessKeyConfigured()) {
    return jsonError('Access key login is disabled. Use Google Sign-In.', 403);
  }

  const body = (await request.json().catch(() => null)) as { accessKey?: string } | null;
  if (!body?.accessKey || !verifyAccessKey(body.accessKey)) {
    return jsonError('Invalid admin access key.', 401);
  }

  const token = createAdminSessionToken({
    sub: 'local-access-key',
    email: getAllowedAdminEmail(),
    name: 'Abhijit',
  });
  if (!token) {
    return jsonError('Server authentication secret is not configured.', 500);
  }

  const response = jsonOk({ authenticated: true });
  response.headers.set('Cache-Control', 'private, no-store');
  response.cookies.set(getAdminCookieName(), token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecureCookieEnv(),
    path: '/',
    maxAge: getSessionTtlSeconds(),
  });
  return response;
}

export async function DELETE(request: Request) {
  if (!isTrustedMutationRequest(request)) {
    return forbiddenCrossOriginResponse();
  }

  const response = jsonOk({ authenticated: false });
  response.headers.set('Cache-Control', 'private, no-store');
  response.headers.set('Clear-Site-Data', '"cookies", "storage", "cache"');
  response.cookies.delete(getAdminCookieName());
  response.cookies.delete('__Host-trips_admin_session');
  response.cookies.delete('trips_admin_session');
  return response;
}
