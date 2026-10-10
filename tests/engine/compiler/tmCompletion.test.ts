import { describe, it, expect } from "vitest";
import { EditorState } from "@codemirror/state";
import { CompletionContext } from "@codemirror/autocomplete";
import { tmCompletionSource } from "~/engine/compiler/tmCompletion";

function contextAt(doc: string, pos: number, explicit = false): CompletionContext {
  const state = EditorState.create({ doc });
  return new CompletionContext(state, pos, explicit);
}

function labelsOf(doc: string, pos = doc.length, machineData?: Parameters<typeof tmCompletionSource>[1]) {
  const result = tmCompletionSource(contextAt(doc, pos, true), machineData);
  return result?.options.map((o) => o.label) ?? null;
}

describe("tmCompletionSource — basic behavior", () => {
  it("returns null when there is no word and completion isn't explicit", () => {
    const state = EditorState.create({ doc: "setalpha(a); " });
    const context = new CompletionContext(state, state.doc.length, false);
    expect(tmCompletionSource(context)).toBeNull();
  });

  it("returns options when completion is explicit, even with an empty word", () => {
    const result = tmCompletionSource(contextAt("", 0, true));
    expect(result).not.toBeNull();
    expect(result!.options.length).toBeGreaterThan(0);
  });

  it("returns options when there is a partial word to complete", () => {
    const doc = "make";
    const result = tmCompletionSource(contextAt(doc, doc.length, false));
    expect(result).not.toBeNull();
    expect(result!.from).toBe(0);
  });

  it("includes move directions and variant names in every completion", () => {
    const labels = labelsOf("");
    expect(labels).toEqual(
      expect.arrayContaining(["L", "R", "S", "single-tape", "multi-tape", "computational", "nondeterministic"]),
    );
  });

  it("applies a keyword completion with a trailing open paren", () => {
    const result = tmCompletionSource(contextAt("", 0, true));
    const setalpha = result!.options.find((o) => o.label === "setalpha");
    expect(setalpha?.apply).toBe("setalpha(");
  });
});

describe("tmCompletionSource — variant gating (no variant / non-computational)", () => {
  it("offers makeaccept and makereject but not makehalt with no variant context", () => {
    const labels = labelsOf("");
    expect(labels).toContain("makeaccept");
    expect(labels).toContain("makereject");
    expect(labels).not.toContain("makehalt");
  });

  it("offers makeaccept and makereject but not makehalt for an explicit non-computational variant from the document", () => {
    const labels = labelsOf("setvariant(single-tape);");
    expect(labels).toContain("makeaccept");
    expect(labels).toContain("makereject");
    expect(labels).not.toContain("makehalt");
  });

  it("does not offer settapecount for a single-tape variant", () => {
    const labels = labelsOf("setvariant(single-tape);");
    expect(labels).not.toContain("settapecount");
  });
});

describe("tmCompletionSource — variant gating (computational)", () => {
  it("offers makehalt but not makeaccept/makereject when the document declares computational", () => {
    const labels = labelsOf("setvariant(computational);");
    expect(labels).toContain("makehalt");
    expect(labels).not.toContain("makeaccept");
    expect(labels).not.toContain("makereject");
  });

  it("prefers machineData variant over the document-derived variant", () => {
    const labels = labelsOf("setvariant(single-tape);", undefined, {
      states: [],
      alphabet: [],
      blank: "_",
      variant: "computational",
      tapeCount: 1,
    });
    expect(labels).toContain("makehalt");
    expect(labels).not.toContain("makeaccept");
    expect(labels).not.toContain("makereject");
  });
});

describe("tmCompletionSource — variant gating (multi-tape)", () => {
  it("offers settapecount for multi-tape", () => {
    const labels = labelsOf("setvariant(multi-tape);");
    expect(labels).toContain("settapecount");
  });

  it("offers settapecount for multi-tape-multi-step", () => {
    const labels = labelsOf("setvariant(multi-tape-multi-step);");
    expect(labels).toContain("settapecount");
  });

  it("does not offer settapecount for multi-step (single-tape family)", () => {
    const labels = labelsOf("setvariant(multi-step);");
    expect(labels).not.toContain("settapecount");
  });

  it("still gates makehalt/makeaccept by computational-ness, independent of tape count", () => {
    const labels = labelsOf("setvariant(multi-tape);");
    expect(labels).toContain("makeaccept");
    expect(labels).toContain("makereject");
    expect(labels).not.toContain("makehalt");
  });
});

describe("tmCompletionSource — machineData precedence", () => {
  it("uses machineData tapeCount/alphabet/blank/states over document context when provided", () => {
    const doc = "setvariant(single-tape);setalpha(a);setblank(_);makestates(q0);";
    const result = tmCompletionSource(contextAt(doc, doc.length, true), {
      states: ["p0", "p1"],
      alphabet: ["x", "y"],
      blank: "#",
      variant: "multi-tape",
      tapeCount: 3,
    });
    const labels = result!.options.map((o) => o.label);
    // machineData variant (multi-tape) should win, enabling settapecount
    expect(labels).toContain("settapecount");
  });

  it("falls back to document-derived context when machineData is undefined", () => {
    const labels = labelsOf("setvariant(computational);", undefined, undefined);
    expect(labels).toContain("makehalt");
  });
});

describe("tmCompletionSource — keyword info text", () => {
  it("describes maketransitions differently for multi-tape vs single-tape", () => {
    const singleTape = tmCompletionSource(contextAt("", 0, true))!.options.find(
      (o) => o.label === "maketransitions",
    );
    const multiTape = tmCompletionSource(contextAt("", 0, true), {
      states: [],
      alphabet: [],
      blank: "_",
      variant: "multi-tape",
      tapeCount: 2,
    })!.options.find((o) => o.label === "maketransitions");

    const singleInfo = typeof singleTape?.info === "function"
      ? (singleTape.info() as HTMLElement).textContent ?? ""
      : String(singleTape?.info ?? "");
    const multiInfo = typeof multiTape?.info === "function"
      ? (multiTape.info() as HTMLElement).textContent ?? ""
      : String(multiTape?.info ?? "");

    expect(singleInfo).toMatch(/maketransitions\(q0, a -> q1, b, R\)/);
    expect(multiInfo).toMatch(/brace tuples/);
  });

  it("provides non-empty info for every keyword option", () => {
    const result = tmCompletionSource(contextAt("", 0, true), {
      states: [],
      alphabet: [],
      blank: "_",
      variant: "computational",
      tapeCount: 1,
    });
    const keywordOptions = result!.options.filter((o) => o.type === "function");
    for (const opt of keywordOptions) {
      expect(opt.info).toBeTruthy();
    }
  });
});
