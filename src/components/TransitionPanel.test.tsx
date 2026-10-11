import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render } from "solid-js/web";
import TransitionPanel from "./TransitionPanel";

const {
  mockMachine,
  mockAddTransition,
  mockUpdateTransition,
  mockRemoveTransition,
  mockGenerateId,
} = vi.hoisted(() => ({
  mockMachine: {
    states: [
      { id: "q0", label: "q0" },
      { id: "q1", label: "q1" },
    ],
    transitions: [
      {
        id: "t1",
        curr_state: "q0",
        input: ["0"],
        next_state: "q1",
        output: ["0"],
        direction: ["R"],
      },
    ],
    tapeCount: 1,
  },
  mockAddTransition: vi.fn(),
  mockUpdateTransition: vi.fn(),
  mockRemoveTransition: vi.fn(),
  mockGenerateId: vi.fn(() => "new-id"),
}));

vi.mock("../store/machineStore", () => ({
  machine: mockMachine,
  addTransition: mockAddTransition,
  updateTransition: mockUpdateTransition,
  removeTransition: mockRemoveTransition,
  generateId: mockGenerateId,
}));

describe("TransitionPanel Component", () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    vi.clearAllMocks();
    mockMachine.transitions = [
      {
        id: "t1",
        curr_state: "q0",
        input: ["0"],
        next_state: "q1",
        output: ["0"],
        direction: ["R"],
      },
    ];
  });

  afterEach(() => {
    document.body.removeChild(container);
  });

  it("renders table headers", () => {
    render(() => <TransitionPanel />, container);
    expect(container.textContent).toContain("FROM → TO");
    expect(container.textContent).toContain("READ");
    expect(container.textContent).toContain("WRITE");
    expect(container.textContent).toContain("MOVE");
  });

  it("shows transitions from machine store", () => {
    render(() => <TransitionPanel />, container);
    expect(container.textContent).toContain("q0");
    expect(container.textContent).toContain("q1");
  });

  it("shows empty state when no transitions", () => {
    mockMachine.transitions = [];
    render(() => <TransitionPanel />, container);
    expect(container.textContent).toContain("No transitions yet");
  });

  it("renders transition form", () => {
    render(() => <TransitionPanel />, container);
    const form = container.querySelector("form");
    expect(form).toBeTruthy();
  });

  it("shows ADD button initially", () => {
    render(() => <TransitionPanel />, container);
    const buttons = Array.from(container.querySelectorAll("button"));
    const addBtn = buttons.find((b) => b.textContent?.trim() === "ADD");
    expect(addBtn).toBeTruthy();
  });

  it("displays transition row with correct data", () => {
    render(() => <TransitionPanel />, container);
    const rows = container.querySelectorAll("tbody tr");
    expect(rows.length).toBeGreaterThan(0);
    const firstRow = rows[0];
    expect(firstRow.textContent).toContain("q0");
    expect(firstRow.textContent).toContain("q1");
  });

  it("has delete button for each transition", () => {
    render(() => <TransitionPanel />, container);
    const deleteButtons = Array.from(container.querySelectorAll("button")).filter(
      (b) => b.title === "Delete transition"
    );
    expect(deleteButtons.length).toBeGreaterThan(0);
  });

  it("calls removeTransition when delete button clicked", () => {
    render(() => <TransitionPanel />, container);
    const deleteBtn = container.querySelector("button[title='Delete transition']") as HTMLButtonElement;
    deleteBtn.click();
    expect(mockRemoveTransition).toHaveBeenCalledWith("t1");
  });

  it("enters edit mode when row clicked", () => {
    render(() => <TransitionPanel />, container);
    const rows = container.querySelectorAll("tbody tr");
    const firstRow = rows[0] as HTMLTableRowElement;
    firstRow.click();
    const buttons = Array.from(container.querySelectorAll("button"));
    const updateBtn = buttons.find((b) => b.textContent?.trim() === "UPDATE");
    expect(updateBtn).toBeTruthy();
  });

  it("shows arrow symbol between states", () => {
    render(() => <TransitionPanel />, container);
    expect(container.textContent).toContain("→");
  });

  it("formats input/output/direction correctly", () => {
    render(() => <TransitionPanel />, container);
    const rows = container.querySelectorAll("tbody tr");
    const firstRow = rows[0];
    const cells = firstRow.querySelectorAll("td");
    expect(cells.length).toBeGreaterThanOrEqual(4);
  });

  it("renders with multiple transitions", () => {
    mockMachine.transitions = [
      {
        id: "t1",
        curr_state: "q0",
        input: ["0"],
        next_state: "q1",
        output: ["0"],
        direction: ["R"],
      },
      {
        id: "t2",
        curr_state: "q1",
        input: ["1"],
        next_state: "q0",
        output: ["1"],
        direction: ["L"],
      },
    ];
    render(() => <TransitionPanel />, container);
    const rows = container.querySelectorAll("tbody tr");
    expect(rows.length).toBe(2);
  });

  it("applies editing style to selected row", () => {
    render(() => <TransitionPanel />, container);
    const rows = container.querySelectorAll("tbody tr");
    const firstRow = rows[0] as HTMLTableRowElement;
    firstRow.click();
    expect(firstRow.style.backgroundColor).not.toBe("");
  });
});
