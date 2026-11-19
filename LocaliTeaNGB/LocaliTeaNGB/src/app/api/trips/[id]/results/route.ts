// GET  /api/trips/:id/results -> saved results ({ report: null } if not generated yet)
// POST /api/trips/:id/results -> generate and save results. Data the city has
//      never had is collected first (within a time budget); stale data is
//      refreshed after the response, ready for the next update.
import { after, type NextRequest } from "next/server";
import { ensureCityData } from "@/lib/pipeline/collect";
import { ApiError, handle, json, parseId, readJson, requireApiUser } from "@/lib/server/api";
import { generateTripResults, getTripResults } from "@/lib/server/results";

export async function GET(_request: NextRequest, context: RouteContext<"/api/trips/[id]/results">) {
  return handle(async () => {
    const user = await requireApiUser();
    const results = await getTripResults(parseId((await context.params).id), user.id);
    if (!results) throw new ApiError(404, "Trip not found.");
    return json(results);
  });
}

export async function POST(request: NextRequest, context: RouteContext<"/api/trips/[id]/results">) {
  return handle(async () => {
    const user = await requireApiUser();
    await readJson(request);
    const results = await generateTripResults(parseId((await context.params).id), user.id, { refresh: "missing" });
    if (!results) throw new ApiError(404, "Trip not found.");
    after(async () => {
      await ensureCityData(results.trip.cityId).catch((error) => console.error("Background refresh failed:", error));
    });
    return json(results);
  });
}
