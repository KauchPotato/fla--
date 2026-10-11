// Shared finalisation for a compiled DSL program. The compiler's `assemble()`
// produces a label-based machine; turning that into the id-based machine the
// simulator and the store consume (label→id, dedupe, symbol sanitising, move
// validation, tape alphabet, well-formedness warnings) used to live inside
// store/machineStore.ts. It lives here so the Nitro bundle can compile DSL
// without importing Solid, and so there is exactly one implementation.
import { BLANK } from "./types";
import type { State, Transition, Variant } from "./types";
import {
  isComputationalVariant,
  isMultiTapeVariant,
  isValidMoveSequence,
  normalizeTransition,
  normalizeVariant,
} from "./tmUtils";
import { validateComputational } from "./computational";

export type ParsedState = Pick<
  State,
  "label" | "isStart" | "isAccept" | "isReject" | "isHalt"
>;

export interface ParsedMachine {
  states: ParsedState[];
  transitions: Pick<
    Transition,
    "curr_state" | "next_state" | "input" | "output" | "direction"
  >[];
  inputAlphabet: string[];
  blank: string;
  variant: Variant;
  tapeCount: number;
}

export interface FinalizedProgram {
  states: State[];
  transitions: Transition[];
  inputAlphabet: string[];
  tapeAlphabet: string[];
  blank: string;
  variant: Variant;
  tapeCount: number;
  /** Non-fatal: ignored transitions, missing start/accept state, δ gaps. */
  errors: string[];
}

export interface FinalizeOptions {
  /** Where the diagram draws a state. Falls back to the default grid. */
  positionOf?: (label: string, index: number) => { x: number; y: number } | undefined;
}

function effectiveTapeCount(variant: Variant, tapeCount: number): number {
  if (isMultiTapeVariant(variant)) return Math.max(2, tapeCount);
  return 1;
}

function sanitizeSymbol(s: string): string {
  if (!s || s.length === 0) return BLANK;
  if (s.length > 1) return s[0];
  return s;
}

export function finalizeProgram(
  parsed: ParsedMachine,
  options: FinalizeOptions = {},
): FinalizedProgram {
  const errors: string[] = [];

  const variant = normalizeVariant(parsed.variant || "single-tape");
  const tapeCount = effectiveTapeCount(variant, parsed.tapeCount || 1);

  // Duplicate or nameless states would make label→id ambiguous, so they are
  // dropped here and reported rather than silently merged.
  const labelSet = new Set<string>();
  const uniqueStates: ParsedState[] = [];
  for (const state of parsed.states) {
    if (!state.label || state.label.trim() === "") {
      errors.push("Empty state label found");
      continue;
    }
    if (labelSet.has(state.label)) {
      errors.push(`Duplicate state label: ${state.label}`);
      continue;
    }
    labelSet.add(state.label);
    uniqueStates.push(state);
  }

  const states: State[] = uniqueStates.map((state, i) => {
    const position = options.positionOf?.(state.label, i);
    return {
      id: String(i),
      label: state.label,
      x: position ? position.x : 100 + (i % 5) * 150,
      y: position ? position.y : 100 + Math.floor(i / 5) * 150,
      isStart: state.isStart || false,
      isAccept: state.isAccept || false,
      isReject: state.isReject || false,
      isHalt: state.isHalt || false,
    };
  });

  const labelToId = new Map<string, string>();
  for (const state of states) labelToId.set(state.label, state.id);

  const transitions: Transition[] = [];
  let skipped = 0;
  for (const transition of parsed.transitions) {
    const currId = labelToId.get(transition.curr_state);
    const nextId = labelToId.get(transition.next_state);
    if (!currId || !nextId) {
      skipped++;
      continue;
    }

    const normalized = normalizeTransition(transition, tapeCount);

    for (let i = 0; i < tapeCount; i++) {
      normalized.input[i] = sanitizeSymbol(normalized.input[i]);
      normalized.output[i] = sanitizeSymbol(normalized.output[i]);
      if (!isValidMoveSequence(normalized.direction[i])) {
        normalized.direction[i] = "S";
      }
    }

    transitions.push({
      ...normalized,
      id: String(transitions.length),
      curr_state: currId,
      next_state: nextId,
    });
  }

  if (states.length > 0 && !states.some((s) => s.isStart)) {
    errors.push("No start state defined");
  }
  if (isComputationalVariant(variant)) {
    if (states.length > 0 && !states.some((s) => s.isHalt)) {
      errors.push("No halt state defined");
    }
  } else if (states.length > 0 && !states.some((s) => s.isAccept)) {
    errors.push("No accept state defined");
  }
  if (skipped > 0) {
    errors.push(`${skipped} invalid transition(s) ignored`);
  }

  // Δ = blank ∪ input alphabet ∪ anything δ actually writes, so a symbol used
  // only in transitions is still readable.
  const tapeAlphaSet = new Set<string>([parsed.blank, ...parsed.inputAlphabet]);
  for (const transition of transitions) {
    for (const symbol of transition.input) tapeAlphaSet.add(symbol);
    for (const symbol of transition.output) tapeAlphaSet.add(symbol);
  }
  const tapeAlphabet = Array.from(tapeAlphaSet);

  if (isComputationalVariant(variant)) {
    errors.push(
      ...validateComputational({
        states,
        transitions,
        tape: [],
        inputAlphabet: parsed.inputAlphabet,
        tapeAlphabet,
        variant,
        tapeCount,
      }),
    );
  }

  return {
    states,
    transitions,
    inputAlphabet: parsed.inputAlphabet,
    tapeAlphabet,
    blank: parsed.blank || BLANK,
    variant,
    tapeCount,
    errors,
  };
}
