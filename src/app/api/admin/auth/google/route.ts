import { NextResponse } from 'next/server';
import { isSecureCookieEnv } from '@/lib/auth/admin';
import {
  buildGoogleAuthorizationUrl,
  createOAuthTransaction,
  getOAuthTxCookieName,
  isGoogleOAuthConfigured,
} from '@/lib/auth/google';
import { checkRateLimit, getClientIp, getSafeSiteOrigin } from '@/lib/auth/security';

export async function GET(request: Request) {
  const limit = checkRateLimit(`google-oauth-init:${getClientIp(request)}`, 20, 15 * 60 * 1000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Too many authentication attempts. Please try again shortly.' },
      { status: 429 },
    );
  }

  const origin = getSafeSiteOrigin(request);
  if (!isGoogleOAuthConfigured()) {
    return NextResponse.redirect(`${origin}/admin?error=oauth_not_configured`, 302);
  }

  const created = createOAuthTransaction();
  if (!created) {
    return NextResponse.redirect(`${origin}/admin?error=server_misconfigured`, 302);
  }

  const redirectUri = `${origin}/api/admin/auth/google/callback`;
  const authUrl = buildGoogleAuthorizationUrl({
    redirectUri,
    state: created.tx.state,
    nonce: created.tx.nonce,
    codeChallenge: created.codeChallenge,
  });

  const response = NextResponse.redirect(authUrl, 302);
  response.headers.set('Cache-Control', 'private, no-store');
  response.cookies.set(getOAuthTxCookieName(), created.signedCookie, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecureCookieEnv(),
    path: '/',
    maxAge: 600,
  });
  return response;
}
