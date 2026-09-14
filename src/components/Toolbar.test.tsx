import { describe, it, expect, vi, beforeEach } from "vitest";
import { render } from "solid-js/web";
import Toolbar from "./Toolbar";

describe("Toolbar Component", () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
  });

  it("renders toolbar controls cleanly", () => {
    const handlePlay = vi.fn();
    const handleInputChange = vi.fn();

    render(
      () => (
        <Toolbar
          input="101"
          onInputChange={handleInputChange}
          onPlay={handlePlay}
          onPause={() => {}}
          onStep={() => {}}
          onReset={() => {}}
          speed={5}
          onSpeedChange={() => {}}
          isPlaying={false}
          dynamicMode={false}
          onDynamicToggle={() => {}}
        />
      ),
      container
    );

    expect(container.textContent).toContain("Save JSON");
  });
});
