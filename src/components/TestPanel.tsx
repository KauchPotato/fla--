import { createMemo, createSignal, createEffect, For, Show } from "solid-js";
import type { TestCase } from "./TestModal";
import testParser from "../engine/testParser";
import type { MarkerTestResult } from "../engine/marker";

const retroFont = "'Press Start 2P', monospace";
const darkBorder = "var(--dark-border, #4a3018)";
const panelBg = "var(--panel-bg, #f5e8c9)";
const frameBg = "var(--frame-bg, #e3d3b5)";
const btnGreen = "var(--btn-green, #4d9a38)";
const btnRed = "var(--btn-red, #d23c2a)";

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
}

export default function TestPanel(props: TestPanelProps) {
  const [localText, setLocalText] = createSignal(
    serializeTests(props.testCases),
  );
  const [prevParentContent, setPrevParentContent] = createSignal(
    serializeTests(props.testCases),
  );

  // Sync parent testCases -> local text when parent changes externally
  // We compare serialized content (not just length) to detect edits to existing cases
  createEffect(() => {
    const parentContent = serializeTests(props.testCases);
    if (parentContent !== prevParentContent()) {
      setLocalText(parentContent);
      setPrevParentContent(parentContent);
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
    props.onTestCasesChange(reconciled);
  }

  const passedCount = createMemo(() =>
    props.testResults ? props.testResults.filter((r) => r.passed).length : 0,
  );

  return (
    <div class="flex flex-col h-full" style={{ "background-color": panelBg }}>
      {/* DSL text editor */}
      <div class="flex-1 min-h-0 overflow-hidden flex flex-col">
        <textarea
          value={localText()}
          onInput={(e) => handleTextChange(e.currentTarget.value)}
          spellcheck={false}
          placeholder={"makeiotest(test_name, 0, 1011, 1011, acc);"}
          style={{
            flex: 1,
            resize: "none",
            border: "none",
            "border-bottom": `2px solid ${darkBorder}`,
            padding: "8px",
            "font-family": "monospace",
            "font-size": "13px",
            "line-height": "1.5",
            color: darkBorder,
            "background-color": "white",
            outline: "none",
            "min-height": "80px",
          }}
        />
      </div>

      {/* Toolbar */}
      <div
        class="flex items-center gap-2 px-3 py-2 shrink-0"
        style={{
          "background-color": frameBg,
          "border-bottom": `2px solid ${darkBorder}`,
        }}
      >
        <button
          style={{
            "font-family": retroFont,
            "font-size": "10px",
            color: "white",
            padding: "6px 10px",
            border: `2px solid ${darkBorder}`,
            "box-shadow": `0 2px 0 ${darkBorder}`,
            cursor: "pointer",
            "text-shadow": "1px 1px 0 #000",
            "background-color": btnGreen,
          }}
          onClick={props.onRunTests}
          disabled={parsedCases().length === 0}
        >
          RUN TESTS
        </button>

        <span
          style={{
            "font-family": retroFont,
            "font-size": "10px",
            color: darkBorder,
            opacity: 0.7,
          }}
        >
          {parsedCases().length} test{parsedCases().length !== 1 ? "s" : ""}
        </span>

        <Show when={props.testResults && props.testResults.length > 0}>
          <span
            style={{
              "font-family": retroFont,
              "font-size": "10px",
              color:
                passedCount() === props.testResults!.length ? btnGreen : btnRed,
            }}
          >
            {passedCount()}/{props.testResults!.length} passed
          </span>
        </Show>
      </div>

      {/* Inline results */}
      <div
        class="flex-1 min-h-0 overflow-y-auto p-2"
        style={{ "background-color": "white" }}
      >
        <Show
          when={props.testResults && props.testResults.length > 0}
          fallback={
            <div
              style={{
                padding: "16px",
                "text-align": "center",
                color: darkBorder,
                opacity: 0.5,
                "font-family": retroFont,
                "font-size": "10px",
              }}
            >
              No results yet. Define tests above and click RUN TESTS.
            </div>
          }
        >
          <div class="flex flex-col gap-1">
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
                      gap: "2px",
                      padding: "6px 8px",
                      "border-bottom": `1px solid rgba(74,48,24,0.15)`,
                      "background-color": result.passed
                        ? "rgba(77,154,56,0.08)"
                        : "rgba(210,60,42,0.08)",
                      "font-family": retroFont,
                      "font-size": "11px",
                      color: darkBorder,
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        "align-items": "center",
                        gap: "6px",
                      }}
                    >
                      <span
                        style={{
                          color: result.passed ? btnGreen : btnRed,
                          "font-weight": "bold",
                          "min-width": "30px",
                        }}
                      >
                        {result.passed ? "PASS" : "FAIL"}
                      </span>
                      <span style={{ flex: 1, "font-weight": "bold" }}>
                        {result.title}
                      </span>
                      <span style={{ opacity: 0.6 }}>
                        exp:{result.expectedResult}
                      </span>
                      <span style={{ opacity: 0.6 }}>
                        got:{result.actualResult}
                      </span>
                      <span style={{ opacity: 0.5 }}>{result.steps} steps</span>
                    </div>
                    <div
                      style={{
                        display: "flex",
                        gap: "8px",
                        "font-size": "10px",
                        opacity: 0.7,
                        "padding-left": "36px",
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
