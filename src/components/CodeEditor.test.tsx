import { describe, it, expect, beforeEach } from "vitest";
import { render } from "solid-js/web";
import CodeEditor from "./CodeEditor";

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
});
