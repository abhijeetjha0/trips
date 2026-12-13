import { deleteTripById, updateTripRecord } from '@/db/repository';
import { jsonError, jsonOk } from '@/lib/api/responses';
import { isAdminAuthenticated } from '@/lib/auth/admin';
import { forbiddenCrossOriginResponse, isTrustedMutationRequest } from '@/lib/auth/security';
import { normalizeGoogleMyMapsUrl } from '@/lib/maps/mymaps';

const MAX_PG_INT = 2_147_483_647;

function parseTripId(rawId: string): number | null {
  if (!/^\d+$/.test(rawId)) return null;
  const parsed = Number(rawId);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > MAX_PG_INT) {
    return null;
  }
  return parsed;
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!isTrustedMutationRequest(request)) {
    return forbiddenCrossOriginResponse();
  }
  if (!(await isAdminAuthenticated())) {
    return jsonError('Admin authentication required.', 401);
  }

  const { id } = await context.params;
  const tripId = parseTripId(id);
  if (tripId === null) {
    return jsonError('Invalid trip ID.', 400);
  }

  const body = (await request.json().catch(() => null)) as {
    title?: string;
    summary?: string;
    myMapUrl?: string | null;
  } | null;

  if (
    !body ||
    (body.title === undefined && body.summary === undefined && body.myMapUrl === undefined)
  ) {
    return jsonError('Provide at least one field to update.', 400);
  }

  const updates: { title?: string; summary?: string; myMapUrl?: string | null } = {};

  if (body.title !== undefined) {
    if (typeof body.title !== 'string' || !body.title.trim()) {
      return jsonError('Trip Location name cannot be empty.', 400);
    }
    updates.title = body.title.trim().slice(0, 120);
  }

  if (body.summary !== undefined) {
    if (typeof body.summary !== 'string') {
      return jsonError('Invalid summary.', 400);
    }
    updates.summary = body.summary.trim().slice(0, 500);
  }

  if (body.myMapUrl !== undefined) {
    if (body.myMapUrl === null) {
      updates.myMapUrl = null;
    } else if (typeof body.myMapUrl === 'string') {
      const parsedMap = normalizeGoogleMyMapsUrl(body.myMapUrl);
      if (!parsedMap.ok) {
        return jsonError(parsedMap.error, 400);
      }
      updates.myMapUrl = parsedMap.url;
    } else {
      return jsonError('Invalid Google My Maps URL.', 400);
    }
  }

  const trip = await updateTripRecord(tripId, updates);
  if (!trip) {
    return jsonError('Trip not found.', 404);
  }

  return jsonOk({ trip });
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!isTrustedMutationRequest(request)) {
    return forbiddenCrossOriginResponse();
  }
  if (!(await isAdminAuthenticated())) {
    return jsonError('Admin authentication required.', 401);
  }

  const { id } = await context.params;
  const tripId = parseTripId(id);
  if (tripId === null) {
    return jsonError('Invalid trip ID.', 400);
  }

  const deleted = await deleteTripById(tripId);
  if (!deleted) {
    return jsonError('Trip not found.', 404);
  }

  return jsonOk({ deleted: true, id: tripId });
}
