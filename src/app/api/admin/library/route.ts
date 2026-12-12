import { clearAllLibraryData } from '@/db/repository';
import { jsonError, jsonOk } from '@/lib/api/responses';
import { isAdminAuthenticated } from '@/lib/auth/admin';
import { forbiddenCrossOriginResponse, isTrustedMutationRequest } from '@/lib/auth/security';

export async function DELETE(request: Request) {
  if (!isTrustedMutationRequest(request)) {
    return forbiddenCrossOriginResponse();
  }
  if (!(await isAdminAuthenticated())) {
    return jsonError('Admin authentication required.', 401);
  }

  const body = (await request.json().catch(() => null)) as { confirm?: string } | null;
  if (body?.confirm !== 'DELETE_ALL') {
    return jsonError('Explicit confirmation token is required.', 400);
  }

  const result = await clearAllLibraryData();
  return jsonOk({ cleared: true, ...result });
}
