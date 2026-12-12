import { getStudioOverview } from '@/db/repository';
import { jsonError, jsonOk } from '@/lib/api/responses';
import {
  createSessionToken,
  getStudioCookieName,
  getStudioSecret,
  isStudioAuthenticated,
  verifyPasscode,
} from '@/lib/auth/studio';

export async function GET() {
  const authenticated = await isStudioAuthenticated();
  if (!authenticated) {
    return jsonOk({ authenticated: false });
  }
  const overview = await getStudioOverview();
  return jsonOk({ authenticated: true, ...overview });
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { passcode?: string } | null;
  if (!body?.passcode || !verifyPasscode(body.passcode)) {
    return jsonError('Invalid studio passcode.', 401);
  }

  const response = jsonOk({ authenticated: true });
  response.cookies.set(getStudioCookieName(), createSessionToken(getStudioSecret()), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 24 * 7,
  });
  return response;
}

export async function DELETE() {
  const response = jsonOk({ authenticated: false });
  response.cookies.delete(getStudioCookieName());
  return response;
}
