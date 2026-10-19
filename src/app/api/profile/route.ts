// GET /api/profile -> { user, preferences, tripCount }
// PUT /api/profile { name, priceRange, ageRange, alcohol, interests, allergies, safety }
import { handle, json, parseBody, readJson, requireApiUser } from "@/lib/server/api";
import { getPreferences, listTrips, savePreferences } from "@/lib/server/trips";
import { profileSchema } from "@/lib/validation";

export async function GET() {
  return handle(async () => {
    const user = await requireApiUser();
    const [preferences, trips] = await Promise.all([getPreferences(user.id), listTrips(user.id)]);
    return json({ user, preferences, tripCount: trips.length });
  });
}

export async function PUT(request: Request) {
  return handle(async () => {
    const user = await requireApiUser();
    const { name, ...preferences } = parseBody(profileSchema, await readJson(request));
    const saved = await savePreferences(user.id, preferences, name);
    return json({ user: { ...user, name }, preferences: saved });
  });
}
