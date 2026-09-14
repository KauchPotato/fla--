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
            "background-color": mode() === "code" ? "#d23c2a" : "transparent",
            color: mode() === "code" ? "white" : "black",
            border: mode() === "code" ? `3px solid #8a2018` : "none",
            "border-right":
              mode() === "code"
                ? `3px solid #8a2018`
                : `2px solid ${darkBorder}`,
            "border-bottom":
              mode() === "code" ? "none" : `3px solid ${darkBorder}`,
            "text-shadow": mode() === "code" ? "1px 1px 0 #000" : "none",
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
              mode() === "transitions" ? "#d23c2a" : "transparent",
            color: mode() === "transitions" ? "white" : "black",
            border: mode() === "transitions" ? `3px solid #8a2018` : "none",
            "border-right":
              mode() === "transitions"
                ? `3px solid #8a2018`
                : `2px solid ${darkBorder}`,
            "border-bottom":
              mode() === "transitions" ? "none" : `3px solid ${darkBorder}`,
            "text-shadow": mode() === "transitions" ? "1px 1px 0 #000" : "none",
            "font-weight": "bold",
          }}
          onClick={() => setMode("transitions")}
        >
          TRANSITIONS
        </button>

        <button
          style={{
            ...tabBase,
            "background-color": mode() === "tests" ? "#d23c2a" : "transparent",
            color: mode() === "tests" ? "white" : "black",
            border: mode() === "tests" ? `3px solid #8a2018` : "none",
            "border-right":
              mode() === "tests"
                ? `3px solid #8a2018`
                : `2px solid ${darkBorder}`,
            "border-bottom":
              mode() === "tests" ? "none" : `3px solid ${darkBorder}`,
            "text-shadow": mode() === "tests" ? "1px 1px 0 #000" : "none",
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
              mode() === "complexity" ? "#d23c2a" : "transparent",
            color: mode() === "complexity" ? "white" : "black",
            border: mode() === "complexity" ? `3px solid #8a2018` : "none",
            "border-right":
              mode() === "complexity"
                ? `3px solid #8a2018`
                : `2px solid ${darkBorder}`,
            "border-bottom":
              mode() === "complexity" ? "none" : `3px solid ${darkBorder}`,
            "text-shadow": mode() === "complexity" ? "1px 1px 0 #000" : "none",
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
          class="flex flex-row h-full w-[400%] transition-transform duration-200 ease-[cubic-bezier(0.25,0.1,0.25,1)] will-change-transform"
          style={{
            transform:
              mode() === "transitions"
                ? "translateX(-25%)"
                : mode() === "tests"
                  ? "translateX(-50%)"
                  : mode() === "complexity"
                    ? "translateX(-75%)"
                    : "translateX(0)",
          }}
        >
          <div class="w-1/4 h-full overflow-hidden flex flex-col">
            <Parser value={source()} onChange={handleInput} />
          </div>

          <div class="w-1/4 h-full overflow-hidden flex flex-col">
            <TransitionPanel />
          </div>

          <div class="w-1/4 h-full overflow-hidden flex flex-col">
            <TestPanel
              testCases={props.testCases}
              onTestCasesChange={props.onTestCasesChange}
              onRunTests={props.onRunTests}
              testResults={props.testResults}
              hasResults={props.hasResults}
              active={mode() === "tests"}
            />
          </div>

          <div class="w-1/4 h-full overflow-hidden flex flex-col">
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
