// GET / PUT / DELETE /api/trips/:id — only for the trip's owner; any other
// user gets 404, so trip ids can't be used to probe other accounts.
import type { NextRequest } from "next/server";
import { ApiError, handle, json, parseBody, parseId, readJson, requireApiUser } from "@/lib/server/api";
import { deleteTrip, getTrip, tripDTO, updateTrip } from "@/lib/server/trips";
import { tripSchema } from "@/lib/validation";

const notFound = () => new ApiError(404, "Trip not found.");

export async function GET(_request: NextRequest, context: RouteContext<"/api/trips/[id]">) {
  return handle(async () => {
    const user = await requireApiUser();
    const trip = await getTrip(parseId((await context.params).id), user.id);
    if (!trip) throw notFound();
    return json({ trip: tripDTO(trip) });
  });
}

export async function PUT(request: NextRequest, context: RouteContext<"/api/trips/[id]">) {
  return handle(async () => {
    const user = await requireApiUser();
    const id = parseId((await context.params).id);
    const input = parseBody(tripSchema, await readJson(request));
    const trip = await updateTrip(id, user.id, input);
    if (!trip) throw notFound();
    return json({ trip: tripDTO(trip) });
  });
}

export async function DELETE(request: NextRequest, context: RouteContext<"/api/trips/[id]">) {
  return handle(async () => {
    const user = await requireApiUser();
    const origin = request.headers.get("origin");
    if (origin && new URL(origin).host !== request.headers.get("host")) {
      throw new ApiError(403, "Cross-site requests are not allowed.");
    }
    if (!(await deleteTrip(parseId((await context.params).id), user.id))) throw notFound();
    return json({ ok: true });
  });
}
