import { createEffect, createMemo, createSignal, For, Show, onMount, onCleanup } from "solid-js";
import { source, updateFromSource, machine } from "../store/machineStore";
import { parse } from "../engine/compiler/parser";
import { analyze } from "../engine/compiler/analyzer";
import type { Diagnostic } from "../engine/compiler/parser";
import type { SemanticDiagnostic, QuickFix } from "../engine/compiler/analyzer";
import { Parser } from "./tmParser";
import TransitionPanel from "./TransitionPanel";
import TestPanel from "./TestPanel";
import ProblemTestCaseList from "./ProblemTestCaseList";
import type { ProblemCase } from "../engine/problemTypes";
import type { TestCase } from "./TestModal";
import type { MarkerTestResult } from "../engine/marker";
import { ComplexityPanel } from "./ComplexityPanel";
import type { CollabSession } from "../collab/collabSession";
import { ComputationTreePanel } from "./ComputationTree";
import type { Configuration } from "../engine/types";
import AIChatPanel from "./AIChatPanel";

type AnyDiagnostic = Diagnostic | SemanticDiagnostic;

interface DiagnosticGroup {
  message: string;
  phase: string;
  diagnostics: AnyDiagnostic[];
  foundValues?: { value: string; line: number }[];
  quickFix?: QuickFix;
}

function extractExpectedPattern(message: string): string | null {
  // Quoted expectations may contain commas ('expected ',' or '->','), so the
  // match must consume them instead of stopping at the first comma. The
  // trailing comma before "found" is excluded from the displayed pattern.
  const match = message.match(/^expected\s+((?:'[^']*'|[^,])+),/);
  return match ? `expected ${match[1]}` : null;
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

    if ("quickFix" in diag && diag.quickFix && !group.quickFix) {
      group.quickFix = diag.quickFix;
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
  /** Problem mode: the case set belongs to the problem, so it is not editable. */
  readOnlyTests?: boolean;
  collabSession?: CollabSession | null;
  ready?: boolean;
  onSelectConfig?: (config: Configuration | undefined) => void;
  highlightedConfig?: Configuration;
}

export default function CodeEditor(props: CodeEditorProps) {
  let debounceHandle: number | undefined;
  let editingLocally = false;
  const [mode, setMode] = createSignal<
    "code" | "transitions" | "tests" | "complexity" | "tree" | "ai"
  >("code");
  const diagnostics = createMemo(() => compileAndCollectDiagnostics(source()));
  const [errorGroupingEnabled, setErrorGroupingEnabled] = createSignal(true);
  const groupedDiagnostics = createMemo(() => {
    const diags = diagnostics();
    if (!errorGroupingEnabled()) {
      return diags.map(diag => ({
        message: diag.message,
        phase: diag.phase,
        diagnostics: [diag],
        quickFix: "quickFix" in diag ? diag.quickFix : undefined,
      }));
    }
    return groupDiagnostics(diags);
  });
  const [expandedGroups, setExpandedGroups] = createSignal<Set<string>>(new Set());
  const [editorApi, setEditorApi] = createSignal<{ goToLine: (line: number) => void } | null>(null);
  const [errorPanelHeight, setErrorPanelHeight] = createSignal(25);
  const [pendingQuickFix, setPendingQuickFix] = createSignal<QuickFix | null>(null);
  const [quickFixesEnabled, setQuickFixesEnabled] = createSignal(true);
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

  function handleQuickFixClick(quickFix: QuickFix) {
    setPendingQuickFix(quickFix);
  }

  function applyQuickFix() {
    const fix = pendingQuickFix();
    if (!fix) return;

    const src = source();
    if (fix.type === "replace" && fix.fromOffset !== undefined && fix.toOffset !== undefined) {
      const before = src.slice(0, fix.fromOffset);
      const after = src.slice(fix.toOffset);
      updateFromSource(before + fix.insertText + after, true);
    } else if (fix.type === "insert-char" && fix.insertOffset !== undefined) {
      const before = src.slice(0, fix.insertOffset);
      const after = src.slice(fix.insertOffset);
      updateFromSource(before + fix.insertText + after, true);
    } else {
      const lines = src.split("\n");
      lines.splice(fix.insertLine, 0, fix.insertText);
      updateFromSource(lines.join("\n"), true);
    }
    setPendingQuickFix(null);
    handleGoToLine(fix.insertLine);
  }

  function cancelQuickFix() {
    setPendingQuickFix(null);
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
    const clampedHeight = Math.max(10, Math.min(50, newHeightPercent));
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

  onMount(() => {
    const allTabs: Array<"code" | "transitions" | "tests" | "complexity" | "tree" | "ai"> = [
      "code",
      "transitions",
      "tests",
      "complexity",
      "tree",
      "ai",
    ];
    const getVisibleTabs = () =>
      allTabs.filter((t) => t !== "tree" || machine.variant === "nondeterministic");

    const handleKeyDown = (e: KeyboardEvent) => {
      if (!e.ctrlKey || !e.altKey) return;

      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        const visibleTabs = getVisibleTabs();
        const idx = visibleTabs.indexOf(mode());
        if (e.key === "ArrowLeft") {
          const next = (idx - 1 + visibleTabs.length) % visibleTabs.length;
          setMode(visibleTabs[next]);
        } else {
          const next = (idx + 1) % visibleTabs.length;
          setMode(visibleTabs[next]);
        }
        return;
      }

      const num = parseInt(e.key);
      if (num >= 1 && num <= 6) {
        e.preventDefault();
        const visibleTabs = getVisibleTabs();
        const targetIdx = num - 1;
        if (targetIdx < visibleTabs.length) {
          setMode(visibleTabs[targetIdx]);
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    onCleanup(() => window.removeEventListener("keydown", handleKeyDown));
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

  const tabs = ["code", "transitions", "tests", "complexity", "tree", "ai"] as const;
  const tabLabels = ["CODE", "TRANSITIONS", "TESTS", "COMPLEXITY", "TREE", "FL-AI"];
  const isNondeterministic = createMemo(() => machine.variant === "nondeterministic");

  function translateX() {
    const idx = tabs.indexOf(mode());
    const pct = 100 / tabs.length;
    return `translateX(-${idx * pct}%)`;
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

        <Show when={isNondeterministic()}>
          <button
            style={tabStyle(mode() === "tree")}
            onClick={() => setMode("tree")}
          >
            TREE
          </button>
        </Show>

        <button
          style={tabStyle(mode() === "ai")}
          onClick={() => setMode("ai")}
        >
          FL-AI
        </button>

        <div style={{ flex: 1, "border-bottom": "3px solid var(--ink)" }} />
      </div>

      <div class="flex-1 overflow-hidden relative">
        <div
          class="flex flex-row h-full w-[600%] transition-transform duration-200 ease-[cubic-bezier(0.25,0.1,0.25,1)] will-change-transform"
          style={{ transform: translateX() }}
        >
          <div class="w-[16.666%] h-full min-w-0 overflow-hidden flex flex-col" ref={(el) => (containerRef = el)}>
            <Show when={props.ready !== false}>
              <div class="flex-1 min-h-0 overflow-hidden">
              <Parser
                value={source()}
                onChange={handleInput}
                onReady={(api) => setEditorApi(api)}
                diagnostics={diagnostics()}
                collabSession={props.collabSession}
              />
              </div>
            </Show>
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
                  display: "flex",
                  "align-items": "center",
                  "justify-content": "space-between",
                  cursor: "row-resize",
                }}
                onMouseDown={handleDragStart}
              >
                <span
                  style={{
                    color: "var(--white)",
                    "font-weight": "bold",
                    padding: "2px 8px",
                    border: "3px solid var(--ink)",
                    "background-color": diagnostics().length > 0 ? "var(--danger-red)" : "var(--success-green)",
                  }}
                >ERRORS ({diagnostics().length})</span>
                <button
                  onClick={() => setErrorGroupingEnabled(!errorGroupingEnabled())}
                  style={{
                    "background-color": errorGroupingEnabled() ? "var(--accent-yellow)" : "var(--success-green)",
                    border: "3px solid var(--ink)",
                    padding: "2px 6px",
                    cursor: "pointer",
                    "font-family": "var(--font-retro)",
                    "font-size": "9px",
                    color: "var(--ink)",
                  }}
                  title={errorGroupingEnabled() ? "Ungroup errors" : "Group errors"}
                >
                  {errorGroupingEnabled() ? "GROUPED" : "LIST"}
                </button>
              </h3>
              <div
                class="flex-1 min-h-0 overflow-auto"
                style={{
                  "font-family": '"Lucida Console", Monaco, monospace',
                  "font-size": "11px",
                  "line-height": "1.4",
                }}
              >
                {diagnostics().length === 0 ? (
                  <div
                    style={{
                      color: "var(--text-muted)",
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
                                color: "var(--danger-red)",
                                "font-weight": "bold",
                                "font-size": "9px",
                                "min-width": "14px",
                              }}
                            >
                              ✕
                            </span>
                            <span
                              style={{
                                color: "var(--text-muted)",
                                "font-size": "10px",
                                "min-width": "60px",
                              }}
                            >
                              {count > 1
                                ? `Lines ${Math.min(...group.diagnostics.map(d => d.line))}-${Math.max(...group.diagnostics.map(d => d.line))}`
                                : `Line ${group.diagnostics[0].line}`}
                            </span>
                            <span style={{ color: "var(--text-red)", flex: 1, "font-weight": "bold" }}>
                              {group.message}
                            </span>
                            {count > 1 && (
                              <span
                                style={{
                                  "background-color": "var(--danger-red)",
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
                                color: "var(--text-muted)",
                                "font-size": "10px",
                                "white-space": "nowrap",
                              }}
                            >
                              {group.phase}
                            </span>
                            {quickFixesEnabled() && group.quickFix && (
                              <button
                                style={{
                                  "background-color": "var(--accent-yellow)",
                                  border: "2px solid var(--ink)",
                                  padding: "2px 6px",
                                  cursor: "pointer",
                                  "font-size": "9px",
                                  "line-height": "1",
                                  transition: "transform 0.1s",
                                }}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleQuickFixClick(group.quickFix!);
                                }}
                                onMouseDown={(e) => e.stopPropagation()}
                                title={group.quickFix.title}
                              >
                                💡
                              </button>
                            )}
                            {count > 1 && (
                              <span
                                style={{
                                  color: "var(--text-muted)",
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
                                          color: "var(--text-muted)",
                                          "white-space": "nowrap",
                                        }}
                                      >
                                        Line {fv.line}
                                      </span>
                                      <span style={{ color: "var(--text-red)", flex: 1, "font-weight": "bold" }}>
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
                                          color: "var(--text-muted)",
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

          <div class="w-[16.666%] h-full overflow-hidden flex flex-col">
            <TransitionPanel />
          </div>

          <div class="w-[16.666%] h-full overflow-hidden flex flex-col">
            <Show
              when={!props.readOnlyTests}
              fallback={
                <div class="flex flex-col h-full min-h-0 overflow-hidden">
                  <h3 class="panel-title">LOCKED TESTS</h3>
                  <div class="flex-1 min-h-0 overflow-y-auto">
                    <ProblemTestCaseList cases={props.testCases as ProblemCase[]} />
                    <p class="retro-problem-hidden-note">
                      THE PROBLEM OWNS THESE CASES — ONLY THE MACHINE IS EDITABLE.
                    </p>
                  </div>
                  <button
                    type="button"
                    class="pixel-btn btn-step"
                    onClick={props.onRunTests}
                    aria-label="Run the visible test cases locally"
                  >
                    RUN VISIBLE CASES
                  </button>
                </div>
              }
            >
              <TestPanel
                testCases={props.testCases}
                onTestCasesChange={props.onTestCasesChange}
                onRunTests={props.onRunTests}
                testResults={props.testResults}
                hasResults={props.hasResults}
                active={mode() === "tests"}
                collabSession={props.collabSession}
              />
            </Show>
          </div>

          <div class="w-[16.666%] h-full overflow-hidden flex flex-col">
            <ComplexityPanel
              testCases={props.testCases}
              singleInput={props.singleInput}
            />
          </div>

          <div class="w-[16.666%] h-full overflow-hidden flex flex-col">
            <ComputationTreePanel
              singleInput={props.singleInput}
              onSelectConfig={props.onSelectConfig}
              highlightedConfig={props.highlightedConfig}
            />
          </div>

          <div class="w-[16.666%] h-full overflow-hidden flex flex-col">
            <AIChatPanel active={mode() === "ai"} />
          </div>
        </div>
      </div>

      {pendingQuickFix() && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            "background-color": "rgba(0,0,0,0.6)",
            display: "flex",
            "align-items": "center",
            "justify-content": "center",
            "z-index": 1000,
          }}
          onClick={cancelQuickFix}
        >
          <div
            style={{
              "background-color": "var(--surface)",
              border: "4px solid var(--ink)",
              "box-shadow": "12px 12px 0 var(--shadow)",
              "max-width": "500px",
              "min-width": "360px",
              "font-family": "var(--font-retro)",
              display: "flex",
              "flex-direction": "column",
              overflow: "hidden",
            }}
            onClick={(e) => e.stopPropagation()}
          >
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
                border: "none",
                "border-bottom": "4px solid var(--ink)",
                "box-shadow": "0 10px 0 var(--shadow)",
                position: "relative",
                "z-index": 1,
              }}
            >
              <span>QUICK FIX</span>
              <button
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
                onClick={cancelQuickFix}
                title="Close"
              >
                {"\u00d7"}
              </button>
            </div>
            <div style={{ padding: "16px", display: "flex", "flex-direction": "column", gap: "16px" }}>
              <div
                style={{
                  "font-size": "10px",
                  color: "var(--text)",
                  "font-family": '"Lucida Console", Monaco, monospace',
                }}
              >
                {pendingQuickFix()!.title}
              </div>
              <pre
                style={{
                  "background-color": "var(--surface-light)",
                  border: "2px solid var(--ink)",
                  padding: "8px",
                  "font-size": "11px",
                  "font-family": "var(--font-mono)",
                  "max-height": "200px",
                  overflow: "auto",
                  color: "var(--text)",
                  margin: 0,
                }}
              >
                {pendingQuickFix()!.insertText}
              </pre>
              <div style={{ display: "flex", gap: "8px", "justify-content": "flex-end" }}>
                <button
                  style={{
                    "font-family": "var(--font-retro)",
                    "font-size": "9px",
                    padding: "6px 12px",
                    border: "3px solid var(--ink)",
                    "background-color": "var(--surface)",
                    "box-shadow": "4px 3px 0 var(--shadow)",
                    cursor: "pointer",
                    color: "var(--text)",
                    "font-weight": "bold",
                  }}
                  onClick={cancelQuickFix}
                >
                  CANCEL
                </button>
                <button
                  style={{
                    "font-family": "var(--font-retro)",
                    "font-size": "9px",
                    padding: "6px 12px",
                    border: "3px solid var(--ink)",
                    "background-color": "var(--primary-green)",
                    "box-shadow": "4px 3px 0 var(--shadow)",
                    cursor: "pointer",
                    color: "white",
                    "font-weight": "bold",
                  }}
                  onClick={applyQuickFix}
                >
                  APPLY
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
