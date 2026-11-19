import { notFound } from "next/navigation";
import { TripForm } from "@/components/trip-form";
import { requireUser } from "@/lib/auth/session";
import { findCountry, getLookups } from "@/lib/server/lookups";
import { getPreferences, getTrip, tripDTO } from "@/lib/server/trips";

// Use the destination name in the browser tab title.
export async function generateMetadata({ params }: PageProps<"/trip/[destination]">) {
  const { destination } = await params;
  const country = await findCountry(destination);
  return { title: `Your trip to ${country?.name ?? "a new place"}` };
}

// Load a supported country (and, when editing, the user's own trip).
export default async function TripPage({ params, searchParams }: PageProps<"/trip/[destination]">) {
  const { destination } = await params;
  const query = await searchParams;
  const editId = typeof query.edit === "string" && /^\d{1,9}$/.test(query.edit) ? Number(query.edit) : null;
  const user = await requireUser(`/trip/${destination}${editId ? `?edit=${editId}` : ""}`);

  const country = await findCountry(destination);
  if (!country) notFound();

  const [lookups, preferences, trip] = await Promise.all([
    getLookups(),
    getPreferences(user.id),
    editId ? getTrip(editId, user.id) : Promise.resolve(null),
  ]);
  if (editId && (!trip || trip.countrySlug !== country.slug)) notFound();

  const citySlug = typeof query.city === "string" ? query.city : undefined;
  return (
    <TripForm
      key={trip?.id ?? country.slug}
      country={country}
      options={{
        interests: lookups.interests,
        activities: lookups.activities,
        allergens: lookups.allergens,
        safety: lookups.safety,
      }}
      defaults={preferences}
      trip={trip ? tripDTO(trip) : null}
      initialCity={country.cities.find((city) => city.slug === citySlug)?.slug}
    />
  );
}
