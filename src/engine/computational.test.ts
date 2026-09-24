import { describe, it, expect } from "vitest";
import { validateComputational, tapeAlphabetOf } from "./computational";
import type { TuringMachine, State, Transition } from "./types";

function makeStates(
  defs: { id: string; isStart?: boolean; isHalt?: boolean; isAccept?: boolean; isReject?: boolean; label?: string }[],
): State[] {
  return defs.map((d) => ({
    id: d.id,
    label: d.label ?? d.id,
    x: 0,
    y: 0,
    isStart: !!d.isStart,
    isAccept: !!d.isAccept,
    isReject: !!d.isReject,
    isHalt: !!d.isHalt,
  }));
}

function makeTransitions(
  defs: { curr: string; input: string[]; next: string; output: string[]; direction: string[] }[],
): Transition[] {
  return defs.map((d, i) => ({
    id: i.toString(),
    curr_state: d.curr,
    input: d.input,
    next_state: d.next,
    output: d.output,
    direction: d.direction,
  }));
}

function makeMachine(
  states: State[],
  transitions: Transition[],
  inputAlphabet: string[] = ["0", "1"],
): TuringMachine {
  return {
    states,
    transitions,
    tape: [],
    inputAlphabet,
    tapeAlphabet: ["_", "0", "1"],
    variant: "computational",
    tapeCount: 1,
  };
}

// Valid machine: binary successor (same program as the shipped example).
function validMachine(): TuringMachine {
  return makeMachine(
    makeStates([
      { id: "qscan", isStart: true },
      { id: "qcarry" },
      { id: "qhalt", isHalt: true },
    ]),
    makeTransitions([
      { curr: "qscan", input: ["0"], next: "qscan", output: ["0"], direction: ["R"] },
      { curr: "qscan", input: ["1"], next: "qscan", output: ["1"], direction: ["R"] },
      { curr: "qscan", input: ["_"], next: "qcarry", output: ["_"], direction: ["L"] },
      { curr: "qcarry", input: ["1"], next: "qcarry", output: ["0"], direction: ["L"] },
      { curr: "qcarry", input: ["0"], next: "qhalt", output: ["1"], direction: ["L"] },
      { curr: "qcarry", input: ["_"], next: "qhalt", output: ["1"], direction: ["L"] },
    ]),
  );
}

describe("validateComputational", () => {
  it("passes a valid total deterministic machine", () => {
    expect(validateComputational(validMachine())).toEqual([]);
  });

  it("rejects an empty machine", () => {
    expect(validateComputational(makeMachine([], []))).toContain(
      "Machine has no states",
    );
  });

  it("requires exactly one initial state", () => {
    const noStart = validMachine();
    noStart.states[0].isStart = false;
    expect(validateComputational(noStart).join(" ")).toContain(
      "Exactly one initial state",
    );

    const twoStarts = validMachine();
    twoStarts.states[1].isStart = true;
    expect(validateComputational(twoStarts).join(" ")).toContain(
      "Exactly one initial state",
    );
  });

  it("requires exactly one halt state", () => {
    const none = validMachine();
    none.states[2].isHalt = false;
    expect(validateComputational(none).join(" ")).toContain(
      "Exactly one halt state",
    );

    const two = validMachine();
    two.states[1].isHalt = true;
    expect(validateComputational(two).join(" ")).toContain(
      "Exactly one halt state",
    );
  });

  it("rejects accept/reject states — only q_halt ends a run", () => {
    const m = validMachine();
    m.states[1].isAccept = true;
    expect(validateComputational(m).join(" ")).toContain(
      "marked accept",
    );
  });

  it("detects nondeterministic duplicate instructions", () => {
    const m = validMachine();
    m.transitions.push({ ...m.transitions[0], id: "dup" });
    expect(validateComputational(m).join(" ")).toContain("Nondeterministic");
  });

  it("enforces totality over the tape alphabet", () => {
    const m = validMachine();
    m.transitions.splice(0, 1); // remove qscan on "0"
    expect(validateComputational(m).join(" ")).toContain(
      "Missing instruction: no transition for state qscan on symbol 0",
    );
  });

  it("rejects Stay moves — only L or R are allowed", () => {
    const m = validMachine();
    m.transitions[0].direction[0] = "S";
    expect(validateComputational(m).join(" ")).toContain("only L or R");
  });

  it("rejects transitions out of q_halt as unreachable", () => {
    const m = validMachine();
    m.transitions.push({
      id: "bad",
      curr_state: "qhalt",
      input: ["0"],
      next_state: "qscan",
      output: ["0"],
      direction: ["R"],
    });
    expect(validateComputational(m).join(" ")).toContain("unreachable");
  });

  it("rejects state labels that collide with input symbols (Q ∩ Γ = ∅)", () => {
    const m = makeMachine(
      makeStates([{ id: "a", isStart: true, label: "0" }, { id: "h", isHalt: true, label: "halt" }]),
      makeTransitions([
        { curr: "a", input: ["1"], next: "h", output: ["1"], direction: ["R"] },
        { curr: "a", input: ["_"], next: "h", output: ["_"], direction: ["R"] },
      ]),
    );
    expect(validateComputational(m).join(" ")).toContain("Q ∩ Γ");
  });
});

describe("tapeAlphabetOf", () => {
  it("collects input, tape, blank, and transition symbols", () => {
    const m = validMachine();
    expect(new Set(tapeAlphabetOf(m))).toEqual(new Set(["0", "1", "_"]));
  });

  it("includes symbols written by transitions even if absent from alphabets", () => {
    const m = validMachine();
    m.transitions[3].output[0] = "X"; // qcarry writes "X"
    expect(tapeAlphabetOf(m)).toContain("X");
  });
});
