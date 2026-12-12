import { JourneyShowcaseClient } from '@/components/journeys/JourneyShowcaseClient';
import {
  getCalendarMonth,
  listLibraryFolders,
  listPlaces,
  listPublishedTrips,
} from '@/db/repository';

export const revalidate = 300;

export default async function HomePage() {
  const [trips, folders, places] = await Promise.all([
    listPublishedTrips(),
    listLibraryFolders(),
    listPlaces(),
  ]);

  const latestStart = trips[0]?.startDate ?? new Date().toISOString().slice(0, 10);
  const initialYear = Number(latestStart.slice(0, 4));
  const initialMonth = Number(latestStart.slice(5, 7));

  const initialCalendar = await getCalendarMonth(initialYear, initialMonth);

  return (
    <JourneyShowcaseClient
      trips={trips}
      folders={folders}
      places={places}
      initialCalendar={initialCalendar}
    />
  );
}
