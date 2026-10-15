// PATCH /api/trips/:id/packing/:itemId { checked } -> save a packing checkbox
import type { NextRequest } from "next/server";
import { ApiError, handle, json, parseBody, parseId, readJson, requireApiUser } from "@/lib/server/api";
import { setPackingItemChecked } from "@/lib/server/trips";
import { packingSchema } from "@/lib/validation";

export async function PATCH(request: NextRequest, context: RouteContext<"/api/trips/[id]/packing/[itemId]">) {
  return handle(async () => {
    const user = await requireApiUser();
    const params = await context.params;
    const tripId = parseId(params.id);
    const itemId = parseId(params.itemId);
    const { checked } = parseBody(packingSchema, await readJson(request));
    if (!(await setPackingItemChecked(tripId, user.id, itemId, checked))) {
      throw new ApiError(404, "Packing item not found.");
    }
    return json({ itemId, checked });
  });
}
