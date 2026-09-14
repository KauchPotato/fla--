import { describe, it, expect } from "vitest";
import { runTests } from "./marker";
import type { MarkerTestResult } from "./marker";
import type { TuringMachine } from "./types";
import type { TestCase } from "../components/TestModal";

// Helper: build a minimal single-tape TM
function makeMachine(opts: {
  states: { id: string; label: string; isStart?: boolean; isAccept?: boolean; isReject?: boolean }[];
  transitions: { curr: string; input: string[]; next: string; output: string[]; direction: string[] }[];
  tapeCount?: number;
}): TuringMachine {
  return {
    states: opts.states.map((s) => ({
      id: s.id,
      label: s.label,
      x: 0,
      y: 0,
      isStart: !!s.isStart,
      isAccept: !!s.isAccept,
      isReject: !!s.isReject,
    })),
    transitions: opts.transitions.map((t, i) => ({
      id: i.toString(),
      curr_state: t.curr,
      input: t.input,
      next_state: t.next,
      output: t.output,
      direction: t.direction,
    })),
    tape: [],
    inputAlphabet: ["0", "1"],
    tapeAlphabet: ["0", "1", "_"],
    variant: opts.tapeCount && opts.tapeCount > 1 ? "multi-tape" : "single-tape",
    tapeCount: opts.tapeCount ?? 1,
  };
}

function makeTest(overrides: Partial<TestCase> & { input: string; expected: TestCase["expected"] }): TestCase {
  return {
    id: overrides.id ?? "0",
    name: overrides.name ?? "test",
    input: overrides.input,
    expectedOutput: overrides.expectedOutput ?? "",
    expected: overrides.expected,
    cutoff: overrides.cutoff ?? 0,
  };
}

// ─── Accept / Reject / Halt ───────────────────────────────────────────────────

describe("runTests — result classification", () => {
  // q0 --1/R--> q1 (accept): accepts input "1"
  const acceptMachine = makeMachine({
    states: [
      { id: "q0", label: "q0", isStart: true },
      { id: "q1", label: "q1", isAccept: true },
    ],
    transitions: [
      { curr: "q0", input: ["1"], next: "q1", output: ["1"], direction: ["R"] },
    ],
  });

  it("classifies accepted input as acc", () => {
    const results = runTests(acceptMachine, [makeTest({ input: "1", expected: "acc" })]);
    expect(results).toHaveLength(1);
    expect(results[0].passed).toBe(true);
    expect(results[0].actualResult).toBe("acc");
    expect(results[0].reason).toBe("ok");
  });

  it("detects result mismatch when expecting rej but machine accepts", () => {
    const results = runTests(acceptMachine, [makeTest({ input: "1", expected: "rej" })]);
    expect(results[0].passed).toBe(false);
    expect(results[0].reason).toBe("result_mismatch");
    expect(results[0].actualResult).toBe("acc");
  });

  // q0 --1/R--> q_rej (reject)
  const rejectMachine = makeMachine({
    states: [
      { id: "q0", label: "q0", isStart: true },
      { id: "qr", label: "qr", isReject: true },
    ],
    transitions: [
      { curr: "q0", input: ["1"], next: "qr", output: ["1"], direction: ["R"] },
    ],
  });

  it("classifies rejected input as rej", () => {
    const results = runTests(rejectMachine, [makeTest({ input: "1", expected: "rej" })]);
    expect(results[0].passed).toBe(true);
    expect(results[0].actualResult).toBe("rej");
  });

  // q0 --0/R--> q0, q0 --_/R--> q0 (loop forever on "0")
  const loopMachine = makeMachine({
    states: [
      { id: "q0", label: "q0", isStart: true },
    ],
    transitions: [
      { curr: "q0", input: ["0"], next: "q0", output: ["0"], direction: ["R"] },
      { curr: "q0", input: ["_"], next: "q0", output: ["_"], direction: ["R"] },
    ],
  });

  it("classifies looping machine as cutoff", () => {
    const results = runTests(loopMachine, [makeTest({ input: "0", expected: "cut", cutoff: 50 })]);
    expect(results[0].passed).toBe(true);
    expect(results[0].actualResult).toBe("cut");
    expect(results[0].cutoff).toBe(true);
  });

  // Machine with no transition for input "1" — halts at start
  const haltMachine = makeMachine({
    states: [
      { id: "q0", label: "q0", isStart: true },
    ],
    transitions: [],
  });

  it("classifies immediate halt (no transitions) as halt", () => {
    const results = runTests(haltMachine, [makeTest({ input: "1", expected: "halt" })]);
    expect(results[0].passed).toBe(true);
    expect(results[0].actualResult).toBe("halt");
  });
});

// ─── Tape comparison ──────────────────────────────────────────────────────────

describe("runTests — tape comparison", () => {
  // q0 --1/R,write-0--> q1 (accept): flips "1" to "0"
  const flipMachine = makeMachine({
    states: [
      { id: "q0", label: "q0", isStart: true },
      { id: "q1", label: "q1", isAccept: true },
    ],
    transitions: [
      { curr: "q0", input: ["1"], next: "q1", output: ["0"], direction: ["R"] },
    ],
  });

  it("passes when expected output matches actual tape", () => {
    const results = runTests(flipMachine, [
      makeTest({ input: "1", expectedOutput: "0", expected: "acc" }),
    ]);
    expect(results[0].passed).toBe(true);
    expect(results[0].actualTapes[0]).toEqual(["0"]);
  });

  it("fails when expected output does not match tape", () => {
    const results = runTests(flipMachine, [
      makeTest({ input: "1", expectedOutput: "1", expected: "acc" }),
    ]);
    expect(results[0].passed).toBe(false);
    expect(results[0].reason).toBe("mismatch");
  });

  it("treats empty expectedOutput as skip (any tape matches)", () => {
    const results = runTests(flipMachine, [
      makeTest({ input: "1", expectedOutput: "", expected: "acc" }),
    ]);
    expect(results[0].passed).toBe(true);
  });

  it("treats * expectedOutput as skip (any tape matches)", () => {
    // The testParser converts "*" to "", but runTests sees ""
    const results = runTests(flipMachine, [
      makeTest({ input: "1", expectedOutput: "", expected: "acc" }),
    ]);
    expect(results[0].passed).toBe(true);
  });
});

// ─── Cutoff boundary ──────────────────────────────────────────────────────────

describe("runTests — cutoff boundary", () => {
  // Machine that takes exactly N steps to accept
  // q0 --0/R--> q1 --_/R--> q2 (accept)
  const twoStepMachine = makeMachine({
    states: [
      { id: "q0", label: "q0", isStart: true },
      { id: "q1", label: "q1" },
      { id: "q2", label: "q2", isAccept: true },
    ],
    transitions: [
      { curr: "q0", input: ["0"], next: "q1", output: ["0"], direction: ["R"] },
      { curr: "q1", input: ["_"], next: "q2", output: ["_"], direction: ["R"] },
    ],
  });

  it("halts on the exact cutoff step and reports as accepted, not cutoff", () => {
    // Input "0" takes 1 step to reach q1, then 1 more to reach q2 — total 2 steps
    // With cutoff=2, it should accept on the boundary step
    const results = runTests(twoStepMachine, [
      makeTest({ input: "0", expected: "acc", cutoff: 2 }),
    ]);
    expect(results[0].passed).toBe(true);
    expect(results[0].actualResult).toBe("acc");
    expect(results[0].cutoff).toBe(false);
  });

  it("reports cutoff when machine needs more steps than allowed", () => {
    const results = runTests(twoStepMachine, [
      makeTest({ input: "0", expected: "cut", cutoff: 1 }),
    ]);
    expect(results[0].passed).toBe(true);
    expect(results[0].actualResult).toBe("cut");
    expect(results[0].cutoff).toBe(true);
  });
});

// ─── Multiple tests ───────────────────────────────────────────────────────────

describe("runTests — multiple test cases", () => {
  const machine = makeMachine({
    states: [
      { id: "q0", label: "q0", isStart: true },
      { id: "q1", label: "q1", isAccept: true },
      { id: "q2", label: "q2", isReject: true },
    ],
    transitions: [
      { curr: "q0", input: ["1"], next: "q1", output: ["1"], direction: ["R"] },
      { curr: "q0", input: ["0"], next: "q2", output: ["0"], direction: ["R"] },
    ],
  });

  it("runs all test cases and returns individual results", () => {
    const results = runTests(machine, [
      makeTest({ id: "t1", name: "accept 1", input: "1", expected: "acc" }),
      makeTest({ id: "t2", name: "reject 0", input: "0", expected: "rej" }),
      makeTest({ id: "t3", name: "no match", input: "1", expected: "rej" }),
    ]);
    expect(results).toHaveLength(3);
    expect(results[0].passed).toBe(true);
    expect(results[1].passed).toBe(true);
    expect(results[2].passed).toBe(false);
  });
});

// ─── Error handling ───────────────────────────────────────────────────────────

describe("runTests — error handling", () => {
  it("returns error result when machine has no start state", () => {
    const noStartMachine = makeMachine({
      states: [{ id: "q0", label: "q0" }], // no start
      transitions: [],
    });
    const results = runTests(noStartMachine, [
      makeTest({ input: "1", expected: "halt" }),
    ]);
    // Machine with no start state halts immediately at empty stateId
    expect(results[0]).toBeDefined();
    expect(results[0].steps).toBe(0);
  });

  it("returns empty result array for empty test list", () => {
    const machine = makeMachine({ states: [], transitions: [] });
    const results = runTests(machine, []);
    expect(results).toHaveLength(0);
  });
});

// ─── Steps and metadata ──────────────────────────────────────────────────────

describe("runTests — result metadata", () => {
  const machine = makeMachine({
    states: [
      { id: "q0", label: "q0", isStart: true },
      { id: "q1", label: "q1", isAccept: true },
    ],
    transitions: [
      { curr: "q0", input: ["1"], next: "q1", output: ["0"], direction: ["R"] },
    ],
  });

  it("records correct step count", () => {
    const results = runTests(machine, [makeTest({ input: "1", expected: "acc" })]);
    expect(results[0].steps).toBe(1);
  });

  it("records accept and reject state IDs", () => {
    const results = runTests(machine, [makeTest({ input: "1", expected: "acc" })]);
    expect(results[0].acceptStateId).toBe("q1");
  });

  it("records initial state ID", () => {
    const results = runTests(machine, [makeTest({ input: "1", expected: "acc" })]);
    expect(results[0].initialStateId).toBe("q0");
  });

  it("records final state name", () => {
    const results = runTests(machine, [makeTest({ input: "1", expected: "acc" })]);
    expect(results[0].finalStateName).toBe("q1");
  });
});
