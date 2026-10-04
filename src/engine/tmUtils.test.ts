import { describe, it, expect } from "vitest";
import {
  MOVE_CHARS,
  isValidMoveChar,
  isValidMoveSequence,
  normalizeVariant,
  isMultiTapeVariant,
  isMultiStepVariant,
  defaultTapeCountForVariant,
  normalizeTransition,
  formatInput,
  formatOutput,
  formatDirection,
  formatTransitionLabel,
  parseSymbolOrTuple,
} from "./tmUtils";
import type { Transition, Variant } from "./types";

// ─── MOVE_CHARS / isValidMoveChar ────────────────────────────────────────────

describe("isValidMoveChar", () => {
  it("accepts L, R, S", () => {
    expect(isValidMoveChar("L")).toBe(true);
    expect(isValidMoveChar("R")).toBe(true);
    expect(isValidMoveChar("S")).toBe(true);
  });

  it("rejects other characters", () => {
    expect(isValidMoveChar("X")).toBe(false);
    expect(isValidMoveChar("l")).toBe(false);
    expect(isValidMoveChar("")).toBe(false);
    expect(isValidMoveChar("LR")).toBe(false);
  });

  it("MOVE_CHARS contains exactly L, R, S", () => {
    expect(MOVE_CHARS.size).toBe(3);
    expect(MOVE_CHARS.has("L")).toBe(true);
    expect(MOVE_CHARS.has("R")).toBe(true);
    expect(MOVE_CHARS.has("S")).toBe(true);
  });
});

// ─── isValidMoveSequence ─────────────────────────────────────────────────────

describe("isValidMoveSequence", () => {
  it("accepts single move", () => {
    expect(isValidMoveSequence("L")).toBe(true);
    expect(isValidMoveSequence("R")).toBe(true);
    expect(isValidMoveSequence("S")).toBe(true);
  });

  it("accepts multi-step sequences", () => {
    expect(isValidMoveSequence("RR")).toBe(true);
    expect(isValidMoveSequence("LRL")).toBe(true);
    expect(isValidMoveSequence("SSR")).toBe(true);
  });

  it("accepts empty string", () => {
    expect(isValidMoveSequence("")).toBe(true);
  });

  it("rejects sequences with invalid characters", () => {
    expect(isValidMoveSequence("RX")).toBe(false);
    expect(isValidMoveSequence("AB")).toBe(false);
    expect(isValidMoveSequence("R L")).toBe(false);
  });
});

// ─── normalizeVariant ────────────────────────────────────────────────────────

describe("normalizeVariant", () => {
  it("passes through valid variants", () => {
    expect(normalizeVariant("single-tape")).toBe("single-tape");
    expect(normalizeVariant("multi-tape")).toBe("multi-tape");
    expect(normalizeVariant("multi-step")).toBe("multi-step");
    expect(normalizeVariant("multi-tape-multi-step")).toBe("multi-tape-multi-step");
  });

  it("defaults to single-tape for invalid strings", () => {
    expect(normalizeVariant("invalid")).toBe("single-tape");
    expect(normalizeVariant("")).toBe("single-tape");
    expect(normalizeVariant("multitape")).toBe("single-tape");
  });
});

// ─── isMultiTapeVariant / isMultiStepVariant ─────────────────────────────────

describe("isMultiTapeVariant", () => {
  it("returns true for multi-tape variants", () => {
    expect(isMultiTapeVariant("multi-tape")).toBe(true);
    expect(isMultiTapeVariant("multi-tape-multi-step")).toBe(true);
  });

  it("returns false for single-tape variants", () => {
    expect(isMultiTapeVariant("single-tape")).toBe(false);
    expect(isMultiTapeVariant("multi-step")).toBe(false);
  });
});

describe("isMultiStepVariant", () => {
  it("returns true for multi-step variants", () => {
    expect(isMultiStepVariant("multi-step")).toBe(true);
    expect(isMultiStepVariant("multi-tape-multi-step")).toBe(true);
  });

  it("returns false for single-step variants", () => {
    expect(isMultiStepVariant("single-tape")).toBe(false);
    expect(isMultiStepVariant("multi-tape")).toBe(false);
  });
});

// ─── defaultTapeCountForVariant ──────────────────────────────────────────────

describe("defaultTapeCountForVariant", () => {
  it("returns 2 for multi-tape variants", () => {
    expect(defaultTapeCountForVariant("multi-tape")).toBe(2);
    expect(defaultTapeCountForVariant("multi-tape-multi-step")).toBe(2);
  });

  it("returns 1 for non-multi-tape variants", () => {
    expect(defaultTapeCountForVariant("single-tape")).toBe(1);
    expect(defaultTapeCountForVariant("multi-step")).toBe(1);
  });
});

// ─── normalizeTransition ─────────────────────────────────────────────────────

describe("normalizeTransition", () => {
  const base: Partial<Transition> = {
    id: "t1",
    curr_state: "q0",
    input: ["1"],
    next_state: "q1",
    output: ["0"],
    direction: ["R"],
  };

  it("passes through a valid single-tape transition", () => {
    const result = normalizeTransition(base, 1);
    expect(result).toEqual({
      id: "t1",
      curr_state: "q0",
      input: ["1"],
      next_state: "q1",
      output: ["0"],
      direction: ["R"],
    });
  });

  it("pads arrays to tapeCount with defaults", () => {
    const result = normalizeTransition(base, 3);
    expect(result.input).toEqual(["1", "_", "_"]);
    expect(result.output).toEqual(["0", "_", "_"]);
    expect(result.direction).toEqual(["R", "S", "S"]);
  });

  it("preserves diagram port indices when normalizing tape arrays", () => {
    const result = normalizeTransition({ ...base, fromPort: 1, toPort: 6 }, 2);
    expect(result.fromPort).toBe(1);
    expect(result.toPort).toBe(6);
  });

  it("truncates arrays longer than tapeCount", () => {
    const long: Partial<Transition> = {
      ...base,
      input: ["1", "0", "1", "0"],
      output: ["0", "1", "0", "1"],
      direction: ["R", "L", "S", "R"],
    };
    const result = normalizeTransition(long, 2);
    expect(result.input).toEqual(["1", "0"]);
    expect(result.output).toEqual(["0", "1"]);
    expect(result.direction).toEqual(["R", "L"]);
  });

  it("sanitizes invalid direction characters to S", () => {
    const bad: Partial<Transition> = { ...base, direction: ["X"] };
    const result = normalizeTransition(bad, 1);
    expect(result.direction).toEqual(["S"]);
  });

  it("sanitizes invalid chars within multi-step sequences", () => {
    const bad: Partial<Transition> = { ...base, direction: ["RXR"] };
    const result = normalizeTransition(bad, 1);
    expect(result.direction).toEqual(["RSR"]);
  });

  it("handles missing fields with defaults", () => {
    const result = normalizeTransition({}, 1);
    expect(result.id).toBe("");
    expect(result.curr_state).toBe("");
    expect(result.next_state).toBe("");
    expect(result.input).toEqual(["_"]);
    expect(result.output).toEqual(["_"]);
    expect(result.direction).toEqual(["S"]);
  });

  it("converts string input/output/direction to single-element arrays", () => {
    const result = normalizeTransition(
      { input: "1" as any, output: "0" as any, direction: "R" as any },
      1
    );
    expect(result.input).toEqual(["1"]);
    expect(result.output).toEqual(["0"]);
    expect(result.direction).toEqual(["R"]);
  });
});

// ─── format helpers ──────────────────────────────────────────────────────────

describe("formatInput", () => {
  it("returns bare symbol for single tape", () => {
    expect(formatInput(["1"], 1)).toBe("1");
  });

  it("returns tuple for multi-tape", () => {
    expect(formatInput(["1", "0"], 2)).toBe("(1,0)");
  });

  it("returns BLANK for empty input on single tape", () => {
    expect(formatInput([], 1)).toBe("_");
  });
});

describe("formatOutput", () => {
  it("returns bare symbol for single tape", () => {
    expect(formatOutput(["0"], 1)).toBe("0");
  });

  it("returns tuple for multi-tape", () => {
    expect(formatOutput(["0", "1"], 2)).toBe("(0,1)");
  });

  it("returns BLANK for empty output on single tape", () => {
    expect(formatOutput([], 1)).toBe("_");
  });
});

describe("formatDirection", () => {
  it("returns bare direction for single tape", () => {
    expect(formatDirection(["R"], 1)).toBe("R");
  });

  it("returns tuple for multi-tape", () => {
    expect(formatDirection(["R", "L"], 2)).toBe("(R,L)");
  });

  it("returns S for empty direction on single tape", () => {
    expect(formatDirection([], 1)).toBe("S");
  });
});

// ─── formatTransitionLabel ──────────────────────────────────────────────────

describe("formatTransitionLabel", () => {
  it("formats single-tape transition", () => {
    const t: Transition = {
      id: "0",
      curr_state: "q0",
      input: ["1"],
      next_state: "q1",
      output: ["0"],
      direction: ["R"],
    };
    expect(formatTransitionLabel(t, 1)).toBe("1, 0, R");
  });

  it("formats multi-tape transition", () => {
    const t: Transition = {
      id: "0",
      curr_state: "q0",
      input: ["1", "0"],
      next_state: "q1",
      output: ["0", "1"],
      direction: ["R", "L"],
    };
    expect(formatTransitionLabel(t, 2)).toBe("(1,0), (0,1), (R,L)");
  });
});

// ─── parseSymbolOrTuple ─────────────────────────────────────────────────────

describe("parseSymbolOrTuple", () => {
  it("parses a single symbol", () => {
    expect(parseSymbolOrTuple("1")).toEqual(["1"]);
  });

  it("parses a tuple", () => {
    expect(parseSymbolOrTuple("(1,0)")).toEqual(["1", "0"]);
  });

  it("trims whitespace in tuples", () => {
    expect(parseSymbolOrTuple("(1, 0, R)")).toEqual(["1", "0", "R"]);
  });

  it("trims leading/trailing whitespace", () => {
    expect(parseSymbolOrTuple("  hello  ")).toEqual(["hello"]);
  });

  it("handles blank symbol", () => {
    expect(parseSymbolOrTuple("_")).toEqual(["_"]);
  });
});
