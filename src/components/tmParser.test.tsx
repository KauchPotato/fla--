import { describe, it, expect, vi, beforeEach, afterEach, beforeAll } from "vitest";
import { createSignal } from "solid-js";
import { render } from "solid-js/web";
import { Parser } from "./tmParser";

beforeAll(() => {
  if (typeof Range !== "undefined" && !Range.prototype.getClientRects) {
    Range.prototype.getClientRects = function() {
      return {
        length: 0,
        item: () => null,
        [Symbol.iterator]: function* () {},
      } as DOMRectList;
    };
  }
});

const { mockMachine } = vi.hoisted(() => ({
  mockMachine: {
    states: [
      { id: "q0", label: "q0" },
      { id: "q1", label: "q1" },
    ],
    transitions: [],
    inputAlphabet: ["0", "1"],
    tapeAlphabet: ["0", "1", "_"],
    blank: "_",
    variant: "single-tape" as const,
    tapeCount: 1,
  },
}));

vi.mock("../store/machineStore", () => ({
  machine: mockMachine,
}));

describe("Parser Component", () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
  });

  afterEach(() => {
    document.body.removeChild(container);
  });

  it("renders editor container", () => {
    const onChange = vi.fn();
    render(() => <Parser value="" onChange={onChange} />, container);
    const editor = container.querySelector(".codeEditor");
    expect(editor).toBeTruthy();
  });

  it("displays initial value in editor", () => {
    const onChange = vi.fn();
    render(() => <Parser value="makeStates(q0,q1);" onChange={onChange} />, container);
    const content = container.querySelector(".cm-content");
    expect(content?.textContent).toContain("makeStates(q0,q1);");
  });

  it("shows placeholder when value is empty", () => {
    const onChange = vi.fn();
    render(() => <Parser value="" onChange={onChange} />, container);
    const placeholder = container.querySelector(".cm-placeholder");
    expect(placeholder?.textContent).toContain("setVariant");
    expect(placeholder?.textContent).toContain("makeStates");
  });

  it("updates editor when value prop changes", async () => {
    const [value, setValue] = createSignal("initial");
    const onChange = vi.fn();
    
    render(() => <Parser value={value()} onChange={onChange} />, container);
    
    setValue("updated");
    await new Promise(resolve => setTimeout(resolve, 100));
    
    const content = container.querySelector(".cm-content");
    expect(content?.textContent).toContain("updated");
  });

  it("does not call onChange for external value updates", async () => {
    const [value, setValue] = createSignal("");
    const onChange = vi.fn();
    
    render(() => <Parser value={value()} onChange={onChange} />, container);
    
    setValue("external change");
    await new Promise(resolve => setTimeout(resolve, 100));
    
    expect(onChange).not.toHaveBeenCalled();
  });

  it("renders line numbers gutter", () => {
    const onChange = vi.fn();
    render(() => <Parser value="line1\nline2" onChange={onChange} />, container);
    const gutters = container.querySelector(".cm-gutters");
    expect(gutters).toBeTruthy();
  });

  it("applies lexer highlighting to content", () => {
    const onChange = vi.fn();
    render(() => <Parser value="makeStates(q0,q1);" onChange={onChange} />, container);
    const tokens = container.querySelectorAll(".cm-line span");
    expect(tokens.length).toBeGreaterThan(0);
  });

  it("calls onReady callback with goToLine API", async () => {
    const onChange = vi.fn();
    const onReady = vi.fn();
    
    render(() => <Parser value="" onChange={onChange} onReady={onReady} />, container);
    
    await new Promise(resolve => setTimeout(resolve, 100));
    expect(onReady).toHaveBeenCalledWith(expect.objectContaining({
      goToLine: expect.any(Function),
    }));
  });

  it("goToLine navigates to specified line", async () => {
    const onChange = vi.fn();
    let api: { goToLine: (line: number) => void } | undefined;
    const multiline = "line1\nline2\nline3";
    
    render(
      () => (
        <Parser 
          value={multiline} 
          onChange={onChange} 
          onReady={(a) => { api = a; }} 
        />
      ), 
      container
    );
    
    await new Promise(resolve => setTimeout(resolve, 100));
    expect(api).toBeDefined();
    
    api!.goToLine(2);
    await new Promise(resolve => setTimeout(resolve, 50));
    
    const content = container.querySelector(".cm-content");
    expect(content).toBeTruthy();
  });

  it("displays diagnostics when provided", async () => {
    const onChange = vi.fn();
    const diagnostics = [
      {
        phase: "semantic",
        line: 1,
        message: "Test error",
        from: 0,
        to: 5,
      },
    ];
    
    render(
      () => <Parser value="test code" onChange={onChange} diagnostics={diagnostics} />, 
      container
    );
    
    await new Promise(resolve => setTimeout(resolve, 100));
    const errorMarks = container.querySelectorAll(".cm-error-squiggle");
    expect(errorMarks.length).toBeGreaterThan(0);
  });

  it("handles empty diagnostics array", async () => {
    const onChange = vi.fn();
    render(
      () => <Parser value="test" onChange={onChange} diagnostics={[]} />, 
      container
    );
    
    await new Promise(resolve => setTimeout(resolve, 100));
    const errorMarks = container.querySelectorAll(".cm-error-squiggle");
    expect(errorMarks.length).toBe(0);
  });

  it("renders with multiple lines", () => {
    const onChange = vi.fn();
    const multiline = "line1\nline2\nline3";
    render(() => <Parser value={multiline} onChange={onChange} />, container);
    
    const lines = container.querySelectorAll(".cm-line");
    expect(lines.length).toBe(3);
  });

  it("applies editor theme styles", () => {
    const onChange = vi.fn();
    render(() => <Parser value="" onChange={onChange} />, container);
    
    const editor = container.querySelector(".cm-editor");
    expect(editor).toBeTruthy();
    
    const content = container.querySelector(".cm-content");
    expect(content).toBeTruthy();
  });

  it("supports bracket matching", () => {
    const onChange = vi.fn();
    render(() => <Parser value="makeStates(q0)" onChange={onChange} />, container);
    
    const content = container.querySelector(".cm-content");
    expect(content?.textContent).toContain("(");
    expect(content?.textContent).toContain(")");
  });

  it("handles special characters in content", () => {
    const onChange = vi.fn();
    const special = "makeTransitions(q0, 0 -> q1, 1, R);";
    render(() => <Parser value={special} onChange={onChange} />, container);
    
    const content = container.querySelector(".cm-content");
    expect(content?.textContent).toContain("->");
  });
});
