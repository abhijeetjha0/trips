import { getLatestCalendarMonth, getCalendarMonth, listLibraryFolders, listPlaces, listPublishedTrips } from '@/db/repository';
import { JourneyShowcaseClient } from '@/components/journeys/JourneyShowcaseClient';

export const revalidate = 300;

export default async function HomePage() {
  const [trips, folders, places, latestMonth] = await Promise.all([
    listPublishedTrips(),
    listLibraryFolders(),
    listPlaces(),
    getLatestCalendarMonth(),
  ]);

  const initialCalendar = await getCalendarMonth(latestMonth.year, latestMonth.month);

  return (
    <JourneyShowcaseClient
      trips={trips}
      folders={folders}
      places={places}
      initialCalendar={initialCalendar}
    />
  );
}
