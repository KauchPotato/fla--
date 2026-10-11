// Server-side data access for the daily puzzle: row mapping, the projection
// that decides what a player may see, budget arithmetic, and streaks.
// Only imported by /api/daily routes.
import { pool } from "./db";
import type {
  DailyAttemptRow,
  DailyHistoryEntry,
  DailyKind,
  DailyPuzzle,
  DailyPublicPuzzle,
  RevealPolicy,
} from "~/engine/dailyTypes";
import type { AnswerSlot, Prediction, ResultClass } from "~/engine/trace";
import type { ProblemCase } from "~/engine/problemTypes";
import type { Variant } from "~/engine/types";
import type { TestCase } from "~/components/TestModal";
import { isValidSlug, projectForClient, rowToDefinition } from "./problemRepo";
import {
  generateBuildPuzzle,
  generateSlots,
  machineFromSource,
  toMachineData,
} from "./dailyAuthoring";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const KINDS: DailyKind[] = ["blackbox", "build"];
const REVEAL_POLICIES: RevealPolicy[] = ["lockout", "archive_only", "never"];

export const MAX_STATEMENT = 20_000;
export const MAX_INPUTS = 8;
export const MAX_HIDDEN_REFS = 12;
/** Generously above any tape a puzzle would ask for, and bounded all the same. */
export const MAX_PREDICTION_TAPE = 128;

const RESULTS: ResultClass[] = ["acc", "rej", "halt", "cut"];

// `puzzle_date::text` because `date` has no time zone: the pg driver hands back
// a JS Date at *local* midnight, so `toISOString()` would shift it a day back
// for every server west of the puzzle date's meridian. Text is what the column
// says it is.
const PUZZLE_SELECT = `
  SELECT p.*, p.puzzle_date::text AS puzzle_date_text, pr.slug AS problem_slug
    FROM daily_puzzles p
    LEFT JOIN problems pr ON pr.id = p.problem_id`;

export async function loadPuzzleByDate(date: string): Promise<DailyPuzzle | null> {
  if (!DATE_RE.test(date)) return null;
  const result = await pool.query(`${PUZZLE_SELECT} WHERE p.puzzle_date = $1`, [date]);
  return result.rows[0] ? rowToPuzzle(result.rows[0]) : null;
}

export async function loadPuzzleById(id: string): Promise<DailyPuzzle | null> {
  const result = await pool.query(`${PUZZLE_SELECT} WHERE p.id = $1`, [id]);
  return result.rows[0] ? rowToPuzzle(result.rows[0]) : null;
}

/**
 * Public view, including the case set for a catalog-sourced build puzzle —
 * those cases live on `problems`, so the projection has to go through the same
 * `projectForClient` the problem pages use rather than inventing a second rule
 * for what a solver may see.
 */
export async function publicViewFor(
  puzzle: DailyPuzzle,
  options: { isPast: boolean },
): Promise<DailyPublicPuzzle> {
  const view = publicView(puzzle, options);
  if (puzzle.kind !== "build" || !puzzle.problemSlug) return view;

  const result = await pool.query(`SELECT * FROM problems WHERE slug = $1`, [puzzle.problemSlug]);
  const row = result.rows[0];
  if (!row) return view;

  const definition = rowToDefinition(row);
  const projected = projectForClient(definition, false);
  return {
    ...view,
    statement: puzzle.statement || definition.statement,
    starterSource: puzzle.starterSource || definition.starterSource,
    cases: projected.cases,
    privateCaseCount: projected.privateCaseCount,
    variant: definition.variant,
    tapeCount: definition.tapeCount,
  };
}

export function rowToPuzzle(row: Record<string, any>): DailyPuzzle {
  return {
    id: row.id,
    // `puzzle_date::text` is the truth; a raw `date` column arrives as a Date at
    // local midnight, and reading it back through UTC can shift the day.
    date: row.puzzle_date_text
      ?? (typeof row.puzzle_date === "string"
        ? row.puzzle_date.slice(0, 10)
        : `${row.puzzle_date.getFullYear()}-${String(row.puzzle_date.getMonth() + 1).padStart(2, "0")}-${String(row.puzzle_date.getDate()).padStart(2, "0")}`),
    kind: row.kind as DailyKind,
    statement: row.statement ?? "",
    probeBudget: row.probe_budget as number,
    answerBudget: row.answer_budget as number,
    revealPolicy: row.reveal_policy as RevealPolicy,
    machine: row.machine ?? null,
    slots: (row.answer_slots ?? []) as AnswerSlot[],
    cases: (row.cases ?? []) as ProblemCase[],
    starterSource: row.starter_source ?? "",
    hiddenRefs: (row.hidden_refs ?? []) as string[],
    problemSlug: row.problem_slug ?? null,
    createdById: row.created_by ?? null,
  };
}

/**
 * Strips everything that would answer the puzzle. `isPast` opens the archive: a
 * date that has already rolled over is public study material, a live date is
 * not — that single boolean is the difference between "reveal at midnight" and
 * leaking today's answer.
 *
 * Only covers puzzles whose cases live on the row. A catalog-sourced build
 * puzzle gets its case set from the problem itself, which the route merges in
 * through problemRepo.projectForClient.
 */
export function publicView(puzzle: DailyPuzzle, options: { isPast: boolean }): DailyPublicPuzzle {
  const stored = puzzle.machine as { variant?: Variant; tapeCount?: number } | null;
  const view: DailyPublicPuzzle = {
    date: puzzle.date,
    slug: puzzle.problemSlug ?? `daily-${puzzle.date}`,
    kind: puzzle.kind,
    statement: puzzle.statement,
    probeBudget: puzzle.probeBudget,
    answerBudget: puzzle.answerBudget,
    inputs: puzzle.slots.map((slot) => slot.input),
    problemSlug: puzzle.problemSlug,
    // Σ deliberately is NOT published: the DSL declares a machine's marker symbols
    // in setAlpha, so listing them here would hand over `x`, `X`/`Y` or `#` — the
    // very thing a crossing-off black box is hiding. /api/daily/probe checks
    // against it server-side and names only the symbol you typed.
    ...(stored?.variant ? { variant: stored.variant, tapeCount: stored.tapeCount ?? 1 } : {}),
  };

  if (puzzle.kind !== "build") return view;

  const visible = options.isPast
    ? puzzle.cases
    : puzzle.cases.filter((c) => c.visibility === "public");

  return {
    ...view,
    starterSource: puzzle.starterSource,
    cases: visible.map(({ visibility: _visibility, ...testCase }: ProblemCase): TestCase => testCase),
    privateCaseCount: puzzle.cases.filter((c) => c.visibility === "private").length,
  };
}

export function attemptRowToClient(row: Record<string, any>): DailyAttemptRow {
  const result = row.result ?? {};
  const base: DailyAttemptRow = {
    id: row.id,
    kind: row.kind,
    createdAt: typeof row.created_at === "string" ? row.created_at : row.created_at.toISOString(),
    payload: row.payload,
    accepted: !!row.accepted,
  };
  if (row.kind === "probe") {
    return { ...base, tape: result.tape, result: result.result, steps: result.steps, cutoff: result.cutoff };
  }
  return {
    ...base,
    slots: (result.slots ?? []).map((s: any) => ({
      input: s.input, cellTiles: s.cellTiles, resultTile: s.resultTile, matched: s.matched, steps: s.steps,
    })),
  };
}

/** Creates the (player, puzzle) row if this browser has not played yet. */
export async function ensureProgress(
  playerId: string,
  puzzleId: string,
  userId: string | null,
): Promise<{ probesUsed: number; answersUsed: number; solved: boolean }> {
  const result = await pool.query(
    `INSERT INTO daily_progress (player_id, puzzle_id, user_id)
     VALUES ($1, $2, $3)
     ON CONFLICT (player_id, puzzle_id) DO UPDATE
       SET user_id = COALESCE(daily_progress.user_id, EXCLUDED.user_id)
     RETURNING probes_used, answers_used, solved`,
    [playerId, puzzleId, userId],
  );
  const row = result.rows[0];
  return { probesUsed: row.probes_used, answersUsed: row.answers_used, solved: row.solved };
}

// Two separate statements rather than a column name parameter: the budget gate
// is the one place a string-concatenated identifier would be indefensible.
export async function spendProbe(
  playerId: string,
  puzzleId: string,
  budget: number,
): Promise<number | null> {
  const result = await pool.query(
    `UPDATE daily_progress SET probes_used = probes_used + 1
      WHERE player_id = $1 AND puzzle_id = $2 AND probes_used < $3
      RETURNING probes_used`,
    [playerId, puzzleId, budget],
  );
  const used = result.rows[0]?.probes_used;
  return used === undefined ? null : budget - used;
}

export async function spendAnswer(
  playerId: string,
  puzzleId: string,
  budget: number,
): Promise<number | null> {
  const result = await pool.query(
    `UPDATE daily_progress SET answers_used = answers_used + 1
      WHERE player_id = $1 AND puzzle_id = $2 AND answers_used < $3
      RETURNING answers_used`,
    [playerId, puzzleId, budget],
  );
  const used = result.rows[0]?.answers_used;
  return used === undefined ? null : budget - used;
}

export async function markSolved(playerId: string, puzzleId: string): Promise<void> {
  await pool.query(
    `UPDATE daily_progress SET solved = true, solved_at = now()
      WHERE player_id = $1 AND puzzle_id = $2 AND solved = false`,
    [playerId, puzzleId],
  );
}

export async function recordAttempt(input: {
  playerId: string;
  puzzleId: string;
  userId: string | null;
  kind: "probe" | "answer";
  payload: unknown;
  result: unknown;
  accepted: boolean;
}): Promise<void> {
  await pool.query(
    `INSERT INTO daily_attempts (player_id, puzzle_id, user_id, kind, payload, result, accepted)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7)`,
    [
      input.playerId, input.puzzleId, input.userId, input.kind,
      JSON.stringify(input.payload), JSON.stringify(input.result), input.accepted,
    ],
  );
}

export async function loadTodayAttempts(playerId: string, puzzleId: string): Promise<DailyAttemptRow[]> {
  const result = await pool.query(
    `SELECT id, kind, payload, result, accepted, created_at
       FROM daily_attempts
      WHERE player_id = $1 AND puzzle_id = $2
      ORDER BY created_at, id`,
    [playerId, puzzleId],
  );
  return result.rows.map(attemptRowToClient);
}

/**
 * Streaks walk the *scheduled* calendar, not the wall clock: a date the admin
 * never filled is not the player's fault and must not break a run. Today counts
 * as "still in progress" — unsolved today is not yet a broken yesterday.
 */
export async function loadStreak(
  playerId: string,
  todayIso: string,
): Promise<{ current: number; best: number }> {
  const result = await pool.query(
    `SELECT p.puzzle_date::text AS date, COALESCE(s.solved, false) AS solved
       FROM daily_puzzles p
       LEFT JOIN daily_progress s ON s.puzzle_id = p.id AND s.player_id = $1
      WHERE p.puzzle_date <= $2::date
      ORDER BY p.puzzle_date DESC
      LIMIT 400`,
    [playerId, todayIso],
  );
  const rows = result.rows as { date: string; solved: boolean }[];

  let current = 0;
  for (const [index, row] of rows.entries()) {
    if (row.solved) {
      current++;
      continue;
    }
    if (index === 0 && row.date === todayIso) continue; // today is still open
    break;
  }

  let best = 0;
  let run = 0;
  for (const row of rows) {
    run = row.solved ? run + 1 : 0;
    if (run > best) best = run;
  }

  return { current, best };
}

export async function loadHistory(playerId: string, todayIso: string): Promise<DailyHistoryEntry[]> {
  const result = await pool.query(
    `SELECT p.puzzle_date::text AS date, p.kind,
            COALESCE(s.solved, false) AS solved,
            COALESCE(s.answers_used, 0) AS answers_used
       FROM daily_puzzles p
       LEFT JOIN daily_progress s ON s.puzzle_id = p.id AND s.player_id = $1
      WHERE p.puzzle_date <= $2::date
      ORDER BY p.puzzle_date DESC
      LIMIT 200`,
    [playerId, todayIso],
  );
  return result.rows.map((row) => ({
    date: row.date,
    kind: row.kind,
    solved: row.solved,
    answersUsed: row.answers_used,
  }));
}

/** A committed guess for one slot, as typed by the player. */
export function validatePredictions(
  raw: unknown,
  slotCount: number,
): { predictions: Prediction[]; error?: undefined } | { predictions?: undefined; error: string } {
  if (!Array.isArray(raw)) return { error: "predictions must be an array" };
  if (raw.length !== slotCount) {
    return { error: `this puzzle asks for ${slotCount} predictions, got ${raw.length}` };
  }
  const results = RESULTS;
  const predictions: Prediction[] = [];
  for (const [index, entry] of raw.entries()) {
    if (!entry || typeof entry !== "object") return { error: `prediction ${index + 1} must be an object` };
    const { tape, result } = entry as Record<string, unknown>;
    if (typeof tape !== "string" || tape.length > MAX_PREDICTION_TAPE) {
      return { error: `prediction ${index + 1}: tape must be at most ${MAX_PREDICTION_TAPE} characters` };
    }
    if (typeof result !== "string" || !results.includes(result as ResultClass)) {
      return { error: `prediction ${index + 1}: result must be one of ${results.join(", ")}` };
    }
    predictions.push({ tape, result: result as ResultClass });
  }
  return { predictions };
}

/**
 * The full case set a build puzzle is graded against — private included. Either
 * generated onto the row, or read from the catalog problem it points at, so a
 * scheduled problem and a hand-made one grade identically.
 */
export async function buildCasesFor(puzzle: DailyPuzzle): Promise<{
  cases: ProblemCase[];
  variant: Variant;
  tapeCount: number;
  problemSlug: string | null;
} | null> {
  if (puzzle.cases.length > 0) {
    const machine = puzzle.machine as { variant?: Variant; tapeCount?: number } | null;
    return {
      cases: puzzle.cases,
      variant: machine?.variant ?? "single-tape",
      tapeCount: machine?.tapeCount ?? 1,
      problemSlug: null,
    };
  }

  if (!puzzle.problemSlug) return null;
  const result = await pool.query(`SELECT * FROM problems WHERE slug = $1`, [puzzle.problemSlug]);
  const row = result.rows[0];
  if (!row) return null;
  const definition = rowToDefinition(row);
  return {
    cases: definition.cases,
    variant: definition.variant,
    tapeCount: definition.tapeCount,
    problemSlug: definition.slug,
  };
}

export interface PreparedDaily {
  values: {
    machine: unknown | null;
    answerSlots: AnswerSlot[];
    cases: ProblemCase[];
    starterSource: string;
    hiddenRefs: string[];
    problemId: string | null;
  };
  errors: string[];
  warnings: string[];
}

/**
 * Turns an admin draft into storable puzzle columns: compile the DSL, run the
 * machine to obtain the answers, generate the starter with its blanks. Nothing
 * here trusts hand-written expectations — they are computed from the machine
 * that will be graded against.
 */
export async function prepareDailyDraft(draft: DailyDraft): Promise<PreparedDaily> {
  const empty: PreparedDaily = {
    values: { machine: null, answerSlots: [], cases: [], starterSource: "", hiddenRefs: [], problemId: null },
    errors: [],
    warnings: [],
  };

  if (draft.kind === "build" && !draft.machineSource.trim()) {
    const result = await pool.query(`SELECT id FROM problems WHERE slug = $1`, [draft.problemSlug]);
    const problemId = result.rows[0]?.id ?? null;
    if (!problemId) {
      return { ...empty, errors: [`no problem named "${draft.problemSlug}" in the catalog`] };
    }
    return { ...empty, values: { ...empty.values, problemId } };
  }

  const compiled = machineFromSource(draft.machineSource);
  if (!compiled.machine) {
    return { ...empty, errors: compiled.errors.map((e) => `machine: ${e}`) };
  }
  const machine = compiled.machine;

  if (draft.kind === "blackbox") {
    const generated = generateSlots(machine, draft.inputs);
    if (generated.errors.length) {
      return { ...empty, errors: generated.errors, warnings: compiled.warnings };
    }
    return {
      ...empty,
      values: {
        ...empty.values,
        machine: toMachineData(machine),
        answerSlots: generated.slots,
      },
      warnings: compiled.warnings,
    };
  }

  const generated = generateBuildPuzzle(machine, {
    publicInputs: draft.inputs,
    privateInputs: draft.privateInputs,
    hiddenRefs: draft.hiddenRefs,
  });
  const warnings = [...compiled.warnings, ...generated.warnings];
  if (generated.errors.length) return { ...empty, errors: generated.errors, warnings };

  return {
    ...empty,
    values: {
      machine: toMachineData(machine),
      answerSlots: [],
      cases: generated.cases,
      starterSource: generated.starterSource,
      hiddenRefs: draft.hiddenRefs,
      problemId: null,
    },
    warnings,
  };
}

// ─── Admin input ─────────────────────────────────────────────────────────────

export interface DailyDraft {
  date: string;
  kind: DailyKind;
  statement: string;
  probeBudget: number;
  answerBudget: number;
  revealPolicy: RevealPolicy;
  problemSlug: string | null;
  machineSource: string;
  inputs: string[];
  privateInputs: string[];
  hiddenRefs: string[];
}

function str(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((entry) => typeof entry === "string") : [];
}

/** Shape validation for a scheduled puzzle. Compiling the machine is the route's job. */
export function validateDailyDraft(raw: unknown): { draft: DailyDraft | null; errors: string[] } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { draft: null, errors: ["body must be a JSON object"] };
  }
  const body = raw as Record<string, any>;
  const errors: string[] = [];

  const date = str(body.date);
  if (!DATE_RE.test(date)) errors.push("date must be YYYY-MM-DD");

  const kind = str(body.kind) as DailyKind;
  if (!KINDS.includes(kind)) errors.push(`kind must be one of ${KINDS.join(", ")}`);

  const statement = str(body.statement);
  if (statement.length > MAX_STATEMENT) errors.push(`statement must be at most ${MAX_STATEMENT} characters`);

  const probeBudget = Number.isInteger(body.probeBudget) ? body.probeBudget : 0;
  const answerBudget = Number.isInteger(body.answerBudget) ? body.answerBudget : 3;
  if (!(probeBudget >= 0 && probeBudget <= 20)) errors.push("probeBudget must be between 0 and 20");
  if (!(answerBudget >= 1 && answerBudget <= 10)) errors.push("answerBudget must be between 1 and 10");

  const revealPolicy = str(body.revealPolicy || "lockout") as RevealPolicy;
  if (!REVEAL_POLICIES.includes(revealPolicy)) {
    errors.push(`revealPolicy must be one of ${REVEAL_POLICIES.join(", ")}`);
  }

  const problemSlug = str(body.problemSlug).trim() || null;
  if (problemSlug && !isValidSlug(problemSlug)) errors.push("problemSlug is not a valid slug");

  const machineSource = str(body.machineSource);
  const inputs = stringArray(body.inputs);
  const privateInputs = stringArray(body.privateInputs);
  const hiddenRefs = stringArray(body.hiddenRefs);

  if (kind === "blackbox") {
    if (!machineSource.trim()) errors.push("a black box puzzle needs a machine");
    if (inputs.length === 0 || inputs.length > MAX_INPUTS) {
      errors.push(`a black box puzzle needs 1-${MAX_INPUTS} inputs to predict`);
    }
    if (problemSlug) errors.push("a black box puzzle cannot also reference a problem");
    if (hiddenRefs.length) errors.push("a black box puzzle has no transitions to hide");
  }

  if (kind === "build") {
    if (!machineSource.trim() && !problemSlug) {
      errors.push("a build puzzle needs either a machine (fill the table) or a problemSlug");
    }
    if (machineSource.trim()) {
      if (inputs.length === 0) errors.push("a generated build puzzle needs shown observations");
      if (inputs.length + privateInputs.length > 20) {
        errors.push(`a build puzzle may carry at most 20 observations`);
      }
      if (hiddenRefs.length > MAX_HIDDEN_REFS) {
        errors.push(`at most ${MAX_HIDDEN_REFS} transitions may be hidden`);
      }
    }
    if (probeBudget > 0) {
      errors.push("a build puzzle has no probes: the editor's RUN is free");
    }
  }

  if (errors.length) return { draft: null, errors };

  return {
    draft: {
      date,
      kind,
      statement,
      probeBudget,
      answerBudget,
      revealPolicy,
      problemSlug,
      machineSource,
      inputs,
      privateInputs,
      hiddenRefs,
    },
    errors: [],
  };
}
