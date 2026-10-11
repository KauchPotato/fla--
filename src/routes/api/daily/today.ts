// src/routes/api/daily/today.ts
import { todayPuzzleDate, secondsUntilRollover } from "~/lib/dailyClock";
import {
  ensureProgress,
  loadPuzzleByDate,
  loadStreak,
  loadTodayAttempts,
  publicViewFor,
} from "~/lib/dailyRepo";
import { getSessionUserId } from "~/lib/admin";
import { attachPlayerCookie, resolvePlayer } from "~/lib/playerCookie";
import type { DailyToday } from "~/engine/dailyTypes";

// GET /api/daily/today — the puzzle, your budgets, your guess grid and the
// countdown. No sign-in required: the player cookie is the identity.
export async function GET(event) {
  const identity = resolvePlayer(event);
  const now = new Date();
  const date = todayPuzzleDate(now);

  const empty: DailyToday = {
    puzzle: null,
    solved: false,
    probesLeft: 0,
    answersLeft: 0,
    attempts: [],
    streak: { current: 0, best: 0 },
    secondsUntilRollover: secondsUntilRollover(now),
  };

  const puzzle = await loadPuzzleByDate(date);
  if (!puzzle) {
    // Nothing scheduled: the archive is still worth showing, so report the
    // countdown and let the page say "no puzzle today".
    return attachPlayerCookie(Response.json(empty), identity);
  }

  const userId = await getSessionUserId(event);
  const progress = await ensureProgress(identity.playerId, puzzle.id, userId);
  const [attempts, streak, view] = await Promise.all([
    loadTodayAttempts(identity.playerId, puzzle.id),
    loadStreak(identity.playerId, date),
    publicViewFor(puzzle, { isPast: false }),
  ]);

  const body: DailyToday = {
    puzzle: view,
    solved: progress.solved,
    probesLeft: puzzle.probeBudget - progress.probesUsed,
    answersLeft: puzzle.answerBudget - progress.answersUsed,
    attempts,
    streak,
    secondsUntilRollover: secondsUntilRollover(now),
  };

  return attachPlayerCookie(Response.json(body), identity);
}
