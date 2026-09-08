import { describe, it, expect, beforeEach } from "vitest";
import { render } from "solid-js/web";
import Counter from "./Counter";

describe("Counter Component", () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
  });

  it("renders counter initial state", () => {
    render(() => <Counter />, container);
    expect(container.textContent).toBeDefined();
  });
});
