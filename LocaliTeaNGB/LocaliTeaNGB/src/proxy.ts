// Optimistic check: visitors without a session cookie are sent to the login
// page before a protected page renders. The real check (is the session
// valid?) happens in the pages and API routes against the database.

import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/lib/auth/constants";

export function proxy(request: NextRequest) {
  if (request.cookies.get(SESSION_COOKIE)?.value) return NextResponse.next();
  const login = new URL("/login", request.url);
  login.searchParams.set("next", request.nextUrl.pathname + request.nextUrl.search);
  return NextResponse.redirect(login);
}

export const config = {
  matcher: ["/trip/:path*", "/guide/:path*", "/profile"],
};
