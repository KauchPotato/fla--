import { describe, it, expect, vi, beforeEach } from "vitest";
import { render } from "solid-js/web";
import Toolbar from "./Toolbar";
import type { ToolbarProps } from "./Toolbar";
import { machine } from "../store/machineStore";

// Mock the machineStore module so Toolbar can import it without errors
const { mockSetVariant, mockSetTapeCount } = vi.hoisted(() => ({
  mockSetVariant: vi.fn(),
  mockSetTapeCount: vi.fn(),
}));

vi.mock("../store/machineStore", () => ({
  machine: {
    states: [],
    transitions: [],
    inputAlphabet: [],
    tapeAlphabet: ["_", "0", "1"],
    blank: "_",
    variant: "single-tape",
    tapeCount: 1,
  },
  setVariant: mockSetVariant,
  setTapeCount: mockSetTapeCount,
}));

function makeProps(overrides: Partial<ToolbarProps> = {}): ToolbarProps {
  return {
    input: "101",
    onInputChange: vi.fn(),
    onPlay: vi.fn(),
    onStep: vi.fn(),
    onReset: vi.fn(),
    playing: false,
    paused: false,
    onPause: vi.fn(),
    speed: 5,
    onSpeedChange: vi.fn(),
    dynamicMode: false,
    onDynamicToggle: vi.fn(),
    testMode: false,
    onTestModeToggle: vi.fn(),
    onEditTestCases: vi.fn(),
    onViewResults: vi.fn(),
    hasResults: false,
    ...overrides,
  };
}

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
          playing={false}
          paused={false}
          dynamicMode={false}
          onDynamicToggle={() => {}}
          testMode={false}
          onTestModeToggle={() => {}}
          onEditTestCases={() => {}}
          onViewResults={() => {}}
          hasResults={false}
        />
      ),
      container,
    );

    expect(container.textContent).toContain("JSON");
  });

  // --- Single Input mode rendering ---

  it("renders JSON and PNG export buttons", () => {
    render(() => <Toolbar {...makeProps()} />, container);
    const buttons = Array.from(container.querySelectorAll("button"));
    const labels = buttons.map((b) => b.textContent?.trim());
    expect(labels).toContain("JSON");
    expect(labels).toContain("PNG");
  });

  it("opens and closes the editor help dialog", () => {
    render(() => <Toolbar {...makeProps()} />, container);
    const helpButton = container.querySelector(
      '[aria-label="Editor help"]',
    ) as HTMLButtonElement;

    expect(helpButton).toBeTruthy();
    helpButton.click();

    const dialog = container.querySelector(
      '[role="dialog"][aria-labelledby="editor-help-title"]',
    );
    expect(dialog).toBeTruthy();
    expect(dialog?.textContent).toContain("BUILD THE MACHINE");

    const tabs = dialog!.querySelectorAll<HTMLButtonElement>("button.help-tab");
    const runTab = Array.from(tabs).find((b) => b.textContent?.trim() === "RUN");
    runTab?.click();
    expect(dialog?.textContent).toContain("RUN AND DEBUG");

    const saveTab = Array.from(tabs).find((b) => b.textContent?.trim() === "SAVE");
    saveTab?.click();
    expect(dialog?.textContent).toContain("SAVE AND SHARE");

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(
      container.querySelector(
        '[role="dialog"][aria-labelledby="editor-help-title"]',
      ),
    ).toBeNull();
  });

  it("allows dragging the editor help dialog by its header", () => {
    render(() => <Toolbar {...makeProps()} />, container);
    container
      .querySelector('[aria-label="Editor help"]')!
      .dispatchEvent(new MouseEvent("click", { bubbles: true }));

    const dialog = container.querySelector(
      '[role="dialog"][aria-labelledby="editor-help-title"]',
    ) as HTMLElement;
    const header = dialog.querySelector("header")!;
    header.dispatchEvent(
      new MouseEvent("mousedown", {
        bubbles: true,
        button: 0,
        clientX: 200,
        clientY: 150,
      }),
    );
    document.dispatchEvent(
      new MouseEvent("mousemove", {
        bubbles: true,
        clientX: 260,
        clientY: 190,
      }),
    );

    expect(dialog.style.transform).toBe("translate(60px, 40px)");
    document.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
  });

  it("shows INPUT label and text field in single-input mode", () => {
    render(() => <Toolbar {...makeProps({ testMode: false })} />, container);
    expect(container.textContent).toContain("INPUT");
    const inputs = Array.from(container.querySelectorAll("input"));
    const textInput = inputs.find((el) => el.value === "101");
    expect(textInput).toBeTruthy();
  });

  it("fires onInputChange when user types in the input field", () => {
    const onInputChange = vi.fn();
    render(
      () => <Toolbar {...makeProps({ onInputChange, testMode: false })} />,
      container,
    );

    const inputs = Array.from(container.querySelectorAll("input"));
    const textInput = inputs.find((el) => el.value === "101");
    expect(textInput).toBeTruthy();

    Object.defineProperty(textInput, "value", {
      value: "110",
      configurable: true,
    });
    textInput!.dispatchEvent(new Event("input", { bubbles: true }));
    expect(onInputChange).toHaveBeenCalledWith("110");
  });

  it("runs the machine when Enter is pressed in the single input field", () => {
    const onPlay = vi.fn();
    render(
      () => <Toolbar {...makeProps({ onPlay, testMode: false })} />,
      container,
    );

    const input = Array.from(container.querySelectorAll("input")).find(
      (element) => element.value === "101",
    )!;
    input.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
    );

    expect(onPlay).toHaveBeenCalledOnce();
  });

  it("shows speed slider with current speed value", () => {
    render(
      () => <Toolbar {...makeProps({ speed: 8, testMode: false })} />,
      container,
    );
    expect(container.textContent).toContain("SPD");
    expect(container.textContent).toContain("8/s");
  });

  it("shows CAM OFF button when dynamic mode is off", () => {
    render(
      () => <Toolbar {...makeProps({ dynamicMode: false, testMode: false })} />,
      container,
    );
    expect(container.textContent).toContain("CAM");
  });

  it("shows CAM ON button when dynamic mode is on", () => {
    render(
      () => <Toolbar {...makeProps({ dynamicMode: true, testMode: false })} />,
      container,
    );
    expect(container.textContent).toContain("CAM");
  });

  it("shows variant selector with variant options", () => {
    render(() => <Toolbar {...makeProps()} />, container);
    const select = container.querySelector("select");
    expect(select).toBeTruthy();
    const options = Array.from(select!.querySelectorAll("option"));
    expect(options.length).toBe(6);
    expect(options.map((o) => o.textContent)).toContain("SINGLE TAPE");
    expect(options.map((o) => o.textContent)).toContain("MULTI TAPE");
    expect(options.map((o) => o.textContent)).toContain("COMPUTATIONAL");
    expect(options.map((o) => o.textContent)).toContain("NON-DETERMINISTIC");
  });

  // --- Test mode rendering ---

  it("shows EDIT TESTS button instead of INPUT field in test mode", () => {
    render(() => <Toolbar {...makeProps({ testMode: true })} />, container);
    const buttons = Array.from(container.querySelectorAll("button"));
    const editBtn = buttons.find((b) => b.textContent?.includes("EDIT TESTS"));
    expect(editBtn).toBeTruthy();
    const spans = Array.from(container.querySelectorAll("span"));
    const inputLabel = spans.find((s) => s.textContent?.trim() === "INPUT");
    expect(inputLabel).toBeFalsy();
  });

  it("fires onEditTestCases when EDIT TESTS is clicked", () => {
    const onEditTestCases = vi.fn();
    render(
      () => <Toolbar {...makeProps({ testMode: true, onEditTestCases })} />,
      container,
    );
    const editBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("EDIT TESTS"),
    );
    editBtn!.click();
    expect(onEditTestCases).toHaveBeenCalledOnce();
  });

  it("shows RESULTS button in test mode", () => {
    render(() => <Toolbar {...makeProps({ testMode: true })} />, container);
    expect(container.textContent).toContain("RESULTS");
  });

  it("hides Step and Reset buttons in test mode", () => {
    render(() => <Toolbar {...makeProps({ testMode: true })} />, container);
    const stepBtn = Array.from(container.querySelectorAll("button")).find(
      (b) => b.getAttribute("title") === "Step",
    );
    const resetBtn = Array.from(container.querySelectorAll("button")).find(
      (b) => b.getAttribute("title") === "Reset",
    );
    expect(stepBtn).toBeFalsy();
    expect(resetBtn).toBeFalsy();
  });

  it("hides speed slider in test mode", () => {
    render(() => <Toolbar {...makeProps({ testMode: true })} />, container);
    expect(container.textContent).not.toContain("SPD");
  });

  it("hides camera toggle in test mode", () => {
    render(() => <Toolbar {...makeProps({ testMode: true })} />, container);
    const camBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("CAM"),
    );
    expect(camBtn).toBeFalsy();
  });

  // --- Callbacks ---

  it("fires onPlay when play button is clicked", () => {
    const onPlay = vi.fn();
    render(() => <Toolbar {...makeProps({ onPlay })} />, container);
    const playBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      ["Run", "Pause", "Resume", "Run All Tests"].includes(
        b.getAttribute("title") || "",
      ),
    );
    expect(playBtn).toBeTruthy();
    playBtn!.click();
    expect(onPlay).toHaveBeenCalledOnce();
  });

  it("fires onStep when step button is clicked", () => {
    const onStep = vi.fn();
    render(
      () => <Toolbar {...makeProps({ onStep, testMode: false })} />,
      container,
    );
    const stepBtn = Array.from(container.querySelectorAll("button")).find(
      (b) => b.getAttribute("title") === "Step",
    );
    expect(stepBtn).toBeTruthy();
    stepBtn!.click();
    expect(onStep).toHaveBeenCalledOnce();
  });

  it("fires onReset when reset button is clicked", () => {
    const onReset = vi.fn();
    render(
      () => <Toolbar {...makeProps({ onReset, testMode: false })} />,
      container,
    );
    const resetBtn = Array.from(container.querySelectorAll("button")).find(
      (b) => b.getAttribute("title") === "Reset",
    );
    expect(resetBtn).toBeTruthy();
    resetBtn!.click();
    expect(onReset).toHaveBeenCalledOnce();
  });

  it("fires onTestModeToggle when mode toggle button is clicked", () => {
    const onTestModeToggle = vi.fn();
    render(() => <Toolbar {...makeProps({ onTestModeToggle })} />, container);
    const toggleBtn = Array.from(container.querySelectorAll("button")).find(
      (b) =>
        b.textContent?.includes("SINGLE INPUT") ||
        b.textContent?.includes("I/O TESTING"),
    );
    expect(toggleBtn).toBeTruthy();
    toggleBtn!.click();
    expect(onTestModeToggle).toHaveBeenCalledOnce();
  });

  it("fires onDynamicToggle when camera button is clicked", () => {
    const onDynamicToggle = vi.fn();
    render(
      () => <Toolbar {...makeProps({ onDynamicToggle, testMode: false })} />,
      container,
    );
    const camBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("CAM"),
    );
    camBtn!.click();
    expect(onDynamicToggle).toHaveBeenCalledOnce();
  });

  // --- Play button title reflects state ---

  it("shows 'Run' title when not playing and not paused", () => {
    render(
      () => <Toolbar {...makeProps({ playing: false, paused: false })} />,
      container,
    );
    const playBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      ["Run", "Pause", "Resume"].includes(b.getAttribute("title") || ""),
    );
    expect(playBtn!.getAttribute("title")).toBe("Run");
  });

  it("shows 'Pause' title when playing", () => {
    render(
      () => <Toolbar {...makeProps({ playing: true, paused: false })} />,
      container,
    );
    const playBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      ["Run", "Pause", "Resume"].includes(b.getAttribute("title") || ""),
    );
    expect(playBtn!.getAttribute("title")).toBe("Pause");
  });

  it("shows 'Resume' title when paused", () => {
    render(
      () => <Toolbar {...makeProps({ playing: false, paused: true })} />,
      container,
    );
    const playBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      ["Run", "Pause", "Resume"].includes(b.getAttribute("title") || ""),
    );
    expect(playBtn!.getAttribute("title")).toBe("Resume");
  });

  // --- Save button states ---

  it("renders SAVE button when onSave is provided", () => {
    render(() => <Toolbar {...makeProps({ onSave: vi.fn() })} />, container);
    expect(container.textContent).toContain("SAVE");
  });

  it("shows SAVED text when saved prop is true", () => {
    render(
      () => <Toolbar {...makeProps({ onSave: vi.fn(), saved: true })} />,
      container,
    );
    expect(container.textContent).toContain("SAVED");
  });

  it("shows ... and is disabled when saving", () => {
    render(
      () => <Toolbar {...makeProps({ onSave: vi.fn(), saving: true })} />,
      container,
    );
    const saveBtn = Array.from(container.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "...",
    );
    expect(saveBtn).toBeTruthy();
    expect(saveBtn!.disabled).toBe(true);
  });

  it("does not render SAVE button when onSave is undefined", () => {
    render(() => <Toolbar {...makeProps({ onSave: undefined })} />, container);
    const saveBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      ["SAVE", "SAVED"].includes(b.textContent?.trim() || ""),
    );
    expect(saveBtn).toBeFalsy();
  });

  // --- HOME button ---

  it("shows HOME button when onBack is provided", () => {
    const onBack = vi.fn();
    render(() => <Toolbar {...makeProps({ onBack })} />, container);
    const homeBtn = Array.from(container.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "HOME",
    );
    expect(homeBtn).toBeTruthy();
  });

  it("fires onBack when HOME is clicked", () => {
    const onBack = vi.fn();
    render(() => <Toolbar {...makeProps({ onBack })} />, container);
    const homeBtn = Array.from(container.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "HOME",
    );
    homeBtn!.click();
    expect(onBack).toHaveBeenCalledOnce();
  });

  it("does not show HOME button when onBack is not provided", () => {
    render(() => <Toolbar {...makeProps()} />, container);
    const homeBtn = Array.from(container.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "HOME",
    );
    expect(homeBtn).toBeFalsy();
  });

  // --- Filename display ---

  it("displays the filename when provided", () => {
    render(
      () => <Toolbar {...makeProps({ filename: "my-machine" })} />,
      container,
    );
    expect(container.textContent).toContain("my-machine");
  });

  it("displays 'Untitled' when no filename is given", () => {
    render(() => <Toolbar {...makeProps()} />, container);
    expect(container.textContent).toContain("Untitled");
  });

  // --- RESULTS button state ---

  it("RESULTS button has default cursor when no results", () => {
    render(
      () => <Toolbar {...makeProps({ testMode: true, hasResults: false })} />,
      container,
    );
    const resultsBtn = Array.from(container.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "RESULTS",
    );
    expect(resultsBtn).toBeTruthy();
    expect(resultsBtn!.style.cursor).toBe("default");
  });

  it("RESULTS button has pointer cursor when results exist", () => {
    render(
      () => <Toolbar {...makeProps({ testMode: true, hasResults: true })} />,
      container,
    );
    const resultsBtn = Array.from(container.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "RESULTS",
    );
    expect(resultsBtn!.style.cursor).toBe("pointer");
  });

  // --- JSON export ---

  it("JSON button triggers file download", () => {
    const origCreate = document.createElement.bind(document);
    const clickSpy = vi.fn();
    const mockUrl = "blob:mock-url";
    vi.spyOn(URL, "createObjectURL").mockReturnValue(mockUrl);
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    vi.spyOn(document, "createElement").mockImplementation((tag: string) => {
      if (tag === "a") {
        const a = origCreate("a") as HTMLAnchorElement;
        vi.spyOn(a, "click").mockImplementation(clickSpy);
        return a;
      }
      return origCreate(tag);
    });

    render(() => <Toolbar {...makeProps()} />, container);
    const jsonBtn = Array.from(container.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "JSON",
    );
    jsonBtn!.click();

    expect(URL.createObjectURL).toHaveBeenCalled();
    expect(clickSpy).toHaveBeenCalled();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith(mockUrl);

    vi.restoreAllMocks();
  });

  // --- PNG export ---

  it("resets simulation and offers all three PNG export choices", () => {
    const onReset = vi.fn();
    render(() => <Toolbar {...makeProps({ onReset })} />, container);
    const pngBtn = Array.from(container.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "PNG",
    );
    pngBtn!.click();

    expect(onReset).toHaveBeenCalledOnce();
    expect(container.querySelector('[role="dialog"]')).toBeTruthy();
    expect(container.textContent).toContain("DIAGRAM ONLY");
    expect(container.textContent).toContain("INSTRUCTION TABLE ONLY");
    expect(container.textContent).toContain("BOTH TOGETHER");
  });

  it("PNG button triggers canvas export and download", () => {
    const origCreate = document.createElement.bind(document);
    const origQuery = document.querySelector.bind(document);
    const mockSrcCanvas = origCreate("canvas") as HTMLCanvasElement;
    mockSrcCanvas.width = 400;
    mockSrcCanvas.height = 300;

    const clickSpy = vi.fn();
    const mockExportToDataURL = vi.fn(() => "data:image/png;base64,mock");

    vi.spyOn(document, "querySelector").mockImplementation((sel: string) => {
      if (sel === ".diagram-container canvas") return mockSrcCanvas;
      return origQuery(sel);
    });
    vi.spyOn(document, "createElement").mockImplementation((tag: string) => {
      if (tag === "a") {
        const a = origCreate("a") as HTMLAnchorElement;
        vi.spyOn(a, "click").mockImplementation(clickSpy);
        return a;
      }
      if (tag === "canvas") {
        const c = origCreate("canvas") as HTMLCanvasElement;
        // The export canvas's toDataURL is called at the end of handleExportPNG
        Object.defineProperty(c, "toDataURL", {
          value: mockExportToDataURL,
          writable: true,
          configurable: true,
        });
        vi.spyOn(c, "getContext").mockReturnValue({
          scale: vi.fn(),
          fillRect: vi.fn(),
          drawImage: vi.fn(),
          fillText: vi.fn(),
          strokeRect: vi.fn(),
          beginPath: vi.fn(),
          moveTo: vi.fn(),
          lineTo: vi.fn(),
          stroke: vi.fn(),
          fill: vi.fn(),
          closePath: vi.fn(),
          save: vi.fn(),
          restore: vi.fn(),
          setLineDash: vi.fn(),
          arc: vi.fn(),
        } as any);
        return c;
      }
      return origCreate(tag);
    });

    render(() => <Toolbar {...makeProps()} />, container);
    const pngBtn = Array.from(container.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "PNG",
    );
    pngBtn!.click();
    const diagramOption = Array.from(container.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "DIAGRAM ONLY",
    );
    diagramOption!.click();

    expect(mockExportToDataURL).toHaveBeenCalledWith("image/png");
    expect(clickSpy).toHaveBeenCalled();

    vi.restoreAllMocks();
  });

  it("PNG button does nothing when no diagram canvas exists", () => {
    vi.spyOn(document, "querySelector").mockReturnValue(null);

    render(() => <Toolbar {...makeProps()} />, container);
    const pngBtn = Array.from(container.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "PNG",
    );
    pngBtn!.click();
    const tableOption = Array.from(container.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "INSTRUCTION TABLE ONLY",
    );
    expect(() => tableOption!.click()).not.toThrow();

    vi.restoreAllMocks();
  });

  // --- Filename rename flow ---

  it("clicking filename enters edit mode with input field", () => {
    render(
      () => <Toolbar {...makeProps({ filename: "test-machine" })} />,
      container,
    );
    const nameBtn = Array.from(container.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "test-machine",
    );
    expect(nameBtn).toBeTruthy();

    nameBtn!.click();

    // After click, an input should appear with the filename value
    const inputs = Array.from(container.querySelectorAll("input"));
    const nameInput = inputs.find((el) => el.value === "test-machine");
    expect(nameInput).toBeTruthy();
  });

  it("pressing Enter in rename input calls onRename and exits edit mode", () => {
    const onRename = vi.fn();
    render(
      () => <Toolbar {...makeProps({ filename: "old-name", onRename })} />,
      container,
    );

    // Enter edit mode
    const nameBtn = Array.from(container.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "old-name",
    );
    nameBtn!.click();

    // Find the rename input
    const inputs = Array.from(container.querySelectorAll("input"));
    const nameInput = inputs.find(
      (el) => el.value === "old-name",
    ) as HTMLInputElement;
    expect(nameInput).toBeTruthy();

    // Press Enter without changing value - onRename should be called with current name
    nameInput.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
    );

    expect(onRename).toHaveBeenCalledWith("old-name");
    // Should exit edit mode and show button again
    const restoredBtn = Array.from(container.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "old-name",
    );
    expect(restoredBtn).toBeTruthy();
  });

  it("pressing Escape in rename input cancels without calling onRename", () => {
    const onRename = vi.fn();
    render(
      () => <Toolbar {...makeProps({ filename: "keep-name", onRename })} />,
      container,
    );

    const nameBtn = Array.from(container.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "keep-name",
    );
    nameBtn!.click();

    const inputs = Array.from(container.querySelectorAll("input"));
    const nameInput = inputs.find(
      (el) => el.value === "keep-name",
    ) as HTMLInputElement;
    nameInput.value = "changed-mind";
    nameInput.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );

    expect(onRename).not.toHaveBeenCalled();
    // Should be back to showing the original name button
    const originalBtn = Array.from(container.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "keep-name",
    );
    expect(originalBtn).toBeTruthy();
  });

  it("blurring rename input calls onRename and exits edit mode", () => {
    const onRename = vi.fn();
    render(
      () => <Toolbar {...makeProps({ filename: "blur-test", onRename })} />,
      container,
    );

    const nameBtn = Array.from(container.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "blur-test",
    );
    nameBtn!.click();

    const inputs = Array.from(container.querySelectorAll("input"));
    const nameInput = inputs.find(
      (el) => el.value === "blur-test",
    ) as HTMLInputElement;
    // Blur without changing value to avoid SolidJS value-binding conflict
    nameInput.dispatchEvent(new Event("blur", { bubbles: true }));

    expect(onRename).toHaveBeenCalledWith("blur-test");
  });

  // --- Speed slider ---

  it("speed slider fires onSpeedChange when adjusted", () => {
    const onSpeedChange = vi.fn();
    render(
      () => (
        <Toolbar {...makeProps({ onSpeedChange, speed: 5, testMode: false })} />
      ),
      container,
    );
    const rangeInput = container.querySelector(
      "input[type='range']",
    ) as HTMLInputElement;
    expect(rangeInput).toBeTruthy();

    Object.defineProperty(rangeInput, "value", {
      value: "12",
      configurable: true,
    });
    rangeInput.dispatchEvent(new Event("input", { bubbles: true }));
    expect(onSpeedChange).toHaveBeenCalledWith(12);
  });

  // --- Variant select ---

  it("mode selector shows current variant", () => {
    render(() => <Toolbar {...makeProps()} />, container);
    const select = container.querySelector("select") as HTMLSelectElement;
    expect(select).toBeTruthy();
    expect(select.value).toBe("single-tape");
  });

  // --- Multi-tape tape count input ---

  it("shows tape count input when variant is multi-tape", () => {
    (machine as any).variant = "multi-tape";
    (machine as any).tapeCount = 3;
    render(() => <Toolbar {...makeProps()} />, container);
    expect(container.textContent).toContain("TAPES");
    const numInput = container.querySelector(
      "input[type='number']",
    ) as HTMLInputElement;
    expect(numInput).toBeTruthy();
    expect(numInput.value).toBe("3");
    // Reset
    (machine as any).variant = "single-tape";
    (machine as any).tapeCount = 1;
  });

  it("hides tape count input when variant is single-tape", () => {
    (machine as any).variant = "single-tape";
    render(() => <Toolbar {...makeProps()} />, container);
    expect(container.textContent).not.toContain("TAPES");
    const numInput = container.querySelector("input[type='number']");
    expect(numInput).toBeFalsy();
  });

  it("tape count input fires setTapeCount on change", () => {
    (machine as any).variant = "multi-tape";
    (machine as any).tapeCount = 2;
    render(() => <Toolbar {...makeProps()} />, container);
    const numInput = container.querySelector(
      "input[type='number']",
    ) as HTMLInputElement;
    Object.defineProperty(numInput, "value", {
      value: "5",
      configurable: true,
    });
    numInput.dispatchEvent(new Event("input", { bubbles: true }));
    expect(mockSetTapeCount).toHaveBeenCalledWith(5);
    // Reset
    (machine as any).variant = "single-tape";
    (machine as any).tapeCount = 1;
  });

  describe("problem mode", () => {
    const buttonLabels = (root: HTMLElement) =>
      [...root.querySelectorAll("button")].map((b) => b.textContent);

    it("hides SUBMIT when there is no submit handler", () => {
      render(() => <Toolbar {...makeProps()} />, container);
      expect(buttonLabels(container)).not.toContain("SUBMIT");
    });

    it("calls the submit handler", () => {
      const onSubmit = vi.fn();
      render(() => <Toolbar {...makeProps({ onSubmit })} />, container);
      const submit = [...container.querySelectorAll("button")].find(
        (b) => b.textContent === "SUBMIT",
      ) as HTMLButtonElement;
      submit.click();
      expect(onSubmit).toHaveBeenCalledTimes(1);
    });

    it("drops SAVE and INVITE when the problem panel owns them", () => {
      render(
        () =>
          <Toolbar
            {...makeProps({
              onSubmit: vi.fn(),
              filename: "Even Number Of Ones",
              fileId: "f1",
              isOwner: true,
            })}
          />,
        container,
      );
      expect(buttonLabels(container)).not.toContain("SAVE");
      expect(buttonLabels(container)).not.toContain("INVITE");
    });

    it("disables and dots SUBMIT while a submission is in flight", () => {
      render(
        () => <Toolbar {...makeProps({ onSubmit: vi.fn(), submitting: true })} />,
        container,
      );
      const submit = container.querySelector(
        "button[aria-label='Submit your machine for grading']",
      ) as HTMLButtonElement;
      expect(submit.disabled).toBe(true);
      expect(submit.textContent).toBe("...");
    });

    it("keeps the name visible but not editable on a problem page", () => {
      render(
        () => (
          <Toolbar
            {...makeProps({ filename: "Even Number Of Ones", nameEditable: false })}
          />
        ),
        container,
      );
      const nameButton = [...container.querySelectorAll("button")].find(
        (b) => b.textContent === "Even Number Of Ones",
      ) as HTMLButtonElement;
      expect(nameButton.title).toBe("");

      nameButton.click();
      const hasRenameField = [...container.querySelectorAll("input")].some(
        (i) => (i as HTMLInputElement).value === "Even Number Of Ones",
      );
      expect(hasRenameField).toBe(false);
    });
  });
});
