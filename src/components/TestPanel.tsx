import { createMemo, createSignal, createEffect, For, Show } from "solid-js";
import type { TestCase } from "./TestModal";
import testParser from "../engine/testParser";
import type { MarkerTestResult } from "../engine/marker";

const retroFont = "'Press Start 2P', monospace";
const darkBorder = "var(--dark-border, #4a3018)";
const frameBg = "var(--frame-bg, #e3d3b5)";
const btnGreen = "var(--btn-green, #4d9a38)";
const btnRed = "var(--btn-red, #d23c2a)";
const btnYellow = "var(--btn-yellow, #df9b22)";
const editorBg = "#9e7969";

export function serializeTests(cases: TestCase[]): string {
  return cases
    .map(
      (c) =>
        `makeiotest(${c.name}, ${c.cutoff}, ${c.input}, ${c.expectedOutput || "*"}, ${c.expected});`,
    )
    .join("\n");
}

export interface TestPanelProps {
  testCases: TestCase[];
  onTestCasesChange: (cases: TestCase[]) => void;
  onRunTests: () => void;
  testResults?: MarkerTestResult[];
  hasResults: boolean;
  active?: boolean;
}

export default function TestPanel(props: TestPanelProps) {
  const [localText, setLocalText] = createSignal(
    serializeTests(props.testCases),
  );
  const [prevParentContent, setPrevParentContent] = createSignal(
    serializeTests(props.testCases),
  );
  let suppressSync = false;

  // Sync parent testCases -> local text when parent changes externally
  // Skip if the change was caused by the user editing the textarea
  createEffect(() => {
    const parentContent = serializeTests(props.testCases);
    if (parentContent !== prevParentContent()) {
      if (!suppressSync) {
        setLocalText(parentContent);
      }
      setPrevParentContent(parentContent);
      suppressSync = false;
    }
  });

  const parsedCases = createMemo(() => testParser(localText()));

  // Sync parsed cases -> parent when user edits text
  // Preserve existing IDs by matching positionally to avoid ID churn
  function handleTextChange(value: string) {
    setLocalText(value);
    const parsed = testParser(value);
    const existing = props.testCases;
    const reconciled = parsed.map((tc, i) => {
      const match = existing[i];
      if (
        match &&
        match.name === tc.name &&
        match.input === tc.input &&
        match.expectedOutput === tc.expectedOutput &&
        match.expected === tc.expected &&
        match.cutoff === tc.cutoff
      ) {
        return { ...tc, id: match.id };
      }
      return tc;
    });
    suppressSync = true;
    props.onTestCasesChange(reconciled);
  }

  const passedCount = createMemo(() =>
    props.testResults ? props.testResults.filter((r) => r.passed).length : 0,
  );

  const btnBase: Record<string, string> = {
    "font-family": retroFont,
    "font-size": "11px",
    color: "white",
    padding: "10px 14px",
    border: `3px solid ${darkBorder}`,
    "box-shadow": `0 3px 0 ${darkBorder}`,
    cursor: "pointer",
    "text-shadow": "1px 1px 0 #000",
    "white-space": "nowrap",
  };

  return (
    <div class="flex flex-col h-full" style={{ "background-color": editorBg }}>
      <style>{`
        .test-textarea::placeholder {
          color: rgba(255, 255, 255, 0.5);
        }
      `}</style>
      {/* Title bar */}
      <div
        style={{
          "background-color": darkBorder,
          color: "#f5e8c9",
          padding: "8px 12px",
          "font-family": retroFont,
          "font-size": "12px",
          "letter-spacing": "1px",
          display: "flex",
          "justify-content": "space-between",
          "align-items": "center",
          "flex-shrink": 0,
          "text-shadow": "1px 1px 0 #000",
        }}
      >
        <span>TESTS</span>
        <span style={{ "font-size": "9px", opacity: 0.7 }}>I/O testing</span>
      </div>
      {/* DSL text editor */}
      <div class="flex-1 min-h-0 overflow-hidden flex flex-col">
        <textarea
          class="test-textarea"
          value={localText()}
          onInput={(e) => handleTextChange(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (props.active && e.shiftKey && e.key === "Enter") {
              e.preventDefault();
              props.onRunTests();
            }
          }}
          spellcheck={false}
          placeholder={"makeiotest(test_name, 0, 1011, 1011, acc);"}
          style={{
            flex: 1,
            resize: "none",
            border: "none",
            "border-bottom": `2px solid ${darkBorder}`,
            padding: "12px",
            "font-family": "JetBrains Mono, Consolas, monospace",
            "font-size": "13px",
            "line-height": "1.5",
            color: "white",
            "background-color": editorBg,
            outline: "none",
            "min-height": "80px",
          }}
        />
      </div>

      {/* Toolbar */}
      <div
        class="flex items-center gap-3 px-4 py-2 shrink-0"
        style={{
          "background-color": frameBg,
          "border-top": `4px solid ${darkBorder}`,
          "border-bottom": `4px solid ${darkBorder}`,
        }}
      >
        <button
          style={{ ...btnBase, "background-color": btnYellow }}
          onClick={props.onRunTests}
          disabled={parsedCases().length === 0}
        >
          RUN TESTS
        </button>

        <span
          style={{
            "font-family": retroFont,
            "font-size": "9px",
            color: darkBorder,
          }}
        >
          {parsedCases().length} test{parsedCases().length !== 1 ? "s" : ""}
        </span>

        <Show when={props.testResults && props.testResults.length > 0}>
          <span
            style={{
              "font-family": retroFont,
              "font-size": "9px",
              color:
                passedCount() === props.testResults!.length ? btnGreen : btnRed,
            }}
          >
            {passedCount()}/{props.testResults!.length} passed
          </span>
        </Show>
      </div>

      {/* Inline results */}
      <div class="flex-1 min-h-0 overflow-y-auto p-2">
        <Show
          when={props.testResults && props.testResults.length > 0}
          fallback={
            <div
              style={{
                padding: "16px",
                "text-align": "center",
                color: "white",
                opacity: 0.5,
                "font-family": retroFont,
                "font-size": "10px",
              }}
            >
              No results yet. Define tests above and click RUN TESTS.
            </div>
          }
        >
          <div class="flex flex-col gap-2">
            <For each={props.testResults}>
              {(result) => {
                const tc = () =>
                  props.testCases.find((c) => c.id === result.testId);
                const formatTapes = (tapes: string[][]) =>
                  tapes.length === 0
                    ? "(empty)"
                    : tapes
                        .map((t, i) =>
                          tapes.length > 1
                            ? `T${i}:${t.join("") || "_"}`
                            : t.join("") || "_",
                        )
                        .join(" ");
                return (
                  <div
                    style={{
                      display: "flex",
                      "flex-direction": "column",
                      gap: "4px",
                      padding: "8px 10px",
                      border: `3px solid ${darkBorder}`,
                      "background-color": result.passed
                        ? "#4d9a38"
                        : "#d23c2a",
                      "font-family": retroFont,
                      "font-size": "10px",
                      color: "white",
                      "text-shadow": "1px 1px 0 rgba(0,0,0,0.3)",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        "align-items": "center",
                        gap: "8px",
                      }}
                    >
                      <span
                        style={{
                          color: "white",
                          "font-weight": "bold",
                          "font-size": "11px",
                          "min-width": "36px",
                        }}
                      >
                        {result.passed ? "PASS" : "FAIL"}
                      </span>
                      <span style={{ flex: 1, "font-weight": "bold" }}>
                        {result.title}
                      </span>
                      <span style={{ opacity: 0.7 }}>
                        exp:{result.expectedResult}
                      </span>
                      <span style={{ opacity: 0.7 }}>
                        got:{result.actualResult}
                      </span>
                      <span style={{ opacity: 0.6 }}>
                        {result.steps} steps
                      </span>
                    </div>
                    <div
                      style={{
                        display: "flex",
                        gap: "10px",
                        "font-size": "9px",
                        opacity: 0.8,
                        "padding-left": "44px",
                      }}
                    >
                      <span>in:{tc()?.input ?? "?"}</span>
                      <span>exp:{formatTapes(result.expectedTapes)}</span>
                      <span>got:{formatTapes(result.actualTapes)}</span>
                    </div>
                  </div>
                );
              }}
            </For>
          </div>
        </Show>
      </div>
    </div>
  );
}
