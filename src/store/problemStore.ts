import { createSignal } from "solid-js";
import type { ProblemCase, ProblemPublicView } from "~/engine/problemTypes";
import type { DailyPublicPuzzle } from "~/engine/dailyTypes";
import {
  fetchProblem,
  fetchProblemList,
  submitProblem,
  type SubmissionResult,
} from "~/lib/problems";

export type ProblemRole = "none" | "solver" | "author";

const [problem, setProblem] = createSignal<ProblemPublicView | null>(null);
const [problemRole, setProblemRole] = createSignal<ProblemRole>("none");
const [verdict, setVerdict] = createSignal<SubmissionResult | null>(null);
const [submitting, setSubmitting] = createSignal(false);
const [solved, setSolved] = createSignal(false);
const [attempts, setAttempts] = createSignal(0);
// The slug of the daily puzzle the editor currently has open, if any. Kept
// separate from `problem` because a generated daily looks exactly like a problem
// to every other consumer, and the difference only matters in two places: what a
// SUBMIT costs, and whether saving may link the file to a problem.
const [dailySlug, setDailySlug] = createSignal<string | null>(null);

export {
  problem,
  problemRole,
  verdict,
  submitting,
  solved,
  attempts,
};

export function isProblemMode(): boolean {
  return problem() !== null;
}

/**
 * True while the open "problem" is today's *generated* daily puzzle: its cases
 * and starter live on the daily row, not in the problem set, so a SUBMIT is
 * graded by `/api/daily/answer` and the saved file must not claim a problem slug
 * that does not exist.
 */
export function isDailyBuild(): boolean {
  const slug = dailySlug();
  return slug !== null && problem()?.slug === slug;
}

/**
 * Opens a generated fill-the-table daily as the problem the editor is solving.
 * Everything the solver may see is already in the public view — the server has
 * stripped the private cases and the reference machine.
 */
export function loadDailyBuild(puzzle: DailyPublicPuzzle): boolean {
  if (puzzle.kind !== "build" || puzzle.problemSlug) return false;
  if (!puzzle.cases?.length || !puzzle.starterSource) return false;

  setProblem({
    slug: puzzle.slug,
    title: `Daily puzzle · ${puzzle.date}`,
    difficulty: "medium",
    statement: puzzle.statement,
    variant: puzzle.variant ?? "single-tape",
    tapeCount: puzzle.tapeCount ?? 1,
    starterSource: puzzle.starterSource,
    cases: puzzle.cases,
    constraints: {},
    isBuiltin: true,
    authorUserId: null,
    privateCaseCount: puzzle.privateCaseCount ?? 0,
  });
  setProblemRole("solver");
  setDailySlug(puzzle.slug);
  setVerdict(null);
  return true;
}

/**
 * Authors get the tagged set back from the API; the public type only promises
 * TestCase, so this narrows it where the caller is known to be the author.
 */
export function problemCases(): ProblemCase[] {
  return (problem()?.cases ?? []) as ProblemCase[];
}

/**
 * Loads a problem and decides what the caller may do with it. Authors get their
 * own private cases back; everyone else gets the public projection the server
 * already trimmed.
 */
export async function loadProblem(slug: string, userId?: string | null): Promise<boolean> {
  const view = await fetchProblem(slug);
  if (!view) return false;

  setProblem(view);
  setProblemRole(view.authorUserId && userId && view.authorUserId === userId ? "author" : "solver");
  setVerdict(null);
  return true;
}

/**
 * Publishes a verdict the panel should show without going through
 * `submitCurrentProblem` — today's build puzzle is graded by the daily endpoint,
 * which returns the same shape plus a budget.
 */
export function recordVerdict(result: SubmissionResult): void {
  setVerdict(result);
  if (result.accepted) setSolved(true);
}

/** Seed the solved badge from the catalog without a second round trip. */export function markProgress(isSolved: boolean, attemptCount: number): void {
  setSolved(isSolved);
  setAttempts(attemptCount);
}

/**
 * The catalog carries solved state for every problem in one query, so reopening
 * a problem reads its badge from there instead of adding an endpoint.
 */
export async function loadProgress(slug: string): Promise<void> {
  const list = await fetchProblemList();
  const item = list.find((entry) => entry.slug === slug);
  if (item) markProgress(item.solved, item.attempts);
}

export async function submitCurrentProblem(machine: unknown): Promise<SubmissionResult | null> {
  const current = problem();
  if (!current) return null;

  setSubmitting(true);
  try {
    const result = await submitProblem(current.slug, machine);
    setVerdict(result);
    if (result.recorded) {
      if (result.accepted) setSolved(true);
      if (typeof result.attempts === "number") setAttempts(result.attempts);
    }
    return result;
  } finally {
    setSubmitting(false);
  }
}

export function clearProblem(): void {
  setProblem(null);
  setProblemRole("none");
  setDailySlug(null);
  setVerdict(null);
  setSubmitting(false);
  setSolved(false);
  setAttempts(0);
}
