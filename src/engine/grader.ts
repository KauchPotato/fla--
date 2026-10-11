import { BLANK } from "./types";
import type { TuringMachine, Variant } from "./types";
import type { ProblemDefinition, SubmittedMachine } from "./problemTypes";
import type { TestCase } from "../components/TestModal";
import { runTests, type MarkerTestResult } from "./marker";
import { validateComputational } from "./computational";
import { isComputationalVariant, isMultiTapeVariant } from "./tmUtils";
import { joinTapes } from "./tapeText";

export interface CaseDetail {
  name: string;
  input: string;
  expectedOutput: string;
  expected: string;
  actualOutput: string;
  actual: string;
}

export interface CaseVerdict {
  /** Safe label. Hidden cases get `hidden-<n>`, never the author's case name. */
  label: string;
  name: string;
  hidden: boolean;
  passed: boolean;
  reason: MarkerTestResult["reason"];
  steps: number;
  /** Absent for hidden cases — it carries the expected tape. */
  detail?: CaseDetail;
}

export interface Verdict {
  accepted: boolean;
  passed: number;
  total: number;
  cases: CaseVerdict[];
  notes: string[];
}

export interface GradeOptions {
  maxSteps?: number;
  /** The variant the problem declares; a mismatch blocks acceptance. */
  requiredVariant?: Variant;
}

/**
 * `runWithCutoff` keeps every configuration for playback, and each step copies
 * the tape — so cost is quadratic in the budget. Never let a problem (or an
 * authored case) raise it above what the editor already tolerates.
 */
export const MAX_CUTOFF = 10_000;

/** Budget for one submission: a request must not be able to wedge the server. */
const MAX_STATES = 64;
const MAX_TRANSITIONS = 512;
const MAX_ALPHABET = 32;
const MAX_TAPE_COUNT = 8;

export function clampCutoff(value: number | undefined, budget: number): number {
  if (!value || !(value > 0)) return budget;
  return Math.min(value, budget, MAX_CUTOFF);
}

export const REASON_LABELS: Record<CaseVerdict["reason"], string> = {
  ok: "PASSED",
  mismatch: "TAPE DIFFERS",
  result_mismatch: "WRONG HALT",
  cutoff: "OUT OF STEPS",
  error: "CRASHED",
};

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function stringArray(v: unknown, max: number): string[] | null {
  if (!Array.isArray(v) || v.length > max) return null;
  return v.every((s) => typeof s === "string") ? (v as string[]) : null;
}

/**
 * The submission body is attacker-controlled, so shape-check it before handing
 * it to the simulator: a machine with 100k states or multi-character symbols
 * would otherwise be simulated (and graded) as-is.
 */
export function parseSubmittedMachine(
  raw: unknown,
): { machine: TuringMachine; errors: never[] } | { machine: null; errors: string[] } {
  const errors: string[] = [];
  if (!isPlainObject(raw)) return { machine: null, errors: ["Machine must be a JSON object"] };

  const variant = (typeof raw.variant === "string" ? raw.variant : "") as Variant;
  if (
    variant !== "single-tape" &&
    variant !== "multi-tape" &&
    variant !== "multi-step" &&
    variant !== "multi-tape-multi-step" &&
    variant !== "computational" &&
    variant !== "nondeterministic"
  ) {
    errors.push(`Unknown variant "${String(raw.variant)}"`);
  }

  const tapeCountRaw = raw.tapeCount;
  const tapeCount =
    typeof tapeCountRaw === "number" && Number.isInteger(tapeCountRaw)
      ? Math.max(1, tapeCountRaw)
      : 1;
  if (tapeCount > MAX_TAPE_COUNT) errors.push(`tapeCount exceeds ${MAX_TAPE_COUNT}`);

  if (!Array.isArray(raw.states) || raw.states.length > MAX_STATES) {
    errors.push(`states must be an array of at most ${MAX_STATES} entries`);
  }
  if (!Array.isArray(raw.transitions) || raw.transitions.length > MAX_TRANSITIONS) {
    errors.push(`transitions must be an array of at most ${MAX_TRANSITIONS} entries`);
  }

  const inputAlphabet = stringArray(raw.inputAlphabet, MAX_ALPHABET);
  const tapeAlphabet = stringArray(raw.tapeAlphabet, MAX_ALPHABET);
  if (inputAlphabet === null) errors.push("inputAlphabet must be an array of strings");
  if (tapeAlphabet === null) errors.push("tapeAlphabet must be an array of strings");

  const stateIds = new Set<string>();
  const states = Array.isArray(raw.states) ? (raw.states as unknown[]) : [];
  const transitions = Array.isArray(raw.transitions) ? (raw.transitions as unknown[]) : [];

  for (const entry of states) {
    if (!isPlainObject(entry) || typeof entry.id !== "string") {
      errors.push("Every state needs a string id");
      break;
    }
    stateIds.add(entry.id);
  }

  for (const entry of transitions) {
    if (!isPlainObject(entry)) {
      errors.push("Every transition needs input, output and direction arrays");
      break;
    }
    const symbols = [entry.input, entry.output, entry.direction];
    if (symbols.some((group) => !Array.isArray(group))) {
      errors.push("Every transition needs input, output and direction arrays");
      break;
    }
    if (
      typeof entry.curr_state !== "string" ||
      typeof entry.next_state !== "string" ||
      !stateIds.has(entry.curr_state) ||
      !stateIds.has(entry.next_state)
    ) {
      errors.push("Transitions must reference declared states");
      break;
    }
    const readWrite = [...(symbols[0] as unknown[]), ...(symbols[1] as unknown[])];
    if (readWrite.some((s) => typeof s !== "string" || s.length > 1)) {
      errors.push("Transition symbols must be single characters");
      break;
    }
  }

  if (errors.length > 0) return { machine: null, errors };

  const m = raw as unknown as SubmittedMachine;
  return {
    machine: {
      states: m.states,
      transitions: m.transitions,
      tape: [],
      inputAlphabet: inputAlphabet ?? [],
      tapeAlphabet: tapeAlphabet ?? [],
      variant,
      tapeCount,
    },
    errors: [],
  };
}

export function grade(
  machine: TuringMachine,
  publicCases: TestCase[],
  privateCases: TestCase[],
  options: GradeOptions = {},
): Verdict {
  const notes: string[] = [];

  if (options.requiredVariant && options.requiredVariant !== machine.variant) {
    notes.push(`This problem requires the "${options.requiredVariant}" variant, not "${machine.variant}"`);
  }
  if (isComputationalVariant(machine.variant)) {
    notes.push(...validateComputational(machine));
  }
  if (isMultiTapeVariant(machine.variant) && machine.tapeCount < 2) {
    notes.push("This machine is declared multi-tape but only has one tape");
  }

  const budget = clampCutoff(options.maxSteps, MAX_CUTOFF);
  // Authored per-case cutoffs are data, not trusted limits — clamp them too.
  const bounded = (tests: TestCase[]): TestCase[] =>
    tests.map((t) => ({ ...t, cutoff: clampCutoff(t.cutoff, budget) }));

  const publicBounded = bounded(publicCases);
  const all = [...publicBounded, ...bounded(privateCases)];
  if (all.length === 0) {
    return { accepted: false, passed: 0, total: 0, cases: [], notes: ["This problem has no test cases"] };
  }

  const results = runTests(machine, all, budget);

  const cases: CaseVerdict[] = results.map((r, i) => {
    const hidden = i >= publicCases.length;
    const test = all[i];
    // runTests reports a timeout through `cutoff`, leaving `reason` as a plain
    // result mismatch; "ran out of steps" is the actionable diagnosis.
    const reason: CaseVerdict["reason"] = r.cutoff ? "cutoff" : r.reason;
    if (hidden) {
      return {
        label: `hidden-${i - publicCases.length + 1}`,
        name: `HIDDEN CASE ${i - publicCases.length + 1}`,
        hidden,
        passed: r.passed,
        reason,
        steps: r.steps,
      };
    }
    return {
      label: test.id ?? r.testId,
      name: test.name || r.title,
      hidden,
      passed: r.passed,
      reason,
      steps: r.steps,
      detail: {
        name: test.name,
        input: test.input,
        expectedOutput: test.expectedOutput || BLANK,
        expected: test.expected,
        actualOutput: joinTapes(r.actualTapes),
        actual: r.actualResult,
      },
    };
  });

  const passed = cases.filter((c) => c.passed).length;
  const total = cases.length;
  const accepted = notes.length === 0 && passed === total;

  return { accepted, passed, total, cases, notes };
}

/** Server-side entry point: split the stored cases by visibility, then grade. */
export function gradeAgainstProblem(
  definition: ProblemDefinition,
  machine: TuringMachine,
): Verdict {
  const publicCases = definition.cases.filter((c) => c.visibility === "public");
  const privateCases = definition.cases.filter((c) => c.visibility === "private");
  return grade(machine, publicCases, privateCases, {
    maxSteps: definition.constraints?.maxSteps,
    requiredVariant: definition.variant,
  });
}
