import { createMemo, createSignal, createEffect, For, Show, onCleanup } from "solid-js";
import type { TestCase } from "./TestModal";
import testParser from "../engine/testParser";
import type { MarkerTestResult } from "../engine/marker";
import { applyTextDiff, type CollabSession } from "../collab/collabSession";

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
  collabSession?: CollabSession | null;
}

export default function TestPanel(props: TestPanelProps) {
  const [localText, setLocalText] = createSignal(
    serializeTests(props.testCases),
  );
  const [prevParentContent, setPrevParentContent] = createSignal(
    serializeTests(props.testCases),
  );
  let suppressSync = false;

  // Sync parsed cases -> parent, preserving IDs positionally to avoid churn
  function pushParsedToParent(text: string) {
    const parsed = testParser(text);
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

  // Sync parent testCases -> local text when parent changes externally
  // With collab, external changes flow through the shared Y.Text instead
  createEffect(() => {
    const parentContent = serializeTests(props.testCases);
    if (parentContent !== prevParentContent()) {
      const session = props.collabSession;
      if (session && !suppressSync) {
        applyTextDiff(session.ytestText, parentContent);
        setLocalText(parentContent);
      } else if (!suppressSync) {
        setLocalText(parentContent);
      }
      setPrevParentContent(parentContent);
      suppressSync = false;
    }
  });

  // Collab: bind the shared tests Y.Text to this panel
  createEffect(() => {
    const session = props.collabSession;
    if (!session) return;
    const ytext = session.ytestText;

    const onRemote = () => {
      const remoteText = ytext.toString();
      if (remoteText !== localText()) {
        setLocalText(remoteText);
        pushParsedToParent(remoteText);
      }
    };

    const offSynced = session.onSynced(() => {
      if (ytext.length === 0 && localText()) {
        applyTextDiff(ytext, localText());
      } else {
        onRemote();
      }
    });
    ytext.observe(onRemote);

    onCleanup(() => {
      offSynced();
      ytext.unobserve(onRemote);
    });
  });

  const parsedCases = createMemo(() => testParser(localText()));

  // Sync user text edits -> Y.Text (collab) and parent
  function handleTextChange(value: string) {
    setLocalText(value);
    const session = props.collabSession;
    if (session) {
      applyTextDiff(session.ytestText, value);
    }
    pushParsedToParent(value);
  }

  const passedCount = createMemo(() =>
    props.testResults ? props.testResults.filter((r) => r.passed).length : 0,
  );

  return (
    <div class="flex flex-col h-full" style={{ "background-color": "var(--bg)" }}>
      <style>{`
        .test-textarea::placeholder {
          color: rgba(255, 255, 255, 0.5);
        }
      `}</style>
      {/* DSL text editor */}
      <div class="flex-1 min-h-0 overflow-auto flex flex-col">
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
            "border-bottom": "2px solid var(--ink)",
            padding: "12px",
            "font-family": "JetBrains Mono, Consolas, monospace",
            "font-size": "13px",
            "line-height": "1.5",
            color: "white",
            "background-color": "var(--bg)",
            outline: "none",
            "min-height": "80px",
          }}
        />
      </div>

      {/* Toolbar */}
      <div
        class="flex items-center gap-3 px-4 py-2 shrink-0"
        style={{
          "background-color": "var(--surface)",
          "border-top": "4px solid var(--ink)",
          "border-bottom": "4px solid var(--ink)",
        }}
      >
        <button
          style={{
            "font-family": "var(--font-retro)",
            "font-size": "11px",
            color: "white",
            padding: "10px 14px",
            border: "3px solid var(--ink)",
            "box-shadow": "0 3px 0 var(--ink)",
            cursor: "pointer",
            "text-shadow": "1px 1px 0 var(--black)",
            "white-space": "nowrap",
            "background-color": "var(--accent-yellow)",
          }}
          onClick={props.onRunTests}
          disabled={parsedCases().length === 0}
        >
          RUN TESTS ({parsedCases().length})
        </button>

        <Show when={props.testResults && props.testResults.length > 0}>
          <span
            style={{
              "font-family": "var(--font-retro)",
              "font-size": "9px",
              color:
                passedCount() === props.testResults!.length ? "var(--text-green)" : "var(--text-red)",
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
                      border: "3px solid var(--ink)",
                      "background-color": result.passed
                        ? "var(--primary-green)"
                        : "var(--primary-red)",
                      "font-family": "var(--font-retro)",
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
