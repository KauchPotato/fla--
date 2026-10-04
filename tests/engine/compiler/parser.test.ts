import { describe, it, expect } from "vitest";
import { parse } from "~/engine/compiler/parser";
import type { Group, Tuple } from "~/engine/compiler/ast";
import { generateCode } from "~/store/codegen";

function texts(group: Group): string[] {
  return group.kind === "tuple" ? group.elements.map((s) => s.text) : [group.text];
}

function tuple(group: Group): Tuple {
  if (group.kind !== "tuple") throw new Error("expected a tuple group");
  return group;
}

// ─── Happy paths ──────────────────────────────────────────────────────────────

describe("parse — valid programs", () => {
  it("parses code generated for a multi-tape machine", () => {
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
    const { program, diagnostics } = parse(source);

    expect(diagnostics).toEqual([]);
    expect(texts(program.transitions[0].read)).toEqual(["a", "_"]);
    expect(texts(program.transitions[0].write)).toEqual(["b", "_"]);
    expect(texts(program.transitions[0].move)).toEqual(["R", "S"]);
  });

  it("returns an empty program and no diagnostics for empty input", () => {
    const { program, diagnostics } = parse("");
    expect(program).toEqual({ settings: [], declarations: [], transitions: [] });
    expect(diagnostics).toEqual([]);
  });

  it("parses a full program into settings, declarations, and transitions", () => {
    const { program, diagnostics } = parse(
      [
        "setvariant(multi-tape);",
        "settapecount(2);",
        "setalpha(0,1);",
        "setblank(_);",
        "makestates(q0,q1);",
        "makeinit(q0);",
        "makeaccept(q1);",
        "maketransitions(q0, {0,_} -> q1, {1,_}, {R,r});",
      ].join("\n"),
    );
    expect(diagnostics).toEqual([]);

    expect(program.settings.map((s) => s.kind)).toEqual(["variant", "tapeCount"]);
    expect(program.settings[0].args.map((a) => a.text)).toEqual(["multi-tape"]);
    expect(program.settings[1].args.map((a) => a.text)).toEqual(["2"]);

    expect(program.declarations.map((d) => d.kind)).toEqual([
      "alphabet",
      "blank",
      "states",
      "marker",
      "marker",
    ]);
    expect(program.declarations[0]).toMatchObject({ symbols: [{ text: "0" }, { text: "1" }] });
    expect(program.declarations[1]).toMatchObject({ args: [{ text: "_" }] });
    expect(program.declarations[2]).toMatchObject({
      names: [{ name: "q0" }, { name: "q1" }],
    });
    expect(program.declarations[3]).toMatchObject({ role: "init", args: [{ name: "q0" }] });
    expect(program.declarations[4]).toMatchObject({ role: "accept", args: [{ name: "q1" }] });

    expect(program.transitions).toHaveLength(1);
    const t = program.transitions[0];
    expect(t.from.name).toBe("q0");
    expect(t.to.name).toBe("q1");
    expect(texts(t.read)).toEqual(["0", "_"]);
    expect(texts(t.write)).toEqual(["1", "_"]);
    expect(texts(t.move)).toEqual(["R", "r"]);
  });

  it("accepts bare symbols as transition groups (single-tape style)", () => {
    const { program, diagnostics } = parse("maketransitions(q0, a -> q1, b, R);");
    expect(diagnostics).toEqual([]);
    const t = program.transitions[0];
    expect(t.read).toMatchObject({ kind: "symbol", text: "a" });
    expect(t.write).toMatchObject({ kind: "symbol", text: "b" });
    expect(t.move).toMatchObject({ kind: "symbol", text: "R" });
  });

  it("accepts slashes as alternatives to commas in transitions", () => {
    const { program, diagnostics } = parse("maketransitions(q0 / a -> q1 / b / R);");
    expect(diagnostics).toEqual([]);
    const t = program.transitions[0];
    expect(t.from.name).toBe("q0");
    expect(t.read).toMatchObject({ kind: "symbol", text: "a" });
    expect(t.to.name).toBe("q1");
    expect(t.write).toMatchObject({ kind: "symbol", text: "b" });
    expect(t.move).toMatchObject({ kind: "symbol", text: "R" });
  });

  it("accepts slashes inside tuple groups", () => {
    const { program, diagnostics } = parse("maketransitions(q0 / {a/b} -> q1 / {c/d} / {R/L});");
    expect(diagnostics).toEqual([]);
    const t = program.transitions[0];
    expect(t.read).toMatchObject({ kind: "tuple" });
    if (t.read.kind === "tuple") {
      expect(t.read.elements.map((e) => e.text)).toEqual(["a", "b"]);
    }
  });

  it("dispatches function names case-insensitively", () => {
    const { program, diagnostics } = parse(
      "SETVARIANT(Multi);\nMakeStates(q0);\nMAKEINIT(q0);",
    );
    expect(diagnostics).toEqual([]);
    expect(program.settings[0].kind).toBe("variant");
    expect(program.declarations[0].kind).toBe("states");
    expect(program.declarations[1]).toMatchObject({ role: "init" });
  });

  it("preserves the case of symbols and state names", () => {
    const { program } = parse("setalpha(A,b);\nmakestates(Q0);");
    expect(program.declarations[0]).toMatchObject({
      symbols: [{ text: "A" }, { text: "b" }],
    });
    expect(program.declarations[1]).toMatchObject({ names: [{ name: "Q0" }] });
  });

  it("allows zero-argument calls (arity is a semantic-stage concern)", () => {
    const { program, diagnostics } = parse("setalpha();\nmakestates();");
    expect(diagnostics).toEqual([]);
    expect(program.declarations[0]).toMatchObject({ kind: "alphabet", symbols: [] });
    expect(program.declarations[1]).toMatchObject({ kind: "states", names: [] });
  });

  it("stores extra setting arguments verbatim without arity checks", () => {
    const { program, diagnostics } = parse("setvariant(a, b);\nsetvariant(c);");
    expect(diagnostics).toEqual([]);
    expect(program.settings).toHaveLength(2);
    expect(program.settings[0].args.map((a) => a.text)).toEqual(["a", "b"]);
  });

  it("skips stray semicolons silently", () => {
    const { program, diagnostics } = parse(";;setalpha(a);;");
    expect(diagnostics).toEqual([]);
    expect(program.declarations).toHaveLength(1);
  });

  it("parses statements that wrap across lines", () => {
    const { program, diagnostics } = parse("setalpha(a,\nb);");
    expect(diagnostics).toEqual([]);
    expect(program.declarations[0]).toMatchObject({
      symbols: [{ text: "a" }, { text: "b" }],
    });
  });

  it("records loc offsets and 1-based line numbers on nodes", () => {
    const { program } = parse("setalpha(a);\n\nmakestates(q0);");
    expect(program.declarations[0].loc).toMatchObject({ from: 0, line: 1 });
    expect(program.declarations[1].loc).toMatchObject({ line: 3 });
    const source = "maketransitions(q0, {a} -> q1, {b}, {R});";
    const t = parse(source).program.transitions[0];
    // The transition's loc spans from its `from` state through its move group.
    expect(t.loc).toMatchObject({ from: 16, to: 39, line: 1 });
    expect(source.slice(t.read.loc.from, t.read.loc.to)).toBe("{a}");
  });
});

// ─── Comments ─────────────────────────────────────────────────────────────────

describe("parse — comments", () => {
  it("ignores line and block comments between statements", () => {
    const { program, diagnostics } = parse(
      '### header\nsetalpha(a);\n"""block\ncomment"""\nmakestates(q0);',
    );
    expect(diagnostics).toEqual([]);
    expect(program.declarations).toHaveLength(2);
    expect(program.declarations[1].loc.line).toBe(5);
  });

  it("errors once when a comment swallows needed tokens, then recovers", () => {
    const { program, diagnostics } = parse(
      "maketransitions(q0, {a} ### read -> q1, {b}, {R});\nmakestates(q0);",
    );
    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0].message).toBe("expected ',' or '/', found 'makestates'");
    expect(diagnostics[0].line).toBe(2);
    expect(program.transitions).toEqual([]);
    expect(program.declarations).toMatchObject([{ kind: "states" }]);
  });

  it("continues a statement on the next line after a mid-statement comment", () => {
    const { program, diagnostics } = parse(
      "maketransitions(q0, {a} ### read\n-> q1, {b}, {R});",
    );
    expect(diagnostics).toEqual([]);
    const t = program.transitions[0];
    expect(texts(t.read)).toEqual(["a"]);
    expect(t.to.name).toBe("q1");
  });
});

// ─── Errors and recovery ──────────────────────────────────────────────────────

describe("parse — errors and panic recovery", () => {
  it("reports an unknown function and keeps the following statements", () => {
    const { program, diagnostics } = parse("foo(q0);\nmakestates(q1);");
    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0]).toMatchObject({
      phase: "parser",
      message: "unknown function 'foo'",
      line: 1,
      from: 0,
      to: 3,
    });
    expect(program.declarations).toMatchObject([{ kind: "states", names: [{ name: "q1" }] }]);
  });

  it("reports a missing semicolon between statements and keeps both", () => {
    const { program, diagnostics } = parse("setalpha(a)\nsetblank(_);");
    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0].message).toBe("expected ';', found 'setblank'");
    expect(program.declarations.map((d) => d.kind)).toEqual(["alphabet", "blank"]);
  });

  it("reports a missing semicolon before end of input", () => {
    const { program, diagnostics } = parse("setalpha(a)");
    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0].message).toBe("expected ';', found end of input");
    expect(program.declarations).toHaveLength(1);
  });

  it("reports a stray token at top level and recovers at the next ';'", () => {
    const { program, diagnostics } = parse("q0;\nsetalpha(a);");
    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0].message).toBe("expected a function call, found 'q0'");
    expect(program.declarations).toHaveLength(1);
  });

  it("keeps a transition whose read tuple is empty, with one error", () => {
    const { program, diagnostics } = parse("maketransitions(q0, {} -> q1, {b}, {R});");
    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0].message).toBe("tuple must contain at least one symbol");
    expect(program.transitions).toHaveLength(1);
    expect(tuple(program.transitions[0].read).elements).toEqual([]);
  });

  it("reports a trailing comma in an argument list and drops that statement", () => {
    const { program, diagnostics } = parse("setalpha(a,);");
    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0].message).toBe("expected an alphabet symbol, found ')'");
    expect(program.declarations).toEqual([]);
  });

  it("reports a missing comma in an argument list", () => {
    const { diagnostics } = parse("setalpha(a b);");
    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0].message).toBe("expected ',' or ')', found 'b'");
  });

  it("reports a missing arrow and skips the rest of the call", () => {
    const { program, diagnostics } = parse(
      "maketransitions(q0, {a} q1, {b}, {R});\nsetalpha(x);",
    );
    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0].message).toBe("expected ',' or '/', found 'q1'");
    expect(program.transitions).toEqual([]);
    expect(program.declarations).toHaveLength(1);
  });

  it("tracks nesting depth while recovering from an unclosed tuple", () => {
    const { program, diagnostics } = parse(
      "maketransitions(q0, {a, b -> q1, {c}, {R});\nsetalpha(x);",
    );
    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0].message).toBe("expected ',' or '}', found '->'");
    expect(program.transitions).toEqual([]);
    expect(program.declarations).toHaveLength(1);
  });

  it("reports an unterminated tuple when the next element is missing", () => {
    const { diagnostics } = parse("maketransitions(q0, {a,;");
    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0].message).toBe("expected a symbol or '}', found ';'");
  });

  it("reports an unterminated call at end of input", () => {
    const { diagnostics } = parse("setalpha(a");
    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0].message).toBe("expected ',' or ')', found end of input");
  });

  it("produces one diagnostic per independent mistake, without cascades", () => {
    const { diagnostics } = parse("q0;\nsetalpha(a,);\nfoo();");
    expect(diagnostics.map((d) => d.message)).toEqual([
      "expected a function call, found 'q0'",
      "expected an alphabet symbol, found ')'",
      "unknown function 'foo'",
    ]);
    expect(diagnostics.map((d) => d.line)).toEqual([1, 2, 3]);
  });

  it("counts CRLF as a single newline in diagnostic line numbers", () => {
    const { diagnostics } = parse("setalpha(a);\r\n\r\nfoo();");
    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0].line).toBe(3);
  });
});

// ─── Lexer diagnostic merging ─────────────────────────────────────────────────

describe("parse — lexer diagnostics", () => {
  it("merges lexer diagnostics with parser output", () => {
    const { program, diagnostics } = parse(
      "setalpha(a);\n" + String.fromCharCode(7) + "makestates(q0);",
    );
    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0].phase).toBe("lexer");
    expect(diagnostics[0].line).toBe(2);
    expect(program.declarations).toHaveLength(2);
  });
});
