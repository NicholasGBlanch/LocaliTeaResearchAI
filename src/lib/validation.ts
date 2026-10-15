// Request validation for the API. Lookup keys are checked against the
// database separately (see src/lib/server/trips.ts).

import * as z from "zod";

const keyList = z.array(z.string().trim().min(1).max(50)).max(20).default([]);

export const PRICE_RANGES = ["budget", "moderate", "expensive", "luxury"] as const;
export const AGE_RANGES = ["under-18", "18-24", "25-34", "35-54", "55+"] as const;
export type AgeRange = (typeof AGE_RANGES)[number];
export const MAX_TRIP_DAYS = 90;

export const signupSchema = z
  .object({
    name: z.string().trim().min(1, "Enter a display name.").max(50, "Use 50 characters or fewer."),
    email: z.email("Enter a valid email address.").trim().toLowerCase().max(255),
    password: z
      .string()
      .min(10, "Use at least 10 characters.")
      .max(200, "Use 200 characters or fewer.")
      .regex(/[a-zA-Z]/, "Include at least one letter.")
      .regex(/[0-9]/, "Include at least one number."),
    confirm: z.string(),
  })
  .refine((value) => value.password === value.confirm, { message: "Passwords don't match.", path: ["confirm"] });

export const loginSchema = z.object({
  email: z.email("Enter a valid email address.").trim().toLowerCase(),
  password: z.string().min(1, "Enter your password.").max(200),
});

export const preferencesSchema = z.object({
  priceRange: z.enum(PRICE_RANGES).nullable().default(null),
  ageRange: z.enum(AGE_RANGES).nullable().default(null),
  alcohol: z.boolean().nullable().default(null),
  interests: keyList,
  allergies: keyList,
  safety: keyList,
});

export const profileSchema = preferencesSchema.extend({
  name: z.string().trim().min(1, "Enter a display name.").max(50, "Use 50 characters or fewer."),
});

const isoDate = z.iso.date("Use a valid date (YYYY-MM-DD).");

export function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

// The earliest end date accepted: yesterday in UTC, so a traveller whose
// local date is still "yesterday" in UTC terms isn't told today is past.
function earliestEndDate() {
  return new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
}

export const tripSchema = preferencesSchema
  .extend({
    citySlug: z.string().trim().min(1, "Choose a city.").max(80),
    startDate: isoDate,
    endDate: isoDate,
    activities: keyList,
  })
  .refine((trip) => trip.endDate >= trip.startDate, { message: "The end date must be on or after the start date.", path: ["endDate"] })
  .refine((trip) => trip.endDate >= earliestEndDate(), { message: "These dates are in the past.", path: ["endDate"] })
  .refine(
    (trip) => (Date.parse(trip.endDate) - Date.parse(trip.startDate)) / 86_400_000 + 1 <= MAX_TRIP_DAYS,
    { message: `Trips can be at most ${MAX_TRIP_DAYS} days long.`, path: ["endDate"] },
  );

export const packingSchema = z.object({ checked: z.boolean() });

export type TripInputBody = z.infer<typeof tripSchema>;
export type PreferencesBody = z.infer<typeof preferencesSchema>;

// { field: "first message" } for showing errors next to form fields.
export function fieldErrors(error: z.ZodError) {
  const flat = z.flattenError(error);
  const fields: Record<string, string> = {};
  for (const [field, messages] of Object.entries(flat.fieldErrors as Record<string, string[] | undefined>)) {
    if (messages?.[0]) fields[field] = messages[0];
  }
  return { fields, message: flat.formErrors[0] ?? Object.values(fields)[0] ?? "Check the highlighted fields." };
}
