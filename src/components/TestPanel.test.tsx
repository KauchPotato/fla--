import { describe, it, expect, vi, beforeEach } from "vitest";
import { render } from "solid-js/web";
import TestPanel from "./TestPanel";

describe("TestPanel Component", () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    Object.defineProperty(Range.prototype, "getClientRects", {
      configurable: true,
      value: () => [],
    });
    Object.defineProperty(Range.prototype, "getBoundingClientRect", {
      configurable: true,
      value: () => new DOMRect(),
    });
  });

  it("updates the Run Tests count as test cases are edited", async () => {
    const onTestCasesChange = vi.fn();
    render(
      () => (
        <TestPanel
          testCases={[]}
          onTestCasesChange={onTestCasesChange}
          onRunTests={() => {}}
          hasResults={false}
        />
      ),
      container,
    );

    const runButton = Array.from(container.querySelectorAll("button")).find(
      (button) => button.textContent?.includes("RUN TESTS"),
    )!;
    expect(runButton.textContent).toContain("(0)");

    const editor = container.querySelector(".cm-content") as HTMLElement;
    editor.textContent = "makeiotest(t1, 0, 101, 101, acc);";
    editor.dispatchEvent(
      new InputEvent("input", {
        bubbles: true,
        inputType: "insertText",
        data: ";",
      }),
    );
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(runButton.textContent).toContain("(1)");
    expect(onTestCasesChange).toHaveBeenCalledWith([
      expect.objectContaining({ name: "t1", input: "101", expected: "acc" }),
    ]);
  });
});