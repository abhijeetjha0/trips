import { getVisitedMapUrl, setVisitedMapUrl } from '@/db/repository';
import { jsonError, jsonOk } from '@/lib/api/responses';
import { isAdminAuthenticated } from '@/lib/auth/admin';
import { forbiddenCrossOriginResponse, isTrustedMutationRequest } from '@/lib/auth/security';
import { normalizeGoogleMyMapsUrl } from '@/lib/maps/mymaps';

export async function GET() {
  if (!(await isAdminAuthenticated())) {
    return jsonError('Admin authentication required.', 401);
  }
  const mapUrl = await getVisitedMapUrl();
  return jsonOk({ mapUrl });
}

export async function PUT(request: Request) {
  if (!isTrustedMutationRequest(request)) {
    return forbiddenCrossOriginResponse();
  }
  if (!(await isAdminAuthenticated())) {
    return jsonError('Admin authentication required.', 401);
  }

  const body = (await request.json().catch(() => null)) as {
    mapUrl?: string | null;
  } | null;

  if (!body || body.mapUrl === undefined) {
    return jsonError('Google My Maps URL is required.', 400);
  }

  if (body.mapUrl === null) {
    const mapUrl = await setVisitedMapUrl(null);
    return jsonOk({ mapUrl });
  }

  if (typeof body.mapUrl !== 'string') {
    return jsonError('Invalid Google My Maps URL.', 400);
  }

  const parsedMap = normalizeGoogleMyMapsUrl(body.mapUrl);
  if (!parsedMap.ok) {
    return jsonError(parsedMap.error, 400);
  }

  const mapUrl = await setVisitedMapUrl(parsedMap.url);
  return jsonOk({ mapUrl });
}

export async function DELETE(request: Request) {
  if (!isTrustedMutationRequest(request)) {
    return forbiddenCrossOriginResponse();
  }
  if (!(await isAdminAuthenticated())) {
    return jsonError('Admin authentication required.', 401);
  }

  const mapUrl = await setVisitedMapUrl(null);
  return jsonOk({ mapUrl });
}
