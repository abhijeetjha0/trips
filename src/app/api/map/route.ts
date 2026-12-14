import { getVisitedMapUrl } from '@/db/repository';
import { jsonOk } from '@/lib/api/responses';

export async function GET() {
  const mapUrl = await getVisitedMapUrl();
  return jsonOk({ mapUrl }, true);
}
