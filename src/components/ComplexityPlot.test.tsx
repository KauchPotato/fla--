import { describe, it, expect, beforeEach } from "vitest";
import { render } from "solid-js/web";
import { ComplexityPlot } from "./ComplexityPlot";

describe("ComplexityPlot Component", () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
  });

  it("renders SVG/Canvas plot container correctly", () => {
    const mockPoints = [
      {
        n: 1,
        complexity: {
          timeComplexity: 10,
          spaceComplexity: 5,
          stepCount: 10,
          spaceUsed: 5,
          time: 10,
          space: 5,
        },
      },
      {
        n: 2,
        complexity: {
          timeComplexity: 20,
          spaceComplexity: 10,
          stepCount: 20,
          spaceUsed: 10,
          time: 20,
          space: 10,
        },
      },
    ];

    render(
      () => (
        <ComplexityPlot
          data={mockPoints}
          title="Step Complexity"
          xLabel="Input Size"
          yLabel="Steps"
        />
      ),
      container
    );

    expect(container.innerHTML).not.toBe("");
  });
});
