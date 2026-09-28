import { describe, it, expect, beforeEach } from "vitest";
import { createSignal } from "solid-js";
import { render } from "solid-js/web";
import { machine, setVariant } from "../store/machineStore";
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

  it("expands the visible tape area for multiple tapes", () => {
    const [config, setConfig] = createSignal<{
      tapes: { content: string[]; headIndex: number }[];
      step: number;
      halted: boolean;
      accepted: boolean;
      stateId: string;
    }>();

    render(
      () => <TapeVisualizer config={config()} />,
      container
    );

    const tapeViewport = Array.from(container.querySelectorAll("div")).find(
      (element) => element.style.height.endsWith("px") && element.style.overflowY === "auto",
    );
    expect(tapeViewport).toBeTruthy();

    setConfig({
      tapes: [
        { content: ["1"], headIndex: 0 },
        { content: ["0"], headIndex: 0 },
      ],
      step: 0,
      halted: false,
      accepted: false,
      stateId: "q0",
    });

    expect(tapeViewport!.style.height).toBe("216px");
    expect(container.textContent).toContain("TAPE 1");
    expect(container.textContent).toContain("TAPE 2");
  });

  it("renders the output of a halted computational machine", () => {
    const previousVariant = machine.variant;
    setVariant("computational");
    try {
      render(
        () => (
          <TapeVisualizer
            config={{
              tapes: [{ content: ["1", "0"], headIndex: 1 }],
              step: 1,
              halted: true,
              accepted: false,
              stateId: "qhalt",
            }}
          />
        ),
        container,
      );

      expect(container.textContent).toContain("OUTPUT:");
      expect(container.textContent).toContain("10");
    } finally {
      setVariant(previousVariant);
    }
  });
});
