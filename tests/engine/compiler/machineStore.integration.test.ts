import { beforeEach, describe, expect, it } from "vitest";
import type { State, Transition } from "~/engine/types";
import { generateCode } from "~/store/codegen";
import { loadMachine, machine, source, updateFromSource } from "~/store/machineStore";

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