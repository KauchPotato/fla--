import { beforeEach, describe, expect, it } from "vitest";
import type { State, Transition } from "~/engine/types";
import { generateCode } from "~/store/codegen";
import { loadMachine, machine, source, setVariant, updateFromSource } from "~/store/machineStore";

const emptyState: State = {
  id: "old-q0",
  label: "q0",
  x: 321,
  y: 123,
  isStart: true,
  isAccept: false,
  isReject: false,
};

beforeEach(() => {
  loadMachine({ states: [], transitions: [] });
});

describe("compiler parser to machine store integration", () => {
  it("lowers generated multi-tape code and preserves positions by label", () => {
    loadMachine({ states: [emptyState], transitions: [] });
    const states: State[] = [
      { ...emptyState },
      { id: "q1", label: "q1", x: 500, y: 200, isStart: false, isAccept: true, isReject: false },
    ];
    const transitions: Transition[] = [
      {
        id: "t0",
        curr_state: "old-q0",
        next_state: "q1",
        input: ["a", "_"],
        output: ["b", "_"],
        direction: ["R", "S"],
      },
    ];
    const generated = generateCode(states, transitions, ["a", "b"], "_", "multi-tape", 2);

    updateFromSource(generated, true);

    expect(source()).toBe(generated);
    expect(machine.variant).toBe("multi-tape");
    expect(machine.tapeCount).toBe(2);
    expect(machine.states.map((state) => state.label)).toEqual(["q0", "q1"]);
    expect(machine.states[0]).toMatchObject({ x: 321, y: 123, isStart: true });
    expect(machine.states[1].isAccept).toBe(true);
    expect(machine.transitions).toHaveLength(1);
    expect(machine.transitions[0]).toMatchObject({
      curr_state: "0",
      next_state: "1",
      input: ["a", "_"],
      output: ["b", "_"],
      direction: ["R", "S"],
    });
    expect(machine.tapeAlphabet).toEqual(["_", "a", "b"]);
  });

  it("loads nondeterministic machines with multiple accepting states", () => {
    const states: State[] = [
      { id: "q0", label: "q0", x: 0, y: 0, isStart: true, isAccept: false, isReject: false },
      { id: "q1", label: "q1", x: 100, y: 0, isStart: false, isAccept: true, isReject: false },
      { id: "q2", label: "q2", x: 200, y: 0, isStart: false, isAccept: true, isReject: false },
    ];
    const generated = generateCode(states, [], ["a"], "_", "nondeterministic", 1);

    updateFromSource(generated, true);

    expect(machine.variant).toBe("nondeterministic");
    expect(machine.states.filter((state) => state.isAccept).map((state) => state.label)).toEqual(["q1", "q2"]);
  });
});

describe("setVariant keeps user source text intact", () => {
  it("patches the variant line in place without regenerating the file", () => {
    const userSource = [
      "### my machine",
      "setVariant(single-tape);",
      "setAlpha(a);",
      "setBlank(_);",
      "makeStates(q0,q1);",
      "makeInit(q0);",
      "makeAccept(q1);",
      "makeTransitions(q0, a -> q1, _, R);",
    ].join("\n");
    updateFromSource(userSource, true);
    expect(machine.states).toHaveLength(2);

    setVariant("computational");

    expect(machine.variant).toBe("computational");
    expect(source()).toBe(userSource.replace("setVariant(single-tape);", "setVariant(computational);"));
    expect(machine.transitions).toHaveLength(1);
  });

  it("preserves unparsed source (tests section, syntax errors) when switching variant", () => {
    const userSource = [
      "setVariant(single-tape);",
      "setAlpha(a);",
      "makeStates(q0,q1);",
      "makeInit(q0);",
      "makeAccept(q1);",
      "makeTransitions(q0, a -> q1, _, R);",
      "",
      "#tests",
      "maketest(a, accept);",
    ].join("\n");
    updateFromSource(userSource, true);
    // Diagram updates even with errors — errors don't block diagram building
    expect(machine.states.length).toBeGreaterThan(0);

    setVariant("computational");

    expect(machine.variant).toBe("computational");
    expect(source()).toBe(userSource.replace("setVariant(single-tape);", "setVariant(computational);"));
    expect(source()).toContain("#tests");
  });

  it("inserts the tape count line after setVariant when switching to multi-tape", () => {
    const userSource = [
      "setVariant(single-tape);",
      "setAlpha(a);",
      "makeStates(q0);",
      "makeInit(q0);",
    ].join("\n");
    updateFromSource(userSource, true);

    setVariant("multi-tape");

    expect(machine.variant).toBe("multi-tape");
    expect(machine.tapeCount).toBe(2);
    expect(source().split("\n").slice(0, 2)).toEqual([
      "setVariant(multi-tape);",
      "setTapeCount(2);",
    ]);
  });

  it("drops the tape count line when switching to a single-tape variant", () => {
    const states: State[] = [
      { id: "q0", label: "q0", x: 0, y: 0, isStart: true, isAccept: false, isReject: false },
    ];
    updateFromSource(generateCode(states, [], ["a"], "_", "multi-tape", 2), true);
    expect(source()).toContain("setTapeCount(2);");

    setVariant("computational");

    expect(machine.variant).toBe("computational");
    expect(source()).not.toContain("setTapeCount");
    expect(source()).toContain("setVariant(computational);");
  });
});