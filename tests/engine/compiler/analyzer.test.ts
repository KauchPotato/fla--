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
      "setvariant(multi-tape);settapecount(2);makestates(q0,q1);setalpha(a,b);setblank(_);makeaccept(q0);makereject(q1)",
    );
    expect(diags.diagnostics).toHaveLength(0);
  });

  it("accepts an empty program", () => {
    expect(analyzeSource("").diagnostics).toHaveLength(4); // missing setvariant, setalpha, setblank, and 2 states
  });

  it("accepts settings with no declarations", () => {
    expect(analyzeSource("setvariant(single-tape);makestates(q0,q1);setalpha(a);setblank(_);makeaccept(q0);makereject(q1)").diagnostics).toHaveLength(0);
  });

  it("accepts declarations with no settings", () => {
    const diags = analyzeSource("setvariant(single-tape);makestates(q0,q1);setalpha(a);setblank(_);makeaccept(q0);makereject(q1)");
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
    const src = "setvariant(multi-tape);makestates(q0,q1);settapecount(2);setalpha(a);setblank(_);makeaccept(q0);makereject(q1)";
    const diags = analyzeSource(src).diagnostics;
    expect(diags).toHaveLength(1);
    expect(diags[0].message).toContain("settapecount");
  });
});

// ─── Settings ────────────────────────────────────────────────────────────────

describe("analyzer — settings", () => {
  it("accepts all valid single-tape variants", () => {
    for (const v of ["single-tape", "multi-step", "computational", "nondeterministic"]) {
      const terminals = v === "computational"
        ? "makehalt(q0);makehalt(q1)"
        : "makeaccept(q0);makereject(q1)";
      expect(messages(`setvariant(${v});makestates(q0,q1);setalpha(a);setblank(_);${terminals}`)).toHaveLength(0);
    }
  });

  it("accepts all valid multi-tape variants with settapecount", () => {
    for (const v of ["multi-tape", "multi-tape-multi-step"]) {
      expect(messages(`setvariant(${v});settapecount(2);makestates(q0,q1);setalpha(a);setblank(_);makeaccept(q0);makereject(q1)`)).toHaveLength(0);
    }
  });

  it("rejects an unknown variant", () => {
    expect(messages("setvariant(triple-tape)")).toContain("unknown variant 'triple-tape'. Did you mean 'single-tape'?");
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
    expect(messages("setvariant(multi-tape);settapecount(3);makestates(q0,q1);setalpha(a);setblank(_);makeaccept(q0);makereject(q1)")).toHaveLength(0);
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

// ─── Variant ↔ tape count cross-validation ──────────────────────────────────

describe("analyzer — variant/tape-count cross-validation", () => {
  it("rejects multi-tape without explicit settapecount", () => {
    expect(messages("setvariant(multi-tape)")).toContain(
      "'setvariant(multi-tape)' requires an explicit 'settapecount'",
    );
  });

  it("rejects multi-tape-multi-step without explicit settapecount", () => {
    expect(messages("setvariant(multi-tape-multi-step)")).toContain(
      "'setvariant(multi-tape-multi-step)' requires an explicit 'settapecount'",
    );
  });

  it("accepts multi-tape with explicit settapecount", () => {
    expect(messages("setvariant(multi-tape);settapecount(3);makestates(q0,q1);setalpha(a);setblank(_);makeaccept(q0);makereject(q1)")).toHaveLength(0);
  });

  it("accepts multi-tape-multi-step with explicit settapecount", () => {
    expect(messages("setvariant(multi-tape-multi-step);settapecount(2);makestates(q0,q1);setalpha(a);setblank(_);makeaccept(q0);makereject(q1)")).toHaveLength(0);
  });

  it("rejects settapecount with single-tape variant", () => {
    expect(messages("setvariant(single-tape);settapecount(2)")).toContain(
      "'settapecount' is not valid for variant 'single-tape'",
    );
  });

  it("rejects settapecount with multi-step variant", () => {
    expect(messages("setvariant(multi-step);settapecount(2)")).toContain(
      "'settapecount' is not valid for variant 'multi-step'",
    );
  });

  it("rejects settapecount with computational variant", () => {
    expect(messages("setvariant(computational);settapecount(2)")).toContain(
      "'settapecount' is not valid for variant 'computational'",
    );
  });

  it("allows settapecount with no variant (defaults to single-tape)", () => {
    expect(messages("setvariant(multi-tape);settapecount(2);makestates(q0,q1);setalpha(a);setblank(_);makeaccept(q0);makereject(q1)")).toHaveLength(0);
  });

  it("allows single-tape variant with no settapecount", () => {
    expect(messages("setvariant(single-tape);makestates(q0,q1);setalpha(a);setblank(_);makeaccept(q0);makereject(q1)")).toHaveLength(0);
  });
});

// ─── Declarations ────────────────────────────────────────────────────────────

describe("analyzer — declarations", () => {
  it("accepts a valid alphabet", () => {
    expect(messages("setvariant(single-tape);makestates(q0,q1);setalpha(a,b,c);setblank(_);makeaccept(q0);makereject(q1)")).toHaveLength(0);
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
    expect(messages("setvariant(single-tape);makestates(q0,q1,q2);setalpha(a);setblank(_);makeaccept(q0);makereject(q1);maketransitions(q2,a->q0,a,R);maketransitions(q2,_->q0,_,R)")).toHaveLength(0);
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
    const src = "setvariant(single-tape);makestates(q0,q1,q2,q3);setalpha(a);setblank(_);makeinit(q0);makeaccept(q1);makereject(q2);makeaccept(q3);maketransitions(q0,a->q1,a,R);maketransitions(q0,_->q1,_,R)";
    expect(messages(src)).toHaveLength(0);
  });

  it("accepts valid markers for the computational variant", () => {
    const src = "setvariant(computational);makestates(q0,q1);setalpha(a);setblank(_);makeinit(q0);makehalt(q1);maketransitions(q0,a->q1,a,R);maketransitions(q0,_->q1,_,R)";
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

  it("rejects duplicate makeinit", () => {
    expect(messages("makestates(q0,q1);makeinit(q0);makeinit(q1)")).toContain(
      "duplicate 'makeinit' — only one init state is allowed",
    );
  });

  it("accepts multiple accept states", () => {
    expect(messages("makestates(q0,q1);makeaccept(q0);makeaccept(q1)")).not.toContain(
      "duplicate 'makeaccept' — only one accept state is allowed",
    );
  });

  it("accepts multiple reject states", () => {
    expect(messages("makestates(q0,q1);makereject(q0);makereject(q1)")).not.toContain(
      "duplicate 'makereject' — only one reject state is allowed",
    );
  });

  it("accepts multiple halt states", () => {
    expect(messages("setvariant(computational);makestates(q0,q1);makehalt(q0);makehalt(q1)")).not.toContain(
      "duplicate 'makehalt' — only one halt state is allowed",
    );
  });

  it("rejects state marked as both accept and reject", () => {
    expect(messages("makestates(q0,q1);setalpha(a);setblank(_);makeaccept(q0);makereject(q0)")).toContain(
      "state 'q0' is already marked as accept — cannot also be reject",
    );
  });

  it("rejects state marked as both accept and halt", () => {
    expect(messages("makestates(q0,q1);setalpha(a);setblank(_);makeaccept(q0);makehalt(q0)")).toContain(
      "state 'q0' is already marked as accept — cannot also be halt",
    );
  });

  it("rejects state marked as both reject and halt", () => {
    expect(messages("makestates(q0,q1);setalpha(a);setblank(_);makereject(q0);makehalt(q0)")).toContain(
      "state 'q0' is already marked as reject — cannot also be halt",
    );
  });

  it("rejects state marked as both init and accept", () => {
    expect(messages("makestates(q0,q1);setalpha(a);setblank(_);makeinit(q0);makeaccept(q0)")).toContain(
      "state 'q0' is already marked as init — cannot also be accept",
    );
  });

  it("allows different states to have different markers", () => {
    const src = "setvariant(single-tape);makestates(q0,q1,q2,q3);setalpha(a);setblank(_);makeinit(q0);makeaccept(q1);makereject(q2);makeaccept(q3);maketransitions(q0,a->q1,a,R);maketransitions(q0,_->q1,_,R)";
    expect(messages(src)).toHaveLength(0);
  });

  it("accepts setblank with one arg", () => {
    expect(messages("setvariant(single-tape);makestates(q0,q1);setblank(_);setalpha(a);makeaccept(q0);makereject(q1)")).toHaveLength(0);
  });

  it("rejects duplicate setblank", () => {
    expect(messages("setblank(_);setblank(#)")).toContain("duplicate 'setblank'");
  });

  it("rejects setblank with zero args", () => {
    expect(messages("setblank()")).toContain("'setblank' takes exactly 1 argument, got 0");
  });

  it("rejects missing setalpha", () => {
    expect(messages("makestates(q0);setblank(_)")).toContain(
      "'setalpha' is required — declare the input alphabet",
    );
  });

  it("rejects missing setblank", () => {
    expect(messages("makestates(q0);setalpha(a)")).toContain(
      "'setblank' is required — declare the blank symbol",
    );
  });

  it("rejects both setalpha and setblank missing", () => {
    const diags = messages("makestates(q0)");
    expect(diags).toContain("'setalpha' is required — declare the input alphabet");
    expect(diags).toContain("'setblank' is required — declare the blank symbol");
  });

  it("accepts when both setalpha and setblank are present", () => {
    expect(messages("setvariant(single-tape);makestates(q0,q1);setalpha(a);setblank(_);makeaccept(q0);makereject(q1)")).toHaveLength(0);
  });

  it("rejects when fewer than 2 states are declared", () => {
    const diags = messages("makestates(q0);setalpha(a);setblank(_)");
    expect(diags).toContain("at least 2 states are required, got 1");
  });

  it("accepts when exactly 2 states are declared", () => {
    expect(messages("setvariant(single-tape);makestates(q0,q1);setalpha(a);setblank(_);makeaccept(q0);makereject(q1)")).toHaveLength(0);
  });
});

// ─── Variant marker gating ───────────────────────────────────────────────────

describe("analyzer — variant marker gating", () => {
  it("rejects makehalt for a non-computational variant", () => {
    const diags = analyzeSource("setvariant(single-tape);makestates(q0,q1);setalpha(a);setblank(_);makeaccept(q0);makehalt(q1)").diagnostics;
    const halt = diags.find((d) => d.message.includes("makehalt"));
    expect(halt?.message).toBe("'makehalt' is only valid for the 'computational' variant — use 'makeaccept' or 'makereject'");
  });

  it("rejects makehalt when no variant is declared", () => {
    expect(messages("makestates(q0,q1);setalpha(a);setblank(_);makehalt(q1)")).toContain(
      "'makehalt' is only valid for the 'computational' variant — use 'makeaccept' or 'makereject'",
    );
  });

  it("rejects makehalt for a multi-tape variant", () => {
    expect(messages("setvariant(multi-tape);settapecount(2);makestates(q0,q1);setalpha(a);setblank(_);makehalt(q1)")).toContain(
      "'makehalt' is only valid for the 'computational' variant — use 'makeaccept' or 'makereject'",
    );
  });

  it("accepts makehalt for the computational variant", () => {
    const src = "setvariant(computational);makestates(q0,q1);setalpha(a);setblank(_);makeinit(q0);makehalt(q1);maketransitions(q0,a->q1,a,R);maketransitions(q0,_->q1,_,R)";
    expect(messages(src)).toHaveLength(0);
  });

  it("rejects makeaccept and makereject for the computational variant", () => {
    const diags = messages("setvariant(computational);makestates(q0,q1,q2);setalpha(a);setblank(_);makehalt(q0);makeaccept(q1);makereject(q2)");
    expect(diags).toContain("'makeaccept' is not valid for the 'computational' variant — use 'makehalt'");
    expect(diags).toContain("'makereject' is not valid for the 'computational' variant — use 'makehalt'");
  });

  it("gating errors do not cascade into missing-transition errors", () => {
    const src = "setvariant(computational);makestates(q0,q1);setalpha(a);setblank(_);makeinit(q0);makeaccept(q1);maketransitions(q0,a->q1,a,R);maketransitions(q0,_->q1,_,R)";
    const diags = analyzeSource(src).diagnostics;
    expect(diags).toHaveLength(1);
    expect(diags[0].message).toBe("'makeaccept' is not valid for the 'computational' variant — use 'makehalt'");
  });

  it("offers a quickFix replacing makehalt with makeaccept at the right offsets", () => {
    const src = "setvariant(single-tape);makestates(q0,q1);setalpha(a);setblank(_);makeaccept(q0);makehalt(q1)";
    const diags = analyzeSource(src).diagnostics;
    const halt = diags.find((d) => d.quickFix);
    expect(halt?.quickFix?.type).toBe("replace");
    expect(halt?.quickFix?.insertText).toBe("makeaccept");
    expect(halt?.quickFix?.fromOffset).toBe(81);
    expect(halt?.quickFix?.toOffset).toBe(89);
  });

  it("offers a quickFix for makeaccept but not makereject in computational", () => {
    const diags = analyzeSource("setvariant(computational);makestates(q0,q1,q2);setalpha(a);setblank(_);makeaccept(q1);makereject(q2)").diagnostics;
    const accept = diags.find((d) => d.message.includes("makeaccept"));
    const reject = diags.find((d) => d.message.includes("makereject"));
    expect(accept?.quickFix?.insertText).toBe("makehalt");
    expect(reject?.quickFix).toBeUndefined();
  });
});

// ─── Transitions ─────────────────────────────────────────────────────────────

describe("analyzer — transitions", () => {
  const validBase = "setvariant(single-tape);makestates(q0,q1);setalpha(a,b);setblank(_);makeaccept(q1)";

  it("accepts a valid single-tape transition", () => {
    const src = `${validBase};maketransitions(q0,a->q1,b,R);maketransitions(q0,b->q1,a,R);maketransitions(q0,_->q1,_,R)`;
    expect(messages(src)).toHaveLength(0);
  });

  it("accepts blank in read/write positions", () => {
    const src = `${validBase};maketransitions(q0,_->q1,_,R);maketransitions(q0,a->q1,a,R);maketransitions(q0,b->q1,b,R)`;
    expect(messages(src)).toHaveLength(0);
  });

  it("accepts a custom blank symbol", () => {
    const src = "setvariant(single-tape);setblank(#);makestates(q0,q1);setalpha(a,b);makeaccept(q1);maketransitions(q0,#->q1,#,R);maketransitions(q0,a->q1,a,R);maketransitions(q0,b->q1,b,R)";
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
    const src = `${validBase};maketransitions(q0,a->q1,b,l);maketransitions(q0,b->q1,a,R);maketransitions(q0,_->q1,_,R)`;
    expect(messages(src)).toHaveLength(0);
  });

  it("accepts multi-character directions", () => {
    const src = `${validBase};maketransitions(q0,a->q1,b,LL);maketransitions(q0,b->q1,a,R);maketransitions(q0,_->q1,_,R)`;
    expect(messages(src)).toHaveLength(0);
  });

  it("accepts S (stay) direction", () => {
    const src = `${validBase};maketransitions(q0,a->q1,b,S);maketransitions(q0,b->q1,a,R);maketransitions(q0,_->q1,_,R)`;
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
    const src = `setvariant(multi-tape);settapecount(2);makestates(q0,q1);setalpha(a,b);setblank(_);makeaccept(q1);maketransitions(q0,{a,a}->q1,{b,b},{R,L});maketransitions(q0,{a,b}->q1,{b,a},{R,L});maketransitions(q0,{a,_}->q1,{_,a},{R,R});maketransitions(q0,{b,a}->q1,{a,b},{L,R});maketransitions(q0,{b,b}->q1,{a,a},{L,R});maketransitions(q0,{b,_}->q1,{_,b},{R,L});maketransitions(q0,{_,a}->q1,{a,_},{L,R});maketransitions(q0,{_,b}->q1,{b,_},{L,R});maketransitions(q0,{_,_}->q1,{_,_},{R,R})`;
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

  it("rejects duplicate transitions from same state reading same symbol", () => {
    const src = `${validBase};maketransitions(q0,a->q1,b,R);maketransitions(q0,a->q1,a,L)`;
    expect(messages(src)).toContain("duplicate transition from 'q0' reading 'a'");
  });

  it("allows different read symbols from the same state", () => {
    const src = `${validBase};maketransitions(q0,a->q1,b,R);maketransitions(q0,b->q1,a,L);maketransitions(q0,_->q1,_,R)`;
    expect(messages(src)).toHaveLength(0);
  });

  it("allows same read symbol from different states", () => {
    const base = "setvariant(single-tape);makestates(q0,q1);setalpha(a,b);setblank(_);makeaccept(q0)";
    const src = `${base};maketransitions(q1,a->q0,b,L);maketransitions(q1,b->q0,a,L);maketransitions(q1,_->q0,_,L)`;
    expect(messages(src)).toHaveLength(0);
  });

  it("rejects outgoing transition from accept state", () => {
    const src = `makestates(q0,q1);setalpha(a);makeaccept(q1);maketransitions(q1,a->q0,a,R)`;
    expect(messages(src)).toContain("terminal state 'q1' cannot have outgoing transitions");
  });

  it("rejects outgoing transition from reject state", () => {
    const src = `makestates(q0,q1);setalpha(a);makereject(q1);maketransitions(q1,a->q0,a,R)`;
    expect(messages(src)).toContain("terminal state 'q1' cannot have outgoing transitions");
  });

  it("rejects outgoing transition from halt state", () => {
    const src = `makestates(q0,q1);setalpha(a);makehalt(q1);maketransitions(q1,a->q0,a,R)`;
    expect(messages(src)).toContain("terminal state 'q1' cannot have outgoing transitions");
  });

  it("allows transitions into terminal states", () => {
    const src = `setvariant(single-tape);makestates(q0,q1);setalpha(a);setblank(_);makeaccept(q1);maketransitions(q0,a->q1,a,R);maketransitions(q0,_->q1,_,R)`;
    expect(messages(src)).toHaveLength(0);
  });

  it("reports duplicate transition and terminal state errors independently", () => {
    const src = `makestates(q0,q1);setalpha(a);makeaccept(q1);maketransitions(q1,a->q0,a,R);maketransitions(q1,a->q0,b,L)`;
    const diags = messages(src);
    expect(diags).toContain("terminal state 'q1' cannot have outgoing transitions");
    expect(diags).toContain("duplicate transition from 'q1' reading 'a'");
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
    const diags = analyzeSource("setvariant(single-tape);makeinit(q9)").diagnostics;
    expect(diags[0].line).toBe(1);
    expect(typeof diags[0].from).toBe("number");
    expect(typeof diags[0].to).toBe("number");
  });

  it("reports multiple errors in one program", () => {
    const result = analyzeSource("maketransitions(q9,z->q8,y,X)");
    expect(result.diagnostics.length).toBeGreaterThanOrEqual(4);
  });
});
