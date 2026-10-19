// GET /api/auth/me -> 200 { user } or 401
import { handle, json, requireApiUser } from "@/lib/server/api";

export async function GET() {
  return handle(async () => json({ user: await requireApiUser() }));
}
