import { createEffect, createSignal } from "solid-js";
import { source, updateFromSource } from "../store/machineStore";
import { Parser } from "./tmParser";
import TransitionPanel from "./TransitionPanel";
import TestPanel from "./TestPanel";
import type { TestCase } from "./TestModal";
import type { MarkerTestResult } from "../engine/marker";
import { ComplexityPanel } from "./ComplexityPanel";

export interface CodeEditorProps {
  testCases: TestCase[];
  onTestCasesChange: (cases: TestCase[]) => void;
  onRunTests: () => void;
  testResults?: MarkerTestResult[];
  hasResults: boolean;
  singleInput: string;
}

export default function CodeEditor(props: CodeEditorProps) {
  let debounceHandle: number | undefined;
  let editingLocally = false;
  const [mode, setMode] = createSignal<
    "code" | "transitions" | "tests" | "complexity"
  >("code");

  createEffect(() => {
    source();
  });

  function handleInput(value: string) {
    editingLocally = true;

    window.clearTimeout(debounceHandle);

    debounceHandle = window.setTimeout(() => {
      updateFromSource(value);
      editingLocally = false;
    }, 200);
  }

  const retroFont = "'Press Start 2P', monospace";
  const darkBorder = "var(--dark-border, #4a3018)";
  const panelBg = "var(--panel-bg, #f5e8c9)";
  const frameBg = "var(--frame-bg, #e3d3b5)";
  const btnBlue = "var(--btn-blue, #376ec0)";

  const tabBase: Record<string, string> = {
    "font-family": retroFont,
    "font-size": "10px",
    padding: "8px 12px",
    border: "none",
    "border-bottom": `3px solid ${darkBorder}`,
    cursor: "pointer",
    "letter-spacing": "0.5px",
    transition: "background-color 0.15s",
  };

  return (
    <div
      class="flex flex-col h-full overflow-hidden"
      style={{ border: `3px solid ${darkBorder}`, "background-color": panelBg }}
    >
      <div
        class="flex"
        style={{
          "background-color": frameBg,
          "border-bottom": `3px solid ${darkBorder}`,
        }}
      >
        <button
          style={{
            ...tabBase,
            "background-color": mode() === "code" ? panelBg : "transparent",
            color: mode() === "code" ? darkBorder : "#868e96",
            "border-right": `2px solid ${darkBorder}`,
            "border-bottom":
              mode() === "code" ? "none" : `3px solid ${darkBorder}`,
            "font-weight": "bold",
          }}
          onClick={() => setMode("code")}
        >
          CODE
        </button>

        <button
          style={{
            ...tabBase,
            "background-color":
              mode() === "transitions" ? panelBg : "transparent",
            color: mode() === "transitions" ? darkBorder : "#868e96",
            "border-right": `2px solid ${darkBorder}`,
            "border-bottom":
              mode() === "transitions" ? "none" : `3px solid ${darkBorder}`,
            "font-weight": "bold",
          }}
          onClick={() => setMode("transitions")}
        >
          TRANSITIONS
        </button>

        <button
          style={{
            ...tabBase,
            "background-color": mode() === "tests" ? panelBg : "transparent",
            color: mode() === "tests" ? darkBorder : "#868e96",
            "border-right": `2px solid ${darkBorder}`,
            "border-bottom":
              mode() === "tests" ? "none" : `3px solid ${darkBorder}`,
            "font-weight": "bold",
          }}
          onClick={() => setMode("tests")}
        >
          TESTS
        </button>

        <button
          style={{
            ...tabBase,
            "background-color":
              mode() === "complexity" ? panelBg : "transparent",
            color: mode() === "complexity" ? darkBorder : "#868e96",
            "border-right": `2px solid ${darkBorder}`,
            "border-bottom":
              mode() === "complexity" ? "none" : `3px solid ${darkBorder}`,
            "font-weight": "bold",
          }}
          onClick={() => setMode("complexity")}
        >
          COMPLEXITY
        </button>
        <div style={{ flex: 1, "border-bottom": `3px solid ${darkBorder}` }} />
      </div>

      <div class="flex-1 overflow-hidden relative">
        <div
          class="flex flex-col w-full h-[400%] transition-transform duration-[450ms] ease-[cubic-bezier(0.25,0.1,0.25,1)] will-change-transform"
          style={{
            transform:
              mode() === "transitions"
                ? "translateY(-25%)"
                : mode() === "tests"
                  ? "translateY(-50%)"
                  : mode() === "complexity"
                    ? "translateY(-75%)"
                    : "translateY(0)",
          }}
        >
          <div class="w-full h-1/4 overflow-hidden flex flex-col">
            <Parser value={source()} onChange={handleInput} />
          </div>

          <div class="w-full h-1/4 overflow-hidden flex flex-col">
            <TransitionPanel />
          </div>

          <div class="w-full h-1/4 overflow-hidden flex flex-col">
            <TestPanel
              testCases={props.testCases}
              onTestCasesChange={props.onTestCasesChange}
              onRunTests={props.onRunTests}
              testResults={props.testResults}
              hasResults={props.hasResults}
              active={mode() === "tests"}
            />
          </div>

          <div class="w-full h-1/4 overflow-hidden flex flex-col">
            <ComplexityPanel
              testCases={props.testCases}
              singleInput={props.singleInput}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
