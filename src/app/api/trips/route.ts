import { createTripRecord, listPublishedTrips } from '@/db/repository';
import { jsonError, jsonOk } from '@/lib/api/responses';
import { isStudioAuthenticated } from '@/lib/auth/studio';

export async function GET() {
  const trips = await listPublishedTrips();
  return jsonOk({ trips }, true);
}

export async function POST(request: Request) {
  if (!(await isStudioAuthenticated())) {
    return jsonError('Studio authentication required.', 401);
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

  const slugBase = body.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const slug = `${slugBase || 'trip'}-${Date.now().toString(36)}`;

  const trip = await createTripRecord({
    slug,
    title: body.title.trim(),
    summary: body.summary?.trim() || `${body.destination} journey`,
    destination: body.destination.trim(),
    region: body.region?.trim() || 'Journey',
    startDate: body.startDate.slice(0, 10),
    endDate: body.endDate.slice(0, 10),
    coverAvifUrl: '/seed/spiti.avif',
    coverWebpUrl: '/seed/spiti.webp',
    coverBlurDataUrl:
      'data:image/webp;base64,UklGRkIAAABXRUJQVlA4IDYAAADwAQCdASoQAAoAAUAmJYgCdLoAA3AA/v58Z/3/f2L+f+T/9f8J8f///4AAA=',
    accentColor: body.accentColor || '#0f766e',
  });

  return jsonOk({ trip }, false, 201);
}
