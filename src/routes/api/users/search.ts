import { auth } from "~/lib/auth";
import { pool } from "~/lib/db";

export async function GET(event) {
  const session = await auth.api.getSession({ headers: event.request.headers });
  if (!session) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const url = new URL(event.request.url);
  const query = url.searchParams.get("q")?.trim();
  if (!query || query.length < 2) {
    return Response.json([]);
  }

  const result = await pool.query(
    `SELECT id, name, email, image
     FROM "user"
     WHERE email ILIKE $1
     LIMIT 10`,
    [`%${query}%`]
  );

  return Response.json(result.rows);
}
