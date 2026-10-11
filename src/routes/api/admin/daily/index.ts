// src/routes/api/admin/daily/index.ts
import { auth } from "~/lib/auth";
import { pool } from "~/lib/db";
import { isAdminHandle, requireAdmin } from "~/lib/admin";
import { prepareDailyDraft, validateDailyDraft } from "~/lib/dailyRepo";
import { todayPuzzleDate } from "~/lib/dailyClock";

// GET /api/admin/daily — the whole calendar, plus the server's notion of today
// so the page can highlight unfilled days without agreeing on a timezone.
export async function GET(event) {
  const admin = await requireAdmin(event);
  if (isAdminHandle(admin)) return admin;

  const result = await pool.query(
    `SELECT p.id, p.puzzle_date::text AS date, p.kind, p.statement, p.probe_budget,
            p.answer_budget, p.reveal_policy, p.problem_id, pr.slug AS problem_slug,
            jsonb_array_length(p.answer_slots) AS slot_count,
            jsonb_array_length(p.cases) AS case_count,
            (SELECT count(*) FROM daily_progress s WHERE s.puzzle_id = p.id AND s.solved) AS solved_by,
            (SELECT count(DISTINCT s.player_id) FROM daily_progress s WHERE s.puzzle_id = p.id) AS played_by
       FROM daily_puzzles p
       LEFT JOIN problems pr ON pr.id = p.problem_id
      ORDER BY p.puzzle_date DESC
      LIMIT 400`,
  );
  return Response.json({ today: todayPuzzleDate(), rows: result.rows });
}

// POST /api/admin/daily — schedule (or re-schedule) a date.
// Replacing a live date's content leaves earlier guesses describing the old
// puzzle; acceptable for a class site, and worth knowing before you do it at
// ten past midnight.
export async function POST(event) {
  const admin = await requireAdmin(event);
  if (isAdminHandle(admin)) return admin;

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

  const session = await auth.api.getSession({ headers: event.request.headers });

  try {
    const result = await pool.query(
      `INSERT INTO daily_puzzles
         (puzzle_date, kind, problem_id, machine, answer_slots, cases, starter_source,
          hidden_refs, statement, probe_budget, answer_budget, reveal_policy, created_by)
       VALUES ($1, $2, $3, $4::jsonb, $5::jsonb, $6::jsonb, $7, $8::jsonb, $9, $10, $11, $12, $13)
       ON CONFLICT (puzzle_date) DO UPDATE SET
         kind           = EXCLUDED.kind,
         problem_id     = EXCLUDED.problem_id,
         machine        = EXCLUDED.machine,
         answer_slots   = EXCLUDED.answer_slots,
         cases          = EXCLUDED.cases,
         starter_source = EXCLUDED.starter_source,
         hidden_refs    = EXCLUDED.hidden_refs,
         statement      = EXCLUDED.statement,
         probe_budget   = EXCLUDED.probe_budget,
         answer_budget  = EXCLUDED.answer_budget,
         reveal_policy  = EXCLUDED.reveal_policy,
         updated_at     = now()
       RETURNING id, puzzle_date::text AS date`,
      [
        draft.date, draft.kind, prepared.values.problemId,
        JSON.stringify(prepared.values.machine),
        JSON.stringify(prepared.values.answerSlots),
        JSON.stringify(prepared.values.cases),
        prepared.values.starterSource,
        JSON.stringify(prepared.values.hiddenRefs),
        draft.statement, draft.probeBudget, draft.answerBudget, draft.revealPolicy,
        session?.user?.id ?? null,
      ],
    );

    return Response.json(
      { id: result.rows[0].id, date: result.rows[0].date, warnings: prepared.warnings },
      { status: 201 },
    );
  } catch (err: any) {
    console.error("Failed to schedule daily puzzle:", err);
    return Response.json({ error: ["Could not save the puzzle"] }, { status: 500 });
  }
}
