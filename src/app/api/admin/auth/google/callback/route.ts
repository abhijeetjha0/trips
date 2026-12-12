import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import {
  createAdminSessionToken,
  getAdminCookieName,
  getSessionTtlSeconds,
  isSecureCookieEnv,
  timingSafeEqualString,
} from '@/lib/auth/admin';
import {
  UnauthorizedGoogleAccountError,
  exchangeGoogleCode,
  getOAuthTxCookieName,
  verifyOAuthTransactionCookie,
} from '@/lib/auth/google';
import { checkRateLimit, getClientIp, getSafeSiteOrigin } from '@/lib/auth/security';

export async function GET(request: Request) {
  const origin = getSafeSiteOrigin(request);
  const limit = checkRateLimit(`google-oauth-cb:${getClientIp(request)}`, 20, 15 * 60 * 1000);
  if (!limit.allowed) {
    return NextResponse.redirect(`${origin}/admin?error=rate_limited`, 302);
  }

  const url = new URL(request.url);
  const errorParam = url.searchParams.get('error');
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');

  const cookieStore = await cookies();
  const txCookieName = getOAuthTxCookieName();
  const rawTx = cookieStore.get(txCookieName)?.value;
  const tx = verifyOAuthTransactionCookie(rawTx);

  const clearTx = (res: NextResponse) => {
    res.headers.set('Cache-Control', 'private, no-store');
    res.cookies.delete(txCookieName);
    res.cookies.delete('__Host-trips_oauth_tx');
    res.cookies.delete('trips_oauth_tx');
    return res;
  };

  if (errorParam || !code || !state || !tx || !timingSafeEqualString(state, tx.state)) {
    return clearTx(NextResponse.redirect(`${origin}/admin?error=oauth_state_invalid`, 302));
  }

  try {
    const identity = await exchangeGoogleCode({
      code,
      redirectUri: `${origin}/api/admin/auth/google/callback`,
      codeVerifier: tx.codeVerifier,
      expectedNonce: tx.nonce,
    });

    const sessionToken = createAdminSessionToken(identity);
    if (!sessionToken) {
      return clearTx(NextResponse.redirect(`${origin}/admin?error=server_misconfigured`, 302));
    }

    const response = clearTx(NextResponse.redirect(`${origin}/admin`, 302));
    response.cookies.set(getAdminCookieName(), sessionToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: isSecureCookieEnv(),
      path: '/',
      maxAge: getSessionTtlSeconds(),
    });
    return response;
  } catch (err) {
    const codeName =
      err instanceof UnauthorizedGoogleAccountError ? 'unauthorized_email' : 'oauth_failed';
    return clearTx(NextResponse.redirect(`${origin}/admin?error=${codeName}`, 302));
  }
}
