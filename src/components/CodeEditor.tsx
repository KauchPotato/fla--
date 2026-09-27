import { createEffect, createMemo, createSignal } from "solid-js";
import { source, updateFromSource } from "../store/machineStore";
import { parse } from "../engine/compiler/parser";
import { analyze } from "../engine/compiler/analyzer";
import type { Diagnostic } from "../engine/compiler/parser";
import type { SemanticDiagnostic } from "../engine/compiler/analyzer";
import { Parser } from "./tmParser";
import TransitionPanel from "./TransitionPanel";
import TestPanel from "./TestPanel";
import type { TestCase } from "./TestModal";
import type { MarkerTestResult } from "../engine/marker";
import { ComplexityPanel } from "./ComplexityPanel";

type AnyDiagnostic = Diagnostic | SemanticDiagnostic;

function compileAndCollectDiagnostics(src: string): AnyDiagnostic[] {
  const parseResult = parse(src);
  const { diagnostics: semanticDiags } = analyze(parseResult.program);
  const all: AnyDiagnostic[] = [...parseResult.diagnostics, ...semanticDiags];
  all.sort((a, b) => a.line - b.line || a.from - b.from);
  return all;
}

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
  const diagnostics = createMemo(() => compileAndCollectDiagnostics(source()));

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
          <div class="w-1/4 h-full min-w-0 overflow-hidden flex flex-col">
            <div class="flex-1 min-h-0 overflow-hidden">
              <Parser value={source()} onChange={handleInput} />
            </div>
            <section
              aria-label="Compiler errors"
              class="flex flex-col min-h-0 shrink-0 m-2"
              style={{
                height: "30%",
                border: "3px solid var(--ink)",
                "background-color": "var(--surface-light)",
                color: "var(--text)",
              }}
            >
              <h3
                style={{
                  margin: 0,
                  padding: "8px",
                  "font-family": "var(--font-retro)",
                  "font-size": "10px",
                  "border-bottom": "3px solid var(--ink)",
                  "background-color": "var(--surface)",
                }}
              >
                ERRORS ({diagnostics().length})
              </h3>
              <div
                class="flex-1 min-h-0 overflow-auto"
                style={{
                  "font-family": "JetBrains Mono, Consolas, monospace",
                  "font-size": "11px",
                  "line-height": "1.4",
                }}
              >
                {diagnostics().length === 0 ? (
                  <div
                    style={{
                      color: "var(--text-muted, #888)",
                      "font-style": "italic",
                      padding: "4px 8px",
                    }}
                  >
                    No errors
                  </div>
                ) : (
                  diagnostics().map((diag) => (
                    <div
                      style={{
                        display: "flex",
                        "align-items": "baseline",
                        padding: "2px 8px",
                        "gap": "8px",
                        "border-bottom": "1px solid var(--ink)",
                      }}
                    >
                      <span
                        style={{
                          color: "var(--danger-red, #c33)",
                          "font-weight": "bold",
                          "font-size": "12px",
                          "min-width": "14px",
                        }}
                      >
                        ✕
                      </span>
                      <span style={{ color: "var(--text)", flex: 1 }}>
                        {diag.message}
                      </span>
                      <span
                        style={{
                          color: "var(--text-muted, #888)",
                          "font-size": "10px",
                          "white-space": "nowrap",
                        }}
                      >
                        Ln {diag.line} · {diag.phase}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </section>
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
