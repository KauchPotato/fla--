import { auth } from "~/lib/auth";
import { pool } from "~/lib/db";

export async function GET(event) {
  const session = await auth.api.getSession({ headers: event.request.headers });
  if (!session) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const fileId = event.params.fileId;
  const userId = session.user.id;

  const fileResult = await pool.query(
    `SELECT user_id FROM user_files WHERE id = $1`,
    [fileId]
  );

  if (fileResult.rows.length === 0) {
    return Response.json({ error: "Not found" }, { status: 404 });
  }

  const isOwner = fileResult.rows[0].user_id === userId;

  if (isOwner) {
    return Response.json({ isOwner: true, isContributor: false, canCollab: true });
  }

  const contribResult = await pool.query(
    `SELECT 1 FROM contributors WHERE file_id = $1 AND user_id = $2`,
    [fileId, userId]
  );

  const isContributor = contribResult.rows.length > 0;

  return Response.json({ isOwner: false, isContributor, canCollab: isContributor });
}
