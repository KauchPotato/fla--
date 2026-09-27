import { createEffect, createSignal, Show } from "solid-js";
import { source, updateFromSource } from "../store/machineStore";
import { Parser } from "./tmParser";
import TransitionPanel from "./TransitionPanel";
import TestPanel from "./TestPanel";
import type { TestCase } from "./TestModal";
import type { MarkerTestResult } from "../engine/marker";
import { ComplexityPanel } from "./ComplexityPanel";
import type { CollabSession } from "../collab/collabSession";

export interface CodeEditorProps {
  testCases: TestCase[];
  onTestCasesChange: (cases: TestCase[]) => void;
  onRunTests: () => void;
  testResults?: MarkerTestResult[];
  hasResults: boolean;
  singleInput: string;
  collabSession?: CollabSession | null;
  ready?: boolean;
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
      updateFromSource(value, true);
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
          style={{
            ...tabBase,
            "background-color": mode() === "code" ? "var(--tab-active)" : "transparent",
            color: mode() === "code" ? "white" : "var(--tab-text)",
            border: mode() === "code" ? "3px solid var(--tab-active)" : "none",
            "border-right":
              mode() === "code"
                ? "3px solid var(--tab-active)"
                : "2px solid var(--ink)",
            "border-bottom":
              mode() === "code" ? "none" : "3px solid var(--ink)",
            "text-shadow": mode() === "code" ? "1px 1px 0 var(--black)" : "none",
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
              mode() === "transitions" ? "var(--tab-active)" : "transparent",
            color: mode() === "transitions" ? "white" : "var(--tab-text)",
            border: mode() === "transitions" ? "3px solid var(--tab-active)" : "none",
            "border-right":
              mode() === "transitions"
                ? "3px solid var(--tab-active)"
                : "2px solid var(--ink)",
            "border-bottom":
              mode() === "transitions" ? "none" : "3px solid var(--ink)",
            "text-shadow": mode() === "transitions" ? "1px 1px 0 var(--black)" : "none",
            "font-weight": "bold",
          }}
          onClick={() => setMode("transitions")}
        >
          TRANSITIONS
        </button>

        <button
          style={{
            ...tabBase,
            "background-color": mode() === "tests" ? "var(--tab-active)" : "transparent",
            color: mode() === "tests" ? "white" : "var(--tab-text)",
            border: mode() === "tests" ? "3px solid var(--tab-active)" : "none",
            "border-right":
              mode() === "tests"
                ? "3px solid var(--tab-active)"
                : "2px solid var(--ink)",
            "border-bottom":
              mode() === "tests" ? "none" : "3px solid var(--ink)",
            "text-shadow": mode() === "tests" ? "1px 1px 0 var(--black)" : "none",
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
              mode() === "complexity" ? "var(--tab-active)" : "transparent",
            color: mode() === "complexity" ? "white" : "var(--tab-text)",
            border: mode() === "complexity" ? "3px solid var(--tab-active)" : "none",
            "border-right":
              mode() === "complexity"
                ? "3px solid var(--tab-active)"
                : "2px solid var(--ink)",
            "border-bottom":
              mode() === "complexity" ? "none" : "3px solid var(--ink)",
            "text-shadow": mode() === "complexity" ? "1px 1px 0 var(--black)" : "none",
            "font-weight": "bold",
          }}
          onClick={() => setMode("complexity")}
        >
          COMPLEXITY
        </button>
        <div style={{ flex: 1, "border-bottom": "3px solid var(--ink)" }} />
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
            <Show when={props.ready !== false}>
              <Parser value={source()} onChange={handleInput} collabSession={props.collabSession} />
            </Show>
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
              collabSession={props.collabSession}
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
