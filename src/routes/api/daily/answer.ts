// src/routes/api/daily/answer.ts
import { secondsUntilRollover, todayPuzzleDate } from "~/lib/dailyClock";
import {
  buildCasesFor,
  ensureProgress,
  loadPuzzleByDate,
  markSolved,
  recordAttempt,
  spendAnswer,
  validatePredictions,
} from "~/lib/dailyRepo";
import { getSessionUserId } from "~/lib/admin";
import { attachPlayerCookie, resolvePlayer } from "~/lib/playerCookie";
import { gradePrediction, type Prediction } from "~/engine/trace";
import { gradeAgainstProblem, parseSubmittedMachine } from "~/engine/grader";
import type { DailyPuzzle, DailyReveal } from "~/engine/dailyTypes";
import type { ProblemDefinition } from "~/engine/problemTypes";
import type { TuringMachine } from "~/engine/types";

/**
 * Wordle's contract: you see the answer when you run out, and only inside the
 * response to your own final guess — nothing is written to a public page for a
 * live date. `archive_only` defers it to the study library, `never` withholds
 * it entirely.
 */
function revealFor(puzzle: DailyPuzzle): DailyReveal {
  return {
    machine: puzzle.machine,
    slots: puzzle.slots,
    ...(puzzle.kind === "build" ? { starterSource: puzzle.starterSource } : {}),
  };
}

function definitionForDaily(puzzle: DailyPuzzle, graded: Awaited<ReturnType<typeof buildCasesFor>>): ProblemDefinition {
  return {
    slug: puzzle.date,
    title: "Daily puzzle",
    difficulty: "medium",
    statement: puzzle.statement,
    variant: graded!.variant,
    tapeCount: graded!.tapeCount,
    starterSource: puzzle.starterSource,
    cases: graded!.cases,
    constraints: {},
    isBuiltin: false,
    authorUserId: null,
  };
}

// POST /api/daily/answer — commit a guess. Costs an answer, is graded against
// the server's own copy of the truth, and may be the last one you get today.
export async function POST(event) {
  const identity = resolvePlayer(event);
  const date = todayPuzzleDate();
  const puzzle = await loadPuzzleByDate(date);
  if (!puzzle) return attachPlayerCookie(new Response("No puzzle today", { status: 404 }), identity);

  const userId = await getSessionUserId(event);
  const progress = await ensureProgress(identity.playerId, puzzle.id, userId);
  if (progress.solved) {
    return Response.json(
      { error: ["You already cleared today's puzzle"], solved: true, retryAfter: secondsUntilRollover() },
      { status: 409 },
    );
  }

  let body: any;
  try {
    body = await event.request.json();
  } catch {
    return Response.json({ error: ["Body must be JSON"] }, { status: 400 });
  }

  // Everything fallible is checked before the answer is spent, so a
  // misconfigured puzzle can never cost a player a guess.
  const target = puzzle.machine ? parseSubmittedMachine(puzzle.machine) : null;
  if (target && !target.machine) {
    console.error(`Daily puzzle ${puzzle.date} has an unreadable machine`, target.errors);
    return Response.json({ error: ["This puzzle is misconfigured — tell the admin"] }, { status: 500 });
  }

  let predictions: Prediction[] | null = null;
  let submitted: TuringMachine | null = null;
  let definition: ProblemDefinition | null = null;

  if (puzzle.kind === "blackbox") {
    const validated = validatePredictions(body?.predictions, puzzle.slots.length);
    if (validated.error) return Response.json({ error: [validated.error] }, { status: 400 });
    predictions = validated.predictions;
    if (!target?.machine) {
      return Response.json({ error: ["This puzzle is misconfigured — tell the admin"] }, { status: 500 });
    }
  } else {
    const parsed = parseSubmittedMachine(body?.machine);
    if (!parsed.machine) return Response.json({ error: parsed.errors }, { status: 400 });
    const graded = await buildCasesFor(puzzle);
    if (!graded || graded.cases.length === 0) {
      console.error(`Daily puzzle ${puzzle.date} has no cases to grade against`);
      return Response.json({ error: ["This puzzle is misconfigured — tell the admin"] }, { status: 500 });
    }
    submitted = parsed.machine;
    definition = definitionForDaily(puzzle, graded);
  }

  const answersLeft = await spendAnswer(identity.playerId, puzzle.id, puzzle.answerBudget);
  if (answersLeft === null) {
    return Response.json(
      { error: ["No answers left today — come back tomorrow"], retryAfter: secondsUntilRollover(), locked: true },
      { status: 429 },
    );
  }

  const verdict = puzzle.kind === "blackbox"
    ? gradePrediction(target!.machine!, puzzle.slots, predictions!)
    : gradeAgainstProblem(definition!, submitted!);

  const accepted = verdict.accepted;
  if (accepted) await markSolved(identity.playerId, puzzle.id);

  await recordAttempt({
    playerId: identity.playerId,
    puzzleId: puzzle.id,
    userId,
    kind: "answer",
    payload: puzzle.kind === "blackbox" ? { predictions } : { machine: submitted },
    // Tiles only: nothing written to this table can hand back the answer, even
    // to someone with read access.
    result: verdict,
    accepted,
  });

  const after = await ensureProgress(identity.playerId, puzzle.id, null);
  const locked = !accepted && answersLeft === 0;

  return Response.json({
    ...verdict,
    accepted,
    solved: accepted,
    locked,
    probesLeft: puzzle.probeBudget - after.probesUsed,
    answersLeft,
    reveal: locked && puzzle.revealPolicy === "lockout" && puzzle.machine ? revealFor(puzzle) : undefined,
    retryAfter: accepted ? 0 : secondsUntilRollover(),
  });
}
