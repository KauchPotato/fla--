// src/routes/api/daily/archive/index.ts
import { pool } from "~/lib/db";
import { todayPuzzleDate } from "~/lib/dailyClock";
import { attachPlayerCookie, resolvePlayer } from "~/lib/playerCookie";

// GET /api/daily/archive — the calendar of finished puzzles, with this browser's
// results. Past dates are public study material; today's puzzle is not here.
export async function GET(event) {
  const identity = resolvePlayer(event);
  const today = todayPuzzleDate();
  const since = new URL(event.request.url).searchParams.get("since");

  const result = await pool.query(
    `SELECT p.puzzle_date::text AS date, p.kind, p.answer_budget,
            p.probe_budget, p.reveal_policy, p.statement,
            COALESCE(s.solved, false) AS solved,
            COALESCE(s.answers_used, 0) AS answers_used,
            COALESCE(s.probes_used, 0) AS probes_used
       FROM daily_puzzles p
       LEFT JOIN daily_progress s ON s.puzzle_id = p.id AND s.player_id = $1
      WHERE p.puzzle_date < $2::date
        AND ($3::text IS NULL OR p.puzzle_date >= $3::date)
      ORDER BY p.puzzle_date DESC
      LIMIT 120`,
    [identity.playerId, today, since],
  );

  return attachPlayerCookie(
    Response.json(
      result.rows.map((row) => ({
        date: row.date,
        kind: row.kind,
        statement: row.statement,
        probeBudget: row.probe_budget,
        answerBudget: row.answer_budget,
        solved: row.solved,
        answersUsed: row.answers_used,
        probesUsed: row.probes_used,
      })),
    ),
    identity,
  );
}
