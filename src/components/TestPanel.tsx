import { createMemo, createSignal, createEffect, onMount, onCleanup, For, Show } from "solid-js";
import type { TestCase } from "./TestModal";
import testParser from "../engine/testParser";
import type { MarkerTestResult } from "../engine/marker";
import { applyTextDiff, type CollabSession } from "../collab/collabSession";
import { lexerHighlighting } from "../engine/compiler/lexerHighlighting";
import { EditorState } from "@codemirror/state";
import {
  EditorView,
  keymap,
  highlightSpecialChars,
  drawSelection,
  highlightActiveLine,
  dropCursor,
  lineNumbers,
  highlightActiveLineGutter,
  placeholder,
} from "@codemirror/view";
import {
  defaultHighlightStyle,
  syntaxHighlighting,
  indentOnInput,
  bracketMatching,
  foldGutter,
  foldKeymap,
} from "@codemirror/language";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { searchKeymap, highlightSelectionMatches } from "@codemirror/search";
import {
  autocompletion,
  completionKeymap,
  closeBrackets,
  closeBracketsKeymap,
} from "@codemirror/autocomplete";
import { lintKeymap } from "@codemirror/lint";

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
  let editorElement!: HTMLElement;
  let editorView: EditorView;

  // Sync parent testCases -> local text when parent changes externally
  // Skip if the change was caused by the user editing the textarea
  createEffect(() => {
    const parentContent = serializeTests(props.testCases);
    const wasSuppressed = suppressSync;
    suppressSync = false;

    if (parentContent !== prevParentContent()) {
      if (!wasSuppressed) {
        const session = props.collabSession;
        if (session) applyTextDiff(session.ytestText, parentContent);
        setLocalText(parentContent);
        if (editorView) {
          const currentValue = editorView.state.doc.toString();
          if (currentValue !== parentContent) {
            editorView.dispatch({
              changes: { from: 0, to: currentValue.length, insert: parentContent },
            });
          }
        }
      }
      setPrevParentContent(parentContent);
    }
  });

  onMount(() => {
    try {
      const editorTheme = EditorView.theme({
      "&": {
        height: "100%",
        width: "100%",
        border: "none",
        overflow: "hidden",
        backgroundColor: "var(--bg)",
        color: "var(--code-word)",
      },

      ".cm-scroller": {
        overflow: "auto",
        fontFamily: '"Lucida Console", Monaco, monospace',
      },

      ".cm-content": {
        padding: "8px",
        caretColor: "var(--code-caret)",
      },

      ".cm-gutters": {
        backgroundColor: "var(--code-gutter-bg)",
        color: "var(--code-gutter-text)",
        border: "none",
        paddingRight: "8px",
      },

      ".cm-activeLineGutter": {
        backgroundColor: "var(--code-active-gutter-bg)",
        color: "var(--code-active-gutter-text)",
      },

      ".cm-activeLine": {
        backgroundColor: "var(--code-active-line)",
      },

      ".cm-focused .cm-selectionBackground, .cm-selectionBackground": {
        backgroundColor: "var(--code-selection) !important",
      },

      ".cm-cursor": {
        borderLeftColor: "var(--code-caret)",
      },

      ".cm-matchingBracket": {
        backgroundColor: "var(--code-bracket-bg)",
        outline: "1px solid var(--code-bracket-border)",
      },

      ".cm-placeholder": {
        color: "var(--code-gutter-text)",
        fontFamily: '"Lucida Console", Monaco, monospace',
      },
    });

    editorView = new EditorView({
      state: EditorState.create({
        doc: localText(),
        extensions: [
          editorTheme,
          placeholder(
            "makeiotest(name, cutoff, input, expectedOutput, acc);\nmakeiotest(name, cutoff, input, expectedOutput, rej);",
          ),
          lexerHighlighting,

          lineNumbers(),
          foldGutter(),
          highlightSpecialChars(),
          history(),
          drawSelection(),
          dropCursor(),
          EditorState.allowMultipleSelections.of(true),
          indentOnInput(),
          syntaxHighlighting(defaultHighlightStyle),
          bracketMatching(),
          closeBrackets(),
          autocompletion(),
          highlightActiveLine(),
          highlightActiveLineGutter(),
          highlightSelectionMatches(),

          keymap.of([
            {
              key: "Shift-Enter",
              run: () => {
                if (props.active) {
                  props.onRunTests();
                  return true;
                }
                return false;
              },
            },
            ...closeBracketsKeymap,
            ...defaultKeymap,
            ...searchKeymap,
            ...historyKeymap,
            ...foldKeymap,
            ...completionKeymap,
            ...lintKeymap,
          ]),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) {
              handleTextChange(update.state.doc.toString());
            }
          }),
        ],
      }),
      parent: editorElement,
    });
    } catch (error) {
      console.error("[TestPanel] error in onMount:", error);
    }
  });

  onCleanup(() => {
    if (editorView) {
      editorView.destroy();
    }
  });

  const parsedCases = createMemo(() => testParser(localText()));

  // Sync parsed cases -> parent when user edits text
  // Preserve existing IDs by matching positionally to avoid ID churn
  function pushParsedToParent(value: string) {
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

  function handleTextChange(value: string) {
    setLocalText(value);
    const session = props.collabSession;
    if (session) applyTextDiff(session.ytestText, value);
    pushParsedToParent(value);
  }

  // Collab: bind the shared tests Y.Text to this panel
  createEffect(() => {
    const session = props.collabSession;
    if (!session) return;
    const ytext = session.ytestText;

    const onRemote = () => {
      const remoteText = ytext.toString();
      if (remoteText !== localText()) {
        setLocalText(remoteText);
        if (editorView) {
          const currentValue = editorView.state.doc.toString();
          if (currentValue !== remoteText) {
            editorView.dispatch({
              changes: { from: 0, to: currentValue.length, insert: remoteText },
            });
          }
        }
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
        <div
          ref={editorElement!}
          style={{
            flex: 1,
            "min-height": "80px",
            "border-bottom": "2px solid var(--ink)",
          }}
        />
      </div>

      {/* Toolbar */}
      <div
        class="flex items-center gap-3 px-4 py-2 shrink-0"
        style={{
          "background-color": "var(--surface-light)",
          "border-top": "4px solid var(--ink)",
          "border-bottom": "4px solid var(--ink)",
          "box-shadow": "4px 4px 10px rgba(0,0,0,0.3)",
          position: "relative",
          "z-index": 10,
        }}
      >
        <button
          style={{
            "font-family": "var(--font-retro)",
            "font-size": "11px",
            color: "white",
            padding: "10px 14px",
            border: "3px solid var(--ink)",
            "box-shadow": "0 4px 10px rgba(0,0,0,0.3)",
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
          <div
            style={{
              border: "3px solid var(--ink)",
              "background-color": "var(--frame-bg)",
              overflow: "hidden",
            }}
          >
            <table
              style={{
                width: "100%",
                "border-collapse": "collapse",
                "font-family": "var(--font-retro)",
                "font-size": "9px",
                color: "var(--text)",
              }}
            >
              <thead>
                <tr
                  style={{
                    "background-color": "var(--surface)",
                    "border-bottom": "2px solid var(--ink)",
                    color: "var(--ink)",
                  }}
                >
                  <th style={{ padding: "6px 8px", "text-align": "center", width: "40px" }}>
                    STATUS
                  </th>
                  <th style={{ padding: "6px 8px", "text-align": "left", "border-left": "2px solid var(--ink)" }}>
                    TEST
                  </th>
                  <th style={{ padding: "6px 8px", "text-align": "left", "border-left": "2px solid var(--ink)" }}>
                    INPUT
                  </th>
                  <th style={{ padding: "6px 8px", "text-align": "center", "border-left": "2px solid var(--ink)" }}>
                    EXP
                  </th>
                  <th style={{ padding: "6px 8px", "text-align": "center", "border-left": "2px solid var(--ink)" }}>
                    GOT
                  </th>
                  <th style={{ padding: "6px 8px", "text-align": "center", "border-left": "2px solid var(--ink)" }}>
                    STEPS
                  </th>
                  <th style={{ padding: "6px 8px", "text-align": "left", "border-left": "2px solid var(--ink)" }}>
                    EXP TAPE
                  </th>
                  <th style={{ padding: "6px 8px", "text-align": "left", "border-left": "2px solid var(--ink)" }}>
                    GOT TAPE
                  </th>
                </tr>
              </thead>
              <tbody>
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
                      <tr
                        style={{
                          "border-bottom": "2px solid var(--ink)",
                          "background-color": result.passed
                            ? "var(--primary-green)"
                            : "var(--primary-red)",
                          "font-family": '"Lucida Console", Monaco, monospace',
                          "font-size": "12px",
                          color: "white",
                          "font-weight": "bold",
                          "text-shadow": "1px 1px 0 rgba(0,0,0,0.3)",
                        }}
                      >
                        <td
                          style={{
                            padding: "6px 8px",
                            "text-align": "center",
                            "font-weight": "bold",
                          }}
                        >
                          {result.passed ? "PASS" : "FAIL"}
                        </td>
                        <td
                          style={{
                            padding: "6px 8px",
                            "border-left": "2px solid var(--ink)",
                            "font-weight": "bold",
                            "white-space": "nowrap",
                            overflow: "hidden",
                            "text-overflow": "ellipsis",
                          }}
                        >
                          {result.title}
                        </td>
                        <td
                          style={{
                            padding: "6px 8px",
                            "border-left": "2px solid var(--ink)",
                            "white-space": "nowrap",
                            overflow: "hidden",
                            "text-overflow": "ellipsis",
                          }}
                        >
                          {tc()?.input ?? "?"}
                        </td>
                        <td
                          style={{
                            padding: "6px 8px",
                            "border-left": "2px solid var(--ink)",
                            "text-align": "center",
                          }}
                        >
                          {result.expectedResult}
                        </td>
                        <td
                          style={{
                            padding: "6px 8px",
                            "border-left": "2px solid var(--ink)",
                            "text-align": "center",
                          }}
                        >
                          {result.actualResult}
                        </td>
                        <td
                          style={{
                            padding: "6px 8px",
                            "border-left": "2px solid var(--ink)",
                            "text-align": "center",
                            opacity: 0.7,
                          }}
                        >
                          {result.steps}
                        </td>
                        <td
                          style={{
                            padding: "6px 8px",
                            "border-left": "2px solid var(--ink)",
                            "white-space": "nowrap",
                            overflow: "hidden",
                            "text-overflow": "ellipsis",
                          }}
                        >
                          {formatTapes(result.expectedTapes)}
                        </td>
                        <td
                          style={{
                            padding: "6px 8px",
                            "border-left": "2px solid var(--ink)",
                            "white-space": "nowrap",
                            overflow: "hidden",
                            "text-overflow": "ellipsis",
                          }}
                        >
                          {formatTapes(result.actualTapes)}
                        </td>
                      </tr>
                    );
                  }}
                </For>
              </tbody>
            </table>
          </div>
        </Show>
      </div>
    </div>
  );
}
