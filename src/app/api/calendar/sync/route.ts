import { syncPendingMediaToCalendar } from '@/db/repository';
import { jsonError, jsonOk } from '@/lib/api/responses';
import { isAdminAuthenticated } from '@/lib/auth/admin';
import { forbiddenCrossOriginResponse, isTrustedMutationRequest } from '@/lib/auth/security';

export async function POST(request: Request) {
  if (!isTrustedMutationRequest(request)) {
    return forbiddenCrossOriginResponse();
  }
  if (!(await isAdminAuthenticated())) {
    return jsonError('Admin authentication required.', 401);
  }

  const body = (await request.json().catch(() => ({}))) as {
    assetIds?: number[];
    placeLabel?: string;
    story?: string;
    tripId?: number | null;
  };

  const summary = await syncPendingMediaToCalendar({
    assetIds: Array.isArray(body.assetIds) ? body.assetIds : undefined,
    overridePlaceLabel: body.placeLabel,
    overrideStory: body.story,
    overrideTripId: typeof body.tripId === 'number' ? body.tripId : null,
  });

  return jsonOk({ summary });
}
