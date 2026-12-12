import crypto from 'node:crypto';
import {
  getAllowedAdminEmail,
  getAuthSecret,
  isAllowedAdminEmail,
  isSecureCookieEnv,
  timingSafeEqualString,
} from './admin';

const GOOGLE_AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const GOOGLE_JWKS_URI = 'https://www.googleapis.com/oauth2/v3/certs';

const PROD_TX_COOKIE = '__Host-trips_oauth_tx';
const DEV_TX_COOKIE = 'trips_oauth_tx';
const TX_TTL_SECONDS = 600; // 10 minutes

interface GoogleJwk {
  kty: string;
  kid?: string;
  use?: string;
  alg?: string;
  n?: string;
  e?: string;
}

interface CachedJwks {
  keys: GoogleJwk[];
  expiresAt: number;
}

export interface OAuthTransaction {
  state: string;
  nonce: string;
  codeVerifier: string;
  exp: number;
}

let cachedJwks: CachedJwks | null = null;

export function resetGoogleJwksCacheForTests(): void {
  cachedJwks = null;
}

export function getGoogleOAuthConfig(): {
  clientId: string;
  clientSecret: string;
} | null {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim() || '';
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim() || '';
  if (!clientId || !clientSecret || !getAuthSecret()) {
    return null;
  }
  return { clientId, clientSecret };
}

export function isGoogleOAuthConfigured(): boolean {
  return getGoogleOAuthConfig() !== null;
}

export function getOAuthTxCookieName(): string {
  return isSecureCookieEnv() ? PROD_TX_COOKIE : DEV_TX_COOKIE;
}

export function createOAuthTransaction(): {
  tx: OAuthTransaction;
  codeChallenge: string;
  signedCookie: string;
} | null {
  const secret = getAuthSecret();
  if (!secret) return null;

  const state = crypto.randomBytes(24).toString('base64url');
  const nonce = crypto.randomBytes(24).toString('base64url');
  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');

  const tx: OAuthTransaction = {
    state,
    nonce,
    codeVerifier,
    exp: Math.floor(Date.now() / 1000) + TX_TTL_SECONDS,
  };

  const payload = Buffer.from(JSON.stringify(tx), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');

  return {
    tx,
    codeChallenge,
    signedCookie: `${payload}.${sig}`,
  };
}

export function verifyOAuthTransactionCookie(cookieVal: string | undefined): OAuthTransaction | null {
  if (!cookieVal) return null;
  const secret = getAuthSecret();
  if (!secret) return null;

  const parts = cookieVal.split('.');
  if (parts.length !== 2) return null;
  const [payload, providedSig] = parts;
  if (!payload || !providedSig) return null;

  const expectedSig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  if (!timingSafeEqualString(providedSig, expectedSig)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(payload, 'base64url').toString('utf8'),
    ) as OAuthTransaction;
    const now = Math.floor(Date.now() / 1000);
    if (
      typeof parsed.exp !== 'number' ||
      parsed.exp <= now ||
      typeof parsed.state !== 'string' ||
      typeof parsed.nonce !== 'string' ||
      typeof parsed.codeVerifier !== 'string'
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function buildGoogleAuthorizationUrl(params: {
  redirectUri: string;
  state: string;
  nonce: string;
  codeChallenge: string;
}): string {
  const cfg = getGoogleOAuthConfig();
  if (!cfg) {
    throw new Error('Google OAuth is not configured.');
  }

  const url = new URL(GOOGLE_AUTH_ENDPOINT);
  url.searchParams.set('client_id', cfg.clientId);
  url.searchParams.set('redirect_uri', params.redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', 'openid email profile');
  url.searchParams.set('state', params.state);
  url.searchParams.set('nonce', params.nonce);
  url.searchParams.set('code_challenge', params.codeChallenge);
  url.searchParams.set('code_challenge_method', 'S256');
  url.searchParams.set('prompt', 'select_account');
  url.searchParams.set('login_hint', getAllowedAdminEmail());
  return url.toString();
}

async function fetchGoogleJwks(): Promise<GoogleJwk[]> {
  const now = Date.now();
  if (cachedJwks && cachedJwks.expiresAt > now) {
    return cachedJwks.keys;
  }

  const res = await fetch(GOOGLE_JWKS_URI, { cache: 'no-store' });
  if (!res.ok) {
    throw new Error(`Failed to fetch Google JWKS (${res.status})`);
  }

  const cacheHeader = res.headers.get('cache-control') || '';
  const maxAgeMatch = /max-age=(\d+)/i.exec(cacheHeader);
  const ttlMs = maxAgeMatch ? Number(maxAgeMatch[1]) * 1000 : 60 * 60 * 1000;

  const body = (await res.json()) as { keys?: GoogleJwk[] };
  const keys = Array.isArray(body.keys) ? body.keys : [];
  cachedJwks = { keys, expiresAt: now + Math.max(60_000, ttlMs) };
  return keys;
}

export interface VerifiedGoogleIdentity {
  sub: string;
  email: string;
  name: string;
  picture: string | null;
}

function sanitizeGoogleAvatarUrl(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  try {
    const parsed = new URL(raw);
    if (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'lh3.googleusercontent.com' ||
        parsed.hostname.endsWith('.googleusercontent.com'))
    ) {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

export class UnauthorizedGoogleAccountError extends Error {
  constructor(message = 'This Google account is not authorized to access the admin panel.') {
    super(message);
    this.name = 'UnauthorizedGoogleAccountError';
  }
}

export async function verifyGoogleIdToken(params: {
  idToken: string;
  clientId: string;
  expectedNonce: string;
}): Promise<VerifiedGoogleIdentity> {
  const segments = params.idToken.split('.');
  if (segments.length !== 3) {
    throw new Error('Malformed ID token.');
  }
  const [headerB64, payloadB64, sigB64] = segments;

  const header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8')) as {
    alg?: string;
    kid?: string;
  };
  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Unsupported ID token algorithm.');
  }

  const keys = await fetchGoogleJwks();
  const jwk = keys.find((k) => k.kid === header.kid && k.kty === 'RSA');
  if (!jwk) {
    throw new Error('Signing key not found in Google JWKS.');
  }

  const publicKey = crypto.createPublicKey({
    key: jwk as crypto.JsonWebKey,
    format: 'jwk',
  });
  const verified = crypto.verify(
    'RSA-SHA256',
    Buffer.from(`${headerB64}.${payloadB64}`, 'utf8'),
    publicKey,
    Buffer.from(sigB64, 'base64url'),
  );
  if (!verified) {
    throw new Error('Invalid Google ID token signature.');
  }

  const claims = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
    iss?: string;
    aud?: string;
    sub?: string;
    email?: string;
    email_verified?: boolean;
    name?: string;
    picture?: string;
    nonce?: string;
    exp?: number;
    iat?: number;
  };

  const now = Math.floor(Date.now() / 1000);
  if (claims.iss !== 'https://accounts.google.com' && claims.iss !== 'accounts.google.com') {
    throw new Error('Invalid ID token issuer.');
  }
  if (claims.aud !== params.clientId) {
    throw new Error('Invalid ID token audience.');
  }
  if (typeof claims.exp !== 'number' || claims.exp <= now) {
    throw new Error('Expired ID token.');
  }
  if (typeof claims.iat !== 'number' || claims.iat > now + 300) {
    throw new Error('Invalid ID token issued-at time.');
  }
  if (!claims.nonce || !timingSafeEqualString(claims.nonce, params.expectedNonce)) {
    throw new Error('Invalid ID token nonce.');
  }
  if (claims.email_verified !== true || !claims.email || !claims.sub) {
    throw new UnauthorizedGoogleAccountError('Verified Google email is required.');
  }
  if (!isAllowedAdminEmail(claims.email)) {
    throw new UnauthorizedGoogleAccountError();
  }

  return {
    sub: claims.sub,
    email: claims.email.trim().toLowerCase(),
    name: claims.name?.trim() || 'Abhijit',
    picture: sanitizeGoogleAvatarUrl(claims.picture),
  };
}

export async function exchangeGoogleCode(params: {
  code: string;
  redirectUri: string;
  codeVerifier: string;
  expectedNonce: string;
}): Promise<VerifiedGoogleIdentity> {
  const cfg = getGoogleOAuthConfig();
  if (!cfg) {
    throw new Error('Google OAuth is not configured.');
  }

  const form = new URLSearchParams({
    code: params.code,
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    redirect_uri: params.redirectUri,
    grant_type: 'authorization_code',
    code_verifier: params.codeVerifier,
  });

  const tokenRes = await fetch(GOOGLE_TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form.toString(),
    cache: 'no-store',
  });

  if (!tokenRes.ok) {
    throw new Error(`Google token exchange failed (${tokenRes.status}).`);
  }

  const tokenBody = (await tokenRes.json()) as { id_token?: string };
  if (!tokenBody.id_token) {
    throw new Error('Missing id_token in Google OAuth response.');
  }

  return verifyGoogleIdToken({
    idToken: tokenBody.id_token,
    clientId: cfg.clientId,
    expectedNonce: params.expectedNonce,
  });
}
