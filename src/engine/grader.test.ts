import { describe, it, expect } from "vitest";
import { grade, parseSubmittedMachine, clampCutoff, MAX_CUTOFF } from "./grader";
import { joinTapes } from "./tapeText";
import type { TuringMachine } from "./types";
import type { TestCase } from "../components/TestModal";

function makeMachine(
  states: { id: string; label: string; isStart?: boolean; isAccept?: boolean; isReject?: boolean }[],
  transitions: { curr: string; input: string[]; next: string; output: string[]; direction: string[] }[],
): TuringMachine {
  return {
    states: states.map((s) => ({
      id: s.id,
      label: s.label,
      x: 0,
      y: 0,
      isStart: !!s.isStart,
      isAccept: !!s.isAccept,
      isReject: !!s.isReject,
    })),
    transitions: transitions.map((t, i) => ({
      id: String(i),
      curr_state: t.curr,
      input: t.input,
      next_state: t.next,
      output: t.output,
      direction: t.direction,
    })),
    tape: [],
    inputAlphabet: ["0", "1"],
    tapeAlphabet: ["0", "1", "_"],
    variant: "single-tape",
    tapeCount: 1,
  };
}

function makeCase(overrides: Partial<TestCase> & { input: string; expected: TestCase["expected"] }): TestCase {
  return {
    id: overrides.id ?? "0",
    name: overrides.name ?? "test",
    input: overrides.input,
    expectedOutput: overrides.expectedOutput ?? "",
    expected: overrides.expected,
    cutoff: overrides.cutoff ?? 0,
  };
}

// Accepts "1", rejects "0", writes a 0 over a 1.
const machine = makeMachine(
  [
    { id: "q0", label: "q0", isStart: true },
    { id: "q1", label: "q1", isAccept: true },
    { id: "q2", label: "q2", isReject: true },
  ],
  [
    { curr: "q0", input: ["1"], next: "q1", output: ["0"], direction: ["R"] },
    { curr: "q0", input: ["0"], next: "q2", output: ["0"], direction: ["R"] },
  ],
);

const passingPublic = [makeCase({ id: "p1", name: "accepts one", input: "1", expected: "acc" })];
const passingPrivate = [makeCase({ id: "h1", name: "rejects zero", input: "0", expected: "rej" })];

describe("grade — verdict", () => {
  it("accepts when every public and private case passes", () => {
    const v = grade(machine, passingPublic, passingPrivate);
    expect(v.accepted).toBe(true);
    expect(v.passed).toBe(2);
    expect(v.total).toBe(2);
    expect(v.notes).toEqual([]);
  });

  it("rejects when a hidden case fails, even with all public cases green", () => {
    const v = grade(machine, passingPublic, [
      makeCase({ id: "h1", name: "secret", input: "1", expectedOutput: "1", expected: "acc" }),
    ]);
    expect(v.accepted).toBe(false);
    expect(v.passed).toBe(1);
    expect(v.total).toBe(2);
    expect(v.cases[1].passed).toBe(false);
  });

  it("reports zero total and no acceptance for a problem with no cases", () => {
    const v = grade(machine, [], []);
    expect(v.accepted).toBe(false);
    expect(v.total).toBe(0);
    expect(v.notes.length).toBe(1);
  });
});

describe("grade — hidden case leakage", () => {
  const v = grade(machine, passingPublic, [makeCase({ id: "h1", name: "the answer is 0", input: "0", expected: "rej" })]);
  const hidden = v.cases[1];

  it("omits detail for private cases", () => {
    expect(hidden.detail).toBeUndefined();
  });

  it("does not echo the author's private case name", () => {
    expect(JSON.stringify(v)).not.toContain("the answer is 0");
  });

  it("still exposes enough to debug a hidden failure", () => {
    expect(hidden.name).toBe("HIDDEN CASE 1");
    expect(hidden.label).toBe("hidden-1");
    expect(hidden.hidden).toBe(true);
    expect(typeof hidden.steps).toBe("number");
  });

  it("keeps full detail on public cases", () => {
    expect(v.cases[0].detail).toMatchObject({
      input: "1",
      expected: "acc",
      actual: "acc",
      actualOutput: "0",
    });
  });
});

describe("grade — constraints", () => {
  const looping = makeMachine(
    [{ id: "q0", label: "q0", isStart: true }],
    [
      { curr: "q0", input: ["0"], next: "q0", output: ["0"], direction: ["R"] },
      { curr: "q0", input: ["_"], next: "q0", output: ["_"], direction: ["R"] },
    ],
  );

  it("fails a case that exceeds maxSteps", () => {
    const v = grade(looping, [makeCase({ input: "0", expected: "acc" })], [], { maxSteps: 50 });
    expect(v.accepted).toBe(false);
    expect(v.cases[0].reason).toBe("cutoff");
  });

  it("blocks acceptance on computational violations despite passing cases", () => {
    // Declares itself computational but has no q_halt and is not total.
    const v = grade({ ...machine, variant: "computational" }, passingPublic, passingPrivate);
    expect(v.accepted).toBe(false);
    expect(v.passed).toBe(2);
    expect(v.notes.join(" ")).toContain("q_halt");
  });

  it("blocks acceptance when the machine is not the required variant", () => {
    const v = grade(machine, passingPublic, passingPrivate, { requiredVariant: "multi-tape" });
    expect(v.accepted).toBe(false);
    expect(v.notes.join(" ")).toContain("multi-tape");
  });

  it("clamps an absurd maxSteps budget to the safety ceiling", () => {
    expect(clampCutoff(10_000_000, MAX_CUTOFF)).toBe(MAX_CUTOFF);
    expect(clampCutoff(0, MAX_CUTOFF)).toBe(MAX_CUTOFF);
    expect(clampCutoff(undefined, MAX_CUTOFF)).toBe(MAX_CUTOFF);
    expect(clampCutoff(5, MAX_CUTOFF)).toBe(5);
  });

  it("clamps an authored per-case cutoff down to the problem budget", () => {
    const v = grade(
      looping,
      [makeCase({ input: "0", expected: "acc", cutoff: 1_000_000 })],
      [],
      { maxSteps: 40 },
    );
    expect(v.cases[0].reason).toBe("cutoff");
    expect(v.cases[0].steps).toBeLessThanOrEqual(41);
  });
});

describe("parseSubmittedMachine", () => {
  const valid = {
    states: [
      { id: "q0", label: "q0", x: 0, y: 0, isStart: true, isAccept: false, isReject: false },
      { id: "q1", label: "q1", x: 0, y: 0, isStart: false, isAccept: true, isReject: false },
    ],
    transitions: [
      { id: "t0", curr_state: "q0", input: ["1"], next_state: "q1", output: ["1"], direction: ["R"] },
    ],
    inputAlphabet: ["1"],
    tapeAlphabet: ["1", "_"],
    blank: "_",
    variant: "single-tape",
    tapeCount: 1,
  };

  it("accepts a well-formed machine", () => {
    const r = parseSubmittedMachine(valid);
    expect(r.errors).toEqual([]);
    expect(r.machine?.states).toHaveLength(2);
    expect(r.machine?.tape).toEqual([]);
  });

  it("rejects non-objects and unknown variants", () => {
    expect(parseSubmittedMachine(null).machine).toBeNull();
    expect(parseSubmittedMachine("q0 -> q1").machine).toBeNull();
    expect(parseSubmittedMachine({ ...valid, variant: "telepathic" }).errors.join()).toContain("variant");
  });

  it("rejects transitions that reference undeclared states", () => {
    const r = parseSubmittedMachine({
      ...valid,
      transitions: [
        { id: "t0", curr_state: "q0", input: ["1"], next_state: "q9", output: ["1"], direction: ["R"] },
      ],
    });
    expect(r.machine).toBeNull();
    expect(r.errors.join()).toContain("declared states");
  });

  it("rejects multi-character symbols", () => {
    const r = parseSubmittedMachine({
      ...valid,
      transitions: [
        { id: "t0", curr_state: "q0", input: ["10"], next_state: "q1", output: ["1"], direction: ["R"] },
      ],
    });
    expect(r.machine).toBeNull();
    expect(r.errors.join()).toContain("single characters");
  });

  it("rejects oversized machines", () => {
    const huge = Array.from({ length: 100 }, (_, i) => ({
      id: `q${i}`, label: `q${i}`, x: 0, y: 0, isStart: i === 0, isAccept: false, isReject: false,
    }));
    expect(parseSubmittedMachine({ ...valid, states: huge }).machine).toBeNull();
  });

  it("defaults tapeCount when it is missing", () => {
    const noTapeCount = { ...valid };
    delete (noTapeCount as Record<string, unknown>).tapeCount;
    const r = parseSubmittedMachine(noTapeCount);
    expect(r.machine?.tapeCount).toBe(1);
  });
});

describe("joinTapes", () => {
  it("joins per-tape symbols and separates tapes with |", () => {
    expect(joinTapes([["1", "0"], ["a"]])).toBe("10|a");
    expect(joinTapes([[]])).toBe("");
  });
});
