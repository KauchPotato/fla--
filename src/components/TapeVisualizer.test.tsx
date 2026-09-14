import { describe, it, expect, beforeEach } from "vitest";
import { render } from "solid-js/web";
import { TapeVisualizer } from "./TapeVisualizer";

describe("TapeVisualizer Component", () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
  });

  it("renders state badge and tape symbols in DOM", () => {
    render(
      () => (
        <TapeVisualizer
          config={{
            tapes: [{ content: ["1", "0", "1"], headIndex: 1 }],
            step: 0,
            halted: false,
            accepted: false,
            stateId: "q_add",
          }}
          currentState="q_add"
        />
      ),
      container
    );

    expect(container.textContent).toContain("q_add");
    expect(container.textContent).toContain("1");
    expect(container.textContent).toContain("0");
  });
});
