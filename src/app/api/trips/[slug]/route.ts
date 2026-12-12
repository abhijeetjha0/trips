import { getTripBySlug } from '@/db/repository';
import { jsonError, jsonOk } from '@/lib/api/responses';

export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string }> },
) {
  const { slug } = await context.params;
  const trip = await getTripBySlug(slug);
  if (!trip) {
    return jsonError('Trip not found.', 404);
  }
  return jsonOk({ trip }, true);
}
