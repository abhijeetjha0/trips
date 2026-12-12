import { createTripRecord, listPublishedTrips } from '@/db/repository';
import { jsonError, jsonOk } from '@/lib/api/responses';
import { isAdminAuthenticated } from '@/lib/auth/admin';
import { forbiddenCrossOriginResponse, isTrustedMutationRequest } from '@/lib/auth/security';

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
  } | null;

  if (!body?.title || !body.title.trim()) {
    return jsonError('Trip Location name is required.', 400);
  }

  const accentColor =
    body.accentColor && /^#[0-9a-f]{6}$/i.test(body.accentColor)
      ? body.accentColor
      : '#0f766e';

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
  });

  return jsonOk({ trip }, false, 201);
}
