// Session cookie handling for pages, layouts and route handlers.

import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { deleteSession, userForSession } from "./accounts";
import { SESSION_COOKIE } from "./constants";

export async function setSessionCookie(token: string, expiresAt: Date) {
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

export async function endSession() {
  const store = await cookies();
  await deleteSession(store.get(SESSION_COOKIE)?.value);
  store.delete(SESSION_COOKIE);
}

// The signed-in user, checked against the sessions table. Memoized for one
// render pass so layouts and pages share one query.
export const getCurrentUser = cache(async () => userForSession((await cookies()).get(SESSION_COOKIE)?.value));

// For protected pages: send visitors without a session to the login page.
export async function requireUser(returnTo: string) {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(returnTo)}`);
  return user;
}
