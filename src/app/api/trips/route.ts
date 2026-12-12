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
    destination?: string;
    region?: string;
    startDate?: string;
    endDate?: string;
    accentColor?: string;
  } | null;

  if (!body?.title || !body.destination || !body.startDate || !body.endDate) {
    return jsonError('title, destination, startDate, and endDate are required.', 400);
  }

  const startDate = body.startDate.slice(0, 10);
  const endDate = body.endDate.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
    return jsonError('Dates must use YYYY-MM-DD format.', 400);
  }

  const accentColor =
    body.accentColor && /^#[0-9a-f]{6}$/i.test(body.accentColor)
      ? body.accentColor
      : '#0f766e';

  const slugBase = body.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const slug = `${slugBase || 'trip'}-${Date.now().toString(36)}`;

  const trip = await createTripRecord({
    slug,
    title: body.title.trim().slice(0, 120),
    summary: (body.summary?.trim() || `${body.destination} journey`).slice(0, 500),
    destination: body.destination.trim().slice(0, 120),
    region: (body.region?.trim() || 'Journey').slice(0, 60),
    startDate,
    endDate,
    coverAvifUrl: '',
    coverWebpUrl: '',
    coverBlurDataUrl: '',
    accentColor,
  });

  return jsonOk({ trip }, false, 201);
}
