import { notFound } from 'next/navigation';
import { TripDetailClient } from '@/components/journeys/TripDetailClient';
import { getTripBySlug } from '@/db/repository';

export const revalidate = 300;

export default async function TripDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const trip = await getTripBySlug(slug);
  if (!trip) {
    notFound();
  }

  return <TripDetailClient trip={trip} />;
}
