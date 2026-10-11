import { BLANK } from "./types";
import type { TuringMachine } from "./types";
import type { TestCase } from "../components/TestModal";
import { run } from "./simulator";
import { resultClass } from "./marker";
import { trimTape } from "./tapeText";
import { MAX_CUTOFF } from "./grader";

export type ResultClass = TestCase["expected"];
export type Tile = "exact" | "wrong";

/** One black-box round: the hidden machine runs on `input`, you predict it. */
export interface AnswerSlot {
  input: string;
  /** Server-only. Never serialize this while the puzzle is live. */
  expectedTape: string;
  expected: ResultClass;
}

export interface Prediction {
  tape: string;
  result: ResultClass;
}

export interface ProbeResult {
  input: string;
  /** Tapes joined with `|`, the same syntax expected outputs already use. */
  tape: string;
  result: ResultClass;
  steps: number;
  cutoff: boolean;
}

export interface SlotResult {
  input: string;
  /** One tile per cell of the tape you were asked to predict. */
  cellTiles: Tile[];
  /** Did you get acc/rej/halt right — its own tile, like Wordle's last square. */
  resultTile: Tile;
  matched: boolean;
  steps: number;
  /** Present only when `reveal` was requested: a lockout, or the archive. */
  actualTape?: string;
  actualResult?: ResultClass;
}

export interface PredictionVerdict {
  accepted: boolean;
  matched: number;
  total: number;
  slots: SlotResult[];
}

/** A probe runs a stored machine on player-typed text, so the text is bounded. */
export const MAX_PROBE_INPUT = 32;

/**
 * The symbols a probe may contain. Σ is the honest answer, but a stored machine
 * with no declared Σ would otherwise accept `→` and hand the junk back as a tape,
 * so fall back to everything δ can read (Δ without the blank). Both the route and
 * the public view call this, which is what keeps the client's warning and the
 * server's refusal agreeing.
 */
export function probeAlphabet(machine: {
  inputAlphabet?: string[];
  tapeAlphabet?: string[];
  blank?: string;
}): string[] {
  if (machine.inputAlphabet?.length) return machine.inputAlphabet;
  return (machine.tapeAlphabet ?? []).filter((symbol) => symbol !== (machine.blank ?? BLANK));
}

export function validateProbeInput(raw: unknown): string | null {
  if (typeof raw !== "string") return "Probe input must be a string";
  if (raw.length > MAX_PROBE_INPUT) {
    return `Probe input must be at most ${MAX_PROBE_INPUT} characters`;
  }
  return null;
}

export function runProbe(
  machine: TuringMachine,
  input: string,
  maxSteps = MAX_CUTOFF,
): ProbeResult {
  const budget = Math.max(1, Math.min(maxSteps, MAX_CUTOFF));
  const result = run(machine, input, budget);
  const finalConfig = result.configurations[result.configurations.length - 1];
  const cutoff = !finalConfig.halted;
  return {
    input,
    tape: finalConfig.tapes.map((t) => trimTape(t.content).join("")).join("|"),
    result: resultClass(machine, finalConfig, cutoff),
    steps: finalConfig.step,
    cutoff,
  };
}

function compareCells(predicted: string, actual: string): Tile[] {
  const tiles: Tile[] = [];
  for (let i = 0; i < Math.max(predicted.length, actual.length); i++) {
    tiles.push(predicted[i] === (actual[i] ?? "") ? "exact" : "wrong");
  }
  return tiles;
}

/**
 * Tiles are the whole response: the actual tape is attached only when `reveal`
 * is true (lockout or archive), so a wrong guess can never hand back the answer.
 */
export function gradePrediction(
  machine: TuringMachine,
  slots: AnswerSlot[],
  predictions: Prediction[],
  options: { reveal?: boolean; maxSteps?: number } = {},
): PredictionVerdict {
  const results: SlotResult[] = slots.map((slot, i) => {
    const probe = runProbe(machine, slot.input, options.maxSteps);
    const prediction = predictions[i] ?? { tape: "", result: "halt" as ResultClass };

    const cellTiles = compareCells(prediction.tape, probe.tape);
    const tapeMatched =
      cellTiles.every((tile) => tile === "exact") &&
      prediction.tape.length === probe.tape.length;
    const resultMatched = prediction.result === probe.result;

    return {
      input: slot.input,
      cellTiles,
      resultTile: resultMatched ? "exact" : "wrong",
      matched: tapeMatched && resultMatched,
      steps: probe.steps,
      ...(options.reveal
        ? { actualTape: probe.tape, actualResult: probe.result }
        : {}),
    };
  });

  const matched = results.filter((r) => r.matched).length;
  return {
    accepted: slots.length > 0 && matched === slots.length,
    matched,
    total: results.length,
    slots: results,
  };
}
