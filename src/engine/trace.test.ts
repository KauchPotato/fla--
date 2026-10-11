import { describe, it, expect } from "vitest";
import {
  gradePrediction,
  probeAlphabet,
  runProbe,
  validateProbeInput,
  MAX_PROBE_INPUT,
  type AnswerSlot,
} from "./trace";
import { parse } from "./compiler/parser";
import { assemble } from "./compiler/assembler";
import { finalizeProgram } from "./programMachine";
import type { TuringMachine } from "./types";

function machineFrom(dsl: string): TuringMachine {
  const { program, diagnostics } = parse(dsl);
  expect(diagnostics).toEqual([]);
  const m = finalizeProgram(assemble(program));
  return {
    states: m.states,
    transitions: m.transitions,
    tape: [],
    inputAlphabet: m.inputAlphabet,
    tapeAlphabet: m.tapeAlphabet,
    variant: m.variant,
    tapeCount: m.tapeCount,
  };
}

// Halts on entry to qhalt, leaving the tape as the answer.
const increment = machineFrom(`
setVariant(computational);
setAlpha(0,1);
setBlank(_);
makeStates(qscan,qcarry,qhalt);
makeInit(qscan);
makeHalt(qhalt);
makeTransitions(qscan, 0 -> qscan, 0, R);
makeTransitions(qscan, 1 -> qscan, 1, R);
makeTransitions(qscan, _ -> qcarry, _, L);
makeTransitions(qcarry, 1 -> qcarry, 0, L);
makeTransitions(qcarry, 0 -> qhalt, 1, L);
makeTransitions(qcarry, _ -> qhalt, 1, L);
`);

// Accepts "1", rejects anything else by halting with no rule.
const decider = machineFrom(`
setVariant(single-tape);
setAlpha(0,1);
setBlank(_);
makeStates(q0,qYes,qNo);
makeInit(q0);
makeAccept(qYes);
makeReject(qNo);
makeTransitions(q0, 1 -> qYes, 1, R);
makeTransitions(q0, 0 -> qNo, 0, R);
makeTransitions(q0, _ -> qNo, _, R);
`);

const looping = machineFrom(`
setVariant(single-tape);
setAlpha(0,1);
setBlank(_);
makeStates(q0,qYes);
makeInit(q0);
makeAccept(qYes);
makeTransitions(q0, 0 -> q0, 0, R);
makeTransitions(q0, _ -> q0, _, R);
`);

describe("runProbe", () => {
  it("returns the final tape and how the machine ended", () => {
    const probe = runProbe(increment, "1011");
    expect(probe).toMatchObject({ input: "1011", tape: "1100", result: "halt", cutoff: false });
    expect(probe.steps).toBeGreaterThan(0);
  });

  it("reports acceptance for a decider", () => {
    expect(runProbe(decider, "1").tape).toBe("1");
    expect(runProbe(decider, "1").result).toBe("acc");
    expect(runProbe(decider, "0").result).toBe("rej");
  });

  it("clamps an absurd step budget instead of trusting it", () => {
    const probe = runProbe(looping, "0", 10_000_000);
    expect(probe.cutoff).toBe(true);
    expect(probe.result).toBe("cut");
    expect(probe.steps).toBeLessThanOrEqual(10_001);
  });

  it("keeps a small budget small", () => {
    expect(runProbe(looping, "0", 20).steps).toBeLessThanOrEqual(21);
  });
});

describe("probeAlphabet", () => {
  it("is Σ when the machine declares one", () => {
    expect(probeAlphabet({ inputAlphabet: ["0", "1"], tapeAlphabet: ["_", "0", "1", "x"] })).toEqual(["0", "1"]);
  });

  it("falls back to what δ can read when it does not", () => {
    // An empty Σ would otherwise let a probe contain anything, and a machine with
    // no rule for `→` answers by halting where it stands and echoing the junk.
    expect(probeAlphabet({ inputAlphabet: [], tapeAlphabet: ["_", "0", "1"], blank: "_" })).toEqual(["0", "1"]);
    expect(probeAlphabet({})).toEqual([]);
  });
});

describe("validateProbeInput", () => {
  it("accepts normal strings including the empty one", () => {
    expect(validateProbeInput("101")).toBeNull();
    expect(validateProbeInput("")).toBeNull();
  });

  it("rejects oversized and non-string inputs", () => {
    expect(validateProbeInput("1".repeat(MAX_PROBE_INPUT + 1))).toContain("at most");
    expect(validateProbeInput(42)).toContain("must be a string");
    expect(validateProbeInput(null)).toContain("must be a string");
  });
});

describe("gradePrediction", () => {
  const slots: AnswerSlot[] = [
    { input: "1011", expectedTape: "1100", expected: "halt" },
    { input: "0", expectedTape: "1", expected: "halt" },
  ];

  it("accepts when every tape and outcome is right", () => {
    const v = gradePrediction(increment, slots, [
      { tape: "1100", result: "halt" },
      { tape: "1", result: "halt" },
    ]);
    expect(v).toMatchObject({ accepted: true, matched: 2, total: 2 });
    expect(v.slots.every((s) => s.cellTiles.every((t) => t === "exact"))).toBe(true);
    expect(v.slots.every((s) => s.resultTile === "exact")).toBe(true);
  });

  it("marks the exact cells that were wrong", () => {
    const v = gradePrediction(increment, slots, [
      { tape: "1101", result: "halt" },
      { tape: "1", result: "halt" },
    ]);
    expect(v.accepted).toBe(false);
    expect(v.matched).toBe(1);
    expect(v.slots[0].cellTiles).toEqual(["exact", "exact", "exact", "wrong"]);
    expect(v.slots[1].matched).toBe(true);
  });

  it("shows a missing cell as wrong when the prediction is too short", () => {
    const v = gradePrediction(increment, slots, [
      { tape: "11", result: "halt" },
      { tape: "1", result: "halt" },
    ]);
    expect(v.slots[0].cellTiles).toEqual(["exact", "exact", "wrong", "wrong"]);
    expect(v.slots[0].matched).toBe(false);
  });

  it("shows an extra cell as wrong when the prediction is too long", () => {
    const v = gradePrediction(increment, slots, [
      { tape: "11001", result: "halt" },
      { tape: "1", result: "halt" },
    ]);
    expect(v.slots[0].cellTiles).toEqual([
      "exact", "exact", "exact", "exact", "wrong",
    ]);
  });

  it("grades the outcome as its own tile", () => {
    const v = gradePrediction(increment, slots, [
      { tape: "1100", result: "acc" },
      { tape: "1", result: "halt" },
    ]);
    expect(v.slots[0].resultTile).toBe("wrong");
    expect(v.slots[0].cellTiles.every((t) => t === "exact")).toBe(true);
    expect(v.slots[0].matched).toBe(false);
    expect(v.accepted).toBe(false);
  });

  it("treats a missing prediction as blank rather than crashing", () => {
    const v = gradePrediction(increment, slots, [{ tape: "11", result: "halt" }]);
    expect(v.slots[1].cellTiles).toEqual(["wrong"]);
    expect(v.total).toBe(2);
  });

  it("needs at least one slot to be accepted", () => {
    const v = gradePrediction(increment, [], []);
    expect(v.accepted).toBe(false);
    expect(v.total).toBe(0);
  });

  it("reveals nothing unless asked", () => {
    const hidden = gradePrediction(increment, slots, [{ tape: "0000", result: "rej" }]);
    expect(JSON.stringify(hidden)).not.toContain("1100");
    expect(hidden.slots[0].actualTape).toBeUndefined();
    expect(hidden.slots[0].actualResult).toBeUndefined();

    const revealed = gradePrediction(increment, slots, [{ tape: "0000", result: "rej" }], {
      reveal: true,
    });
    expect(revealed.slots[0]).toMatchObject({ actualTape: "1100", actualResult: "halt" });
  });
});
