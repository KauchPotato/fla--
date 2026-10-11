import { auth } from "~/lib/auth";
import { pool } from "~/lib/db";

async function isOwner(fileId: string, userId: string): Promise<boolean> {
  const result = await pool.query(
    `SELECT 1 FROM user_files WHERE id = $1 AND user_id = $2`,
    [fileId, userId]
  );
  return result.rows.length > 0;
}

export async function GET(event) {
  const session = await auth.api.getSession({ headers: event.request.headers });
  if (!session) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const fileId = event.params.fileId;
  const userId = session.user.id;

  const owner = await isOwner(fileId, userId);

  const contribCheck = await pool.query(
    `SELECT 1 FROM contributors WHERE file_id = $1 AND user_id = $2`,
    [fileId, userId]
  );
  const isContributor = contribCheck.rows.length > 0;

  if (!owner && !isContributor) {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }

  const result = await pool.query(
    `SELECT user_id, added_at FROM contributors WHERE file_id = $1 ORDER BY added_at`,
    [fileId]
  );

  return Response.json(result.rows);
}

export async function POST(event) {
  const session = await auth.api.getSession({ headers: event.request.headers });
  if (!session) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const fileId = event.params.fileId;
  const userId = session.user.id;

  const owner = await isOwner(fileId, userId);
  if (!owner) {
    return Response.json({ error: "Only the file owner can add contributors" }, { status: 403 });
  }

  const body = await event.request.json().catch(() => null);
  const newContributorId = body?.userId;

  if (typeof newContributorId !== "string" || newContributorId.trim().length === 0) {
    return Response.json({ error: "userId is required" }, { status: 400 });
  }

  if (newContributorId === userId) {
    return Response.json({ error: "Cannot add owner as contributor" }, { status: 400 });
  }

  const result = await pool.query(
    `INSERT INTO contributors (file_id, user_id) VALUES ($1, $2)
     ON CONFLICT (file_id, user_id) DO NOTHING
     RETURNING *`,
    [fileId, newContributorId.trim()]
  );

  if (result.rows.length === 0) {
    return Response.json({ message: "Already a contributor" });
  }

  return Response.json(result.rows[0], { status: 201 });
}

export async function DELETE(event) {
  const session = await auth.api.getSession({ headers: event.request.headers });
  if (!session) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const fileId = event.params.fileId;
  const userId = session.user.id;

  const body = await event.request.json().catch(() => null);
  const contributorId = body?.userId;

  if (typeof contributorId !== "string" || contributorId.trim().length === 0) {
    return Response.json({ error: "userId is required" }, { status: 400 });
  }

  // The owner may remove anyone; a contributor may remove only themselves
  // (leaving/rejecting a shared file).
  const owner = await isOwner(fileId, userId);
  const selfRemove = contributorId.trim() === userId;
  if (!owner && !selfRemove) {
    return Response.json({ error: "Only the file owner can remove other contributors" }, { status: 403 });
  }

  const result = await pool.query(
    `DELETE FROM contributors WHERE file_id = $1 AND user_id = $2 RETURNING *`,
    [fileId, contributorId.trim()]
  );

  if (result.rows.length === 0) {
    return Response.json({ error: "Contributor not found" }, { status: 404 });
  }

  return new Response(null, { status: 204 });
}
