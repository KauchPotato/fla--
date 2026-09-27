import { describe, it, expect, vi, beforeEach } from "vitest";
import { render } from "solid-js/web";
import TestPanel from "./TestPanel";

describe("TestPanel Component", () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
  });

  it("updates the Run Tests count as test cases are edited", () => {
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

    const textarea = container.querySelector("textarea")!;
    textarea.value = "makeiotest(t1, 0, 101, 101, acc);";
    textarea.dispatchEvent(new Event("input", { bubbles: true }));

    expect(runButton.textContent).toContain("(1)");
    expect(onTestCasesChange).toHaveBeenCalledWith([
      expect.objectContaining({ name: "t1", input: "101", expected: "acc" }),
    ]);
  });
});