import { createEffect, createSignal } from "solid-js";
import { source, updateFromSource } from "../store/machineStore";
import { Parser } from "./tmParser";
import TransitionPanel from "./TransitionPanel";
import TestPanel from "./TestPanel";
import type { TestCase } from "./TestModal";
import type { MarkerTestResult } from "../engine/marker";
import { ComplexityPanel } from "./ComplexityPanel";
import { ComputationTreePanel } from "./ComputationTree";
import type { Configuration } from "../engine/types";

export interface CodeEditorProps {
  testCases: TestCase[];
  onTestCasesChange: (cases: TestCase[]) => void;
  onRunTests: () => void;
  testResults?: MarkerTestResult[];
  hasResults: boolean;
  singleInput: string;
  onSelectConfig?: (config: Configuration | undefined) => void;
  highlightedConfig?: Configuration;
}

export default function CodeEditor(props: CodeEditorProps) {
  let debounceHandle: number | undefined;
  let editingLocally = false;
  const [mode, setMode] = createSignal<
    "code" | "transitions" | "tests" | "complexity" | "tree"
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

  const tabBase: Record<string, string> = {
    "font-family": "var(--font-retro)",
    "font-size": "10px",
    padding: "8px 12px",
    border: "none",
    "border-bottom": "3px solid var(--ink)",
    cursor: "pointer",
    "letter-spacing": "0.5px",
    transition: "background-color 0.15s",
  };

  function tabStyle(active: boolean) {
    return {
      ...tabBase,
      "background-color": active ? "var(--tab-active)" : "transparent",
      color: active ? "white" : "var(--tab-text)",
      border: active ? "3px solid var(--tab-active)" : "none",
      "border-right": active ? "3px solid var(--tab-active)" : "2px solid var(--ink)",
      "border-bottom": active ? "none" : "3px solid var(--ink)",
      "text-shadow": active ? "1px 1px 0 var(--black)" : "none",
      "font-weight": "bold",
    };
  }

  const tabs = ["code", "transitions", "tests", "complexity", "tree"] as const;
  const tabLabels = ["CODE", "TRANSITIONS", "TESTS", "COMPLEXITY", "TREE"];

  function translateX() {
    const idx = tabs.indexOf(mode());
    return `translateX(-${idx * 20}%)`;
  }

  return (
    <div
      class="flex flex-col h-full overflow-hidden"
      style={{ border: "3px solid var(--ink)", "background-color": "var(--surface)" }}
    >
      <div
        class="flex"
        style={{
          "background-color": "var(--surface)",
          "border-bottom": "3px solid var(--ink)",
          "box-shadow": "6px 4px 0 var(--shadow)",
        }}
      >
        <button
          style={tabStyle(mode() === "code")}
          onClick={() => setMode("code")}
        >
          CODE
        </button>

        <button
          style={tabStyle(mode() === "transitions")}
          onClick={() => setMode("transitions")}
        >
          TRANSITIONS
        </button>

        <button
          style={tabStyle(mode() === "tests")}
          onClick={() => setMode("tests")}
        >
          TESTS
        </button>

        <button
          style={tabStyle(mode() === "complexity")}
          onClick={() => setMode("complexity")}
        >
          COMPLEXITY
        </button>

        <button
          style={tabStyle(mode() === "tree")}
          onClick={() => setMode("tree")}
        >
          TREE
        </button>

        <div style={{ flex: 1, "border-bottom": "3px solid var(--ink)" }} />
      </div>

      <div class="flex-1 overflow-hidden relative">
        <div
          class="flex flex-row h-full w-[500%] transition-transform duration-200 ease-[cubic-bezier(0.25,0.1,0.25,1)] will-change-transform"
          style={{ transform: translateX() }}
        >
          <div class="w-[20%] h-full overflow-hidden flex flex-col">
            <Parser value={source()} onChange={handleInput} />
          </div>

          <div class="w-[20%] h-full overflow-hidden flex flex-col">
            <TransitionPanel />
          </div>

          <div class="w-[20%] h-full overflow-hidden flex flex-col">
            <TestPanel
              testCases={props.testCases}
              onTestCasesChange={props.onTestCasesChange}
              onRunTests={props.onRunTests}
              testResults={props.testResults}
              hasResults={props.hasResults}
              active={mode() === "tests"}
            />
          </div>

          <div class="w-[20%] h-full overflow-hidden flex flex-col">
            <ComplexityPanel
              testCases={props.testCases}
              singleInput={props.singleInput}
            />
          </div>

          <div class="w-[20%] h-full overflow-hidden flex flex-col">
            <ComputationTreePanel
              singleInput={props.singleInput}
              onSelectConfig={props.onSelectConfig}
              highlightedConfig={props.highlightedConfig}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
