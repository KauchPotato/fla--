// src/routes/api/admin/daily/[id].ts
import { pool } from "~/lib/db";
import { isAdminHandle, requireAdmin } from "~/lib/admin";
import { prepareDailyDraft, validateDailyDraft } from "~/lib/dailyRepo";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function exists(id: string): Promise<boolean> {
  const result = await pool.query(`SELECT 1 FROM daily_puzzles WHERE id = $1`, [id]);
  return result.rows.length > 0;
}

// PUT /api/admin/daily/:id — rewrite a scheduled puzzle, optionally moving it to
// another date. Guesses already logged against it describe the previous
// content: delete and re-schedule if you want the board wiped.
export async function PUT(event) {
  const admin = await requireAdmin(event);
  if (isAdminHandle(admin)) return admin;

  const { id } = event.params;
  if (!UUID_RE.test(String(id ?? ""))) return new Response("Not found", { status: 404 });
  if (!(await exists(id))) return new Response("Not found", { status: 404 });

  let body: unknown;
  try {
    body = await event.request.json();
  } catch {
    return Response.json({ error: ["Body must be JSON"] }, { status: 400 });
  }

  const { draft, errors } = validateDailyDraft(body);
  if (!draft) return Response.json({ error: errors }, { status: 400 });

  const prepared = await prepareDailyDraft(draft);
  if (prepared.errors.length) {
    return Response.json({ error: prepared.errors, warnings: prepared.warnings }, { status: 400 });
  }

  try {
    const result = await pool.query(
      `UPDATE daily_puzzles SET
         puzzle_date   = $2,
         kind          = $3,
         problem_id    = $4,
         machine       = $5::jsonb,
         answer_slots  = $6::jsonb,
         cases         = $7::jsonb,
         starter_source = $8,
         hidden_refs   = $9::jsonb,
         statement     = $10,
         probe_budget  = $11,
         answer_budget = $12,
         reveal_policy = $13,
         updated_at    = now()
       WHERE id = $1
       RETURNING id, puzzle_date::text AS date`,
      [
        id, draft.date, draft.kind, prepared.values.problemId,
        JSON.stringify(prepared.values.machine),
        JSON.stringify(prepared.values.answerSlots),
        JSON.stringify(prepared.values.cases),
        prepared.values.starterSource,
        JSON.stringify(prepared.values.hiddenRefs),
        draft.statement, draft.probeBudget, draft.answerBudget, draft.revealPolicy,
      ],
    );
    return Response.json({ id: result.rows[0].id, date: result.rows[0].date, warnings: prepared.warnings });
  } catch (err) {
    // 23505 = another puzzle already owns that date.
    if ((err as any)?.code === "23505") {
      return Response.json({ error: [`a puzzle is already scheduled for ${draft.date}`] }, { status: 409 });
    }
    console.error("Failed to update daily puzzle:", err);
    return Response.json({ error: ["Could not save the puzzle"] }, { status: 500 });
  }
}

// DELETE /api/admin/daily/:id — progress and guesses for it go with it
// (ON DELETE CASCADE), so a deleted day is erased from streaks.
export async function DELETE(event) {
  const admin = await requireAdmin(event);
  if (isAdminHandle(admin)) return admin;

  const { id } = event.params;
  if (!UUID_RE.test(String(id ?? ""))) return new Response("Not found", { status: 404 });

  const result = await pool.query(`DELETE FROM daily_puzzles WHERE id = $1 RETURNING id`, [id]);
  if (result.rows.length === 0) return new Response("Not found", { status: 404 });
  return new Response(null, { status: 204 });
}
