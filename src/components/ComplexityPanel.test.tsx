import { describe, it, expect, beforeEach } from "vitest";
import { render } from "solid-js/web";
import { ComplexityPanel } from "./ComplexityPanel";

describe("ComplexityPanel Component", () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
  });

  it("renders without crashing with default props", () => {
    const mockData = [
      { inputLength: 1, stepCount: 2, spaceUsed: 1 },
      { inputLength: 2, stepCount: 4, spaceUsed: 2 },
    ];

    render(
      () => (
        <ComplexityPanel
          data={mockData}
          timeComplexity="O(n)"
          spaceComplexity="O(n)"
        />
      ),
      container
    );

    expect(container.innerHTML).not.toBe("");
  });
});
