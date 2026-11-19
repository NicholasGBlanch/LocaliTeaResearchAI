// GET /api/options -> the choices offered on preference and trip forms.
import { handle, json } from "@/lib/server/api";
import { getLookups } from "@/lib/server/lookups";

export async function GET() {
  return handle(async () => {
    const { interests, activities, allergens, safety } = await getLookups();
    return json({ interests, activities, allergens, safety });
  });
}
