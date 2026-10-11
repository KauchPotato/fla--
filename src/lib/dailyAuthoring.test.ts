import { describe, it, expect } from "vitest";
import {
  describeTransition,
  generateBuildPuzzle,
  generateSlots,
  machineFromSource,
  transitionsUsedBy,
} from "./dailyAuthoring";
import { gradeAgainstProblem } from "~/engine/grader";
import type { ProblemDefinition } from "~/engine/problemTypes";

const INCREMENT = `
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
`;

const EVEN_ONES = `
setVariant(single-tape);
setAlpha(0,1);
setBlank(_);
makeStates(q0,q1,qYes,qNo);
makeInit(q0);
makeAccept(qYes);
makeReject(qNo);
makeTransitions(q0, 0 -> q0, 0, R);
makeTransitions(q0, 1 -> q1, 1, R);
makeTransitions(q0, _ -> qYes, _, R);
makeTransitions(q1, 0 -> q1, 0, R);
makeTransitions(q1, 1 -> q0, 1, R);
makeTransitions(q1, _ -> qNo, _, R);
`;

// Complete by the analyzer's rules, but walks off the end of "0" forever.
const RUNS_FOREVER = `
setVariant(single-tape);
setAlpha(0,1);
setBlank(_);
makeStates(q0,qYes);
makeInit(q0);
makeAccept(qYes);
makeTransitions(q0, 0 -> q0, 0, R);
makeTransitions(q0, 1 -> qYes, 1, R);
makeTransitions(q0, _ -> q0, _, R);
`;

// Two rules answer (q0, 1): legal, and ambiguous, only under nondeterminism.
const AMBIGUOUS = `
setVariant(nondeterministic);
setAlpha(0,1);
setBlank(_);
makeStates(q0,qA,qB,qYes);
makeInit(q0);
makeAccept(qYes);
makeTransitions(q0, 1 -> qA, 1, R);
makeTransitions(q0, 1 -> qB, 1, R);
makeTransitions(q0, 0 -> qYes, 0, R);
makeTransitions(q0, _ -> qYes, _, R);
makeTransitions(qA, 0 -> qYes, 0, R);
makeTransitions(qA, 1 -> qYes, 1, R);
makeTransitions(qA, _ -> qYes, _, R);
makeTransitions(qB, 0 -> qYes, 0, R);
makeTransitions(qB, 1 -> qYes, 1, R);
makeTransitions(qB, _ -> qYes, _, R);
`;

describe("machineFromSource", () => {
  it("compiles a valid program and keeps the blank for round-tripping", () => {
    const { machine, errors } = machineFromSource(INCREMENT);
    expect(machine).not.toBeNull();
    expect(machine!.blank).toBe("_");
    expect(machine!.variant).toBe("computational");
    expect(machine!.states).toHaveLength(3);
    // Well-formedness notes are surfaced, not swallowed.
    expect(Array.isArray(errors)).toBe(true);
  });

  it("reports syntax problems instead of returning a half machine", () => {
    const { machine, errors } = machineFromSource("setVariant(");
    expect(machine).toBeNull();
    expect(errors.length).toBeGreaterThan(0);
  });

  it("flags a program whose settings arrive too late", () => {
    const { machine, errors } = machineFromSource(`
makeStates(q0);
setVariant(single-tape);
`);
    expect(machine).toBeNull();
    expect(errors.join(" ")).toMatch(/before/i);
  });
});

describe("describeTransition", () => {
  it("reads like the DSL so the admin can recognise it", () => {
    const { machine } = machineFromSource(INCREMENT);
    const t = machine!.transitions[2];
    expect(describeTransition(machine!, t)).toBe("qscan, _ → qcarry, _, L");
  });
});

describe("transitionsUsedBy", () => {
  it("collects the rules a run actually fires", () => {
    const { machine } = machineFromSource(INCREMENT);
    const used = transitionsUsedBy(machine!, ["1011"]);
    // scan twice over 1 and 0, out to the blank, carry two ones, flip the zero.
    expect(used.size).toBeGreaterThan(0);
    expect(used.has(machine!.transitions[2].id)).toBe(true); // qscan,_ → qcarry
    expect(used.has(machine!.transitions[4].id)).toBe(true); // qcarry,0 → qhalt
  });

  it("never sees a rule that the inputs do not reach", () => {
    const { machine } = machineFromSource(EVEN_ONES);
    const unused = machine!.transitions[3]; // q1,0 → q1 — no observation with a 0 after a 1
    expect(transitionsUsedBy(machine!, ["1", "00"]).has(unused.id)).toBe(false);
    expect(transitionsUsedBy(machine!, ["101"]).has(unused.id)).toBe(true);
  });
});

describe("generateSlots", () => {
  it("records what the hidden machine actually does", () => {
    const { machine } = machineFromSource(INCREMENT);
    const { slots, errors } = generateSlots(machine!, ["1011", "111", ""]);
    expect(errors).toEqual([]);
    expect(slots).toEqual([
      { input: "1011", expectedTape: "1100", expected: "halt" },
      { input: "111", expectedTape: "1000", expected: "halt" },
      { input: "", expectedTape: "1", expected: "halt" },
    ]);
  });

  it("rejects an input that never halts — it is not a guessable answer", () => {
    const { machine } = machineFromSource(RUNS_FOREVER);
    const { slots, errors } = generateSlots(machine!, ["0"]);
    expect(slots).toEqual([]);
    expect(errors.join(" ")).toContain("does not halt");
  });

  it("rejects repeats and oversized inputs", () => {
    const { machine } = machineFromSource(INCREMENT);
    expect(generateSlots(machine!, ["11", "11"]).errors.join(" ")).toContain("repeated");
    expect(generateSlots(machine!, ["1".repeat(40)]).errors.join(" ")).toContain("at most 32");
    expect(generateSlots(machine!, []).errors.join(" ")).toContain("at least one");
    const many = Array.from({ length: 9 }, (_, i) => String(i % 2) + "1".repeat(i));
    expect(generateSlots(machine!, many).errors.join(" ")).toContain("at most 8");
  });
});

describe("generateBuildPuzzle", () => {
  const options = {
    publicInputs: ["00", "1"],
    privateInputs: ["101", "111"],
    hiddenRefs: [] as string[],
  };

  function evenOnes() {
    return machineFromSource(EVEN_ONES).machine!;
  }

  it("turns observations into public and private cases the reference passes", () => {
    const machine = evenOnes();
    const result = generateBuildPuzzle(machine, { ...options, hiddenRefs: [] });
    expect(result.errors).toEqual([]);
    expect(result.cases.map((c) => c.visibility)).toEqual([
      "public", "public", "private", "private",
    ]);
    expect(result.cases[0]).toMatchObject({ input: "00", expectedOutput: "00", expected: "acc" });
    expect(result.cases[3]).toMatchObject({ input: "111", expectedOutput: "111", expected: "rej" });
  });

  it("names each case by what it shows, so the panel reads like a table", () => {
    const result = generateBuildPuzzle(evenOnes(), { ...options, hiddenRefs: [] });
    expect(result.cases[1].name).toBe("1 → 1");
  });

  it("removes the hidden rules from the starter and keeps the rest", () => {
    const machine = evenOnes();
    const hidden = machine.transitions[1]; // q0, 1 -> q1
    const result = generateBuildPuzzle(machine, {
      ...options,
      hiddenRefs: [hidden.id],
    });
    expect(result.errors).toEqual([]);
    expect(result.starterSource).not.toContain("q0, 1 -> q1");
    expect(result.starterSource).toContain("q0, 0 -> q0");
    expect(result.starterSource).toContain("makeStates(q0,q1,qYes,qNo)");
  });

  it("warns when a hidden rule never fires in any observation", () => {
    const machine = evenOnes();
    const neverUsed = machine.transitions[3]; // q1, 0 -> q1
    const result = generateBuildPuzzle(machine, {
      publicInputs: ["00", "1"],
      privateInputs: [],
      hiddenRefs: [neverUsed.id],
    });
    expect(result.warnings.join(" ")).toContain("never fires");
    expect(result.warnings.join(" ")).toContain("q1, 0 → q1");
  });

  it("stays quiet once an observation reaches the rule", () => {
    const machine = evenOnes();
    const result = generateBuildPuzzle(machine, {
      ...options,
      hiddenRefs: [machine.transitions[3].id],
    });
    expect(result.warnings).toEqual([]);
  });

  it("warns when two hidden rules answer the same (state, symbol)", () => {
    const { machine, errors } = machineFromSource(AMBIGUOUS);
    expect(machine).not.toBeNull();
    if (!machine) throw new Error(errors.join(" | "));
    const both = machine.transitions.filter(
      (t) => t.curr_state === machine.states[0].id && t.input[0] === "1",
    );
    expect(both).toHaveLength(2);
    const result = generateBuildPuzzle(machine, {
      publicInputs: ["1"],
      privateInputs: [],
      hiddenRefs: both.map((t) => t.id),
    });
    expect(result.warnings.join(" ")).toContain("more than one valid answer");
  });

  it("rejects hidden refs that are not in the machine", () => {
    const result = generateBuildPuzzle(evenOnes(), {
      ...options,
      hiddenRefs: ["99"],
    });
    expect(result.errors.join(" ")).toContain("not in the machine");
  });

  it("requires at least one shown observation", () => {
    const result = generateBuildPuzzle(evenOnes(), {
      publicInputs: [],
      privateInputs: ["1"],
      hiddenRefs: [],
    });
    expect(result.errors.join(" ")).toContain("at least one shown observation");
  });

  it("a correct completion is accepted and a wrong one is not", () => {
    const machine = evenOnes();
    const generated = generateBuildPuzzle(machine, { ...options, hiddenRefs: [machine.transitions[1].id] });
    const definition: ProblemDefinition = {
      slug: "generated",
      title: "generated",
      difficulty: "medium",
      statement: "",
      variant: machine.variant,
      tapeCount: machine.tapeCount,
      starterSource: generated.starterSource,
      cases: generated.cases,
      constraints: {},
      isBuiltin: false,
      authorUserId: null,
    };

    expect(gradeAgainstProblem(definition, machine).accepted).toBe(true);

    // The same puzzle with the toggling rule wired the wrong way round.
    const swapped = machineFromSource(EVEN_ONES.replace("q1, 1 -> q0", "q1, 1 -> q1"));
    const wrong = gradeAgainstProblem(definition, swapped.machine!);
    expect(wrong.accepted).toBe(false);
    expect(wrong.passed).toBeLessThan(wrong.total);
  });
});
