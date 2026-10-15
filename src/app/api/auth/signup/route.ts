// POST /api/auth/signup  { name, email, password, confirm } -> 201 { user }
import { createSession, createUser, EmailTakenError } from "@/lib/auth/accounts";
import { setSessionCookie } from "@/lib/auth/session";
import { ApiError, handle, json, parseBody, readJson } from "@/lib/server/api";
import { signupSchema } from "@/lib/validation";

export async function POST(request: Request) {
  return handle(async () => {
    const input = parseBody(signupSchema, await readJson(request));
    const user = await createUser(input.name, input.email, input.password).catch((error) => {
      if (error instanceof EmailTakenError) throw new ApiError(409, error.message, { email: error.message });
      throw error;
    });
    const { token, expiresAt } = await createSession(user.id);
    await setSessionCookie(token, expiresAt);
    return json({ user }, 201);
  });
}
