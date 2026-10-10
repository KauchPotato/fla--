import { For, createSignal, createEffect } from "solid-js";

export interface TestCase {
  id: string;
  name: string;
  input: string;
  expectedOutput: string;
  expected: "acc" | "rej" | "halt" | "cut";
  cutoff: number;
}

export interface TestResult {
  testCase: TestCase;
  passed: boolean;
  haltedStateId?: string;
  haltedStateLabel?: string;
  acceptStateId?: string;
  rejectStateId?: string;
  initialStateId?: string;
  reason: string;
  expectedTapes: string[][];
  actualTapes: string[][];
  actualResult: string;
  steps: number;
}

export interface TestModalProps {
  open: boolean;
  mode: "edit" | "results";
  testCases: TestCase[];
  testResults?: TestResult[];
  onConfirm: (cases: TestCase[]) => void;
  onClose: () => void;
  onRunIndividually: (testCase: TestCase) => void;
  runningIndividually: boolean;
  debugging: boolean;
  debuggingTestCaseId: string | undefined;
  onStartDebug: (testCase: TestCase) => void;
  onEndDebug: () => void;
  onPlay: () => void;
  onPause: () => void;
  onStep: () => void;
  onReset: () => void;
  playing: boolean;
  paused: boolean;
  speed: number;
  onSpeedChange: (v: number) => void;
  dynamicMode: boolean;
  onDynamicToggle: () => void;
}

const inputStyle: Record<string, string> = {
  padding: "6px 8px",
  border: "3px solid var(--ink)",
  "background-color": "var(--input-bg)",
  "font-family": "var(--font-retro)",
  "font-size": "9px",
  color: "var(--text)",
  "box-sizing": "border-box",
  outline: "none",
};

const btnBase: Record<string, string> = {
  "font-family": "var(--font-retro)",
  "font-size": "9px",
  color: "white",
  padding: "6px 12px",
  border: "3px solid var(--ink)",
  "box-shadow": "4px 3px 0 var(--shadow)",
  cursor: "pointer",
  "font-weight": "bold",
  "white-space": "nowrap",
};

function generateId(): string {
  return Date.now().toString(36) + Math.random().toString(36).substr(2);
}

export default function TestModal(props: TestModalProps) {
  const [cases, setCases] = createSignal<TestCase[]>(props.testCases);
  const [prevParentLen, setPrevParentLen] = createSignal(props.testCases.length);
  const [newName, setNewName] = createSignal("");
  const [newInput, setNewInput] = createSignal("");
  const [newExpectedOutput, setNewExpectedOutput] = createSignal("");
  const [newExpected, setNewExpected] = createSignal<TestCase["expected"]>("acc");
  const [newCutoff, setNewCutoff] = createSignal(0);

  // Draggable window state
  let panelEl: HTMLDivElement | undefined;
  let dragOffset = { x: 0, y: 0 };
  let isDragging = false;

  function handleTitleMouseDown(e: MouseEvent) {
    if ((e.target as HTMLElement).closest("[data-close-btn]")) return;
    if (!panelEl) return;
    e.preventDefault();
    const rect = panelEl.getBoundingClientRect();
    dragOffset = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    isDragging = true;
    panelEl.style.userSelect = "none";
    panelEl.style.cursor = "grabbing";

    const handleMouseMove = (ev: MouseEvent) => {
      if (!isDragging || !panelEl) return;
      panelEl.style.left = (ev.clientX - dragOffset.x) + "px";
      panelEl.style.top = (ev.clientY - dragOffset.y) + "px";
    };
    const handleMouseUp = () => {
      isDragging = false;
      if (panelEl) {
        panelEl.style.userSelect = "auto";
        panelEl.style.cursor = "grab";
      }
      document.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseup", handleMouseUp);
    };
    document.addEventListener("mousemove", handleMouseMove);
    document.addEventListener("mouseup", handleMouseUp);
  }

  // Sync only when parent testCases actually change (e.g. after confirm from parent)
  // We track parent length separately to avoid reading cases() inside the effect
  createEffect(() => {
    const parentLen = props.testCases.length;
    if (parentLen !== prevParentLen()) {
      setCases([...props.testCases]);
      setPrevParentLen(parentLen);
    }
  });

  function addCase() {
    const name = newName().trim() || `Test ${cases().length + 1}`;
    const input = newInput().trim();
    if (!input) return;
    setCases([...cases(), { id: generateId(), name, input, expectedOutput: newExpectedOutput().trim(), expected: newExpected(), cutoff: newCutoff() }]);
    setNewName("");
    setNewInput("");
    setNewExpectedOutput("");
    setNewExpected("acc");
    setNewCutoff(0);
  }

  function removeCase(id: string) {
    setCases(cases().filter((c: TestCase) => c.id !== id));
  }

  function updateCase(id: string, field: keyof TestCase, value: string | number) {
    setCases(cases().map((c: TestCase) => (c.id === id ? { ...c, [field]: value } : c)));
  }

  function handleConfirm() {
    props.onConfirm(cases());
  }

  if (!props.open) return null;

  return (
    <div
      ref={panelEl}
      style={{
        position: "fixed",
        left: "50%",
        top: "50%",
        transform: "translate(-50%, -50%)",
        "z-index": 1000,
        "background-color": "var(--surface)",
        border: "4px solid var(--ink)",
        "box-shadow": "12px 12px 0 var(--shadow)",
        padding: 0,
        "min-width": "420px",
        "max-width": "560px",
        "max-height": "80vh",
        "font-family": "var(--font-retro)",
        display: "flex",
        "flex-direction": "column",
        overflow: "hidden",
      }}
    >
      {/* Title bar -- drag handle */}
      <div
        style={{
          "background-color": "var(--primary-red)",
          color: "white",
          padding: "12px 16px",
          "font-size": "12px",
          "letter-spacing": "1px",
          display: "flex",
          "justify-content": "space-between",
          "align-items": "center",
          cursor: "grab",
          border: "none",
          "border-bottom": "4px solid var(--ink)",
          "box-shadow": "0 10px 0 var(--shadow)",
          position: "relative",
          "z-index": 1,
        }}
        onMouseDown={handleTitleMouseDown}
      >
        <span>{props.mode === "edit" ? "TEST CASES" : "TEST RESULTS"}</span>
        <button
          data-close-btn
          style={{
            width: "36px",
            height: "36px",
            flex: "none",
            border: "3px solid var(--ink)",
            "background-color": "var(--surface-light)",
            color: "var(--text)",
            "font-family": "var(--font-retro)",
            "font-size": "22px",
            cursor: "pointer",
            display: "flex",
            "align-items": "center",
            "justify-content": "center",
            padding: "0",
          }}
          onClick={props.onClose}
          title="Close"
        >
          {"\u00d7"}
        </button>
      </div>

        {/* Body */}
        <div style={{ padding: "16px", "overflow-y": "auto", flex: 1, cursor: "default" }}>
          {props.mode === "edit" ? (
            <div style={{ display: "flex", "flex-direction": "column", gap: "12px" }}>
              {/* Add new test case form */}
              <div style={{ display: "flex", "flex-direction": "column", gap: "8px" }}>
                <div style={{ display: "flex", gap: "8px", "align-items": "end" }}>
                  <label style={{ "font-size": "8px", color: "var(--text)", display: "flex", "flex-direction": "column", gap: "4px", flex: 1 }}>
                    <span>NAME</span>
                    <input
                      style={{ ...inputStyle, width: "100%" }}
                      value={newName()}
                      onInput={(e) => setNewName(e.currentTarget.value)}
                      placeholder="Test 1"
                      spellcheck={false}
                    />
                  </label>
                  <label style={{ "font-size": "8px", color: "var(--text)", display: "flex", "flex-direction": "column", gap: "4px", flex: 1 }}>
                    <span>INPUT</span>
                    <input
                      style={{ ...inputStyle, width: "100%" }}
                      value={newInput()}
                      onInput={(e) => setNewInput(e.currentTarget.value)}
                      placeholder="1011"
                      spellcheck={false}
                    />
                  </label>
                  <label style={{ "font-size": "8px", color: "var(--text)", display: "flex", "flex-direction": "column", gap: "4px", flex: 1 }}>
                    <span>OUTPUT</span>
                    <input
                      style={{ ...inputStyle, width: "100%" }}
                      value={newExpectedOutput()}
                      onInput={(e) => setNewExpectedOutput(e.currentTarget.value)}
                      placeholder="(optional)"
                      spellcheck={false}
                    />
                  </label>
                  <label style={{ "font-size": "8px", color: "var(--text)", display: "flex", "flex-direction": "column", gap: "4px" }}>
                    <span>EXPECT</span>
                    <select
                      style={{ ...inputStyle, width: "80px" }}
                      value={newExpected()}
                      onChange={(e) => setNewExpected(e.currentTarget.value as TestCase["expected"])}
                    >
                      <option value="acc">ACC</option>
                      <option value="rej">REJ</option>
                      <option value="halt">HALT</option>
                      <option value="cut">CUT</option>
                    </select>
                  </label>
                  <label style={{ "font-size": "8px", color: "var(--text)", display: "flex", "flex-direction": "column", gap: "4px" }}>
                    <span>LIMIT</span>
                    <input
                      style={{ ...inputStyle, width: "60px" }}
                      type="number"
                      min={0}
                      value={newCutoff()}
                      onInput={(e) => setNewCutoff(Number(e.currentTarget.value) || 0)}
                      placeholder="0"
                    />
                  </label>
                  <button
                    style={{ ...btnBase, "background-color": "var(--primary-green)", "margin-bottom": 0 }}
                    onClick={addCase}
                    title="Add test case"
                  >
                    ADD
                  </button>
                </div>
              </div>

              {/* Test case list */}
              <div style={{ display: "flex", "flex-direction": "column", gap: "4px" }}>
                <For
                  each={cases()}
                  fallback={
                    <div style={{ padding: "20px", "text-align": "center", color: "var(--text)", opacity: 0.5, "font-size": "8px" }}>
                      No test cases yet. Add one above.
                    </div>
                  }
                >
                  {(tc: TestCase, idx: () => number) => (
                    <div
                      style={{
                        display: "flex",
                        "align-items": "center",
                        gap: "8px",
                        padding: "8px",
                        "border-bottom": "2px solid rgba(74,48,24,0.15)",
                        "background-color": "rgba(255,255,255,0.3)",
                      }}
                    >
                      <span style={{ "font-size": "8px", color: "var(--text)", opacity: 0.6, "min-width": "20px" }}>
                        {idx() + 1}.
                      </span>
                      <input
                        style={{ ...inputStyle, width: "70px", "font-size": "8px", padding: "4px 6px" }}
                        value={tc.name}
                        onInput={(e) => updateCase(tc.id, "name", e.currentTarget.value)}
                        spellcheck={false}
                      />
                      <input
                        style={{ ...inputStyle, width: "60px", "font-size": "8px", padding: "4px 6px" }}
                        value={tc.input}
                        onInput={(e) => updateCase(tc.id, "input", e.currentTarget.value)}
                        spellcheck={false}
                      />
                      <input
                        style={{ ...inputStyle, width: "60px", "font-size": "8px", padding: "4px 6px" }}
                        value={tc.expectedOutput}
                        onInput={(e) => updateCase(tc.id, "expectedOutput", e.currentTarget.value)}
                        spellcheck={false}
                      />
                      <select
                        style={{ ...inputStyle, width: "65px", "font-size": "8px", padding: "4px 6px" }}
                        value={tc.expected}
                        onChange={(e) => updateCase(tc.id, "expected", e.currentTarget.value)}
                      >
                        <option value="acc">ACC</option>
                        <option value="rej">REJ</option>
                        <option value="halt">HALT</option>
                        <option value="cut">CUT</option>
                      </select>
                      <input
                        style={{ ...inputStyle, width: "50px", "font-size": "8px", padding: "4px 6px" }}
                        type="number"
                        min={0}
                        value={tc.cutoff}
                        onInput={(e) => updateCase(tc.id, "cutoff", Number(e.currentTarget.value) || 0)}
                        title="Cutoff steps"
                      />
                      <button
                        style={{
                          background: "none",
                          border: "none",
                          color: "var(--text-red)",
                          "font-size": "14px",
                          cursor: "pointer",
                          "font-family": "var(--font-retro)",
                          "line-height": 1,
                          padding: "4px",
                        }}
                        onClick={() => removeCase(tc.id)}
                        title="Remove"
                      >
                        {"\u00d7"}
                      </button>
                    </div>
                  )}
                </For>
              </div>

              {/* Confirm button */}
              <div style={{ display: "flex", "justify-content": "flex-end", "margin-top": "8px" }}>
                <button
                  style={{
                    ...btnBase,
                    "background-color": cases().length === 0 ? "var(--frame-bg)" : "var(--primary-green)",
                    color: cases().length === 0 ? "var(--text)" : "white",
                    cursor: cases().length === 0 ? "default" : "pointer",
                    opacity: cases().length === 0 ? 0.5 : 1,
                  }}
                  onClick={handleConfirm}
                >
                  CONFIRM
                </button>
              </div>
            </div>
          ) : (
            /* Results mode */
            <div style={{ display: "flex", "flex-direction": "column", gap: "4px" }}>
              <For
                each={props.testResults || []}
                fallback={
                  <div style={{ padding: "20px", "text-align": "center", color: "var(--text)", opacity: 0.5, "font-size": "8px" }}>
                    No results yet.
                  </div>
                }
              >
                {(result: TestResult, idx: () => number) => (
                  <div
                    style={{
                      display: "flex",
                      "align-items": "center",
                      gap: "8px",
                      padding: "8px",
                      "border-bottom": "2px solid rgba(74,48,24,0.15)",
                      "background-color": result.passed ? "rgba(77,154,56,0.1)" : "rgba(210,60,42,0.1)",
                    }}
                  >
                    <span style={{ "font-size": "8px", color: "var(--text)", opacity: 0.6, "min-width": "20px" }}>
                      {idx() + 1}.
                    </span>
                    <span style={{ "font-size": "9px", color: "var(--text)", flex: 1, "font-weight": "bold" }}>
                      {result.testCase.name}
                    </span>
                    <span style={{ "font-size": "8px", color: "var(--text)", opacity: 0.7 }}>
                      in: {result.testCase.input}
                    </span>
                    <span
                      style={{
                        "font-size": "8px",
                        color: result.passed ? "var(--text-green)" : "var(--text-red)",
                        "font-weight": "bold",
                        "min-width": "50px",
                        "text-align": "center",
                      }}
                    >
                      {result.passed ? "PASS" : "FAIL"}
                    </span>
                    <span style={{ "font-size": "7px", color: "var(--text)", opacity: 0.6, "min-width": "60px" }}>
                      exp: {result.testCase.expected}
                    </span>
                    <span style={{ "font-size": "7px", color: "var(--text)", opacity: 0.6, "min-width": "60px" }}>
                      got: {result.actualResult || "?"}
                    </span>
                    <span style={{ "font-size": "7px", color: "var(--text)", opacity: 0.5 }}>
                      {result.steps} steps
                    </span>
                    <button
                      style={{
                        ...btnBase,
                        "background-color": "var(--primary-blue)",
                        "font-size": "8px",
                        padding: "6px 10px",
                        cursor: props.debugging ? "default" : "pointer",
                        opacity: props.debugging ? 0.5 : 1,
                      }}
                      onClick={() => !props.debugging && props.onStartDebug(result.testCase)}
                      disabled={props.debugging}
                      title={props.debugging ? "Debugging in progress" : "Debug this test case"}
                    >
                      {props.debugging && result.testCase.id === props.debuggingTestCaseId ? "DEBUGGING" : "DEBUG"}
                    </button>
                  </div>
                )}
              </For>

              {/* Debugging controls */}
              {props.debugging && (
                <div style={{ "margin-top": "12px", "border-top": "3px solid var(--ink)", "padding-top": "12px", display: "flex", "flex-direction": "column", gap: "8px" }}>
                  <div style={{ "font-size": "9px", color: "var(--text)", "letter-spacing": "1px" }}>DEBUGGING</div>
                  <div class="flex gap-2 items-center">
                    <button
                      style={{ ...btnBase, "background-color": props.paused ? "var(--accent-yellow)" : props.playing ? "var(--primary-red)" : "var(--primary-green)", "min-width": "36px", "text-align": "center" }}
                      onClick={props.paused ? props.onPlay : props.onPause}
                      title={props.paused ? "Resume" : "Pause"}
                    >
                      {props.paused ? "\u25B6" : "\u25A0"}
                    </button>
                    <button style={{ ...btnBase, "background-color": "var(--accent-yellow)" }} onClick={props.onStep} title="Step">
                      {"\u25B8"}
                    </button>
                    <button style={{ ...btnBase, "background-color": "var(--primary-blue)" }} onClick={props.onReset} title="Reset">
                      {"\u21BA"}
                    </button>
                    <label class="flex items-center gap-1" style={{ "font-size": "8px", color: "var(--text)" }}>
                      <span>SPD</span>
                      <input
                        class="h-1 cursor-pointer"
                        style={{ width: "60px" }}
                        type="range"
                        min={1}
                        max={20}
                        step={1}
                        value={props.speed}
                        onInput={(e) => props.onSpeedChange(Number(e.currentTarget.value))}
                      />
                      <span style={{ "min-width": "32px", "text-align": "right" }}>{props.speed}/s</span>
                    </label>
                    <button
                      style={{
                        ...btnBase,
                        "background-color": props.dynamicMode ? "var(--primary-blue)" : "var(--frame-bg)",
                        color: props.dynamicMode ? "white" : "var(--text)",
                        "text-shadow": props.dynamicMode ? "1px 1px 0 var(--black)" : "none",
                        "font-size": "8px",
                        padding: "6px 10px",
                      }}
                      onClick={props.onDynamicToggle}
                      title="Dynamic camera mode"
                    >
                      CAM {props.dynamicMode ? "ON" : "OFF"}
                    </button>
                    <button
                      style={{ ...btnBase, "background-color": "var(--primary-red)", "margin-left": "auto" }}
                      onClick={props.onEndDebug}
                      title="Close debugging"
                    >
                      CLOSE
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
    </div>
  );
}
