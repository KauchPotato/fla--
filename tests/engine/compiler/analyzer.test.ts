import { describe, it, expect } from "vitest";
import { parse } from "~/engine/compiler/parser";
import { analyze } from "~/engine/compiler/analyzer";

function analyzeSource(source: string) {
  const { program } = parse(source);
  return analyze(program);
}

function messages(source: string): string[] {
  return analyzeSource(source).diagnostics.map((d) => d.message);
}

// ─── Ordering ────────────────────────────────────────────────────────────────

describe("analyzer — ordering", () => {
  it("accepts settings before declarations", () => {
    const diags = analyzeSource(
      "setvariant(multi-tape);settapecount(2);makestates(q0,q1);setalpha(a,b)",
    );
    expect(diags.diagnostics).toHaveLength(0);
  });

  it("accepts an empty program", () => {
    expect(analyzeSource("").diagnostics).toHaveLength(0);
  });

  it("accepts settings with no declarations", () => {
    expect(analyzeSource("setvariant(multi-tape);").diagnostics).toHaveLength(0);
  });

  it("accepts declarations with no settings", () => {
    const diags = analyzeSource("makestates(q0);setalpha(a)");
    expect(diags.diagnostics).toHaveLength(0);
  });

  it("rejects a setting after a declaration", () => {
    const diags = messages("makestates(q0);setvariant(multi-tape)");
    expect(diags).toContain("'setvariant' must appear before any declarations or transitions");
  });

  it("rejects a setting after a transition", () => {
    const src = "makestates(q0,q1);setalpha(a);maketransitions(q0,a->q1,a,R);settapecount(2)";
    const diags = messages(src);
    expect(diags).toContain("'settapecount' must appear before any declarations or transitions");
  });

  it("reports only the out-of-order setting, not the in-order one", () => {
    const src = "setvariant(multi-tape);makestates(q0);settapecount(2)";
    const diags = analyzeSource(src).diagnostics;
    expect(diags).toHaveLength(1);
    expect(diags[0].message).toContain("settapecount");
  });
});

// ─── Settings ────────────────────────────────────────────────────────────────

describe("analyzer — settings", () => {
  it("accepts all valid variants", () => {
    for (const v of ["single-tape", "multi-tape", "multi-step", "multi-tape-multi-step", "computational"]) {
      expect(messages(`setvariant(${v})`)).toHaveLength(0);
    }
  });

  it("rejects an unknown variant", () => {
    expect(messages("setvariant(triple-tape)")).toContain("unknown variant 'triple-tape'");
  });

  it("rejects duplicate setvariant", () => {
    expect(messages("setvariant(multi-tape);setvariant(single-tape)")).toContain("duplicate 'setvariant'");
  });

  it("rejects setvariant with zero args", () => {
    expect(messages("setvariant()")).toContain("'setvariant' takes exactly 1 argument, got 0");
  });

  it("rejects setvariant with two args", () => {
    expect(messages("setvariant(a,b)")).toContain("'setvariant' takes exactly 1 argument, got 2");
  });

  it("accepts a valid tape count", () => {
    expect(messages("settapecount(3)")).toHaveLength(0);
  });

  it("rejects non-numeric tape count", () => {
    expect(messages("settapecount(abc)")).toContain("tape count must be a positive integer, got 'abc'");
  });

  it("rejects zero tape count", () => {
    expect(messages("settapecount(0)")).toContain("tape count must be a positive integer, got '0'");
  });

  it("rejects negative tape count", () => {
    const m = messages("settapecount(-1)");
    expect(m.length).toBeGreaterThan(0);
  });

  it("rejects tape count with leading zeros", () => {
    expect(messages("settapecount(01)")).toContain("tape count must be a positive integer, got '01'");
  });

  it("rejects duplicate settapecount", () => {
    expect(messages("settapecount(2);settapecount(3)")).toContain("duplicate 'settapecount'");
  });

  it("rejects settapecount with zero args", () => {
    expect(messages("settapecount()")).toContain("'settapecount' takes exactly 1 argument, got 0");
  });
});

// ─── Declarations ────────────────────────────────────────────────────────────

describe("analyzer — declarations", () => {
  it("accepts a valid alphabet", () => {
    expect(messages("setalpha(a,b,c)")).toHaveLength(0);
  });

  it("rejects duplicate setalpha", () => {
    const diags = messages("setalpha(a);setalpha(b)");
    expect(diags).toContain("duplicate 'setalpha' — a second alphabet declaration is not allowed");
  });

  it("rejects empty setalpha", () => {
    expect(messages("setalpha()")).toContain("'setalpha' requires at least one symbol");
  });

  it("rejects duplicate symbols within setalpha", () => {
    expect(messages("setalpha(a,a,b)")).toContain("duplicate alphabet symbol 'a'");
  });

  it("accepts valid makestates", () => {
    expect(messages("makestates(q0,q1,q2)")).toHaveLength(0);
  });

  it("rejects empty makestates", () => {
    expect(messages("makestates()")).toContain("'makestates' requires at least one state name");
  });

  it("rejects duplicate state names within one call", () => {
    expect(messages("makestates(q0,q0)")).toContain("state 'q0' is already declared");
  });

  it("rejects duplicate state names across calls", () => {
    expect(messages("makestates(q0);makestates(q0)")).toContain("state 'q0' is already declared");
  });

  it("rejects state name that matches an alphabet symbol (state declared first)", () => {
    const diags = messages("makestates(a);setalpha(a)");
    expect(diags).toContain("'a' conflicts with a declared state");
  });

  it("rejects state name that matches an alphabet symbol (alphabet declared first)", () => {
    const diags = messages("setalpha(a);makestates(a)");
    expect(diags).toContain("state 'a' conflicts with a declared alphabet symbol");
  });

  it("accepts valid markers", () => {
    const src = "makestates(q0,q1,q2,q3);makeinit(q0);makeaccept(q1);makereject(q2);makehalt(q3)";
    expect(messages(src)).toHaveLength(0);
  });

  it("rejects marker referencing an undeclared state", () => {
    expect(messages("makeinit(q9)")).toContain("state 'q9' is not declared");
  });

  it("rejects marker with zero args", () => {
    expect(messages("makestates(q0);makeinit()")).toContain("'makeinit' takes exactly 1 argument, got 0");
  });

  it("rejects marker with two args", () => {
    expect(messages("makestates(q0,q1);makeaccept(q0,q1)")).toContain(
      "'makeaccept' takes exactly 1 argument, got 2",
    );
  });

  it("accepts setblank with one arg", () => {
    expect(messages("setblank(_)")).toHaveLength(0);
  });

  it("rejects duplicate setblank", () => {
    expect(messages("setblank(_);setblank(#)")).toContain("duplicate 'setblank'");
  });

  it("rejects setblank with zero args", () => {
    expect(messages("setblank()")).toContain("'setblank' takes exactly 1 argument, got 0");
  });
});

// ─── Transitions ─────────────────────────────────────────────────────────────

describe("analyzer — transitions", () => {
  const validBase = "makestates(q0,q1);setalpha(a,b)";

  it("accepts a valid single-tape transition", () => {
    const src = `${validBase};maketransitions(q0,a->q1,b,R)`;
    expect(messages(src)).toHaveLength(0);
  });

  it("accepts blank in read/write positions", () => {
    const src = `${validBase};maketransitions(q0,_->q1,_,R)`;
    expect(messages(src)).toHaveLength(0);
  });

  it("accepts a custom blank symbol", () => {
    const src = `setblank(#);makestates(q0,q1);setalpha(a,b);maketransitions(q0,#->q1,#,R)`;
    expect(messages(src)).toHaveLength(0);
  });

  it("rejects undeclared from-state", () => {
    const src = `${validBase};maketransitions(q9,a->q1,b,R)`;
    expect(messages(src)).toContain("state 'q9' is not declared");
  });

  it("rejects undeclared to-state", () => {
    const src = `${validBase};maketransitions(q0,a->q9,b,R)`;
    expect(messages(src)).toContain("state 'q9' is not declared");
  });

  it("rejects undeclared read symbol", () => {
    const src = `${validBase};maketransitions(q0,z->q1,b,R)`;
    expect(messages(src)).toContain("'z' is not a declared alphabet symbol or blank");
  });

  it("rejects undeclared write symbol", () => {
    const src = `${validBase};maketransitions(q0,a->q1,z,R)`;
    expect(messages(src)).toContain("'z' is not a declared alphabet symbol or blank");
  });

  it("rejects invalid direction", () => {
    const src = `${validBase};maketransitions(q0,a->q1,b,X)`;
    expect(messages(src)).toContain("'X' is not a valid direction (use L, R, or S)");
  });

  it("accepts case-insensitive directions", () => {
    const src = `${validBase};maketransitions(q0,a->q1,b,l)`;
    expect(messages(src)).toHaveLength(0);
  });

  it("accepts multi-character directions", () => {
    const src = `${validBase};maketransitions(q0,a->q1,b,LL)`;
    expect(messages(src)).toHaveLength(0);
  });

  it("accepts S (stay) direction", () => {
    const src = `${validBase};maketransitions(q0,a->q1,b,S)`;
    expect(messages(src)).toHaveLength(0);
  });

  it("rejects bare symbol for multi-tape read", () => {
    const src = `settapecount(2);${validBase};maketransitions(q0,a->q1,{b,b},{R,R})`;
    expect(messages(src)).toContain("'read' requires a tuple of 2 symbols for multi-tape machines");
  });

  it("rejects bare symbol for multi-tape move", () => {
    const src = `settapecount(2);${validBase};maketransitions(q0,{a,a}->q1,{b,b},R)`;
    expect(messages(src)).toContain("'move' requires a tuple of 2 directions for multi-tape machines");
  });

  it("rejects wrong tuple size for read", () => {
    const src = `settapecount(2);${validBase};maketransitions(q0,{a}->q1,{b,b},{R,R})`;
    expect(messages(src)).toContain("'read' tuple has 1 symbols but tape count is 2");
  });

  it("rejects wrong tuple size for move", () => {
    const src = `settapecount(2);${validBase};maketransitions(q0,{a,a}->q1,{b,b},{R})`;
    expect(messages(src)).toContain("'move' tuple has 1 directions but tape count is 2");
  });

  it("accepts valid multi-tape transition", () => {
    const src = `settapecount(2);${validBase};maketransitions(q0,{a,b}->q1,{b,a},{R,L})`;
    expect(messages(src)).toHaveLength(0);
  });

  it("rejects undeclared symbol in multi-tape tuple", () => {
    const src = `settapecount(2);${validBase};maketransitions(q0,{a,z}->q1,{b,a},{R,L})`;
    expect(messages(src)).toContain("'z' is not a declared alphabet symbol or blank");
  });

  it("rejects invalid direction in multi-tape tuple", () => {
    const src = `settapecount(2);${validBase};maketransitions(q0,{a,a}->q1,{b,b},{R,X})`;
    expect(messages(src)).toContain("'X' is not a valid direction (use L, R, or S)");
  });
});

// ─── Diagnostic shape ────────────────────────────────────────────────────────

describe("analyzer — diagnostic shape", () => {
  it("produces diagnostics with phase 'semantic'", () => {
    const diags = analyzeSource("makeinit(q9)").diagnostics;
    expect(diags.length).toBeGreaterThan(0);
    expect(diags[0].phase).toBe("semantic");
  });

  it("includes line number and offsets", () => {
    const diags = analyzeSource("makeinit(q9)").diagnostics;
    expect(diags[0].line).toBe(1);
    expect(typeof diags[0].from).toBe("number");
    expect(typeof diags[0].to).toBe("number");
  });

  it("reports multiple errors in one program", () => {
    const result = analyzeSource("maketransitions(q9,z->q8,y,X)");
    expect(result.diagnostics.length).toBeGreaterThanOrEqual(4);
  });
});
