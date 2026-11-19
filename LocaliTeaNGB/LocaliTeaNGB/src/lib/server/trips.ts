// Trips and reusable preferences. Every query that reads or changes a trip
// includes the owner's userId, so another user's trip id finds nothing.

import type { PoolClient } from "pg";
import { pool } from "@/lib/db";
import type { PreferencesDTO, TripDTO } from "@/lib/dto";
import type { PriceRange } from "@/lib/recommend/types";
import type { AgeRange, PreferencesBody, TripInputBody } from "@/lib/validation";
import { getLookups, type Lookups } from "./lookups";

export class InputError extends Error {
  constructor(
    message: string,
    readonly field?: string,
  ) {
    super(message);
    this.name = "InputError";
  }
}

// Turn lookup keys into ids; unknown or inactive keys are rejected.
function idsFor(keys: string[], ids: Map<string, number>, field: string) {
  const unique = [...new Set(keys)];
  const unknown = unique.filter((key) => !ids.has(key));
  if (unknown.length) throw new InputError(`Unknown option: ${unknown.join(", ")}.`, field);
  return unique.map((key) => ids.get(key)!);
}

export type TripRow = TripDTO & {
  countryId: number;
  govukSlug: string | null;
  latitude: number | null;
  longitude: number | null;
  timezone: string | null;
};

const TRIP_SELECT = `
  select t.tripId, t.destinationId as cityId, c.slug as citySlug, c.name as cityName,
         c.latitude, c.longitude, c.timezone,
         p.destinationId as countryId, p.slug as countrySlug, p.name as countryName, p.govukSlug,
         to_char(t.startDate, 'YYYY-MM-DD') as startDate, to_char(t.endDate, 'YYYY-MM-DD') as endDate,
         t.priceRange, t.ageRange, t.alcohol, t.createdAt, t.updatedAt,
         exists (select 1 from tripReport r where r.tripId = t.tripId) as hasResults,
         coalesce((select array_agg(i.key order by i.sortOrder) from tripInterests x join interests i on i.id = x.interestId where x.tripId = t.tripId), '{}') as interests,
         coalesce((select array_agg(a.key order by a.sortOrder) from tripActivities x join activities a on a.activityId = x.activityId where x.tripId = t.tripId), '{}') as activities,
         coalesce((select array_agg(a.key order by a.sortOrder) from tripAllergens x join allergens a on a.allergenId = x.allergenId where x.tripId = t.tripId), '{}') as allergies,
         coalesce((select array_agg(s.key order by s.sortOrder) from tripSafety x join safetyTopics s on s.id = x.topicId where x.tripId = t.tripId), '{}') as safety
    from trip t
    join destinations c on c.destinationId = t.destinationId
    join destinations p on p.destinationId = c.parentId`;

type TripQueryRow = {
  tripid: number;
  cityid: number;
  cityslug: string;
  cityname: string;
  latitude: string | null;
  longitude: string | null;
  timezone: string | null;
  countryid: number;
  countryslug: string;
  countryname: string;
  govukslug: string | null;
  startdate: string;
  enddate: string;
  pricerange: PriceRange | null;
  agerange: AgeRange | null;
  alcohol: boolean | null;
  createdat: Date;
  updatedat: Date;
  hasresults: boolean;
  interests: string[];
  activities: string[];
  allergies: string[];
  safety: string[];
};

function toTrip(row: TripQueryRow): TripRow {
  return {
    id: row.tripid,
    cityId: row.cityid,
    citySlug: row.cityslug,
    cityName: row.cityname,
    countryId: row.countryid,
    countrySlug: row.countryslug,
    countryName: row.countryname,
    govukSlug: row.govukslug,
    latitude: row.latitude === null ? null : Number(row.latitude),
    longitude: row.longitude === null ? null : Number(row.longitude),
    timezone: row.timezone,
    startDate: row.startdate,
    endDate: row.enddate,
    priceRange: row.pricerange,
    ageRange: row.agerange,
    alcohol: row.alcohol,
    interests: row.interests,
    activities: row.activities,
    allergies: row.allergies,
    safety: row.safety,
    createdAt: row.createdat.toISOString(),
    updatedAt: row.updatedat.toISOString(),
    hasResults: row.hasresults,
  };
}

// Only the fields the browser needs.
export function tripDTO(trip: TripRow): TripDTO {
  return {
    id: trip.id,
    cityId: trip.cityId,
    citySlug: trip.citySlug,
    cityName: trip.cityName,
    countrySlug: trip.countrySlug,
    countryName: trip.countryName,
    startDate: trip.startDate,
    endDate: trip.endDate,
    priceRange: trip.priceRange,
    ageRange: trip.ageRange,
    alcohol: trip.alcohol,
    interests: trip.interests,
    activities: trip.activities,
    allergies: trip.allergies,
    safety: trip.safety,
    createdAt: trip.createdAt,
    updatedAt: trip.updatedAt,
    hasResults: trip.hasResults,
  };
}

export async function listTrips(userId: number) {
  const { rows } = await pool.query<TripQueryRow>(`${TRIP_SELECT} where t.userId = $1 order by t.startDate, t.tripId`, [userId]);
  return rows.map(toTrip);
}

export async function getTrip(tripId: number, userId: number) {
  const { rows } = await pool.query<TripQueryRow>(`${TRIP_SELECT} where t.tripId = $1 and t.userId = $2`, [tripId, userId]);
  return rows[0] ? toTrip(rows[0]) : null;
}

async function cityIdFor(client: PoolClient, citySlug: string) {
  const { rows } = await client.query<{ destinationid: number }>(
    "select destinationId from destinations where slug = $1 and kind = 'city' and isSupported",
    [citySlug],
  );
  if (!rows[0]) {
    throw new InputError("That city isn't supported. LocaliTea covers cities in Mongolia, Switzerland and Brazil.", "citySlug");
  }
  return rows[0].destinationid;
}

async function replaceTripChoices(client: PoolClient, tripId: number, input: TripInputBody, lookups: Lookups) {
  const choices: [string, string, number[]][] = [
    ["tripInterests", "interestId", idsFor(input.interests, lookups.ids.interests, "interests")],
    ["tripActivities", "activityId", idsFor(input.activities, lookups.ids.activities, "activities")],
    ["tripAllergens", "allergenId", idsFor(input.allergies, lookups.ids.allergens, "allergies")],
    ["tripSafety", "topicId", idsFor(input.safety, lookups.ids.safety, "safety")],
  ];
  for (const [table, column, ids] of choices) {
    await client.query(`delete from ${table} where tripId = $1`, [tripId]);
    if (ids.length) {
      await client.query(`insert into ${table} (tripId, ${column}) select $1, unnest($2::int[])`, [tripId, ids]);
    }
  }
}

async function inTransaction<T>(work: (client: PoolClient) => Promise<T>) {
  const client = await pool.connect();
  try {
    await client.query("begin");
    const result = await work(client);
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export async function createTrip(userId: number, input: TripInputBody) {
  const lookups = await getLookups();
  const tripId = await inTransaction(async (client) => {
    const cityId = await cityIdFor(client, input.citySlug);
    const { rows } = await client.query<{ tripid: number }>(
      `insert into trip (userId, destinationId, startDate, endDate, priceRange, ageRange, alcohol)
       values ($1, $2, $3, $4, $5, $6, $7) returning tripId`,
      [userId, cityId, input.startDate, input.endDate, input.priceRange, input.ageRange, input.alcohol],
    );
    await replaceTripChoices(client, rows[0].tripid, input, lookups);
    return rows[0].tripid;
  });
  return (await getTrip(tripId, userId))!;
}

export async function updateTrip(tripId: number, userId: number, input: TripInputBody) {
  const lookups = await getLookups();
  const updated = await inTransaction(async (client) => {
    const cityId = await cityIdFor(client, input.citySlug);
    const result = await client.query(
      `update trip
          set destinationId = $3, startDate = $4, endDate = $5, priceRange = $6, ageRange = $7,
              alcohol = $8, updatedAt = now()
        where tripId = $1 and userId = $2`,
      [tripId, userId, cityId, input.startDate, input.endDate, input.priceRange, input.ageRange, input.alcohol],
    );
    if (!result.rowCount) return false;
    await replaceTripChoices(client, tripId, input, lookups);
    return true;
  });
  return updated ? getTrip(tripId, userId) : null;
}

export async function deleteTrip(tripId: number, userId: number) {
  const result = await pool.query("delete from trip where tripId = $1 and userId = $2", [tripId, userId]);
  return Boolean(result.rowCount);
}

export async function setPackingItemChecked(tripId: number, userId: number, itemId: number, checked: boolean) {
  const result = await pool.query(
    `update tripPackingItem tp
        set isChecked = $4, checkedAt = case when $4 then now() end
       from trip t
      where t.tripId = tp.tripId and tp.tripId = $1 and t.userId = $2 and tp.itemId = $3`,
    [tripId, userId, itemId, checked],
  );
  return Boolean(result.rowCount);
}

// --- reusable preferences ---------------------------------------------------

export async function getPreferences(userId: number): Promise<PreferencesDTO> {
  const { rows } = await pool.query<{
    pricerange: PriceRange | null;
    agerange: AgeRange | null;
    alcohol: boolean | null;
    interests: string[];
    allergies: string[];
    safety: string[];
  }>(
    `select p.priceRange, p.ageRange, p.alcohol,
            coalesce((select array_agg(i.key order by i.sortOrder) from userInterests x join interests i on i.id = x.interestId where x.userId = $1 and i.isActive), '{}') as interests,
            coalesce((select array_agg(a.key order by a.sortOrder) from userAllergens x join allergens a on a.allergenId = x.allergenId where x.userId = $1 and a.isActive), '{}') as allergies,
            coalesce((select array_agg(s.key order by s.sortOrder) from userSafety x join safetyTopics s on s.id = x.topicId where x.userId = $1 and s.isActive), '{}') as safety
       from (select $1::int as userId) u
       left join userPreferences p on p.userId = u.userId`,
    [userId],
  );
  const row = rows[0];
  return {
    priceRange: row.pricerange,
    ageRange: row.agerange,
    alcohol: row.alcohol,
    interests: row.interests,
    allergies: row.allergies,
    safety: row.safety,
  };
}

export async function savePreferences(userId: number, input: PreferencesBody, name?: string) {
  const lookups = await getLookups();
  const interests = idsFor(input.interests, lookups.ids.interests, "interests");
  const allergies = idsFor(input.allergies, lookups.ids.allergens, "allergies");
  const safety = idsFor(input.safety, lookups.ids.safety, "safety");
  await inTransaction(async (client) => {
    if (name !== undefined) {
      await client.query("update users set name = $2, updatedAt = now() where userId = $1", [userId, name]);
    }
    await client.query(
      `insert into userPreferences (userId, priceRange, ageRange, alcohol, updatedAt)
       values ($1, $2, $3, $4, now())
       on conflict (userId) do update set
         priceRange = excluded.priceRange, ageRange = excluded.ageRange,
         alcohol = excluded.alcohol, updatedAt = now()`,
      [userId, input.priceRange, input.ageRange, input.alcohol],
    );
    for (const [table, column, ids] of [
      ["userInterests", "interestId", interests],
      ["userAllergens", "allergenId", allergies],
      ["userSafety", "topicId", safety],
    ] as const) {
      await client.query(`delete from ${table} where userId = $1`, [userId]);
      if (ids.length) await client.query(`insert into ${table} (userId, ${column}) select $1, unnest($2::int[])`, [userId, ids]);
    }
  });
  return getPreferences(userId);
}
