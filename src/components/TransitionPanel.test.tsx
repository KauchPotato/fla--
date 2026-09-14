import { describe, it, expect, beforeEach } from "vitest";
import { render } from "solid-js/web";
import TransitionPanel from "./TransitionPanel";

describe("TransitionPanel Component", () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
  });

  it("renders state transitions container without crashing", () => {
    render(() => <TransitionPanel />, container);
    expect(container.innerHTML).not.toBe("");
  });
});
