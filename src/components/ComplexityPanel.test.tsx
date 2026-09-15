import { describe, it, expect, beforeEach } from "vitest";
import { render } from "solid-js/web";
import { ComplexityPanel } from "./ComplexityPanel";

describe("ComplexityPanel Component", () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
  });

  it("renders without crashing with empty test cases", () => {
    render(
      () => (
        <ComplexityPanel
          testCases={[]}
          singleInput="1011"
        />
      ),
      container
    );

    expect(container.innerHTML).not.toBe("");
  });
});
