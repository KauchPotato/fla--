import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render } from "solid-js/web";
import DiagramView from "./DiagramView";
import { machine, addState, removeState, addTransition, removeTransition, updateState } from "../store/machineStore";

// --- Mocks ---

// Mock machineStore with reactive store
vi.mock("../store/machineStore", async () => {
  const solidStore = await import("solid-js/store");
  const [machine, setMachine] = solidStore.createStore({
    states: [
      { id: "s0", label: "q0", x: 100, y: 100, isStart: true, isAccept: false, isReject: false },
      { id: "s1", label: "q1", x: 300, y: 100, isStart: false, isAccept: true, isReject: false },
    ],
    transitions: [
      { id: "t0", curr_state: "s0", next_state: "s1", input: ["1"], output: ["1"], direction: ["R"] },
    ],
    inputAlphabet: ["0", "1"],
    tapeAlphabet: ["_", "0", "1"],
    blank: "_",
    variant: "single-tape" as const,
    tapeCount: 1,
  });
  return {
    machine,
    setMachineForTests: setMachine,
    addState: vi.fn(),
    updateState: vi.fn(),
    removeState: vi.fn(),
    addTransition: vi.fn(),
    updateTransition: vi.fn(),
    removeTransition: vi.fn(),
    generateId: vi.fn(() => "test-id-" + Math.random().toString(36).slice(2, 6)),
  };
});

// Mock TransitionForm
vi.mock("./TransitionForm", () => ({
  default: (props: any) => {
    const el = document.createElement("div");
    el.setAttribute("data-testid", "transition-form");
    el.textContent = "TransitionForm";
    return el;
  },
  TransitionFormData: {},
}));

// Canvas / rendering mocks
let nextAnimationFrame: FrameRequestCallback | undefined;
let fillRectColors: string[] = [];
let drawnTextFonts: string[] = [];
const mockCtx = {
  save: vi.fn(),
  restore: vi.fn(),
  scale: vi.fn(),
  translate: vi.fn(),
  rotate: vi.fn(),
  clearRect: vi.fn(),
  beginPath: vi.fn(),
  moveTo: vi.fn(),
  lineTo: vi.fn(),
  arc: vi.fn(),
  stroke: vi.fn(),
  fill: vi.fn(),
  fillText: vi.fn(() => drawnTextFonts.push((mockCtx as any).font)),
  measureText: vi.fn((text: string) => ({ width: text.length * 6 })),
  strokeRect: vi.fn(),
  fillRect: vi.fn(() => fillRectColors.push((mockCtx as any).fillStyle)),
  closePath: vi.fn(),
  setLineDash: vi.fn(),
  strokeText: vi.fn(),
};

beforeEach(() => {
  nextAnimationFrame = undefined;
  fillRectColors = [];
  drawnTextFonts = [];
  // Mock canvas getContext
  HTMLCanvasElement.prototype.getContext = vi.fn(() => mockCtx) as any;

  // Mock pointer capture (not available in jsdom)
  Element.prototype.setPointerCapture = vi.fn();
  Element.prototype.releasePointerCapture = vi.fn();

  // Mock ResizeObserver
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });

  // Mock requestAnimationFrame / cancelAnimationFrame
  vi.stubGlobal("requestAnimationFrame", vi.fn((callback: FrameRequestCallback) => {
    nextAnimationFrame = callback;
    return 1;
  }));
  vi.stubGlobal("cancelAnimationFrame", vi.fn());

  // Mock devicePixelRatio
  vi.stubGlobal("devicePixelRatio", 1);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("DiagramView Component", () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
  });

  afterEach(() => {
    document.body.removeChild(container);
  });

  // --- Basic rendering ---

  it("renders the diagram container with canvas element", () => {
    render(() => <DiagramView />, container);
    const diagramContainer = container.querySelector(".diagram-container");
    expect(diagramContainer).toBeTruthy();
    const canvas = diagramContainer!.querySelector("canvas");
    expect(canvas).toBeTruthy();
  });

  it("redraws the canvas and node labels with dark theme colors", () => {
    const previousTheme = document.documentElement.dataset.theme;
    document.documentElement.dataset.theme = "light";
    try {
      render(() => <DiagramView />, container);
      expect(fillRectColors[0]).toBe("#fff");
      expect((mockCtx as any).fillStyle).toBe("#333");

      document.documentElement.dataset.theme = "dark";
      nextAnimationFrame?.(0);

      expect(fillRectColors.at(-1)).toBe("#191e24");
      expect((mockCtx as any).fillStyle).toBe("#e7ebef");
    } finally {
      if (previousTheme === undefined) delete document.documentElement.dataset.theme;
      else document.documentElement.dataset.theme = previousTheme;
    }
  });

  it("shrinks transition labels as connected states move closer", async () => {
    const { setMachineForTests } = await import("../store/machineStore") as any;
    setMachineForTests("states", 1, "x", 300);
    render(() => <DiagramView />, container);
    const wideArrowFontSize = Number.parseFloat(drawnTextFonts[0]);

    setMachineForTests("states", 1, "x", 170);
    nextAnimationFrame?.(0);
    const closeArrowFontSize = Number.parseFloat(drawnTextFonts[3]);

    expect(closeArrowFontSize).toBeLessThan(wideArrowFontSize);
    setMachineForTests("states", 1, "x", 300);
  });

  it("fits long state labels inside the state circle", async () => {
    const { setMachineForTests } = await import("../store/machineStore") as any;
    setMachineForTests("states", [
      { id: "long", label: "state-name-that-is-much-too-long", x: 100, y: 100, isStart: true, isAccept: false, isReject: false },
    ]);
    setMachineForTests("transitions", []);

    try {
      render(() => <DiagramView />, container);

      const stateLabelCall = mockCtx.fillText.mock.calls.find(([text]) =>
        typeof text === "string" && text.startsWith("state-"),
      );
      expect(stateLabelCall).toBeTruthy();
      expect(stateLabelCall?.[0]).toContain("…");
      expect((mockCtx as any).font).toBe("8px Arial");
    } finally {
      setMachineForTests("states", [
        { id: "s0", label: "q0", x: 100, y: 100, isStart: true, isAccept: false, isReject: false },
        { id: "s1", label: "q1", x: 300, y: 100, isStart: false, isAccept: true, isReject: false },
      ]);
      setMachineForTests("transitions", [
        { id: "t0", curr_state: "s0", next_state: "s1", input: ["1"], output: ["1"], direction: ["R"] },
      ]);
    }
  });

  it("renders grid, fit, reset zoom, undo, and redo buttons", () => {
    render(() => <DiagramView />, container);
    const buttons = container.querySelectorAll(".diagram-container > button");
    expect(buttons.length).toBe(5);
  });

  // --- Grid toggle button ---

  it("grid toggle button has correct title when grid is off", () => {
    render(() => <DiagramView />, container);
    const gridBtn = container.querySelector(".diagram-container > button") as HTMLButtonElement;
    expect(gridBtn.getAttribute("title")).toBe("Show grid");
  });

  it("grid toggle button starts dimmed when grid is off", () => {
    render(() => <DiagramView />, container);
    const gridBtn = container.querySelector(".diagram-container > button") as HTMLButtonElement;
    expect(gridBtn.style.opacity).toBe("0.7");
  });

  it("grid toggle button contains an SVG icon", () => {
    render(() => <DiagramView />, container);
    const gridBtn = container.querySelector(".diagram-container > button") as HTMLButtonElement;
    const svg = gridBtn.querySelector("svg");
    expect(svg).toBeTruthy();
  });

  // --- Fit-to-view button ---

  it("fit-to-view button has correct title", () => {
    render(() => <DiagramView />, container);
    const buttons = container.querySelectorAll(".diagram-container > button");
    const fitBtn = buttons[1] as HTMLButtonElement;
    expect(fitBtn.getAttribute("title")).toBe("Fit diagram to view");
  });

  // --- Reset zoom button ---

  it("reset zoom button has correct title", () => {
    render(() => <DiagramView />, container);
    const buttons = container.querySelectorAll(".diagram-container > button");
    const resetBtn = buttons[2] as HTMLButtonElement;
    expect(resetBtn.getAttribute("title")).toBe("Reset zoom");
  });

  // --- Canvas attributes ---

  it("canvas has touch-none class for touch handling", () => {
    render(() => <DiagramView />, container);
    const canvas = container.querySelector("canvas");
    expect(canvas!.classList.contains("touch-none")).toBe(true);
  });

  it("canvas has cursor-crosshair class", () => {
    render(() => <DiagramView />, container);
    const canvas = container.querySelector("canvas");
    expect(canvas!.classList.contains("cursor-crosshair")).toBe(true);
  });

  // --- Context menu suppression ---

  it("container suppresses native context menu", () => {
    render(() => <DiagramView />, container);
    const diagramContainer = container.querySelector(".diagram-container") as HTMLDivElement;
    // Fire a contextmenu event and check preventDefault was called
    const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
    const spy = vi.spyOn(event, "preventDefault");
    diagramContainer.dispatchEvent(event);
    expect(spy).toHaveBeenCalled();
  });

  // --- No dialogs rendered by default ---

  it("does not render rename dialog initially", () => {
    render(() => <DiagramView />, container);
    expect(container.textContent).not.toContain("RENAME STATE");
  });

  it("does not render edit transition dialog initially", () => {
    render(() => <DiagramView />, container);
    expect(container.textContent).not.toContain("EDIT TRANSITION");
  });

  it("does not render context menu initially", () => {
    render(() => <DiagramView />, container);
    expect(container.textContent).not.toContain("Set Accept");
    expect(container.textContent).not.toContain("Set Reject");
  });

  // --- Props passthrough ---

  it("accepts currentStateId prop without error", () => {
    expect(() => {
      render(() => <DiagramView currentStateId="s0" />, container);
    }).not.toThrow();
  });

  it("accepts activeTransitionId prop without error", () => {
    expect(() => {
      render(() => <DiagramView activeTransitionId="t0" />, container);
    }).not.toThrow();
  });

  it("accepts dynamicMode prop without error", () => {
    expect(() => {
      render(() => <DiagramView dynamicMode={true} />, container);
    }).not.toThrow();
  });

  it("accepts testResults prop without error", () => {
    const results = new Map([["s0", { greenCount: 2, redCount: 0, blueCount: 1, orangeCount: 0 }]]);
    expect(() => {
      render(() => <DiagramView testResults={results} />, container);
    }).not.toThrow();
  });

  // --- Grid toggle interaction ---

  it("grid button toggles opacity on click (grid on/off)", () => {
    render(() => <DiagramView />, container);
    const gridBtn = container.querySelector(".diagram-container > button") as HTMLButtonElement;

    // Initially off
    expect(gridBtn.style.opacity).toBe("0.7");
    expect(gridBtn.getAttribute("title")).toBe("Show grid");

    // Click to turn on
    gridBtn.click();
    expect(gridBtn.getAttribute("title")).toBe("Hide grid");
    expect(gridBtn.style.opacity).toBe("1");

    // Click again to turn off
    gridBtn.click();
    expect(gridBtn.getAttribute("title")).toBe("Show grid");
    expect(gridBtn.style.opacity).toBe("0.7");
  });

  // --- Diagram container styling ---

  it("diagram container has correct base classes", () => {
    render(() => <DiagramView />, container);
    const diagramContainer = container.querySelector(".diagram-container") as HTMLDivElement;
    expect(diagramContainer.classList.contains("relative")).toBe(true);
    expect(diagramContainer.classList.contains("w-full")).toBe(true);
    expect(diagramContainer.classList.contains("h-full")).toBe(true);
    expect(diagramContainer.classList.contains("overflow-hidden")).toBe(true);
  });

  // --- Helper: create a pointer event at canvas-relative coords ---
  function makePointerEvent(
    type: string,
    clientX: number,
    clientY: number,
    opts: Partial<PointerEventInit> = {},
  ): PointerEvent {
    return new PointerEvent(type, {
      clientX,
      clientY,
      bubbles: true,
      cancelable: true,
      button: 0,
      pointerId: 1,
      pointerType: "mouse",
      ...opts,
    });
  }

  // --- Fit-to-view and reset zoom buttons ---

  it("fit-to-view button click does not throw with states present", () => {
    render(() => <DiagramView />, container);
    const buttons = container.querySelectorAll(".diagram-container > button");
    const fitBtn = buttons[1] as HTMLButtonElement;
    expect(() => fitBtn.click()).not.toThrow();
  });

  it("reset zoom button click does not throw", () => {
    render(() => <DiagramView />, container);
    const buttons = container.querySelectorAll(".diagram-container > button");
    const resetBtn = buttons[2] as HTMLButtonElement;
    expect(() => resetBtn.click()).not.toThrow();
  });

  // --- Left-click on empty canvas creates a new state ---

  it("left-click on empty canvas area calls addState", () => {
    render(() => <DiagramView />, container);
    const canvas = container.querySelector("canvas") as HTMLCanvasElement;

    // Click far away from any existing state (states at 100,100 and 300,100)
    canvas.dispatchEvent(makePointerEvent("pointerdown", 500, 400));
    canvas.dispatchEvent(makePointerEvent("pointerup", 500, 400));

    expect(addState).toHaveBeenCalled();
    const addedState = (addState as any).mock.calls[0][0];
    expect(addedState).toHaveProperty("id");
    expect(addedState).toHaveProperty("label");
    expect(addedState.x).toBe(500);
    expect(addedState.y).toBe(400);
  });

  it("deselects on the first blank click, then creates on the next", () => {
    render(() => <DiagramView />, container);
    const canvas = container.querySelector("canvas") as HTMLCanvasElement;

    canvas.dispatchEvent(makePointerEvent("pointerdown", 100, 100));
    canvas.dispatchEvent(makePointerEvent("pointerup", 100, 100));
    addState.mockClear();

    canvas.dispatchEvent(makePointerEvent("pointerdown", 500, 400));
    canvas.dispatchEvent(makePointerEvent("pointermove", 506, 400));
    canvas.dispatchEvent(makePointerEvent("pointerup", 506, 400));

    expect(addState).not.toHaveBeenCalled();

    canvas.dispatchEvent(makePointerEvent("pointerdown", 500, 400));
    canvas.dispatchEvent(makePointerEvent("pointerup", 500, 400));

    expect(addState).toHaveBeenCalledOnce();
  });

  it("ends the initial arrow and transition shafts at state circumferences", () => {
    mockCtx.moveTo.mockClear();
    mockCtx.lineTo.mockClear();
    render(() => <DiagramView />, container);

    expect(mockCtx.lineTo).toHaveBeenCalledWith(70, 100);
    expect(mockCtx.lineTo).toHaveBeenCalledWith(270, 100);
  });

  it("renders the arrow at its explicitly selected target port", async () => {
    const store = await import("../store/machineStore") as any;
    const originalTransitions = store.machine.transitions.map((transition: any) => ({ ...transition }));
    store.setMachineForTests("transitions", [
      { ...originalTransitions[0], fromPort: 1, toPort: 6 },
    ]);
    mockCtx.moveTo.mockClear();
    mockCtx.lineTo.mockClear();

    try {
      render(() => <DiagramView />, container);
      expect(mockCtx.moveTo.mock.calls.some(
        ([x, y]) => Math.abs(x - 121.213) < 0.01 && Math.abs(y - 121.213) < 0.01,
      )).toBe(true);
      expect(mockCtx.lineTo).toHaveBeenCalledWith(300, 70);
    } finally {
      store.setMachineForTests("transitions", originalTransitions);
    }
  });

  it("starts an arrow with a double-click and drag between states", () => {
    addTransition.mockClear();
    render(() => <DiagramView />, container);
    const canvas = container.querySelector("canvas") as HTMLCanvasElement;

    canvas.dispatchEvent(makePointerEvent("pointerdown", 100, 100));
    canvas.dispatchEvent(makePointerEvent("pointerup", 100, 100));
    canvas.dispatchEvent(makePointerEvent("pointerdown", 100, 100));
    canvas.dispatchEvent(makePointerEvent("pointermove", 270, 100));
    canvas.dispatchEvent(makePointerEvent("pointerup", 270, 100));

    expect(addTransition).toHaveBeenCalledOnce();
    expect(addTransition).toHaveBeenCalledWith(
      expect.objectContaining({ curr_state: "s0", next_state: "s1", fromPort: 0, toPort: 4 }),
    );
  });

  it("snaps an arrow dropped inside a target state to its source-facing port", () => {
    addTransition.mockClear();
    render(() => <DiagramView />, container);
    const canvas = container.querySelector("canvas") as HTMLCanvasElement;

    canvas.dispatchEvent(makePointerEvent("pointerdown", 100, 100));
    canvas.dispatchEvent(makePointerEvent("pointerup", 100, 100));
    canvas.dispatchEvent(makePointerEvent("pointerdown", 100, 100));
    canvas.dispatchEvent(makePointerEvent("pointermove", 300, 100));
    canvas.dispatchEvent(makePointerEvent("pointerup", 300, 100));

    expect(addTransition).toHaveBeenCalledWith(
      expect.objectContaining({ curr_state: "s0", next_state: "s1", fromPort: 0, toPort: 4 }),
    );
  });

  it("toggles selection when the same state is clicked twice", () => {
    mockCtx.arc.mockClear();
    render(() => <DiagramView />, container);
    const canvas = container.querySelector("canvas") as HTMLCanvasElement;
    const renderFrame = () => {
      const calls = (requestAnimationFrame as any).mock.calls;
      calls[calls.length - 1][0](0);
    };

    canvas.dispatchEvent(makePointerEvent("pointerdown", 100, 100));
    canvas.dispatchEvent(makePointerEvent("pointerup", 100, 100));
    renderFrame();
    expect(mockCtx.arc.mock.calls.some((call) => call[2] === 38)).toBe(true);

    mockCtx.arc.mockClear();
    canvas.dispatchEvent(makePointerEvent("pointerdown", 100, 100));
    canvas.dispatchEvent(makePointerEvent("pointerup", 100, 100));
    renderFrame();
    expect(mockCtx.arc.mock.calls.some((call) => call[2] === 38)).toBe(false);
  });

  it("shows circumference squares only while an arrow is being drawn", () => {
    mockCtx.fillRect.mockClear();
    render(() => <DiagramView />, container);
    const canvas = container.querySelector("canvas") as HTMLCanvasElement;
    const renderFrame = () => {
      const calls = (requestAnimationFrame as any).mock.calls;
      calls[calls.length - 1][0](0);
    };

    canvas.dispatchEvent(makePointerEvent("pointerdown", 100, 100));
    canvas.dispatchEvent(makePointerEvent("pointerup", 100, 100));
    canvas.dispatchEvent(makePointerEvent("pointerdown", 100, 100));
    mockCtx.fillRect.mockClear();
    renderFrame();
    expect(mockCtx.fillRect).toHaveBeenCalledTimes(18);

    canvas.dispatchEvent(makePointerEvent("pointerup", 100, 100));
    mockCtx.fillRect.mockClear();
    renderFrame();
    expect(mockCtx.fillRect).toHaveBeenCalledTimes(2);
  });

  it("starts an arrow by dragging from a circumference port", () => {
    addTransition.mockClear();
    render(() => <DiagramView />, container);
    const canvas = container.querySelector("canvas") as HTMLCanvasElement;

    canvas.dispatchEvent(makePointerEvent("pointerdown", 130, 100));
    canvas.dispatchEvent(makePointerEvent("pointermove", 270, 100));
    canvas.dispatchEvent(makePointerEvent("pointerup", 270, 100));

    expect(addTransition).toHaveBeenCalledWith(
      expect.objectContaining({ curr_state: "s0", next_state: "s1", fromPort: 0, toPort: 4 }),
    );
  });

  // --- Right-click on a state shows context menu ---

  it("right-click on a state shows state context menu", () => {
    render(() => <DiagramView />, container);
    const canvas = container.querySelector("canvas") as HTMLCanvasElement;

    // Right-click on state s0 at (100, 100)
    canvas.dispatchEvent(makePointerEvent("pointerdown", 100, 100, { button: 2 }));
    canvas.dispatchEvent(makePointerEvent("pointerup", 100, 100, { button: 2 }));

    // Context menu should appear with state options
    expect(container.textContent).toContain("State: q0");
    expect(container.textContent).toContain("Set Accept");
    expect(container.textContent).toContain("Set Reject");
    expect(container.textContent).toContain("Rename");
    expect(container.textContent).toContain("Self-Loop");
    expect(container.textContent).toContain("Delete");
  });

  // --- Context menu: Set Accept ---

  it("context menu 'Set Accept' calls updateState with isAccept", () => {
    render(() => <DiagramView />, container);
    const canvas = container.querySelector("canvas") as HTMLCanvasElement;

    // Right-click on state s0
    canvas.dispatchEvent(makePointerEvent("pointerdown", 100, 100, { button: 2 }));
    canvas.dispatchEvent(makePointerEvent("pointerup", 100, 100, { button: 2 }));

    // Click "Set Accept"
    const menuItems = Array.from(container.querySelectorAll("div"));
    const acceptItem = menuItems.find((el) => el.textContent?.trim() === "Set Accept");
    expect(acceptItem).toBeTruthy();
    acceptItem!.click();

    expect(updateState).toHaveBeenCalledWith("s0", { isAccept: true, isReject: false });
  });

  // --- Context menu: Set Reject ---

  it("context menu 'Set Reject' calls updateState with isReject", () => {
    render(() => <DiagramView />, container);
    const canvas = container.querySelector("canvas") as HTMLCanvasElement;

    canvas.dispatchEvent(makePointerEvent("pointerdown", 100, 100, { button: 2 }));
    canvas.dispatchEvent(makePointerEvent("pointerup", 100, 100, { button: 2 }));

    const menuItems = Array.from(container.querySelectorAll("div"));
    const rejectItem = menuItems.find((el) => el.textContent?.trim() === "Set Reject");
    rejectItem!.click();

    expect(updateState).toHaveBeenCalledWith("s0", { isReject: true, isAccept: false });
  });

  // --- Context menu: Delete state ---

  it("context menu 'Delete' calls removeState", () => {
    render(() => <DiagramView />, container);
    const canvas = container.querySelector("canvas") as HTMLCanvasElement;

    canvas.dispatchEvent(makePointerEvent("pointerdown", 100, 100, { button: 2 }));
    canvas.dispatchEvent(makePointerEvent("pointerup", 100, 100, { button: 2 }));

    const menuItems = Array.from(container.querySelectorAll("div"));
    const deleteItem = menuItems.find(
      (el) => el.textContent?.trim() === "Delete" && el.closest(".diagram-container"),
    );
    deleteItem!.click();

    expect(removeState).toHaveBeenCalledWith("s0");
  });

  // --- Context menu: Rename opens dialog ---

  it("context menu 'Rename' opens rename dialog", () => {
    render(() => <DiagramView />, container);
    const canvas = container.querySelector("canvas") as HTMLCanvasElement;

    canvas.dispatchEvent(makePointerEvent("pointerdown", 100, 100, { button: 2 }));
    canvas.dispatchEvent(makePointerEvent("pointerup", 100, 100, { button: 2 }));

    const menuItems = Array.from(container.querySelectorAll("div"));
    const renameItem = menuItems.find((el) => el.textContent?.trim() === "Rename");
    renameItem!.click();

    expect(container.textContent).toContain("RENAME STATE");
    // Dialog should have an input pre-filled with the state label
    const inputs = Array.from(container.querySelectorAll("input"));
    const nameInput = inputs.find((el) => el.value === "q0");
    expect(nameInput).toBeTruthy();
  });

  // --- Rename dialog: Save ---

  it("rename dialog Save updates state label", () => {
    render(() => <DiagramView />, container);
    const canvas = container.querySelector("canvas") as HTMLCanvasElement;

    // Open context menu then rename
    canvas.dispatchEvent(makePointerEvent("pointerdown", 100, 100, { button: 2 }));
    canvas.dispatchEvent(makePointerEvent("pointerup", 100, 100, { button: 2 }));
    const menuItems = Array.from(container.querySelectorAll("div"));
    const renameItem = menuItems.find((el) => el.textContent?.trim() === "Rename");
    renameItem!.click();

    // Click Save in the rename dialog
    const buttons = Array.from(container.querySelectorAll("button"));
    const saveBtn = buttons.find((b) => b.textContent?.trim() === "Save");
    expect(saveBtn).toBeTruthy();
    saveBtn!.click();

    expect(updateState).toHaveBeenCalledWith("s0", { label: "q0" });
    // Dialog should be gone
    expect(container.textContent).not.toContain("RENAME STATE");
  });

  // --- Rename dialog: Cancel ---

  it("rename dialog Cancel closes without updating", () => {
    render(() => <DiagramView />, container);
    const canvas = container.querySelector("canvas") as HTMLCanvasElement;

    canvas.dispatchEvent(makePointerEvent("pointerdown", 100, 100, { button: 2 }));
    canvas.dispatchEvent(makePointerEvent("pointerup", 100, 100, { button: 2 }));
    const menuItems = Array.from(container.querySelectorAll("div"));
    menuItems.find((el) => el.textContent?.trim() === "Rename")!.click();

    const buttons = Array.from(container.querySelectorAll("button"));
    const cancelBtn = buttons.find((b) => b.textContent?.trim() === "Cancel");
    cancelBtn!.click();

    expect(container.textContent).not.toContain("RENAME STATE");
  });

  // --- Rename dialog: Close button (x) ---

  it("rename dialog close button (x) dismisses dialog", () => {
    render(() => <DiagramView />, container);
    const canvas = container.querySelector("canvas") as HTMLCanvasElement;

    canvas.dispatchEvent(makePointerEvent("pointerdown", 100, 100, { button: 2 }));
    canvas.dispatchEvent(makePointerEvent("pointerup", 100, 100, { button: 2 }));
    const menuItems = Array.from(container.querySelectorAll("div"));
    menuItems.find((el) => el.textContent?.trim() === "Rename")!.click();

    // The x button is in the dialog header
    const closeBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.trim() === "\u00d7",
    );
    expect(closeBtn).toBeTruthy();
    closeBtn!.click();

    expect(container.textContent).not.toContain("RENAME STATE");
  });

  // --- Context menu: Self-Loop ---

  it("context menu 'Self-Loop' calls addTransition for the state", () => {
    render(() => <DiagramView />, container);
    const canvas = container.querySelector("canvas") as HTMLCanvasElement;

    canvas.dispatchEvent(makePointerEvent("pointerdown", 100, 100, { button: 2 }));
    canvas.dispatchEvent(makePointerEvent("pointerup", 100, 100, { button: 2 }));

    const menuItems = Array.from(container.querySelectorAll("div"));
    const selfLoopItem = menuItems.find((el) => el.textContent?.trim() === "Self-Loop");
    selfLoopItem!.click();

    expect(addTransition).toHaveBeenCalled();
    const added = (addTransition as any).mock.calls[0][0];
    expect(added.curr_state).toBe("s0");
    expect(added.next_state).toBe("s0");
  });

  // --- Context menu dismiss on left-click ---

  it("left-click dismisses open context menu without creating state", () => {
    render(() => <DiagramView />, container);
    const canvas = container.querySelector("canvas") as HTMLCanvasElement;

    // Open context menu on state
    canvas.dispatchEvent(makePointerEvent("pointerdown", 100, 100, { button: 2 }));
    canvas.dispatchEvent(makePointerEvent("pointerup", 100, 100, { button: 2 }));
    expect(container.textContent).toContain("Set Accept");

    // Left-click on canvas to dismiss
    canvas.dispatchEvent(makePointerEvent("pointerdown", 400, 400, { button: 0 }));

    // Menu should be gone
    expect(container.textContent).not.toContain("Set Accept");
  });

  // --- Keyboard handlers ---

  it("shift keydown/keyup does not throw", () => {
    render(() => <DiagramView />, container);
    expect(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Shift" }));
      window.dispatchEvent(new KeyboardEvent("keyup", { key: "Shift" }));
    }).not.toThrow();
  });

  it("space keydown sets grab cursor and keyup resets it", () => {
    render(() => <DiagramView />, container);
    const canvas = container.querySelector("canvas") as HTMLCanvasElement;

    window.dispatchEvent(new KeyboardEvent("keydown", { key: " " }));
    expect(canvas.style.cursor).toBe("grab");

    window.dispatchEvent(new KeyboardEvent("keyup", { key: " " }));
    expect(canvas.style.cursor).toBe("");
  });

  // --- Wheel event ---

  it("wheel event on canvas does not throw", () => {
    render(() => <DiagramView />, container);
    const canvas = container.querySelector("canvas") as HTMLCanvasElement;

    const wheelEvent = new WheelEvent("wheel", {
      deltaY: 100,
      clientX: 200,
      clientY: 200,
      bubbles: true,
    });
    expect(() => canvas.dispatchEvent(wheelEvent)).not.toThrow();
  });

  // --- Dragging a state ---

  it("dragging a state updates its position via updateState", () => {
    render(() => <DiagramView />, container);
    const canvas = container.querySelector("canvas") as HTMLCanvasElement;

    // Pointer down on state s0 at (100, 100)
    canvas.dispatchEvent(makePointerEvent("pointerdown", 100, 100, { button: 0 }));
    // Move to (150, 120)
    canvas.dispatchEvent(makePointerEvent("pointermove", 150, 120));
    // Release
    canvas.dispatchEvent(makePointerEvent("pointerup", 150, 120));

    expect(updateState).toHaveBeenCalledWith("s0", { x: expect.any(Number), y: expect.any(Number) });
  });

  // --- Arrow creation via drag from state to state ---

  it("double-clicking a state then dragging to another state creates transition", () => {
    addTransition.mockClear();
    render(() => <DiagramView />, container);
    const canvas = container.querySelector("canvas") as HTMLCanvasElement;

    // Double-click state s0, then drag to state s1.
    canvas.dispatchEvent(makePointerEvent("pointerdown", 100, 100, { button: 0 }));
    canvas.dispatchEvent(makePointerEvent("pointerup", 100, 100, { button: 0 }));
    canvas.dispatchEvent(makePointerEvent("pointerdown", 100, 100, { button: 0 }));

    canvas.dispatchEvent(makePointerEvent("pointermove", 270, 100));
    canvas.dispatchEvent(makePointerEvent("pointerup", 270, 100));

    expect(addTransition).toHaveBeenCalled();
    const added = (addTransition as any).mock.calls[0][0];
    expect(added.curr_state).toBe("s0");
    expect(added.next_state).toBe("s1");
    expect(added.fromPort).toBe(0);
    expect(added.toPort).toBe(4);

  });

  // --- Right-click on empty area (no state, no arrow) shows no menu ---

  it("recognizes an arrow clicked slightly off its line", () => {
    render(() => <DiagramView />, container);
    const canvas = container.querySelector("canvas") as HTMLCanvasElement;

    canvas.dispatchEvent(makePointerEvent("pointerdown", 200, 110, { button: 2 }));
    canvas.dispatchEvent(makePointerEvent("pointerup", 200, 110, { button: 2 }));

    expect(container.textContent).toContain("TRANSITION");
    expect(container.textContent).toContain("Edit");
  });

  it("right-click on empty canvas area shows no context menu", () => {
    render(() => <DiagramView />, container);
    const canvas = container.querySelector("canvas") as HTMLCanvasElement;

    // Right-click far from any state or arrow
    canvas.dispatchEvent(makePointerEvent("pointerdown", 500, 500, { button: 2 }));
    canvas.dispatchEvent(makePointerEvent("pointerup", 500, 500, { button: 2 }));

    expect(container.textContent).not.toContain("STATE");
    expect(container.textContent).not.toContain("TRANSITION");
  });

  // --- Dynamic mode prop affects rendering without error ---

  it("dynamic mode with active state does not throw during render loop", () => {
    expect(() => {
      render(
        () => <DiagramView dynamicMode={true} currentStateId="s0" />,
        container,
      );
    }).not.toThrow();
  });

  it("dynamic mode with active transition does not throw during render loop", () => {
    expect(() => {
      render(
        () => <DiagramView dynamicMode={true} activeTransitionId="t0" />,
        container,
      );
    }).not.toThrow();
  });
});
