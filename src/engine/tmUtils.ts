import { BLANK } from "./types";
import type { Transition, Variant } from "./types";

export const MOVE_CHARS = new Set(["L", "R", "S"]);

export function isValidMoveChar(c: string): boolean {
  return MOVE_CHARS.has(c);
}

export function isValidMoveSequence(seq: string): boolean {
  if (seq.length === 0) return true;
  for (const c of seq) {
    if (!isValidMoveChar(c)) return false;
  }
  return true;
}

export function normalizeVariant(v: string): Variant {
  if (
    v === "single-tape" ||
    v === "multi-tape" ||
    v === "multi-step" ||
    v === "multi-tape-multi-step" ||
    v === "computational" ||
    v === "nondeterministic"
  ) {
    return v;
  }
  // Legacy / default
  return "single-tape";
}

export function isNondeterministicVariant(variant: Variant): boolean {
  return variant === "nondeterministic";
}

export function isComputationalVariant(variant: Variant): boolean {
  return variant === "computational";
}

export function isMultiTapeVariant(variant: Variant): boolean {
  return variant === "multi-tape" || variant === "multi-tape-multi-step";
}

export function isMultiStepVariant(variant: Variant): boolean {
  return variant === "multi-step" || variant === "multi-tape-multi-step";
}

export function defaultTapeCountForVariant(variant: Variant): number {
  return isMultiTapeVariant(variant) ? 2 : 1;
}

function toStringArray(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((v) => String(v ?? BLANK));
  if (typeof value === "string") return [value];
  return [BLANK];
}

export function normalizeTransition(
  t: Partial<Transition>,
  tapeCount: number
): Transition {
  const input = toStringArray(t.input);
  const output = toStringArray(t.output);
  const direction = toStringArray(t.direction);

  // Ensure arrays are exactly tapeCount length
  while (input.length < tapeCount) input.push(BLANK);
  while (output.length < tapeCount) output.push(BLANK);
  while (direction.length < tapeCount) direction.push("S");

  if (input.length > tapeCount) input.length = tapeCount;
  if (output.length > tapeCount) output.length = tapeCount;
  if (direction.length > tapeCount) direction.length = tapeCount;

  // Sanitize direction characters to L/R/S; replace invalid chars with S
  for (let i = 0; i < direction.length; i++) {
    const seq = direction[i]
      .split("")
      .map((c) => (isValidMoveChar(c) ? c : "S"))
      .join("");
    direction[i] = seq;
  }

  return {
    id: t.id ?? "",
    curr_state: t.curr_state ?? "",
    fromPort: t.fromPort,
    input,
    next_state: t.next_state ?? "",
    toPort: t.toPort,
    output,
    direction,
  };
}

export function formatInput(input: string[], tapeCount: number): string {
  if (tapeCount <= 1) return input[0] ?? BLANK;
  return `(${input.join(",")})`;
}

export function formatOutput(output: string[], tapeCount: number): string {
  if (tapeCount <= 1) return output[0] ?? BLANK;
  return `(${output.join(",")})`;
}

export function formatDirection(direction: string[], tapeCount: number): string {
  if (tapeCount <= 1) return direction[0] ?? "S";
  return `(${direction.join(",")})`;
}

export function formatTransitionLabel(
  t: Transition,
  tapeCount: number
): string {
  return `${formatInput(t.input, tapeCount)}, ${formatOutput(
    t.output,
    tapeCount
  )}, ${formatDirection(t.direction, tapeCount)}`;
}

export function parseSymbolOrTuple(value: string): string[] {
  const trimmed = value.trim();
  if (trimmed.startsWith("(") && trimmed.endsWith(")")) {
    return trimmed
      .slice(1, -1)
      .split(",")
      .map((s) => s.trim());
  }
  return [trimmed];
}
