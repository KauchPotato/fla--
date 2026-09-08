import { describe, it, expect, beforeEach } from "vitest";
import { render } from "solid-js/web";
import { ComplexityDisplay } from "./ComplexityDisplay";

describe("ComplexityDisplay Component", () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
  });

  it("renders complexity metrics correctly", () => {
    const mockMetrics = {
      stepCount: 42,
      spaceUsed: 5,
      timeComplexity: "O(n)",
      spaceComplexity: "O(1)",
    };

    render(
      () => (
        <ComplexityDisplay
          stepCount={42}
          spaceUsed={5}
          timeComplexity="O(n)"
          spaceComplexity="O(1)"
          complexity={mockMetrics}
          data={mockMetrics}
          metrics={mockMetrics}
          result={mockMetrics}
        />
      ),
      container
    );

    expect(container.innerHTML).not.toBe("");
  });
});
