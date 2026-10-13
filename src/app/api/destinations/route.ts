// Test route: visiting /api/destinations shows every destination in the database.
// The folder path (app/api/destinations) is what makes the URL.

// Grab the database connection we set up in src/lib/db.ts
import { pool } from "@/lib/db";

// GET runs whenever someone visits this URL in the browser
export async function GET() {
  // Send SQL to Postgres (same as running it in pgAdmin)
  // and pull out "rows", which is the list of results
  const { rows } = await pool.query("select * from destinations");

  // Send those rows back to the browser as JSON
  return Response.json(rows);
}