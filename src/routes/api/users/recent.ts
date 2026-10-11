import { auth } from "~/lib/auth";
import { pool } from "~/lib/db";

// GET /api/users/recent — people who recently collaborated on the caller's
// files (for quick re-invite in the invite modal)
export async function GET(event) {
  const session = await auth.api.getSession({ headers: event.request.headers });
  if (!session) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const result = await pool.query(
    `SELECT c.user_id, MAX(c.added_at) AS last_collab,
            u.name, u.email, u.image
     FROM contributors c
     JOIN user_files f ON f.id = c.file_id
     LEFT JOIN "user" u ON u.id = c.user_id
     WHERE f.user_id = $1 AND c.user_id <> $1
     GROUP BY c.user_id, u.name, u.email, u.image
     ORDER BY last_collab DESC
     LIMIT 8`,
    [session.user.id]
  );

  return Response.json(result.rows);
}
