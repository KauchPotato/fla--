import { describe, it, expect, beforeEach } from "vitest";
import { render } from "solid-js/web";
import CodeEditor from "./CodeEditor";

describe("CodeEditor Component", () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
  });

  it("renders mode tabs and switches to complexity view on click", () => {
    render(() => <CodeEditor />, container);

    const buttons = Array.from(container.querySelectorAll("button"));
    const complexityBtn = buttons.find((btn) => btn.textContent?.includes("Complexity"));

    expect(complexityBtn).toBeDefined();

    if (complexityBtn) {
      (complexityBtn as HTMLButtonElement).click();
      expect(container.textContent).toContain("Test Case Inputs");
    }
  });
});
