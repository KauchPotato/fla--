import { describe, it, expect } from "vitest";
import { lex } from "~/engine/compiler/lexer";
import type { Token } from "~/engine/compiler/lexertokens";

function kinds(source: string): string[] {
  return lex(source).tokens.map((t) => t.kind);
}

// Every token's [from, to) range must slice back to its exact text.
function expectConsistentOffsets(tokens: Token[], source: string) {
  for (const token of tokens) {
    expect(source.slice(token.from, token.to)).toBe(token.text);
  }
}

describe("lex — basic tokens", () => {
  it("emits only a zero-width EOF token for empty input", () => {
    const { tokens, diagnostics, lineStarts } = lex("");
    expect(tokens).toEqual([{ kind: "EOF", text: "", from: 0, to: 0 }]);
    expect(diagnostics).toEqual([]);
    expect(lineStarts).toEqual([0]);
  });

  it("tokenizes single-character punctuation", () => {
    const source = "( ) { } , / ;";
    const { tokens } = lex(source);
    expect(kinds(source)).toEqual([
      "LeftParen",
      "RightParen",
      "LeftBrace",
      "RightBrace",
      "Comma",
      "Slash",
      "Semicolon",
      "EOF",
    ]);
    expectConsistentOffsets(tokens, source);
  });

  it("recognizes -> as an arrow even without surrounding whitespace", () => {
    const source = "q0->q1";
    const { tokens } = lex(source);
    expect(tokens.map((t) => [t.kind, t.text])).toEqual([
      ["Word", "q0"],
      ["Arrow", "->"],
      ["Word", "q1"],
      ["EOF", ""],
    ]);
    expectConsistentOffsets(tokens, source);
  });

  it("keeps ordinary hyphens inside words", () => {
    const { tokens } = lex("multi-tape");
    expect(tokens[0]).toMatchObject({ kind: "Word", text: "multi-tape" });
  });

  it("marks a word followed by ( as a FunctionName, excluding the paren", () => {
    const source = "makestates (q0)";
    const { tokens } = lex(source);
    expect(tokens[0]).toMatchObject({ kind: "FunctionName", text: "makestates" });
    expectConsistentOffsets(tokens, source);
  });

  it("leaves words not followed by ( as plain Words", () => {
    const { tokens } = lex("q0, q1");
    expect(tokens[0]).toMatchObject({ kind: "Word", text: "q0" });
    expect(tokens[1]).toMatchObject({ kind: "Comma" });
    expect(tokens[2]).toMatchObject({ kind: "Word", text: "q1" });
  });

  it("skips whitespace without shifting token offsets", () => {
    const source = " \t a";
    const { tokens } = lex(source);
    expect(tokens[0]).toMatchObject({ kind: "Word", text: "a", from: 3, to: 4 });
  });
});

describe("lex — comments", () => {
  it("tokenizes a ### line comment and stops it at the newline", () => {
    const source = "###hi\nq0";
    const { tokens, diagnostics } = lex(source);
    expect(diagnostics).toEqual([]);
    expect(tokens.map((t) => [t.kind, t.text])).toEqual([
      ["CommentDelimiter", "###"],
      ["Comment", "hi"],
      ["Word", "q0"],
      ["EOF", ""],
    ]);
    expectConsistentOffsets(tokens, source);
  });

  it("ends a line comment at end of input", () => {
    const { tokens } = lex("###hi");
    expect(tokens.map((t) => t.kind)).toEqual([
      "CommentDelimiter",
      "Comment",
      "EOF",
    ]);
  });

  it("emits no Comment token for an empty line comment", () => {
    const { tokens } = lex("###\nq0");
    expect(tokens.map((t) => t.kind)).toEqual(["CommentDelimiter", "Word", "EOF"]);
  });

  it("tokenizes a triple-quote block comment spanning lines", () => {
    const source = '"""a\nb"""x';
    const { tokens, diagnostics } = lex(source);
    expect(diagnostics).toEqual([]);
    expect(tokens.map((t) => [t.kind, t.text])).toEqual([
      ["CommentDelimiter", '"""'],
      ["BlockComment", "a\nb"],
      ["CommentDelimiter", '"""'],
      ["Word", "x"],
      ["EOF", ""],
    ]);
    expectConsistentOffsets(tokens, source);
  });

  it("tolerates an unterminated block comment at end of input", () => {
    const { tokens } = lex('"""abc');
    expect(tokens.map((t) => t.kind)).toEqual([
      "CommentDelimiter",
      "BlockComment",
      "EOF",
    ]);
  });
});

describe("lex — diagnostics", () => {
  it("reports and skips unsupported control characters", () => {
    const { tokens, diagnostics } = lex(String.fromCharCode(7) + "a");
    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0].message).toMatch(/Unexpected control character/);
    expect(diagnostics[0].span).toEqual({ from: 0, to: 1 });
    expect(tokens[0]).toMatchObject({ kind: "Word", text: "a" });
  });

  it("treats DEL (0x7F) as an unsupported control character", () => {
    const { diagnostics } = lex(String.fromCharCode(127));
    expect(diagnostics).toHaveLength(1);
  });

  it("does not diagnose ordinary whitespace like tab", () => {
    const { diagnostics } = lex("\t");
    expect(diagnostics).toEqual([]);
  });
});

describe("lex — line tracking", () => {
  it("counts CRLF as a single newline", () => {
    const { lineStarts } = lex("a\r\nb");
    expect(lineStarts).toEqual([0, 3]);
  });

  it("counts lone CR and lone LF as newlines", () => {
    expect(lex("a\rb").lineStarts).toEqual([0, 2]);
    expect(lex("a\nb").lineStarts).toEqual([0, 2]);
  });

  it("tracks lines through block comments", () => {
    const { lineStarts } = lex('"""a\nb"""\nc');
    expect(lineStarts).toEqual([0, 5, 10]);
  });
});
