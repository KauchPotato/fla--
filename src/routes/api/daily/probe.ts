// src/routes/api/daily/probe.ts
import { todayPuzzleDate, secondsUntilRollover } from "~/lib/dailyClock";
import { ensureProgress, loadPuzzleByDate, recordAttempt, spendProbe } from "~/lib/dailyRepo";
import { getSessionUserId } from "~/lib/admin";
import { attachPlayerCookie, resolvePlayer } from "~/lib/playerCookie";
import { runProbe, validateProbeInput } from "~/engine/trace";
import { parseSubmittedMachine } from "~/engine/grader";

// POST /api/daily/probe — run today's hidden machine on one input the player
// chose. Costs a probe and never an answer, so experimenting is free of risk.
export async function POST(event) {
  const identity = resolvePlayer(event);
  const date = todayPuzzleDate();
  const puzzle = await loadPuzzleByDate(date);
  if (!puzzle) return attachPlayerCookie(new Response("No puzzle today", { status: 404 }), identity);

  if (puzzle.kind !== "blackbox") {
    return attachPlayerCookie(
      Response.json({ error: ["Today's puzzle has no hidden machine to probe"] }, { status: 405 }),
      identity,
    );
  }

  let body: any;
  try {
    body = await event.request.json();
  } catch {
    return Response.json({ error: ["Body must be JSON"] }, { status: 400 });
  }

  const invalid = validateProbeInput(body?.input);
  if (invalid) return Response.json({ error: [invalid] }, { status: 400 });

  const input = String(body.input).trim();

  // A probe prints the whole run, so probing an input the player has been asked
  // to predict is not an experiment — it is the answer, bought with a probe.
  // Since probes always outnumber predictions, refusing these is what keeps the
  // black box a puzzle: probe near them and work out what they imply.
  const reserved = puzzle.slots.find((slot) => slot.input === input);
  if (reserved) {
    return attachPlayerCookie(
      Response.json(
        {
          error: [
            `\`${input || "(empty)"}\` is one of today's predictions — probing it would give ` +
              "you the answer rather than evidence. Probe a nearby input instead.",
          ],
        },
        { status: 400 },
      ),
      identity,
    );
  }

  // The budget row only exists once someone has played. Without this, a fresh
  // browser — or one that walked straight to /probe after midnight — would
  // update zero rows and be told it has no probes left.
  const userId = await getSessionUserId(event);
  await ensureProgress(identity.playerId, puzzle.id, userId);

  const left = await spendProbe(identity.playerId, puzzle.id, puzzle.probeBudget);
  if (left === null) {
    return Response.json(
      { error: ["No probes left today"], retryAfter: secondsUntilRollover() },
      { status: 429 },
    );
  }

  const parsed = parseSubmittedMachine(puzzle.machine);
  if (!parsed.machine) {
    // Authoring wrote a machine the engine cannot run: the admin must see this
    // rather than the player getting a 500 mid-game.
    console.error(`Daily puzzle ${puzzle.date} has an unreadable machine`, parsed.errors);
    return Response.json({ error: ["This puzzle is misconfigured — tell the admin"] }, { status: 500 });
  }

  const probe = runProbe(parsed.machine, input);

  await recordAttempt({
    playerId: identity.playerId,
    puzzleId: puzzle.id,
    userId,
    kind: "probe",
    payload: { input },
    result: probe,
    accepted: false,
  });

  const progress = await ensureProgress(identity.playerId, puzzle.id, null);
  return Response.json({
    ...probe,
    probesLeft: left,
    answersLeft: puzzle.answerBudget - progress.answersUsed,
  });
}
