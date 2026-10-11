// src/routes/api/daily/history.ts
import { todayPuzzleDate } from "~/lib/dailyClock";
import { loadHistory, loadStreak } from "~/lib/dailyRepo";
import { attachPlayerCookie, resolvePlayer } from "~/lib/playerCookie";

// GET /api/daily/history — solved/unsolved per scheduled date, for the heatmap
// and the streak counter. Keyed to the player cookie, so no account needed.
export async function GET(event) {
  const identity = resolvePlayer(event);
  const today = todayPuzzleDate();
  const [streak, history] = await Promise.all([
    loadStreak(identity.playerId, today),
    loadHistory(identity.playerId, today),
  ]);

  return attachPlayerCookie(Response.json({ today, streak, history }), identity);
}
