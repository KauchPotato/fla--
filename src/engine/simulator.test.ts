import { describe, it, expect } from "vitest";
import {
  initialConfiguration,
  step,
  stepAll,
  run,
  computeComplexity,
  buildComputationTree,
  isAccepted,
  bfsFlatten,
} from "./simulator";
import { isNondeterministicVariant } from "./tmUtils";
import type { TuringMachine, Configuration, State, Transition } from "./types";

// ─── Helpers ─────────────────────────────────────────────────────────────────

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
    variant: (opts.tapeCount ?? 1) > 1 ? "multi-tape" : "single-tape",
    tapeCount: opts.tapeCount ?? 1,
  };
}

// ─── initialConfiguration ────────────────────────────────────────────────────

describe("initialConfiguration", () => {
  const machine = makeMachine({
    states: [
      { id: "q0", label: "q0", isStart: true },
      { id: "q1", label: "q1", isAccept: true },
    ],
    transitions: [],
  });

  it("sets the start state", () => {
    const config = initialConfiguration(machine, "101");
    expect(config.stateId).toBe("q0");
  });

  it("places input on tape 0", () => {
    const config = initialConfiguration(machine, "101");
    expect(config.tapes[0].content).toEqual(["1", "0", "1"]);
    expect(config.tapes[0].headIndex).toBe(0);
  });

  it("starts at step 0, not halted", () => {
    const config = initialConfiguration(machine, "101");
    expect(config.step).toBe(0);
    expect(config.halted).toBe(false);
    expect(config.accepted).toBe(false);
  });

  it("handles empty input by placing BLANK", () => {
    const config = initialConfiguration(machine, "");
    expect(config.tapes[0].content).toEqual(["_"]);
  });

  it("creates multiple tapes for multi-tape machines", () => {
    const multiMachine = makeMachine({
      states: [{ id: "q0", label: "q0", isStart: true }],
      transitions: [],
      tapeCount: 3,
    });
    const config = initialConfiguration(multiMachine, "10");
    expect(config.tapes).toHaveLength(3);
    expect(config.tapes[0].content).toEqual(["1", "0"]);
    expect(config.tapes[1].content).toEqual(["_"]);
    expect(config.tapes[2].content).toEqual(["_"]);
  });

  it("halts immediately if no start state exists", () => {
    const noStart = makeMachine({
      states: [{ id: "q0", label: "q0" }], // no isStart
      transitions: [],
    });
    const config = initialConfiguration(noStart, "1");
    expect(config.stateId).toBe("");
    expect(config.halted).toBe(true);
  });
});

// ─── step / stepAll ──────────────────────────────────────────────────────────

describe("step / stepAll", () => {
  // Simple machine: q0 reads "1", writes "0", moves R, goes to q1 (accept)
  const machine = makeMachine({
    states: [
      { id: "q0", label: "q0", isStart: true },
      { id: "q1", label: "q1", isAccept: true },
    ],
    transitions: [
      { curr: "q0", input: ["1"], next: "q1", output: ["0"], direction: ["R"] },
    ],
  });

  it("steps to the next configuration", () => {
    const config = initialConfiguration(machine, "1");
    const next = step(machine, config);
    expect(next).not.toBeNull();
    expect(next!.stateId).toBe("q1");
    expect(next!.tapes[0].content).toEqual(["0"]);
    expect(next!.tapes[0].headIndex).toBe(1);
    expect(next!.step).toBe(1);
  });

  it("halts when no transition matches", () => {
    const config = initialConfiguration(machine, "0"); // no transition for "0"
    const next = step(machine, config);
    expect(next).not.toBeNull();
    expect(next!.halted).toBe(true);
    expect(next!.accepted).toBe(false); // q0 is not accept
  });

  it("marks accepted when halting in an accept state", () => {
    const config = initialConfiguration(machine, "1");
    const next = step(machine, config);
    expect(next!.stateId).toBe("q1");
    // After stepping to q1 (accept), no further transitions — halting in accept
    const nextNext = step(machine, next!);
    expect(nextNext!.halted).toBe(true);
    expect(nextNext!.accepted).toBe(true);
  });

  it("returns null from step when already halted", () => {
    const halted: Configuration = {
      stateId: "q0",
      tapes: [{ content: ["1"], headIndex: 0 }],
      step: 0,
      halted: true,
    };
    expect(step(machine, halted)).toBeNull();
  });

  it("returns empty array from stepAll when halted", () => {
    const halted: Configuration = {
      stateId: "q0",
      tapes: [{ content: ["1"], headIndex: 0 }],
      step: 0,
      halted: true,
    };
    expect(stepAll(machine, halted)).toHaveLength(0);
  });
});

// ─── Move directions ─────────────────────────────────────────────────────────

describe("step — move directions", () => {
  it("moves head right (R)", () => {
    const machine = makeMachine({
      states: [
        { id: "q0", label: "q0", isStart: true },
        { id: "q1", label: "q1" },
      ],
      transitions: [
        { curr: "q0", input: ["1"], next: "q1", output: ["1"], direction: ["R"] },
      ],
    });
    const config = initialConfiguration(machine, "10");
    const next = step(machine, config);
    expect(next!.tapes[0].headIndex).toBe(1);
  });

  it("moves head left (L) and grows tape when needed", () => {
    const machine = makeMachine({
      states: [
        { id: "q0", label: "q0", isStart: true },
        { id: "q1", label: "q1" },
      ],
      transitions: [
        { curr: "q0", input: ["1"], next: "q1", output: ["1"], direction: ["L"] },
      ],
    });
    const config = initialConfiguration(machine, "1");
    const next = step(machine, config);
    // Moving left from index 0 should prepend blank
    expect(next!.tapes[0].content[0]).toBe("_");
    expect(next!.tapes[0].headIndex).toBe(0);
  });

  it("stays (S) does not move head", () => {
    const machine = makeMachine({
      states: [
        { id: "q0", label: "q0", isStart: true },
        { id: "q1", label: "q1" },
      ],
      transitions: [
        { curr: "q0", input: ["1"], next: "q1", output: ["1"], direction: ["S"] },
      ],
    });
    const config = initialConfiguration(machine, "1");
    const next = step(machine, config);
    expect(next!.tapes[0].headIndex).toBe(0);
  });

  it("applies multi-step move sequence (RR)", () => {
    const machine = makeMachine({
      states: [
        { id: "q0", label: "q0", isStart: true },
        { id: "q1", label: "q1" },
      ],
      transitions: [
        { curr: "q0", input: ["1"], next: "q1", output: ["1"], direction: ["RR"] },
      ],
    });
    const config = initialConfiguration(machine, "100");
    const next = step(machine, config);
    expect(next!.tapes[0].headIndex).toBe(2);
  });
});

// ─── run ─────────────────────────────────────────────────────────────────────

describe("run", () => {
  // Binary increment: flip 1→0 moving R, first 0→1 and accept
  const incrementMachine = makeMachine({
    states: [
      { id: "q0", label: "q0", isStart: true },
      { id: "q1", label: "q1", isAccept: true },
    ],
    transitions: [
      { curr: "q0", input: ["1"], next: "q0", output: ["0"], direction: ["R"] },
      { curr: "q0", input: ["0"], next: "q1", output: ["1"], direction: ["R"] },
      { curr: "q0", input: ["_"], next: "q1", output: ["1"], direction: ["R"] },
    ],
  });

  it("runs a machine to completion", () => {
    const result = run(incrementMachine, "011");
    expect(result.accepted).toBe(true);
    // Input "011": step 0 reads "0", writes "1", moves to q1 (accept), then halts — 1 transition taken
    expect(result.steps).toBe(1);
    expect(result.configurations.length).toBe(3); // initial + transition to q1 + halted-at-q1
  });

  it("records all configurations", () => {
    const result = run(incrementMachine, "1");
    // step 0: q0 reads "1", writes "0", R → still q0
    // step 1: q0 reads "_", writes "1", R → q1 (accept)
    // step 2: q1 has no transition for "_", halts
    expect(result.configurations).toHaveLength(4); // initial + 3 steps
    expect(result.configurations[0].step).toBe(0);
    expect(result.configurations[1].step).toBe(1);
    expect(result.configurations[2].step).toBe(2);
  });

  it("respects maxSteps limit", () => {
    // Loop machine
    const looper = makeMachine({
      states: [{ id: "q0", label: "q0", isStart: true }],
      transitions: [
        { curr: "q0", input: ["0"], next: "q0", output: ["0"], direction: ["R"] },
        { curr: "q0", input: ["_"], next: "q0", output: ["_"], direction: ["R"] },
      ],
    });
    const result = run(looper, "0", 10);
    // Should stop after 10 steps
    expect(result.steps).toBeLessThanOrEqual(11); // may take one extra boundary step
    expect(result.accepted).toBe(false);
  });

  it("reports accepted for accept-state halt", () => {
    const machine = makeMachine({
      states: [
        { id: "q0", label: "q0", isStart: true },
        { id: "q1", label: "q1", isAccept: true },
      ],
      transitions: [
        { curr: "q0", input: ["1"], next: "q1", output: ["1"], direction: ["R"] },
      ],
    });
    const result = run(machine, "1");
    expect(result.accepted).toBe(true);
    expect(result.steps).toBe(1); // one step: q0 → q1, then halts
  });

  it("tracks maxTapeLength", () => {
    const machine = makeMachine({
      states: [
        { id: "q0", label: "q0", isStart: true },
        { id: "q1", label: "q1" },
        { id: "q2", label: "q2", isAccept: true },
      ],
      transitions: [
        { curr: "q0", input: ["1"], next: "q1", output: ["1"], direction: ["R"] },
        { curr: "q1", input: ["_"], next: "q2", output: ["_"], direction: ["R"] },
      ],
    });
    const result = run(machine, "1");
    expect(result.maxTapeLength).toBeGreaterThanOrEqual(1);
  });
});

// ─── computeComplexity ───────────────────────────────────────────────────────

describe("computeComplexity", () => {
  it("returns zeros for empty configurations", () => {
    const result = computeComplexity([]);
    expect(result.timeComplexity).toBe(0);
    expect(result.spaceComplexity).toBe(0);
    expect(result.spacePerTape).toEqual([]);
    expect(result.haltedByStepLimit).toBe(false);
  });

  it("computes time complexity from final step count", () => {
    const configs: Configuration[] = [
      { stateId: "q0", tapes: [{ content: ["1"], headIndex: 0 }], step: 0, halted: false },
      { stateId: "q1", tapes: [{ content: ["0"], headIndex: 1 }], step: 1, halted: false },
      { stateId: "q2", tapes: [{ content: ["0"], headIndex: 2 }], step: 2, halted: true },
    ];
    const result = computeComplexity(configs);
    expect(result.timeComplexity).toBe(2);
  });

  it("computes space complexity from unique visited cells", () => {
    const configs: Configuration[] = [
      { stateId: "q0", tapes: [{ content: ["1", "0", "1"], headIndex: 0 }], step: 0, halted: false },
      { stateId: "q1", tapes: [{ content: ["0", "0", "1"], headIndex: 1 }], step: 1, halted: false },
      { stateId: "q2", tapes: [{ content: ["0", "1", "1"], headIndex: 2 }], step: 2, halted: true },
    ];
    const result = computeComplexity(configs);
    expect(result.spacePerTape).toEqual([3]); // visited indices 0, 1, 2
    expect(result.spaceComplexity).toBe(3);
  });

  it("computes per-tape space for multi-tape machines", () => {
    const configs: Configuration[] = [
      {
        stateId: "q0",
        tapes: [
          { content: ["1"], headIndex: 0 },
          { content: ["_"], headIndex: 0 },
        ],
        step: 0,
        halted: false,
      },
      {
        stateId: "q1",
        tapes: [
          { content: ["0"], headIndex: 1 },
          { content: ["1"], headIndex: 1 },
        ],
        step: 1,
        halted: true,
      },
    ];
    const result = computeComplexity(configs);
    expect(result.spacePerTape).toEqual([2, 2]); // tape 0: indices 0,1; tape 1: indices 0,1
    expect(result.spaceComplexity).toBe(4);
  });

  it("detects haltedByStepLimit", () => {
    const configs: Configuration[] = [
      { stateId: "q0", tapes: [{ content: ["1"], headIndex: 0 }], step: 0, halted: false },
      { stateId: "q0", tapes: [{ content: ["1"], headIndex: 1 }], step: 10, halted: false },
    ];
    const result = computeComplexity(configs, 10);
    expect(result.haltedByStepLimit).toBe(true);
  });

  it("does not flag haltedByStepLimit when machine halted", () => {
    const configs: Configuration[] = [
      { stateId: "q0", tapes: [{ content: ["1"], headIndex: 0 }], step: 0, halted: false },
      { stateId: "q1", tapes: [{ content: ["0"], headIndex: 1 }], step: 10, halted: true },
    ];
    const result = computeComplexity(configs, 10);
    expect(result.haltedByStepLimit).toBe(false);
  });
});

// ─── Computational halt semantics ────────────────────────────────────────────

describe("computational halt semantics", () => {
  // q0 on "1" → q_halt (write "0", L); q_halt also has a defined self-transition
  // that must never fire because the machine halts on entering q_halt.
  const machine: TuringMachine = {
    states: [
      { id: "q0", label: "q0", x: 0, y: 0, isStart: true, isAccept: false, isReject: false },
      { id: "qh", label: "qhalt", x: 0, y: 0, isStart: false, isAccept: false, isReject: false, isHalt: true },
    ],
    transitions: [
      { id: "0", curr_state: "q0", input: ["1"], next_state: "qh", output: ["0"], direction: ["L"] },
      { id: "1", curr_state: "qh", input: ["0"], next_state: "qh", output: ["1"], direction: ["R"] },
    ],
    tape: [],
    inputAlphabet: ["0", "1"],
    tapeAlphabet: ["_", "0", "1"],
    variant: "computational",
    tapeCount: 1,
  };

  it("halts immediately upon entering the halt state", () => {
    const config = initialConfiguration(machine, "1");
    const next = step(machine, config);
    expect(next!.stateId).toBe("qh");
    expect(next!.halted).toBe(true);
    expect(next!.accepted).toBe(false);
  });

  it("does not fire transitions out of the halt state", () => {
    const config = initialConfiguration(machine, "1");
    const arrived = step(machine, config)!;
    expect(step(machine, arrived)).toBeNull();
    expect(stepAll(machine, arrived)).toHaveLength(0);
  });

  it("run stops at the halt state with the output on the tape", () => {
    const result = run(machine, "1");
    const final = result.configurations[result.configurations.length - 1];
    expect(final.halted).toBe(true);
    expect(final.stateId).toBe("qh");
    // Moving L from index 0 prepends a blank; the written "0" is the output
    expect(final.tapes[0].content).toEqual(["_", "0"]);
    expect(result.accepted).toBe(false);
  });
});

// ─── buildComputationTree ────────────────────────────────────────────────────

describe("buildComputationTree", () => {
  it("builds a single-path tree for a deterministic machine", () => {
    const machine = makeMachine({
      states: [
        { id: "q0", label: "q0", isStart: true },
        { id: "q1", label: "q1", isAccept: true },
      ],
      transitions: [
        { curr: "q0", input: ["1"], next: "q1", output: ["1"], direction: ["R"] },
      ],
    });
    const tree = buildComputationTree(machine, "1");
    expect(tree.config.stateId).toBe("q0");
    // q0 → q1 (accept, then halts)
    expect(tree.children.length).toBeGreaterThanOrEqual(1);
  });

  it("builds a tree with multiple branches for nondeterministic machines", () => {
    const machine = makeMachine({
      states: [
        { id: "q0", label: "q0", isStart: true },
        { id: "q1", label: "q1", isAccept: true },
        { id: "q2", label: "q2", isReject: true },
      ],
      transitions: [
        { curr: "q0", input: ["1"], next: "q1", output: ["1"], direction: ["R"] },
        { curr: "q0", input: ["1"], next: "q2", output: ["0"], direction: ["R"] },
      ],
    });
    const tree = buildComputationTree(machine, "1");
    expect(tree.children).toHaveLength(2); // two transitions from q0 reading "1"
  });

  it("respects maxDepth", () => {
    const looper = makeMachine({
      states: [{ id: "q0", label: "q0", isStart: true }],
      transitions: [
        { curr: "q0", input: ["0"], next: "q0", output: ["0"], direction: ["R"] },
        { curr: "q0", input: ["_"], next: "q0", output: ["_"], direction: ["R"] },
      ],
    });
    const tree = buildComputationTree(looper, "0", 5);
    // Walk the tree to find max depth
    function maxDepth(node: { children: any[] }): number {
      if (node.children.length === 0) return 0;
      return 1 + Math.max(...node.children.map(maxDepth));
    }
    expect(maxDepth(tree)).toBeLessThanOrEqual(5);
  });

  it("stops expanding at halted nodes", () => {
    const machine = makeMachine({
      states: [
        { id: "q0", label: "q0", isStart: true },
        { id: "q1", label: "q1", isAccept: true },
      ],
      transitions: [
        { curr: "q0", input: ["1"], next: "q1", output: ["1"], direction: ["R"] },
      ],
    });
    const tree = buildComputationTree(machine, "1", 100);
    // q0 → q1 (accept) → halted (no matching transition at q1 reading _)
    // Tree should have finite depth
    function maxDepth(node: { children: any[] }): number {
      if (node.children.length === 0) return 0;
      return 1 + Math.max(...node.children.map(maxDepth));
    }
    expect(maxDepth(tree)).toBeLessThan(100);
  });

  it("respects maxNodes cap", () => {
    const machine = makeMachine({
      states: [
        { id: "q0", label: "q0", isStart: true },
        { id: "q1", label: "q1", isAccept: true },
        { id: "q2", label: "q2", isReject: true },
      ],
      transitions: [
        { curr: "q0", input: ["1"], next: "q1", output: ["1"], direction: ["R"] },
        { curr: "q0", input: ["1"], next: "q2", output: ["0"], direction: ["R"] },
        { curr: "q1", input: ["1"], next: "q1", output: ["1"], direction: ["R"] },
        { curr: "q1", input: ["_"], next: "q1", output: ["_"], direction: ["R"] },
        { curr: "q2", input: ["0"], next: "q2", output: ["0"], direction: ["R"] },
        { curr: "q2", input: ["_"], next: "q2", output: ["_"], direction: ["R"] },
      ],
    });
    const tree = buildComputationTree(machine, "1", 50, 5);
    function countNodes(node: { children: any[] }): number {
      return 1 + node.children.reduce((sum, c) => sum + countNodes(c), 0);
    }
    expect(countNodes(tree)).toBeLessThanOrEqual(5);
  });
});

// ─── isAccepted ──────────────────────────────────────────────────────────────

describe("isAccepted", () => {
  it("returns true when any branch accepts", () => {
    const machine = makeMachine({
      states: [
        { id: "q0", label: "q0", isStart: true },
        { id: "q1", label: "q1", isAccept: true },
        { id: "q2", label: "q2", isReject: true },
      ],
      transitions: [
        { curr: "q0", input: ["1"], next: "q1", output: ["1"], direction: ["R"] },
        { curr: "q0", input: ["1"], next: "q2", output: ["0"], direction: ["R"] },
      ],
    });
    const tree = buildComputationTree(machine, "1");
    expect(isAccepted(tree)).toBe(true);
  });

  it("returns false when no branch accepts", () => {
    const machine = makeMachine({
      states: [
        { id: "q0", label: "q0", isStart: true },
        { id: "q1", label: "q1", isReject: true },
        { id: "q2", label: "q2", isReject: true },
      ],
      transitions: [
        { curr: "q0", input: ["1"], next: "q1", output: ["1"], direction: ["R"] },
        { curr: "q0", input: ["1"], next: "q2", output: ["0"], direction: ["R"] },
      ],
    });
    const tree = buildComputationTree(machine, "1");
    expect(isAccepted(tree)).toBe(false);
  });
});

// ─── isNondeterministicVariant ───────────────────────────────────────────────

describe("isNondeterministicVariant", () => {
  it("returns true for nondeterministic", () => {
    expect(isNondeterministicVariant("nondeterministic")).toBe(true);
  });

  it("returns false for other variants", () => {
    expect(isNondeterministicVariant("single-tape")).toBe(false);
    expect(isNondeterministicVariant("multi-tape")).toBe(false);
    expect(isNondeterministicVariant("computational")).toBe(false);
  });
});

// ─── bfsFlatten ──────────────────────────────────────────────────────────────

describe("bfsFlatten", () => {
  it("flattens a single-node tree", () => {
    const machine = makeMachine({
      states: [{ id: "q0", label: "q0", isStart: true, isAccept: true }],
      transitions: [],
    });
    const tree = buildComputationTree(machine, "1");
    const configs = bfsFlatten(tree);
    // Tree has initial config + halted config after stepAll
    expect(configs.length).toBe(2);
    expect(configs[0].stateId).toBe("q0");
    expect(configs[0].step).toBe(0);
    expect(configs[1].halted).toBe(true);
    expect(configs[1].accepted).toBe(true);
  });

  it("flattens a tree in BFS order", () => {
    const machine = makeMachine({
      states: [
        { id: "q0", label: "q0", isStart: true },
        { id: "q1", label: "q1", isAccept: true },
        { id: "q2", label: "q2", isAccept: true },
      ],
      transitions: [
        { curr: "q0", input: ["1"], next: "q1", output: ["1"], direction: ["R"] },
        { curr: "q0", input: ["1"], next: "q2", output: ["0"], direction: ["R"] },
      ],
    });
    const tree = buildComputationTree(machine, "1");
    const configs = bfsFlatten(tree);
    // Root (q0), two children (q1, q2), and their halted versions
    expect(configs.length).toBe(5);
    expect(configs[0].stateId).toBe("q0");
    expect(configs[0].step).toBe(0);
    expect(configs[1].step).toBe(1);
    expect(configs[2].step).toBe(1);
  });

  it("preserves all nodes in the tree", () => {
    const machine = makeMachine({
      states: [
        { id: "q0", label: "q0", isStart: true },
        { id: "q1", label: "q1" },
        { id: "q2", label: "q2", isAccept: true },
      ],
      transitions: [
        { curr: "q0", input: ["1"], next: "q1", output: ["1"], direction: ["R"] },
        { curr: "q0", input: ["1"], next: "q2", output: ["0"], direction: ["R"] },
        { curr: "q1", input: ["0"], next: "q2", output: ["0"], direction: ["R"] },
      ],
    });
    const tree = buildComputationTree(machine, "10");
    const configs = bfsFlatten(tree);
    // Root (q0), two children (q1, q2), q1's child (q2), and halted versions
    expect(configs.length).toBe(6);
  });
});
