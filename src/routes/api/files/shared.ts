import { auth } from "~/lib/auth";
import { pool } from "~/lib/db";

export async function GET(event) {
  const session = await auth.api.getSession({ headers: event.request.headers });
  if (!session) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const userId = session.user.id;

  // Get files where user is a contributor
  const result = await pool.query(
    `SELECT uf.id, uf.filename, uf.created_at, uf.updated_at, uf.user_id as owner_id
     FROM user_files uf
     INNER JOIN contributors c ON uf.id = c.file_id
     WHERE c.user_id = $1
     ORDER BY uf.updated_at DESC`,
    [userId]
  );

  return Response.json(result.rows);
}
