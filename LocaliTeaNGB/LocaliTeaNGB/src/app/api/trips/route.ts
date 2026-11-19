// GET  /api/trips -> { trips } for the signed-in user
// POST /api/trips { citySlug, startDate, endDate, ...preferences } -> 201 { trip }
import { handle, json, parseBody, readJson, requireApiUser } from "@/lib/server/api";
import { createTrip, listTrips, tripDTO } from "@/lib/server/trips";
import { tripSchema } from "@/lib/validation";

export async function GET() {
  return handle(async () => {
    const user = await requireApiUser();
    return json({ trips: (await listTrips(user.id)).map(tripDTO) });
  });
}

export async function POST(request: Request) {
  return handle(async () => {
    const user = await requireApiUser();
    const input = parseBody(tripSchema, await readJson(request));
    return json({ trip: tripDTO(await createTrip(user.id, input)) }, 201);
  });
}
