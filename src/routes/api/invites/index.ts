import { auth } from "~/lib/auth";
import { pool } from "~/lib/db";

// GET /api/invites — the signed-in user's pending invitations (home page)
export async function GET(event) {
  const session = await auth.api.getSession({ headers: event.request.headers });
  if (!session) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const result = await pool.query(
    `SELECT i.id, i.created_at, f.id AS file_id, f.filename,
            u.name AS inviter_name, u.email AS inviter_email
     FROM file_invites i
     JOIN user_files f ON f.id = i.file_id
     LEFT JOIN "user" u ON u.id = i.inviter_id
     WHERE i.invitee_id = $1 AND i.status = 'pending'
     ORDER BY i.created_at DESC`,
    [session.user.id]
  );

  return Response.json(result.rows);
}
