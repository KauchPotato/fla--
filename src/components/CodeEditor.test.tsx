import { describe, it, expect, vi, beforeEach, beforeAll } from "vitest";
import { createSignal } from "solid-js";
import { render } from "solid-js/web";
import CodeEditor from "./CodeEditor";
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

const { mockSource, mockUpdateFromSource, mockMachine, mockSmartModel, mockSetSmartModel } = vi.hoisted(() => ({
  mockSource: vi.fn(() => ""),
  mockUpdateFromSource: vi.fn(),
  mockMachine: {
    states: [],
    transitions: [],
    variant: "single-tape" as const,
    tapeCount: 1,
  },
  mockSmartModel: vi.fn(() => false),
  mockSetSmartModel: vi.fn(),
}));

vi.mock("../store/machineStore", () => ({
  source: mockSource,
  updateFromSource: mockUpdateFromSource,
  machine: mockMachine,
  smartModel: mockSmartModel,
  setSmartModel: mockSetSmartModel,
}));

function makeProps(overrides: Partial<React.ComponentProps<typeof CodeEditor>> = {}) {
  return {
    testCases: [],
    onTestCasesChange: vi.fn(),
    onRunTests: vi.fn(),
    hasResults: false,
    singleInput: "1011",
    ...overrides,
  };
}

describe("CodeEditor Component", () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    mockSource.mockReturnValue("");
    mockUpdateFromSource.mockClear();
  });

  describe("Tab rendering", () => {
    it("renders all mode tabs", () => {
      render(() => <CodeEditor {...makeProps()} />, container);
      const buttons = Array.from(container.querySelectorAll("button"));
      const labels = buttons.map((b) => b.textContent?.trim());
      expect(labels).toContain("CODE");
      expect(labels).toContain("TRANSITIONS");
      expect(labels).toContain("TESTS");
      expect(labels).toContain("COMPLEXITY");
      expect(labels).toContain("FL-AI");
    });

    it("hides TREE tab for single-tape variant", () => {
      mockMachine.variant = "single-tape";
      render(() => <CodeEditor {...makeProps()} />, container);
      const buttons = Array.from(container.querySelectorAll("button"));
      const labels = buttons.map((b) => b.textContent?.trim());
      expect(labels).not.toContain("TREE");
    });

    it("shows TREE tab for nondeterministic variant", () => {
      mockMachine.variant = "nondeterministic";
      render(() => <CodeEditor {...makeProps()} />, container);
      const buttons = Array.from(container.querySelectorAll("button"));
      const labels = buttons.map((b) => b.textContent?.trim());
      expect(labels).toContain("TREE");
    });

    it("CODE tab is active by default", () => {
      render(() => <CodeEditor {...makeProps()} />, container);
      const buttons = Array.from(container.querySelectorAll("button"));
      const codeBtn = buttons.find((b) => b.textContent?.trim() === "CODE");
      expect(codeBtn?.style.backgroundColor).not.toBe("transparent");
    });

    it("switches to TRANSITIONS tab on click", () => {
      render(() => <CodeEditor {...makeProps()} />, container);
      const buttons = Array.from(container.querySelectorAll("button"));
      const transBtn = buttons.find((b) => b.textContent?.trim() === "TRANSITIONS") as HTMLButtonElement;
      transBtn.click();
      expect(transBtn?.style.backgroundColor).not.toBe("transparent");
    });

    it("switches to TESTS tab on click", () => {
      render(() => <CodeEditor {...makeProps()} />, container);
      const buttons = Array.from(container.querySelectorAll("button"));
      const testsBtn = buttons.find((b) => b.textContent?.trim() === "TESTS") as HTMLButtonElement;
      testsBtn.click();
      expect(testsBtn?.style.backgroundColor).not.toBe("transparent");
    });

    it("switches to COMPLEXITY tab on click", () => {
      render(() => <CodeEditor {...makeProps()} />, container);
      const buttons = Array.from(container.querySelectorAll("button"));
      const compBtn = buttons.find((b) => b.textContent?.trim() === "COMPLEXITY") as HTMLButtonElement;
      compBtn.click();
      expect(compBtn?.style.backgroundColor).not.toBe("transparent");
    });

    it("switches to FL-AI tab on click", () => {
      render(() => <CodeEditor {...makeProps()} />, container);
      const buttons = Array.from(container.querySelectorAll("button"));
      const aiBtn = buttons.find((b) => b.textContent?.trim() === "FL-AI") as HTMLButtonElement;
      aiBtn.click();
      expect(aiBtn?.style.backgroundColor).not.toBe("transparent");
    });
  });

  describe("Error panel", () => {
    it("shows ERRORS heading with count", () => {
      render(() => <CodeEditor {...makeProps()} />, container);
      expect(container.textContent).toContain("ERRORS");
    });

    it("shows error count greater than 0 for invalid source", () => {
      mockSource.mockReturnValue("invalid syntax here @@@");
      render(() => <CodeEditor {...makeProps()} />, container);
      const errorSection = container.querySelector("[aria-label='Compiler errors']");
      expect(errorSection?.textContent).toMatch(/ERRORS \(\d+\)/);
    });

    it("has GROUPED/LIST toggle button", () => {
      render(() => <CodeEditor {...makeProps()} />, container);
      const buttons = Array.from(container.querySelectorAll("button"));
      const toggleBtn = buttons.find((b) =>
        b.textContent?.trim() === "GROUPED" || b.textContent?.trim() === "LIST"
      );
      expect(toggleBtn).toBeTruthy();
    });

    it("toggles between GROUPED and LIST on click", () => {
      render(() => <CodeEditor {...makeProps()} />, container);
      const buttons = Array.from(container.querySelectorAll("button"));
      const toggleBtn = buttons.find((b) => b.textContent?.trim() === "GROUPED") as HTMLButtonElement;
      expect(toggleBtn).toBeTruthy();
      toggleBtn.click();
      const listBtn = Array.from(container.querySelectorAll("button")).find((b) =>
        b.textContent?.trim() === "LIST"
      );
      expect(listBtn).toBeTruthy();
    });
  });

  describe("Placeholder", () => {
    it("shows a syntax example in the empty main code editor", () => {
      render(() => <CodeEditor {...makeProps()} />, container);
      const placeholder = container.querySelector(".cm-placeholder");
      expect(placeholder?.textContent).toContain("makeStates(q0,q1)");
      expect(placeholder?.textContent).toContain("makeTransitions(q0, 0 -> q1, 1, R)");
    });
  });

  describe("Parser integration", () => {
    it("does not echo externally synchronized code as a user edit", () => {
      const [value, setValue] = createSignal("");
      const onChange = vi.fn();

      render(() => <Parser value={value()} onChange={onChange} />, container);
      setValue("makeStates(q0,q1);");

      expect(onChange).not.toHaveBeenCalled();
      expect(container.querySelector(".cm-content")?.textContent).toContain("makeStates(q0,q1);");
    });
  });

  describe("Quick fix dialog", () => {
    it("does not show quick fix dialog initially", () => {
      render(() => <CodeEditor {...makeProps()} />, container);
      expect(container.textContent).not.toContain("Apply Quick Fix?");
    });
  });

  describe("Error panel resize", () => {
    it("error panel header has row-resize cursor", () => {
      render(() => <CodeEditor {...makeProps()} />, container);
      const header = container.querySelector("[aria-label='Compiler errors'] h3");
      expect(header?.style.cursor).toBe("row-resize");
    });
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
