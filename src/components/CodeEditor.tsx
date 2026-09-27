import { createEffect, createMemo, createSignal, For } from "solid-js";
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

interface DiagnosticGroup {
  message: string;
  phase: string;
  diagnostics: AnyDiagnostic[];
  foundValues?: { value: string; line: number }[];
}

function extractExpectedPattern(message: string): string | null {
  const match = message.match(/^expected\s+[^,]+,/);
  return match ? match[0].trim() : null;
}

function extractFoundValue(message: string): string | null {
  const match = message.match(/found\s+(.+)$/);
  return match ? match[1].trim() : null;
}

function groupDiagnostics(diags: AnyDiagnostic[]): DiagnosticGroup[] {
  const groups = new Map<string, DiagnosticGroup>();

  for (const diag of diags) {
    const expectedPattern = extractExpectedPattern(diag.message);
    const key = expectedPattern || diag.message;

    if (!groups.has(key)) {
      groups.set(key, {
        message: expectedPattern || diag.message,
        phase: diag.phase,
        diagnostics: [],
        foundValues: expectedPattern ? [] : undefined,
      });
    }

    const group = groups.get(key)!;
    group.diagnostics.push(diag);

    if (expectedPattern) {
      const found = extractFoundValue(diag.message);
      if (found) {
        const existing = group.foundValues!.find(fv => fv.value === found);
        if (!existing) {
          group.foundValues!.push({ value: found, line: diag.line });
        }
      }
    }
  }

  return Array.from(groups.values());
}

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
  const groupedDiagnostics = createMemo(() => groupDiagnostics(diagnostics()));
  const [expandedGroups, setExpandedGroups] = createSignal<Set<string>>(new Set());
  const [editorApi, setEditorApi] = createSignal<{ goToLine: (line: number) => void } | null>(null);
  const [errorPanelHeight, setErrorPanelHeight] = createSignal(30);
  let isDragging = false;
  let containerRef: HTMLDivElement | undefined;

  function toggleGroup(message: string) {
    const current = expandedGroups();
    const next = new Set(current);
    if (next.has(message)) {
      next.delete(message);
    } else {
      next.add(message);
    }
    setExpandedGroups(next);
  }

  function handleGoToLine(line: number) {
    editorApi()?.goToLine(line);
  }

  function handleDragStart(e: MouseEvent) {
    isDragging = true;
    e.preventDefault();
    document.addEventListener("mousemove", handleDragMove);
    document.addEventListener("mouseup", handleDragEnd);
    document.body.style.cursor = "row-resize";
    document.body.style.userSelect = "none";
  }

  function handleDragMove(e: MouseEvent) {
    if (!isDragging || !containerRef) return;
    const containerRect = containerRef.getBoundingClientRect();
    const containerHeight = containerRect.height;
    const mouseY = e.clientY - containerRect.top;
    const newHeightPercent = ((containerHeight - mouseY) / containerHeight) * 100;
    const clampedHeight = Math.max(10, Math.min(70, newHeightPercent));
    setErrorPanelHeight(clampedHeight);
  }

  function handleDragEnd() {
    isDragging = false;
    document.removeEventListener("mousemove", handleDragMove);
    document.removeEventListener("mouseup", handleDragEnd);
    document.body.style.cursor = "";
    document.body.style.userSelect = "";
  }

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
          <div class="w-1/4 h-full min-w-0 overflow-hidden flex flex-col" ref={(el) => (containerRef = el)}>
            <div class="flex-1 min-h-0 overflow-hidden" style={{ height: `calc(100% - ${errorPanelHeight()}% - 8px)` }}>
              <Parser
                value={source()}
                onChange={handleInput}
                onReady={(api) => setEditorApi(api)}
                diagnostics={diagnostics()}
              />
            </div>
            <div
              style={{
                height: "8px",
                cursor: "row-resize",
                "background-color": "var(--surface)",
                "border-top": "2px solid var(--ink)",
                "border-bottom": "2px solid var(--ink)",
                display: "flex",
                "align-items": "center",
                "justify-content": "center",
                "flex-shrink": 0,
                transition: "background-color 0.15s",
              }}
              onMouseDown={handleDragStart}
              onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "var(--surface-light)")}
              onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "var(--surface)")}
            >
              <div
                style={{
                  width: "40px",
                  height: "4px",
                  "background-color": "var(--ink)",
                  "border-radius": "2px",
                  opacity: 0.6,
                }}
              />
            </div>
            <section
              aria-label="Compiler errors"
              class="flex flex-col min-h-0 shrink-0 m-2 mt-0"
              style={{
                height: `${errorPanelHeight()}%`,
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
                  <For each={groupedDiagnostics()}>
                    {(group) => {
                      const isExpanded = () => expandedGroups().has(group.message);
                      const count = group.diagnostics.length;

                      return (
                        <div style={{ "border-bottom": "1px solid var(--ink)" }}>
                          <div
                            style={{
                              display: "flex",
                              "align-items": "baseline",
                              padding: "2px 8px",
                              "gap": "8px",
                              cursor: "pointer",
                              "background-color": count > 1 ? "var(--surface)" : "transparent",
                            }}
                            onClick={(e) => {
                              if (count > 1) {
                                toggleGroup(group.message);
                              } else {
                                handleGoToLine(group.diagnostics[0].line);
                              }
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
                            <span
                              style={{
                                color: "var(--ink)",
                                "font-size": "10px",
                                "min-width": "60px",
                              }}
                            >
                              {count > 1
                                ? `Lines ${Math.min(...group.diagnostics.map(d => d.line))}-${Math.max(...group.diagnostics.map(d => d.line))}`
                                : `Line ${group.diagnostics[0].line}`}
                            </span>
                            <span style={{ color: "var(--danger-red, #c33)", flex: 1, "font-weight": "bold" }}>
                              {group.message}
                            </span>
                            {count > 1 && (
                              <span
                                style={{
                                  "background-color": "var(--danger-red, #c33)",
                                  color: "var(--text-on-ink)",
                                  "border-radius": "10px",
                                  padding: "0 6px",
                                  "font-size": "10px",
                                  "font-weight": "bold",
                                  "min-width": "18px",
                                  "text-align": "center",
                                }}
                              >
                                {count}
                              </span>
                            )}
                            <span
                              style={{
                                color: "var(--ink)",
                                "font-size": "10px",
                                "white-space": "nowrap",
                              }}
                            >
                              {group.phase}
                            </span>
                            {count > 1 && (
                              <span
                                style={{
                                  color: "var(--text-muted, #888)",
                                  "font-size": "10px",
                                  transition: "transform 0.15s",
                                  transform: isExpanded() ? "rotate(90deg)" : "rotate(0deg)",
                                }}
                              >
                                ▶
                              </span>
                            )}
                          </div>
                          {isExpanded() && count > 1 && (
                            <div style={{ "background-color": "var(--surface-light)" }}>
                              {group.foundValues && group.foundValues.length > 0 && (
                                <For each={group.foundValues}>
                                  {(fv) => (
                                    <div
                                      style={{
                                        display: "flex",
                                        "align-items": "baseline",
                                        padding: "2px 8px 2px 30px",
                                        "gap": "8px",
                                        "border-top": "1px solid var(--ink)",
                                        "font-size": "10px",
                                        cursor: "pointer",
                                      }}
                                      onClick={() => handleGoToLine(fv.line)}
                                    >
                                      <span
                                        style={{
                                          color: "var(--text-muted, #888)",
                                          "white-space": "nowrap",
                                        }}
                                      >
                                        Line {fv.line}
                                      </span>
                                      <span style={{ color: "var(--text)", flex: 1 }}>
                                        found '{fv.value}'
                                      </span>
                                    </div>
                                  )}
                                </For>
                              )}
                              {count > 1 && !group.foundValues && (
                                <For each={group.diagnostics}>
                                  {(diag) => (
                                    <div
                                      style={{
                                        display: "flex",
                                        "align-items": "baseline",
                                        padding: "2px 8px 2px 30px",
                                        "gap": "8px",
                                        "border-top": "1px solid var(--ink)",
                                        "font-size": "10px",
                                        cursor: "pointer",
                                      }}
                                      onClick={() => handleGoToLine(diag.line)}
                                    >
                                      <span
                                        style={{
                                          color: "var(--text-muted, #888)",
                                          "white-space": "nowrap",
                                        }}
                                      >
                                        Line {diag.line}
                                      </span>
                                    </div>
                                  )}
                                </For>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    }}
                  </For>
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
