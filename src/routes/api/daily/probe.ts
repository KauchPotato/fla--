// src/routes/api/daily/probe.ts
import { todayPuzzleDate, secondsUntilRollover } from "~/lib/dailyClock";
import { ensureProgress, loadPuzzleByDate, recordAttempt, spendProbe } from "~/lib/dailyRepo";
import { getSessionUserId } from "~/lib/admin";
import { attachPlayerCookie, resolvePlayer } from "~/lib/playerCookie";
import { probeAlphabet, runProbe, validateProbeInput } from "~/engine/trace";
import { parseSubmittedMachine } from "~/engine/grader";

// A player pasting `1011 → 1100` is refused for the space, and a backticked space
// in the message is invisible — name the characters nobody can see.
function nameSymbol(symbol: string): string {
  if (symbol === " ") return "a space";
  if (symbol === "\t") return "a tab";
  if (symbol === "\n") return "a line break";
  return `\`${symbol}\``;
}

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

  const parsed = parseSubmittedMachine(puzzle.machine);
  if (!parsed.machine) {
    // Authoring wrote a machine the engine cannot run: the admin must see this
    // rather than the player getting a 500 mid-game.
    console.error(`Daily puzzle ${puzzle.date} has an unreadable machine`, parsed.errors);
    return Response.json({ error: ["This puzzle is misconfigured — tell the admin"] }, { status: 500 });
  }

  // Only symbols the machine can read. Handed one it has no rule for, a machine
  // does not fail loudly — it halts on the spot and the tape echoes the junk back,
  // so `1011 → 1100` "works" and fills the board with runs that mean nothing.
  const alphabet = probeAlphabet(parsed.machine);
  const outside = [...input].filter((symbol) => !alphabet.includes(symbol));
  if (outside.length) {
    return Response.json(
      {
        // Names what you typed, never the whole alphabet: a machine that crosses
        // symbols off with a marker keeps that marker in Σ, so listing Σ here would
        // hand over the very symbol the black box is hiding.
        error: [
          `A probe must be an input this machine can read — ${nameSymbol(outside[0])} is ` +
            "not part of its alphabet. The question says what it reads.",
        ],
      },
      { status: 400 },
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
