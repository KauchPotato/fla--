import { auth } from "~/lib/auth";
import { pool } from "~/lib/db";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// POST /api/invites/:inviteId — invitee accepts or declines { action }
export async function POST(event) {
  const session = await auth.api.getSession({ headers: event.request.headers });
  if (!session) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const inviteId = event.params.inviteId;
  if (!UUID_RE.test(inviteId)) {
    return Response.json({ error: "Not found" }, { status: 404 });
  }

  const body = await event.request.json().catch(() => null);
  const action = body?.action;
  if (action !== "accept" && action !== "decline") {
    return Response.json({ error: "action must be 'accept' or 'decline'" }, { status: 400 });
  }

  const inviteResult = await pool.query(
    `SELECT id, file_id FROM file_invites
     WHERE id = $1 AND invitee_id = $2 AND status = 'pending'`,
    [inviteId, session.user.id]
  );
  const invite = inviteResult.rows[0];
  if (!invite) {
    return Response.json({ error: "Invite not found" }, { status: 404 });
  }

  if (action === "decline") {
    await pool.query(
      `UPDATE file_invites SET status = 'declined', responded_at = now() WHERE id = $1`,
      [invite.id]
    );
    return Response.json({ status: "declined" });
  }

  // Accept: mark the invite and grant contributor access atomically
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `UPDATE file_invites SET status = 'accepted', responded_at = now() WHERE id = $1`,
      [invite.id]
    );
    await client.query(
      `INSERT INTO contributors (file_id, user_id) VALUES ($1, $2)
       ON CONFLICT (file_id, user_id) DO NOTHING`,
      [invite.file_id, session.user.id]
    );
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("Failed to accept invite:", err);
    return Response.json({ error: "Failed to accept invite" }, { status: 500 });
  } finally {
    client.release();
  }

  return Response.json({ status: "accepted" });
}

// DELETE /api/invites/:inviteId — the file owner cancels a pending invite
export async function DELETE(event) {
  const session = await auth.api.getSession({ headers: event.request.headers });
  if (!session) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const inviteId = event.params.inviteId;
  if (!UUID_RE.test(inviteId)) {
    return Response.json({ error: "Not found" }, { status: 404 });
  }

  const result = await pool.query(
    `UPDATE file_invites i SET status = 'cancelled', responded_at = now()
     FROM user_files f
     WHERE i.id = $1 AND i.file_id = f.id AND f.user_id = $2 AND i.status = 'pending'
     RETURNING i.id`,
    [inviteId, session.user.id]
  );

  if (result.rows.length === 0) {
    return Response.json({ error: "Invite not found" }, { status: 404 });
  }

  return new Response(null, { status: 204 });
}
