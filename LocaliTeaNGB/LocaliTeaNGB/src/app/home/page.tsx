import type { Metadata } from "next";
import { HomeContent } from "@/components/home-content";
import { getCurrentUser } from "@/lib/auth/session";
import { listDestinations } from "@/lib/server/lookups";
import { listTrips, tripDTO } from "@/lib/server/trips";

export const metadata: Metadata = { title: "Home" };

export default async function HomePage() {
  const [countries, user] = await Promise.all([listDestinations(), getCurrentUser()]);
  const trips = user ? (await listTrips(user.id)).map(tripDTO) : null;
  return <HomeContent countries={countries} trips={trips} />;
}
