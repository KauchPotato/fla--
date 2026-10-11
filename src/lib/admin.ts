import { auth } from "./auth";
import { pool } from "./db";

// Admin identity is one column we own (`"user".role`), not the Better Auth admin
// plugin: this project applies schema by hand and a single SELECT is easier to
// reason about than plugin-driven role magic. Bootstrap with
//   UPDATE "user" SET role = 'admin' WHERE email = 'you@example.com';

export interface AdminUser {
  userId: string;
  email: string;
}

export async function getSessionUserId(event: any): Promise<string | null> {
  try {
    const session = await auth.api.getSession({ headers: event.request.headers });
    return session?.user?.id ?? null;
  } catch (err) {
    console.error("Failed to read session:", err);
    return null;
  }
}

export async function resolveAdmin(event: any): Promise<AdminUser | null> {
  const userId = await getSessionUserId(event);
  if (!userId) return null;

  const result = await pool.query(`SELECT role, email FROM "user" WHERE id = $1`, [userId]);
  const row = result.rows[0];
  if (!row || row.role !== "admin") return null;
  return { userId, email: row.email };
}

/** 401 when nobody is signed in, 403 when the signer-in is not an admin. */
export async function requireAdmin(event: any): Promise<AdminUser | Response> {
  const session = await getSessionUserId(event);
  if (!session) return new Response("Unauthorized", { status: 401 });

  const admin = await resolveAdmin(event);
  if (!admin) return Response.json({ error: ["Admin role required"] }, { status: 403 });
  return admin;
}

export function isAdminHandle(value: AdminUser | Response): value is Response {
  return value instanceof Response;
}
