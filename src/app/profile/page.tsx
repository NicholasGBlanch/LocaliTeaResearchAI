import { ProfileContent } from "@/components/profile-content";
import { requireUser } from "@/lib/auth/session";
import { getLookups } from "@/lib/server/lookups";
import { getPreferences, listTrips } from "@/lib/server/trips";

export const metadata = { title: "Profile" };

export default async function ProfilePage() {
  const user = await requireUser("/profile");
  const [preferences, trips, lookups] = await Promise.all([
    getPreferences(user.id),
    listTrips(user.id),
    getLookups(),
  ]);
  return (
    <ProfileContent
      user={user}
      preferences={preferences}
      tripCount={trips.length}
      options={{
        interests: lookups.interests,
        activities: lookups.activities,
        allergens: lookups.allergens,
        safety: lookups.safety,
      }}
    />
  );
}
