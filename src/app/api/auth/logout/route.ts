// POST /api/auth/logout -> 200 { ok: true }; ends the session on the server.
import { endSession } from "@/lib/auth/session";
import { handle, json, readJson } from "@/lib/server/api";

export async function POST(request: Request) {
  return handle(async () => {
    await readJson(request);
    await endSession();
    return json({ ok: true });
  });
}
