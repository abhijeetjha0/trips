import {
  getCalendarMonth,
  getLatestCalendarMonth,
  getVisitedMapUrl,
  listLibraryFolders,
  listPlaces,
  listPublishedTrips,
} from '@/db/repository';
import { JourneyShowcaseClient } from '@/components/journeys/JourneyShowcaseClient';

export const revalidate = 300;

export default async function HomePage() {
  const [trips, folders, places, latestMonth, visitedMapUrl] = await Promise.all([
    listPublishedTrips(),
    listLibraryFolders(),
    listPlaces(),
    getLatestCalendarMonth(),
    getVisitedMapUrl(),
  ]);

  const initialCalendar = await getCalendarMonth(latestMonth.year, latestMonth.month);

  return (
    <JourneyShowcaseClient
      trips={trips}
      folders={folders}
      places={places}
      initialCalendar={initialCalendar}
      visitedMapUrl={visitedMapUrl}
    />
  );
}
