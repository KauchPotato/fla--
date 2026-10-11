import { describe, it, expect, vi, beforeEach } from "vitest";
import { createSignal } from "solid-js";
import { render } from "solid-js/web";
import CodeEditor from "./CodeEditor";
import { Parser } from "./tmParser";

describe("CodeEditor Component", () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
  });

  it("renders mode tabs", () => {
    render(
      () => (
        <CodeEditor
          testCases={[]}
          onTestCasesChange={() => {}}
          onRunTests={() => {}}
          hasResults={false}
          singleInput="1011"
        />
      ),
      container
    );

    const buttons = Array.from(container.querySelectorAll("button"));
    const complexityBtn = buttons.find((btn) =>
      btn.textContent?.includes("COMPLEXITY")
    );

    expect(complexityBtn).toBeDefined();
  });

  it("shows a syntax example in the empty main code editor", () => {
    render(
      () => (
        <CodeEditor
          testCases={[]}
          onTestCasesChange={() => {}}
          onRunTests={() => {}}
          hasResults={false}
          singleInput="1011"
        />
      ),
      container,
    );

    const placeholder = container.querySelector(".cm-placeholder");
    expect(placeholder?.textContent).toContain("makeStates(q0,q1)");
    expect(placeholder?.textContent).toContain("makeTransitions(q0, 0 -> q1, 1, R)");
    expect(placeholder?.textContent).toContain("\n");
  });

  it("does not echo externally synchronized code as a user edit", () => {
    const [value, setValue] = createSignal("");
    const onChange = vi.fn();

    render(() => <Parser value={value()} onChange={onChange} />, container);
    setValue("makeStates(q0,q1);");

    expect(onChange).not.toHaveBeenCalled();
    expect(container.querySelector(".cm-content")?.textContent).toContain("makeStates(q0,q1);");
  });

  describe("problem mode", () => {
    const cases = [
      { id: "1", name: "no ones", input: "00", expectedOutput: "00", expected: "acc" as const, cutoff: 0 },
    ];

    function renderLocked(onRunTests = vi.fn()) {
      render(
        () => (
          <CodeEditor
            testCases={cases}
            onTestCasesChange={() => {}}
            onRunTests={onRunTests}
            hasResults={false}
            singleInput="1011"
            readOnlyTests
          />
        ),
        container,
      );
      return onRunTests;
    }

    it("replaces the editable tests panel with a locked list", () => {
      renderLocked();
      const text = container.textContent ?? "";
      expect(text).toContain("LOCKED TESTS");
      expect(text).toContain("no ones");
      expect(text).toContain("RUN VISIBLE CASES");
      expect(text).not.toContain("RUN TESTS (");
    });

    it("runs the visible cases locally from the locked panel", () => {
      const onRunTests = renderLocked();
      const button = [...container.querySelectorAll("button")].find(
        (b) => b.textContent === "RUN VISIBLE CASES",
      ) as HTMLButtonElement;
      button.click();
      expect(onRunTests).toHaveBeenCalledTimes(1);
    });

    it("keeps the editable panel when not in problem mode", () => {
      render(
        () => (
          <CodeEditor
            testCases={cases}
            onTestCasesChange={() => {}}
            onRunTests={() => {}}
            hasResults={false}
            singleInput="1011"
          />
        ),
        container,
      );
      expect(container.textContent).not.toContain("LOCKED TESTS");
      expect(container.textContent).toContain("RUN TESTS (1)");
    });
  });
});
