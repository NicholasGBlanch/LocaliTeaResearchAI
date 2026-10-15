// Helpers shared by the route handlers: JSON responses, request checks,
// authentication and consistent error messages.

import "server-only";
import * as z from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { fieldErrors } from "@/lib/validation";
import { InputError } from "./trips";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly fields?: Record<string, string>,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

// Reject cross-site requests that change data: they must be same-origin
// JSON requests (a cross-site form post can't set this content type).
export async function readJson(request: Request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (origin && host && new URL(origin).host !== host) {
    throw new ApiError(403, "Cross-site requests are not allowed.");
  }
  if (!request.headers.get("content-type")?.includes("application/json")) {
    throw new ApiError(415, "Send the request body as JSON.");
  }
  try {
    return await request.json();
  } catch {
    throw new ApiError(400, "The request body is not valid JSON.");
  }
}

export function parseBody<T extends z.ZodType>(schema: T, body: unknown): z.infer<T> {
  const result = schema.safeParse(body);
  if (!result.success) {
    const { message, fields } = fieldErrors(result.error);
    throw new ApiError(400, message, fields);
  }
  return result.data;
}

export async function requireApiUser() {
  const user = await getCurrentUser();
  if (!user) throw new ApiError(401, "Log in to continue.");
  return user;
}

// Ids in URLs are positive integers; anything else is simply not found.
export function parseId(value: string) {
  if (!/^\d{1,9}$/.test(value) || Number(value) < 1) throw new ApiError(404, "Not found.");
  return Number(value);
}

export async function handle(work: () => Promise<Response>) {
  try {
    return await work();
  } catch (error) {
    if (error instanceof ApiError) return json({ error: error.message, fields: error.fields }, error.status);
    if (error instanceof InputError) {
      return json({ error: error.message, fields: error.field ? { [error.field]: error.message } : undefined }, 400);
    }
    console.error(error);
    return json({ error: "Something went wrong on our side. Please try again." }, 500);
  }
}
