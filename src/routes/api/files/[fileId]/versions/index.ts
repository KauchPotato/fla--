// src/routes/api/files/[fileId]/versions/index.ts
import { auth } from "~/lib/auth";
import { pool } from "~/lib/db";

// GET /api/files/:fileId/versions — list all versions of a file, newest first
export async function GET(event) {
  const session = await auth.api.getSession({ headers: event.request.headers });
  if (!session) return new Response("Unauthorized", { status: 401 });

  const fileCheck = await pool.query(
    `SELECT id FROM user_files WHERE id = $1 AND user_id = $2`,
    [event.params.fileId, session.user.id]
  );
  if (fileCheck.rows.length === 0) return new Response("Not found", { status: 404 });

  const result = await pool.query(
    `SELECT id, version_number, mime_type, size_bytes, created_at
     FROM file_versions
     WHERE file_id = $1
     ORDER BY version_number DESC`,
    [event.params.fileId]
  );

  return Response.json(result.rows);
}
