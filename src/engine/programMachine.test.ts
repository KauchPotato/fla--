import { describe, it, expect } from "vitest";
import { parse } from "./compiler/parser";
import { assemble } from "./compiler/assembler";
import { finalizeProgram, type ParsedMachine } from "./programMachine";
import { BLANK } from "./types";

function finalize(source: string) {
  const { program, diagnostics } = parse(source);
  expect(diagnostics).toEqual([]);
  return finalizeProgram(assemble(program));
}

const simple = `
setVariant(single-tape);
setAlpha(0,1);
setBlank(_);
makeStates(q0,q1);
makeInit(q0);
makeAccept(q1);
makeTransitions(q0, 0 -> q1, 1, R);
`;

describe("finalizeProgram — label to id", () => {
  it("assigns positional ids and rewrites both transition ends", () => {
    const m = finalize(simple);
    expect(m.errors).toEqual([]);
    expect(m.states.map((s) => [s.id, s.label])).toEqual([["0", "q0"], ["1", "q1"]]);
    expect(m.transitions[0]).toMatchObject({
      id: "0",
      curr_state: "0",
      next_state: "1",
      input: ["0"],
      output: ["1"],
      direction: ["R"],
    });
    expect(m.states[0]).toMatchObject({ isStart: true, isAccept: false });
    expect(m.states[1].isAccept).toBe(true);
  });

  it("keeps the default diagram grid when no position resolver is given", () => {
    const m = finalize(simple);
    expect(m.states[0].x).toBe(100);
    expect(m.states[1].x).toBe(250);
  });

  it("asks the resolver for each label so collab and local positions survive", () => {
    const asked: string[] = [];
    const { program } = parse(simple);
    const m = finalizeProgram(assemble(program), {
      positionOf: (label, index) => {
        asked.push(`${label}:${index}`);
        return { x: 7, y: 9 };
      },
    });
    expect(asked).toEqual(["q0:0", "q1:1"]);
    expect(m.states.every((s) => s.x === 7 && s.y === 9)).toBe(true);
  });
});

describe("finalizeProgram — tape alphabet", () => {
  it("is blank ∪ input alphabet ∪ symbols δ writes", () => {
    const m = finalize(`
setVariant(single-tape);
setAlpha(0,1);
setBlank(_);
makeStates(q0,q1);
makeInit(q0);
makeAccept(q1);
makeTransitions(q0, 0 -> q1, #, R);
`);
    expect(m.tapeAlphabet.sort()).toEqual(["#", "0", "1", BLANK].sort());
    expect(m.inputAlphabet).toEqual(["0", "1"]);
    expect(m.blank).toBe(BLANK);
  });

  it("trims multi-character symbols to one character", () => {
    const m = finalize(`
setVariant(single-tape);
setAlpha(a);
setBlank(_);
makeStates(q0,q1);
makeInit(q0);
makeAccept(q1);
makeTransitions(q0, a -> q1, ab, R);
`);
    expect(m.transitions[0].output).toEqual(["a"]);
  });
});

describe("finalizeProgram — reporting", () => {
  it("drops duplicate labels and the transitions that pointed at them", () => {
    const parsed: ParsedMachine = {
      states: [
        { label: "q0", isStart: true, isAccept: false, isReject: false, isHalt: false },
        { label: "q0", isStart: false, isAccept: true, isReject: false, isHalt: false },
      ],
      transitions: [],
      inputAlphabet: [],
      blank: BLANK,
      variant: "single-tape",
      tapeCount: 1,
    };
    const m = finalizeProgram(parsed);
    expect(m.states).toHaveLength(1);
    expect(m.errors).toContain("Duplicate state label: q0");
  });

  it("reports a transition whose next state was never declared", () => {
    const m = finalize(`
setVariant(single-tape);
setBlank(_);
makeStates(q0,q1);
makeInit(q0);
makeAccept(q1);
makeTransitions(q0, _ -> q9, _, R);
`);
    expect(m.transitions).toHaveLength(0);
    expect(m.errors.join(" | ")).toContain("1 invalid transition(s) ignored");
  });

  it("warns when nothing is marked accept, and never for an empty machine", () => {
    expect(finalizeProgram({
      states: [], transitions: [], inputAlphabet: [], blank: BLANK,
      variant: "single-tape", tapeCount: 1,
    }).errors).toEqual([]);

    const m = finalize(`
setVariant(single-tape);
setBlank(_);
makeStates(q0,q1);
makeInit(q0);
makeTransitions(q0, _ -> q1, _, R);
`);
    expect(m.errors).toContain("No accept state defined");
  });

  it("normalises a single-tape variant to one tape", () => {
    expect(finalize(simple).tapeCount).toBe(1);
  });
});

describe("finalizeProgram — multi-tape and computational", () => {
  it("forces at least two tapes for a multi-tape variant", () => {
    const m = finalize(`
setVariant(multi-tape);
setTapeCount(1);
setAlpha(0);
setBlank(_);
makeStates(q0,q1);
makeInit(q0);
makeAccept(q1);
makeTransitions(q0, {0,_} -> q1, {0,0}, {R,R});
`);
    expect(m.tapeCount).toBe(2);
    expect(m.transitions[0].input).toEqual(["0", "_"]);
    expect(m.transitions[0].output).toEqual(["0", "0"]);
  });

  it("carries the computational validator's findings through", () => {
    const m = finalize(`
setVariant(computational);
setAlpha(0);
setBlank(_);
makeStates(q0,q1);
makeInit(q0);
makeHalt(q1);
makeTransitions(q0, 0 -> q1, 0, S);
`);
    expect(m.errors.join(" | ")).toContain("only L or R are allowed");
    expect(m.errors.join(" | ")).toContain("Missing instruction");
  });

  it("stays quiet for a well-formed computational machine", () => {
    const m = finalize(`
setVariant(computational);
setAlpha(0);
setBlank(_);
makeStates(q0,q1);
makeInit(q0);
makeHalt(q1);
makeTransitions(q0, 0 -> q1, 0, R);
makeTransitions(q0, _ -> q1, _, R);
`);
    expect(m.errors).toEqual([]);
  });
});
