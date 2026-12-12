import { getCalendarMonth } from '@/db/repository';
import { jsonError, jsonOk } from '@/lib/api/responses';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const now = new Date();
  const year = Number(searchParams.get('year') ?? now.getUTCFullYear());
  const month = Number(searchParams.get('month') ?? now.getUTCMonth() + 1);

  if (!Number.isInteger(year) || year < 1990 || year > 2100) {
    return jsonError('Invalid year parameter.', 400);
  }
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    return jsonError('Invalid month parameter (1-12).', 400);
  }

  const calendar = await getCalendarMonth(year, month);
  return jsonOk(calendar, true);
}
