// GET /api/destinations -> the supported countries and their cities.
import { handle, json } from "@/lib/server/api";
import { listDestinations } from "@/lib/server/lookups";

export async function GET() {
  return handle(async () => json({ countries: await listDestinations() }));
}
