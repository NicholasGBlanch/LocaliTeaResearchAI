import { notFound } from "next/navigation";
import { getDestination } from "@/lib/data";
import { TripForm } from "@/components/trip-form";
// Use the destination name in the browser tab title.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ destination: string }>;
}) {
  const { destination } = await params;
  return {
    title: `Your trip to ${getDestination(destination)?.name || "a new place"}`,
  };
}
// Load a supported destination or show the not-found page.
export default async function TripPage({
  params,
}: {
  params: Promise<{ destination: string }>;
}) {
  const { destination: slug } = await params;
  const destination = getDestination(slug);
  if (!destination) notFound();
  return <TripForm key={destination.slug} destination={destination} />;
}
