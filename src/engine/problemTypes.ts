import type { Transition, State, Variant } from "./types";
import type { TestCase } from "../components/TestModal";

export type Difficulty = "easy" | "medium" | "hard";
export type Visibility = "public" | "private";

/** A test case plus who may see its expected output. Stored as JSONB. */
export interface ProblemCase extends TestCase {
  visibility: Visibility;
}

/** Full problem row. Never serialize this to a solver — use ProblemPublicView. */
export interface ProblemDefinition {
  slug: string;
  title: string;
  difficulty: Difficulty;
  statement: string;
  variant: Variant;
  tapeCount: number;
  starterSource: string;
  cases: ProblemCase[];
  constraints: ProblemConstraints;
  isBuiltin: boolean;
  authorUserId: string | null;
}

export interface ProblemConstraints {
  maxSteps?: number;
}

/**
 * Safe for the browser: private cases stripped, visibility tag dropped.
 * `privateCaseCount` is a count only — solvers should know hidden cases exist.
 */
export type ProblemPublicView = Omit<ProblemDefinition, "cases"> & {
  cases: TestCase[];
  privateCaseCount: number;
};

export interface ProblemListItem {
  slug: string;
  title: string;
  difficulty: Difficulty;
  isBuiltin: boolean;
  solved: boolean;
  attempts: number;
}

/** The machine shape a solver POSTs (same as store/machineStore MachineData). */
export interface SubmittedMachine {
  states: State[];
  transitions: Transition[];
  inputAlphabet: string[];
  tapeAlphabet: string[];
  blank: string;
  variant: Variant;
  tapeCount: number;
}
