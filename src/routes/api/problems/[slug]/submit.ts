// src/routes/api/problems/[slug]/submit.ts
import { auth } from "~/lib/auth";
import { pool } from "~/lib/db";
import { gradeAgainstProblem, parseSubmittedMachine } from "~/engine/grader";
import { isValidSlug, rowToDefinition } from "~/lib/problemRepo";

// POST /api/problems/:slug/submit — grade a machine against the problem's full
// case set. Private cases never leave this handler, so the verdict is the only
// thing the solver can observe.
export async function POST(event) {
  const { slug } = event.params;
  if (!isValidSlug(slug)) return new Response("Not found", { status: 404 });

  const problemResult = await pool.query(`SELECT * FROM problems WHERE slug = $1`, [slug]);
  const row = problemResult.rows[0];
  if (!row) return new Response("Not found", { status: 404 });

  let body: any;
  try {
    body = await event.request.json();
  } catch {
    return Response.json({ error: ["Body must be JSON"] }, { status: 400 });
  }

  const parsed = parseSubmittedMachine(body?.machine);
  if (!parsed.machine) {
    return Response.json({ error: parsed.errors }, { status: 400 });
  }

  const definition = rowToDefinition(row);
  const verdict = gradeAgainstProblem(definition, parsed.machine);

  // Anonymous work is graded for feedback but cannot be recorded against anyone.
  const session = await auth.api.getSession({ headers: event.request.headers });
  if (!session) {
    return Response.json({ ...verdict, recorded: false, attempts: null });
  }

  const recorded = await pool.query(
    `INSERT INTO problem_submissions
       (user_id, problem_id, accepted, passed, total, attempts, verdict, machine, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, 1, $6::jsonb, $7::jsonb, now(), now())
     ON CONFLICT (user_id, problem_id) DO UPDATE SET
       accepted   = EXCLUDED.accepted,
       passed     = EXCLUDED.passed,
       total      = EXCLUDED.total,
       attempts   = problem_submissions.attempts + 1,
       verdict    = EXCLUDED.verdict,
       machine    = CASE WHEN EXCLUDED.accepted THEN EXCLUDED.machine
                         ELSE problem_submissions.machine END,
       updated_at = now()
     RETURNING attempts, accepted`,
    [
      session.user.id, row.id, verdict.accepted, verdict.passed, verdict.total,
      JSON.stringify(verdict.cases), JSON.stringify(body.machine),
    ],
  );

  return Response.json({
    ...verdict,
    recorded: true,
    attempts: recorded.rows[0]?.attempts ?? null,
  });
}
