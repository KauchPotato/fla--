import type { ProblemCase } from "./problemTypes";
import type { Variant } from "./types";
import type { AnswerSlot, Prediction, ResultClass, Tile } from "./trace";
import type { TestCase } from "../components/TestModal";

export type DailyKind = "blackbox" | "build";
export type RevealPolicy = "lockout" | "archive_only" | "never";

/** Full puzzle row. Server-only: holds the answer. */
export interface DailyPuzzle {
  id: string;
  date: string;
  kind: DailyKind;
  statement: string;
  probeBudget: number;
  answerBudget: number;
  revealPolicy: RevealPolicy;
  /** Hidden target machine, in the stored `serializeMachine` shape. */
  machine: unknown | null;
  slots: AnswerSlot[];
  cases: ProblemCase[];
  starterSource: string;
  hiddenRefs: string[];
  /** Set when the puzzle is a catalog problem scheduled as today's daily. */
  problemSlug: string | null;
  createdById: string | null;
}

/**
 * What a player may be told while the date is still today.
 *
 * `slug` is how the editor recognises the puzzle it has open: a catalog day
 * carries the problem's own slug, a generated day a synthetic one built from the
 * date. It is an identifier, never a link — `/problems/daily-2026-10-11` does
 * not exist.
 */
export interface DailyPublicPuzzle {
  date: string;
  slug: string;
  kind: DailyKind;
  statement: string;
  probeBudget: number;
  answerBudget: number;
  /** Inputs to predict, without their expected tapes. */
  inputs: string[];
  starterSource?: string;
  cases?: TestCase[];
  privateCaseCount?: number;
  problemSlug?: string | null;
  /** The shape a submitted machine must have; the starter declares it anyway. */
  variant?: Variant;
  tapeCount?: number;
}

/** One saved guess, in the shape the grid renders. */
export interface DailyAttemptRow {
  id: string;
  kind: "probe" | "answer";
  createdAt: string;
  /** Probe: the input typed. Answer: the player's own predictions. */
  payload: unknown;
  accepted: boolean;
  /** Probe results — a probe is earned information, so the tape is included. */
  tape?: string;
  result?: ResultClass;
  steps?: number;
  cutoff?: boolean;
  /** Answer results — tiles only, never the expected tape. */
  slots?: {
    input: string;
    cellTiles: Tile[];
    resultTile: Tile;
    matched: boolean;
    steps: number;
  }[];
}

/** The reveal attached to a lockout, to that player only. */
export interface DailyReveal {
  machine: unknown;
  slots: { input: string; expectedTape: string; expected: ResultClass }[];
  starterSource?: string;
}

export interface DailyToday {
  puzzle: DailyPublicPuzzle | null;
  solved: boolean;
  probesLeft: number;
  answersLeft: number;
  attempts: DailyAttemptRow[];
  streak: { current: number; best: number };
  secondsUntilRollover: number;
}

export interface DailyHistoryEntry {
  date: string;
  kind: DailyKind;
  solved: boolean;
  answersUsed: number;
}

export type { Prediction };
