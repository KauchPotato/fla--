// src/routes/api/problems/[slug].ts
import { auth } from "~/lib/auth";
import { pool } from "~/lib/db";
import { isValidSlug, projectForClient, rowToDefinition } from "~/lib/problemRepo";

async function loadRow(slug: string) {
  const result = await pool.query(`SELECT * FROM problems WHERE slug = $1`, [slug]);
  return result.rows[0] ?? null;
}

// GET /api/problems/:slug — one problem. Non-authors only ever receive public
// cases; the private half stays in the database and is applied by /submit.
export async function GET(event) {
  const { slug } = event.params;
  if (!isValidSlug(slug)) return new Response("Not found", { status: 404 });

  const row = await loadRow(slug);
  if (!row) return new Response("Not found", { status: 404 });

  const session = await auth.api.getSession({ headers: event.request.headers });
  const definition = rowToDefinition(row);
  const isAuthor = !!session?.user?.id && session.user.id === definition.authorUserId;

  return Response.json(projectForClient(definition, isAuthor));
}

// DELETE /api/problems/:slug — author-only, and never for a built-in.
export async function DELETE(event) {
  const session = await auth.api.getSession({ headers: event.request.headers });
  if (!session) return new Response("Unauthorized", { status: 401 });

  const { slug } = event.params;
  if (!isValidSlug(slug)) return new Response("Not found", { status: 404 });

  const row = await loadRow(slug);
  if (!row) return new Response("Not found", { status: 404 });
  if (row.is_builtin) {
    return Response.json({ error: "Built-in problems are managed in sql/problems.sql" }, { status: 403 });
  }
  if (row.author_user_id !== session.user.id) {
    return new Response("Forbidden", { status: 403 });
  }

  // problem_submissions rows go with it (ON DELETE CASCADE).
  await pool.query(`DELETE FROM problems WHERE id = $1`, [row.id]);
  return new Response(null, { status: 204 });
}
