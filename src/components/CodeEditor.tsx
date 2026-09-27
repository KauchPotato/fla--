import { createEffect, createMemo, createSignal } from "solid-js";
import { source, updateFromSource } from "../store/machineStore";
import { parse } from "../engine/compiler/parser";
import type { ParseResult } from "../engine/compiler/parser";
import type { Declaration, Group, Loc, Setting, Transition } from "../engine/compiler/ast";
import { Parser } from "./tmParser";
import TransitionPanel from "./TransitionPanel";
import TestPanel from "./TestPanel";
import type { TestCase } from "./TestModal";
import type { MarkerTestResult } from "../engine/marker";
import { ComplexityPanel } from "./ComplexityPanel";

function formatLoc(loc: Loc): string {
  return `[${loc.from},${loc.to}) L${loc.line}`;
}

function formatGroup(group: Group): string {
  return group.kind === "tuple"
    ? `{${group.elements.map((e) => e.text).join(",")}}`
    : group.text;
}

function formatSetting(setting: Setting): string {
  return `${setting.kind}(${setting.args.map((a) => a.text).join(",")}) ${formatLoc(setting.loc)}`;
}

function formatDeclaration(declaration: Declaration): string {
  switch (declaration.kind) {
    case "alphabet":
      return `alphabet(${declaration.symbols.map((s) => s.text).join(",")}) ${formatLoc(declaration.loc)}`;
    case "blank":
      return `blank(${declaration.args.map((a) => a.text).join(",")}) ${formatLoc(declaration.loc)}`;
    case "states":
      return `states(${declaration.names.map((n) => n.name).join(",")}) ${formatLoc(declaration.loc)}`;
    case "marker":
      return `marker:${declaration.role}(${declaration.args.map((n) => n.name).join(",")}) ${formatLoc(declaration.loc)}`;
  }
}

function formatTransition(transition: Transition): string {
  const { from, read, to, write, move } = transition;
  return `${from.name} ${formatGroup(read)} -> ${to.name} ${formatGroup(write)} ${formatGroup(move)} ${formatLoc(transition.loc)}`;
}

function formatParseResult({ program, diagnostics }: ParseResult): string {
  const lines: string[] = [];
  lines.push(`settings (${program.settings.length})`);
  for (const setting of program.settings) lines.push(`  ${formatSetting(setting)}`);
  lines.push(`declarations (${program.declarations.length})`);
  for (const declaration of program.declarations) lines.push(`  ${formatDeclaration(declaration)}`);
  lines.push(`transitions (${program.transitions.length})`);
  for (const transition of program.transitions) lines.push(`  ${formatTransition(transition)}`);
  lines.push(`diagnostics (${diagnostics.length})`);
  for (const diagnostic of diagnostics) {
    lines.push(`  L${diagnostic.line}|${diagnostic.phase}|${diagnostic.message}`);
  }
  return lines.join("\n");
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
  const parserOutput = createMemo(() => formatParseResult(parse(source())));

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
              aria-label="Parser output"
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
                PARSER OUTPUT
              </h3>
              <pre
                tabIndex={0}
                aria-label="Parser AST and diagnostics"
                class="flex-1 min-h-0 overflow-auto"
                style={{
                  margin: 0,
                  padding: "8px",
                  "font-family": "JetBrains Mono, Consolas, monospace",
                  "font-size": "12px",
                  "line-height": "1.6",
                  "white-space": "pre-wrap",
                  "overflow-wrap": "anywhere",
                }}
              >
                {parserOutput()}
              </pre>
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
