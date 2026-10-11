import { auth } from "~/lib/auth";
import { pool } from "~/lib/db";

async function isOwner(fileId: string, userId: string): Promise<boolean> {
  const result = await pool.query(
    `SELECT 1 FROM user_files WHERE id = $1 AND user_id = $2`,
    [fileId, userId]
  );
  return result.rows.length > 0;
}

// POST /api/files/:fileId/invites — owner sends a pending invitation
export async function POST(event) {
  const session = await auth.api.getSession({ headers: event.request.headers });
  if (!session) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const fileId = event.params.fileId;
  const userId = session.user.id;

  const owner = await isOwner(fileId, userId);
  if (!owner) {
    return Response.json({ error: "Only the file owner can invite collaborators" }, { status: 403 });
  }

  const body = await event.request.json().catch(() => null);
  const inviteeId = body?.userId;

  if (typeof inviteeId !== "string" || inviteeId.trim().length === 0) {
    return Response.json({ error: "userId is required" }, { status: 400 });
  }

  if (inviteeId.trim() === userId) {
    return Response.json({ error: "Cannot invite yourself" }, { status: 400 });
  }

  const contribCheck = await pool.query(
    `SELECT 1 FROM contributors WHERE file_id = $1 AND user_id = $2`,
    [fileId, inviteeId.trim()]
  );
  if (contribCheck.rows.length > 0) {
    return Response.json({ error: "Already a contributor" }, { status: 409 });
  }

  try {
    const result = await pool.query(
      `INSERT INTO file_invites (file_id, inviter_id, invitee_id)
       VALUES ($1, $2, $3)
       RETURNING id, invitee_id, created_at`,
      [fileId, userId, inviteeId.trim()]
    );
    return Response.json(result.rows[0], { status: 201 });
  } catch (err: any) {
    if (err?.code === "23505") {
      return Response.json({ error: "Invite already pending" }, { status: 409 });
    }
    console.error("Failed to create invite:", err);
    return Response.json({ error: "Failed to create invite" }, { status: 500 });
  }
}

// GET /api/files/:fileId/invites — owner lists pending invites for the file
export async function GET(event) {
  const session = await auth.api.getSession({ headers: event.request.headers });
  if (!session) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const fileId = event.params.fileId;
  const userId = session.user.id;

  const owner = await isOwner(fileId, userId);
  if (!owner) {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }

  const result = await pool.query(
    `SELECT i.id, i.invitee_id, i.created_at, u.name, u.email
     FROM file_invites i
     LEFT JOIN "user" u ON u.id = i.invitee_id
     WHERE i.file_id = $1 AND i.status = 'pending'
     ORDER BY i.created_at DESC`,
    [fileId]
  );

  return Response.json(result.rows);
}
