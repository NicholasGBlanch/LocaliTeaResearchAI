// POST /api/auth/login  { email, password } -> 200 { user }
import { authenticate, createSession } from "@/lib/auth/accounts";
import { clearLoginFailures, isLoginBlocked, recordLoginFailure } from "@/lib/auth/rate-limit";
import { setSessionCookie } from "@/lib/auth/session";
import { ApiError, handle, json, parseBody, readJson } from "@/lib/server/api";
import { loginSchema } from "@/lib/validation";

export async function POST(request: Request) {
  return handle(async () => {
    const input = parseBody(loginSchema, await readJson(request));
    if (isLoginBlocked(input.email)) {
      throw new ApiError(429, "Too many failed attempts. Wait 15 minutes and try again.");
    }
    const user = await authenticate(input.email, input.password);
    if (!user) {
      recordLoginFailure(input.email);
      throw new ApiError(401, "Email or password is incorrect.");
    }
    clearLoginFailures(input.email);
    const { token, expiresAt } = await createSession(user.id);
    await setSessionCookie(token, expiresAt);
    return json({ user });
  });
}
