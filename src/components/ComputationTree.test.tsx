import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "solid-js/web";
import { loadMachine } from "../store/machineStore";
import { ComputationTreePanel } from "./ComputationTree";

describe("ComputationTreePanel navigation", () => {
  let container: HTMLDivElement;
  let dispose: (() => void) | undefined;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    loadMachine({
      states: [
        { id: "q0", label: "q0", x: 0, y: 0, isStart: true, isAccept: false, isReject: false },
        { id: "q1", label: "q1", x: 100, y: 0, isStart: false, isAccept: true, isReject: false },
      ],
      transitions: [
        { id: "t0", curr_state: "q0", next_state: "q1", input: ["0"], output: ["0"], direction: ["S"] },
      ],
      inputAlphabet: ["0"],
      tapeAlphabet: ["_", "0"],
      blank: "_",
      variant: "nondeterministic",
      tapeCount: 1,
    });
  });

  afterEach(() => {
    dispose?.();
    document.body.removeChild(container);
  });

  it("zooms, pans, resets, and keeps node selection working", () => {
    const onSelectConfig = vi.fn();
    dispose = render(
      () => <ComputationTreePanel singleInput="0" onSelectConfig={onSelectConfig} />,
      container,
    );

    const viewport = container.querySelector('[aria-label="Computation tree viewport"]') as HTMLDivElement;
    const content = container.querySelector(".computation-tree-content") as HTMLDivElement;
    const zoomIn = container.querySelector('[aria-label="Zoom in on computation tree"]') as HTMLButtonElement;
    const fit = container.querySelector('[aria-label="Fit computation tree to view"]') as HTMLButtonElement;
    const reset = container.querySelector('[aria-label="Reset computation tree view"]') as HTMLButtonElement;

    expect(viewport).toBeTruthy();
    vi.spyOn(viewport, "getBoundingClientRect").mockReturnValue({
      width: 400,
      height: 300,
    } as DOMRect);
    zoomIn.click();
    expect(content.style.transform).toContain("scale(1.2)");
    expect(content.style.transform).toContain("translate(-40px, -30px)");

    viewport.dispatchEvent(new MouseEvent("pointerdown", {
      bubbles: true,
      button: 0,
      clientX: 50,
      clientY: 60,
    }));
    viewport.dispatchEvent(new MouseEvent("pointermove", {
      bubbles: true,
      button: 0,
      clientX: 80,
      clientY: 100,
    }));
    viewport.dispatchEvent(new MouseEvent("pointerup", {
      bubbles: true,
      button: 0,
      clientX: 80,
      clientY: 100,
    }));
    expect(content.style.transform).toContain("translate(-10px, 10px)");

    reset.click();
    expect(content.style.transform).toContain("translate(0px, 0px) scale(1)");

    vi.spyOn(viewport, "getBoundingClientRect").mockReturnValue({
      width: 180,
      height: 150,
    } as DOMRect);
    fit.click();
    const fitScale = Number(content.style.transform.match(/scale\(([^)]+)\)/)?.[1]);
    expect(fitScale).toBeGreaterThan(0);
    expect(fitScale).toBeLessThan(1);

    const node = container.querySelector("svg g")!;
    node.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, button: 0 }));
    node.dispatchEvent(new MouseEvent("pointerup", { bubbles: true, button: 0 }));
    node.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(onSelectConfig).toHaveBeenCalledOnce();
  });
});