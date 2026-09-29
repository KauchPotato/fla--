import { describe, it, expect } from "vitest";
import { parse } from "~/engine/compiler/parser";
import { assemble } from "~/engine/compiler/assembler";
import { generateCode } from "~/store/codegen";

function assembleSource(source: string) {
  const { program, diagnostics } = parse(source);
  expect(diagnostics).toEqual([]);
  return assemble(program);
}

// ─── Happy paths ──────────────────────────────────────────────────────────────

describe("assemble — valid programs", () => {
  it("assembles a single-tape machine with markers and transitions", () => {
    const source = generateCode(
      [
        { id: "0", label: "q0", x: 0, y: 0, isStart: true, isAccept: false, isReject: false },
        { id: "1", label: "q1", x: 100, y: 0, isStart: false, isAccept: true, isReject: false },
      ],
      [{ id: "0", curr_state: "0", next_state: "1", input: ["a"], output: ["b"], direction: ["R"] }],
      ["a"],
      "_",
      "single-tape",
      1,
    );
    const machine = assembleSource(source);

    expect(machine.variant).toBe("single-tape");
    expect(machine.tapeCount).toBe(1);
    expect(machine.blank).toBe("_");
    expect(machine.inputAlphabet).toEqual(["a"]);
    expect(machine.states).toEqual([
      { label: "q0", isStart: true, isAccept: false, isReject: false, isHalt: false },
      { label: "q1", isStart: false, isAccept: true, isReject: false, isHalt: false },
    ]);
    expect(machine.transitions).toEqual([
      { curr_state: "q0", next_state: "q1", input: ["a"], output: ["b"], direction: ["R"] },
    ]);
  });

  it("assembles a multi-tape machine with brace tuples", () => {
    const source = generateCode(
      [
        { id: "0", label: "q0", x: 0, y: 0, isStart: true, isAccept: false, isReject: false },
        { id: "1", label: "q1", x: 100, y: 0, isStart: false, isAccept: true, isReject: false },
      ],
      [{ id: "0", curr_state: "0", next_state: "1", input: ["a", "_"], output: ["b", "_"], direction: ["R", "S"] }],
      ["a", "b"],
      "_",
      "multi-tape",
      2,
    );
    const machine = assembleSource(source);

    expect(machine.variant).toBe("multi-tape");
    expect(machine.transitions).toEqual([
      {
        curr_state: "q0",
        next_state: "q1",
        input: ["a", "_"],
        output: ["b", "_"],
        direction: ["R", "S"],
      },
    ]);
  });

  it("applies halt markers", () => {
    const source = [
      "setvariant(computational);",
      "setalpha(a);",
      "makestates(q0, q1);",
      "makeinit(q0);",
      "makehalt(q1);",
    ].join("\n");
    const machine = assembleSource(source);

    expect(machine.variant).toBe("computational");
    expect(machine.states).toEqual([
      { label: "q0", isStart: true, isAccept: false, isReject: false, isHalt: false },
      { label: "q1", isStart: false, isAccept: false, isReject: false, isHalt: true },
    ]);
  });

  it("honors a declared blank symbol", () => {
    const source = "setalpha(a);\nsetblank(#);";
    const machine = assembleSource(source);
    expect(machine.blank).toBe("#");
  });
});

// ─── Defaults and edge cases ──────────────────────────────────────────────────

describe("assemble — defaults", () => {
  it("uses single-tape defaults when settings are absent", () => {
    const source = "makestates(q0);";
    const machine = assembleSource(source);

    expect(machine.variant).toBe("single-tape");
    expect(machine.tapeCount).toBe(1);
    expect(machine.blank).toBe("_");
    expect(machine.inputAlphabet).toEqual([]);
    expect(machine.transitions).toEqual([]);
  });

  it("leaves states unmarked when no markers are declared", () => {
    const machine = assembleSource("makestates(q0, q1);");
    expect(machine.states).toEqual([
      { label: "q0", isStart: false, isAccept: false, isReject: false, isHalt: false },
      { label: "q1", isStart: false, isAccept: false, isReject: false, isHalt: false },
    ]);
  });

  it("ignores markers for undeclared states", () => {
    const source = "makestates(q0);\nmakeinit(q0);\nmakeaccept(qX);";
    const machine = assembleSource(source);

    expect(machine.states).toEqual([
      { label: "q0", isStart: true, isAccept: false, isReject: false, isHalt: false },
    ]);
  });

  it("applies markers in source order after a redeclared states list", () => {
    const source = [
      "makestates(q0);",
      "makeinit(q0);",
      "makestates(q0, q1);",
      "makeaccept(q1);",
    ].join("\n");
    const machine = assembleSource(source);

    expect(machine.states).toEqual([
      { label: "q0", isStart: false, isAccept: false, isReject: false, isHalt: false },
      { label: "q1", isStart: false, isAccept: true, isReject: false, isHalt: false },
    ]);
  });
});
