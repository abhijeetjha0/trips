import { JourneyShowcaseClient } from '@/components/journeys/JourneyShowcaseClient';
import { getCalendarMonth, listPlaces, listPublishedTrips } from '@/db/repository';

export const revalidate = 300;

export default async function HomePage() {
  const [trips, places] = await Promise.all([listPublishedTrips(), listPlaces()]);

  const latestStart = trips[0]?.startDate ?? new Date().toISOString().slice(0, 10);
  const initialYear = Number(latestStart.slice(0, 4));
  const initialMonth = Number(latestStart.slice(5, 7));

  const initialCalendar = await getCalendarMonth(initialYear, initialMonth);

  return (
    <JourneyShowcaseClient trips={trips} places={places} initialCalendar={initialCalendar} />
  );
}
