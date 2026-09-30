import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getDestination } from "@/lib/data";
import { TripForm } from "@/components/trip-form";
export async function generateMetadata({ params }: { params: Promise<{ destination: string }> }) { const { destination } = await params; return { title: `Your trip to ${getDestination(destination)?.name || "a new place"}` }; }
export default async function TripPage({ params }: { params: Promise<{ destination: string }> }) {
  const { destination: slug } = await params;
  const destination = getDestination(slug);
  if (!destination) notFound();
  return <Suspense fallback={<main id="main" className="page loading-state">Getting your trip ready…</main>}><TripForm destination={destination} /></Suspense>;
}
