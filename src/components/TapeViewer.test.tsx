import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { render } from "solid-js/web";
import TapeViewer from "./TapeViewer";
import type { Configuration } from "../engine/types";

describe("TapeViewer Component", () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
  });

  afterEach(() => {
    document.body.removeChild(container);
  });

  it("shows placeholder when no config provided", () => {
    render(() => <TapeViewer />, container);
    expect(container.textContent).toContain("Run the machine to see tape contents");
  });

  it("shows placeholder when config is undefined", () => {
    render(() => <TapeViewer config={undefined} />, container);
    expect(container.textContent).toContain("Run the machine to see tape contents");
  });

  it("renders single tape with content", () => {
    const config: Configuration = {
      state: "q0",
      tapes: [
        {
          content: ["0", "1", "1", "0"],
          headIndex: 0,
        },
      ],
      step: 0,
      halted: false,
    };
    render(() => <TapeViewer config={config} />, container);
    expect(container.textContent).toContain("Tape 1");
    expect(container.textContent).toContain("0");
    expect(container.textContent).toContain("1");
  });

  it("renders multiple tapes", () => {
    const config: Configuration = {
      state: "q0",
      tapes: [
        { content: ["0", "1"], headIndex: 0 },
        { content: ["1", "0"], headIndex: 1 },
      ],
      step: 0,
      halted: false,
    };
    render(() => <TapeViewer config={config} />, container);
    expect(container.textContent).toContain("Tape 1");
    expect(container.textContent).toContain("Tape 2");
  });

  it("highlights head position", () => {
    const config: Configuration = {
      state: "q0",
      tapes: [
        { content: ["0", "1", "0"], headIndex: 1 },
      ],
      step: 0,
      halted: false,
    };
    render(() => <TapeViewer config={config} />, container);
    const cells = container.querySelectorAll("span.inline-flex");
    expect(cells.length).toBe(3);
    const headCell = cells[1];
    expect(headCell.classList.toString()).toContain("bg-[#e7f1ff]");
    expect(headCell.classList.toString()).toContain("font-bold");
  });

  it("renders empty tape with blank symbol", () => {
    const config: Configuration = {
      state: "q0",
      tapes: [
        { content: [], headIndex: 0 },
      ],
      step: 0,
      halted: false,
    };
    render(() => <TapeViewer config={config} />, container);
    expect(container.textContent).toContain("_");
  });

  it("displays tape cells with correct structure", () => {
    const config: Configuration = {
      state: "q0",
      tapes: [
        { content: ["a", "b"], headIndex: 0 },
      ],
      step: 0,
      halted: false,
    };
    render(() => <TapeViewer config={config} />, container);
    const cells = container.querySelectorAll("span.inline-flex");
    expect(cells.length).toBe(2);
    expect(cells[0].textContent).toBe("a");
    expect(cells[1].textContent).toBe("b");
  });
});
