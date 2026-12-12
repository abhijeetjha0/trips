import { deleteMediaAssetById } from '@/db/repository';
import { jsonError, jsonOk } from '@/lib/api/responses';
import { isAdminAuthenticated } from '@/lib/auth/admin';
import { forbiddenCrossOriginResponse, isTrustedMutationRequest } from '@/lib/auth/security';

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  if (!isTrustedMutationRequest(request)) {
    return forbiddenCrossOriginResponse();
  }
  if (!(await isAdminAuthenticated())) {
    return jsonError('Admin authentication required.', 401);
  }

  const { id } = await context.params;
  if (!/^\d+$/.test(id)) {
    return jsonError('Invalid photo ID.', 400);
  }

  const deleted = await deleteMediaAssetById(Number(id));
  if (!deleted) {
    return jsonError('Photo not found.', 404);
  }

  return jsonOk({ deleted: true, id: Number(id) });
}
