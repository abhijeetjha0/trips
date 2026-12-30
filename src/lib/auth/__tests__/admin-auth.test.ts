import crypto from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createAdminSessionToken,
  getAdminCookieName,
  getAllowedAdminEmail,
  isAdminAuthenticated,
  resetDevEphemeralSecretForTests,
  verifyAccessKey,
  verifyAdminSessionToken,
} from '../admin';
import {
  buildGoogleAuthorizationUrl,
  createOAuthTransaction,
  resetGoogleJwksCacheForTests,
  UnauthorizedGoogleAccountError,
  verifyGoogleIdToken,
  verifyOAuthTransactionCookie,
} from '../google';
import {
  checkRateLimit,
  getSafeSiteOrigin,
  isTrustedMutationRequest,
  resetRateLimiterForTests,
} from '../security';

let cookieMap: Record<string, string> = {};

vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) =>
      cookieMap[name] !== undefined ? { value: cookieMap[name] } : undefined,
  }),
}));

function signTestJwt(
  payload: Record<string, unknown>,
  privateKey: crypto.KeyObject,
  kid = 'test-key-1',
): string {
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid })).toString(
    'base64url',
  );
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto
    .sign('RSA-SHA256', Buffer.from(`${header}.${body}`), privateKey)
    .toString('base64url');
  return `${header}.${body}.${sig}`;
}

describe('Admin auth, Google OIDC, and security helpers', () => {
  beforeEach(() => {
    cookieMap = {};
    resetDevEphemeralSecretForTests();
    resetGoogleJwksCacheForTests();
    resetRateLimiterForTests();
    delete process.env.AUTH_SECRET;
    delete process.env.ADMIN_ACCESS_KEY;
    delete process.env.ADMIN_EMAIL;
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('locks admin email to abhijeetjha0@gmail.com and signs/verifies session cookies', async () => {
    expect(getAllowedAdminEmail()).toBe('abhijeetjha0@gmail.com');

    const denied = createAdminSessionToken({
      sub: '123',
      email: 'attacker@gmail.com',
      name: 'Attacker',
    });
    expect(denied).toBeNull();

    const validToken = createAdminSessionToken({
      sub: 'google-sub-1',
      email: 'AbhijeetJha0@gmail.com',
      name: 'Abhijit',
    });
    expect(validToken).toBeTruthy();

    cookieMap[getAdminCookieName()] = validToken!;
    expect(await isAdminAuthenticated()).toBe(true);

    // Tampered payload should fail verification
    const [, sig] = validToken!.split('.');
    const spoofed = Buffer.from(
      JSON.stringify({
        sub: '1',
        email: 'abhijeetjha0@gmail.com',
        iat: Math.floor(Date.now() / 1000),
        exp: Math.floor(Date.now() / 1000) + 3600,
        jti: 'x',
      }),
    ).toString('base64url');
    expect(verifyAdminSessionToken(`${spoofed}.${sig}`)).toBeNull();
  });

  it('fails closed in production when AUTH_SECRET is missing', () => {
    vi.stubEnv('VITEST', '');
    vi.stubEnv('NODE_ENV', 'production');
    delete process.env.AUTH_SECRET;

    expect(
      createAdminSessionToken({ sub: '1', email: 'abhijeetjha0@gmail.com' }),
    ).toBeNull();
    expect(createOAuthTransaction()).toBeNull();
  });

  it('verifies optional ADMIN_ACCESS_KEY with minimum length and timing safety', () => {
    process.env.ADMIN_ACCESS_KEY = 'short';
    expect(verifyAccessKey('short')).toBe(false);

    process.env.ADMIN_ACCESS_KEY = 'a-very-long-local-secret-key-2026';
    expect(verifyAccessKey('a-very-long-local-secret-key-2026')).toBe(true);
    expect(verifyAccessKey('wrong-key')).toBe(false);
  });

  it('creates/verifies PKCE Google OAuth transactions and verifies RS256 ID tokens via JWKS', async () => {
    process.env.GOOGLE_CLIENT_ID = 'client-id-123';
    process.env.GOOGLE_CLIENT_SECRET = 'client-secret-456';

    const created = createOAuthTransaction();
    expect(created).not.toBeNull();
    const parsedTx = verifyOAuthTransactionCookie(created!.signedCookie);
    expect(parsedTx?.state).toBe(created!.tx.state);
    expect(verifyOAuthTransactionCookie(`${created!.signedCookie}tamper`)).toBeNull();

    const authUrl = buildGoogleAuthorizationUrl({
      redirectUri: 'http://localhost:3000/api/admin/auth/google/callback',
      state: created!.tx.state,
      nonce: created!.tx.nonce,
      codeChallenge: created!.codeChallenge,
    });
    expect(authUrl).toContain('accounts.google.com/o/oauth2/v2/auth');
    expect(authUrl).toContain('code_challenge_method=S256');
    expect(authUrl).not.toContain('login_hint');
    expect(authUrl).not.toContain('abhijeetjha0');

    // Generate real RSA keypair to verify RS256 JWT validation
    const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
    const jwk = publicKey.export({ format: 'jwk' });
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({ keys: [{ ...jwk, kid: 'test-key-1', use: 'sig', alg: 'RS256' }] }),
        { status: 200, headers: { 'Cache-Control': 'max-age=3600' } },
      ),
    );

    const now = Math.floor(Date.now() / 1000);
    const validJwt = signTestJwt(
      {
        iss: 'https://accounts.google.com',
        aud: 'client-id-123',
        sub: 'google-uid-99',
        email: 'abhijeetjha0@gmail.com',
        email_verified: true,
        name: 'Abhijit',
        picture: 'https://lh3.googleusercontent.com/a/avatar123',
        nonce: created!.tx.nonce,
        iat: now - 10,
        exp: now + 3600,
      },
      privateKey,
    );

    const identity = await verifyGoogleIdToken({
      idToken: validJwt,
      clientId: 'client-id-123',
      expectedNonce: created!.tx.nonce,
    });
    expect(identity.email).toBe('abhijeetjha0@gmail.com');
    expect(identity.picture).toBe('https://lh3.googleusercontent.com/a/avatar123');

    // Non-owner email must be rejected
    const otherUserJwt = signTestJwt(
      {
        iss: 'https://accounts.google.com',
        aud: 'client-id-123',
        sub: 'google-uid-other',
        email: 'someone.else@gmail.com',
        email_verified: true,
        nonce: created!.tx.nonce,
        iat: now - 10,
        exp: now + 3600,
      },
      privateKey,
    );

    await expect(
      verifyGoogleIdToken({
        idToken: otherUserJwt,
        clientId: 'client-id-123',
        expectedNonce: created!.tx.nonce,
      }),
    ).rejects.toBeInstanceOf(UnauthorizedGoogleAccountError);
  });

  it('enforces CSRF Origin / Sec-Fetch-Site checks and rate limiting', () => {
    const crossSite = new Request('http://localhost:3000/api/trips', {
      method: 'POST',
      headers: { 'sec-fetch-site': 'cross-site' },
    });
    expect(isTrustedMutationRequest(crossSite)).toBe(false);

    const mismatchedOrigin = new Request('http://localhost:3000/api/trips', {
      method: 'POST',
      headers: { origin: 'https://evil.example', host: 'localhost:3000' },
    });
    expect(isTrustedMutationRequest(mismatchedOrigin)).toBe(false);

    const sameOrigin = new Request('http://localhost:3000/api/trips', {
      method: 'POST',
      headers: {
        origin: 'http://localhost:3000',
        host: 'localhost:3000',
        'sec-fetch-site': 'same-origin',
      },
    });
    expect(isTrustedMutationRequest(sameOrigin)).toBe(true);
    expect(getSafeSiteOrigin(sameOrigin)).toBe('http://localhost:3000');

    expect(checkRateLimit('k1', 2, 60_000).allowed).toBe(true);
    expect(checkRateLimit('k1', 2, 60_000).allowed).toBe(true);
    const blocked = checkRateLimit('k1', 2, 60_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThanOrEqual(1);
  });
});
