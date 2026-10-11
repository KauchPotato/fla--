// src/routes/api/daily/archive/[date].ts
import { todayPuzzleDate } from "~/lib/dailyClock";
import { loadPuzzleByDate, publicViewFor } from "~/lib/dailyRepo";
import { attachPlayerCookie, resolvePlayer } from "~/lib/playerCookie";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// GET /api/daily/archive/:date — one finished puzzle, answer included. A date
// that has not rolled over yet is not in the archive: that is today's puzzle,
// and handing back its machine would end the game.
export async function GET(event) {
  const identity = resolvePlayer(event);
  const date = String(event.params?.date ?? "");
  if (!DATE_RE.test(date)) return new Response("Not found", { status: 404 });

  const today = todayPuzzleDate();
  if (date >= today) {
    return Response.json({ error: ["This puzzle is still live"] }, { status: 404 });
  }

  const puzzle = await loadPuzzleByDate(date);
  if (!puzzle) return new Response("Not found", { status: 404 });

  const view = await publicViewFor(puzzle, { isPast: true });
  const withheld = puzzle.revealPolicy === "never";

  return Response.json({
    puzzle: view,
    // `never` means never, including in the archive: the puzzle is browsable,
    // the machine is not.
    machine: withheld ? null : puzzle.machine,
    slots: withheld ? puzzle.slots.map(({ expectedTape: _t, ...slot }) => slot) : puzzle.slots,
    hiddenRefs: withheld ? [] : puzzle.hiddenRefs,
    date,
  });
}
