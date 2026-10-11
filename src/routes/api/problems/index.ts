// src/routes/api/problems/index.ts
import { auth } from "~/lib/auth";
import { pool } from "~/lib/db";
import { projectForClient, rowToDefinition, validateProblemInput } from "~/lib/problemRepo";

// GET /api/problems — the catalog, with the caller's solved status.
// Anonymous callers get the list with solved=false; private cases are never here.
export async function GET(event) {
  const session = await auth.api.getSession({ headers: event.request.headers });
  const userId = session?.user?.id ?? null;
  const onlyMine = new URL(event.request.url).searchParams.get("mine") === "1";

  if (onlyMine && !userId) return new Response("Unauthorized", { status: 401 });

  const result = await pool.query(
    `SELECT p.slug, p.title, p.difficulty, p.is_builtin,
            p.author_user_id = $1 AS is_mine,
            COALESCE(s.accepted, false) AS solved,
            COALESCE(s.attempts, 0) AS attempts
       FROM problems p
       LEFT JOIN problem_submissions s ON s.problem_id = p.id AND s.user_id = $1
      WHERE $2::text IS NULL OR p.author_user_id = $2 OR p.is_builtin
      ORDER BY p.is_builtin DESC, p.slug`,
    [userId, onlyMine ? userId : null],
  );

  return Response.json(result.rows);
}

// POST /api/problems — publish a problem. Sign-in is required: an anonymous
// visitor may solve problems but may not add them to the shared catalog.
export async function POST(event) {
  const session = await auth.api.getSession({ headers: event.request.headers });
  if (!session) {
    return Response.json({ error: "Sign in to publish a problem" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await event.request.json();
  } catch {
    return Response.json({ error: ["Body must be JSON"] }, { status: 400 });
  }

  const { definition, errors } = validateProblemInput(body);
  if (!definition) return Response.json({ error: errors }, { status: 400 });

  try {
    const inserted = await pool.query(
      `INSERT INTO problems
         (slug, title, difficulty, statement, variant, tape_count,
          starter_source, cases, constraints, is_builtin, author_user_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, false, $10)
       RETURNING *`,
      [
        definition.slug, definition.title, definition.difficulty, definition.statement,
        definition.variant, definition.tapeCount, definition.starterSource,
        JSON.stringify(definition.cases), JSON.stringify(definition.constraints), session.user.id,
      ],
    );
    const row = inserted.rows[0];
    return Response.json(projectForClient(rowToDefinition(row), true), { status: 201 });
  } catch (err: any) {
    // 23505 = unique_violation on problems.slug
    if (err?.code === "23505") {
      return Response.json({ error: [`A problem named "${definition.slug}" already exists`] }, { status: 409 });
    }
    console.error("Failed to create problem:", err);
    return Response.json({ error: ["Could not save the problem"] }, { status: 500 });
  }
}
