import { createTripRecord, listPublishedTrips } from '@/db/repository';
import { jsonError, jsonOk } from '@/lib/api/responses';
import { isAdminAuthenticated } from '@/lib/auth/admin';
import { forbiddenCrossOriginResponse, isTrustedMutationRequest } from '@/lib/auth/security';
import { normalizeGoogleMyMapsUrl } from '@/lib/maps/mymaps';

export async function GET() {
  const trips = await listPublishedTrips();
  return jsonOk({ trips }, true);
}

export async function POST(request: Request) {
  if (!isTrustedMutationRequest(request)) {
    return forbiddenCrossOriginResponse();
  }
  if (!(await isAdminAuthenticated())) {
    return jsonError('Admin authentication required.', 401);
  }

  const body = (await request.json().catch(() => null)) as {
    title?: string;
    summary?: string;
    accentColor?: string;
    myMapUrl?: string | null;
  } | null;

  if (!body?.title || !body.title.trim()) {
    return jsonError('Trip Location name is required.', 400);
  }

  let normalizedMapUrl: string | null = null;
  if (body.myMapUrl !== undefined && body.myMapUrl !== null) {
    if (typeof body.myMapUrl !== 'string') {
      return jsonError('Invalid Google My Maps URL.', 400);
    }
    const parsedMap = normalizeGoogleMyMapsUrl(body.myMapUrl);
    if (!parsedMap.ok) {
      return jsonError(parsedMap.error, 400);
    }
    normalizedMapUrl = parsedMap.url;
  }

  const accentColor =
    body.accentColor && /^#[0-9a-f]{6}$/i.test(body.accentColor) ? body.accentColor : '#0f766e';

  const cleanTitle = body.title.trim().slice(0, 120);
  const slugBase = cleanTitle
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const slug = `${slugBase || 'trip-location'}-${Date.now().toString(36)}`;

  const trip = await createTripRecord({
    slug,
    title: cleanTitle,
    summary: (body.summary?.trim() || `${cleanTitle} photo collection`).slice(0, 500),
    destination: '',
    region: '',
    startDate: '',
    endDate: '',
    coverAvifUrl: '',
    coverWebpUrl: '',
    coverBlurDataUrl: '',
    accentColor,
    myMapUrl: normalizedMapUrl,
  });

  return jsonOk({ trip }, false, 201);
}
