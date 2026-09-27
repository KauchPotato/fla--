import "./tmParser.css";
import turingParser from "../engine/parser";

import { createEffect, createSignal, onMount, onCleanup } from "solid-js";
import { indentWithTab } from "@codemirror/commands";
import { EditorState } from "@codemirror/state";
import {
  EditorView,
  keymap,
  highlightSpecialChars,
  drawSelection,
  highlightActiveLine,
  dropCursor,
  rectangularSelection,
  crosshairCursor,
  lineNumbers,
  highlightActiveLineGutter,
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
import type { CollabSession } from "../collab/collabSession";

type ParserProps = {
  value: string;
  onChange: (value: string) => void;
  collabSession?: CollabSession | null;
};

export const Parser = (props: ParserProps) => {
  let editorElement!: HTMLElement;
  let editorView: EditorView;

  const [error, setError] = createSignal("");

  onMount(() => {
    const editorTheme = EditorView.theme({
      "&": {
        height: "100%",
        width: "100%",
        border: "none",
        overflow: "hidden",
        backgroundColor: "var(--bg)",
        color: "white",
      },

      ".cm-scroller": {
        overflow: "auto",
        fontFamily: "JetBrains Mono, Consolas, monospace",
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
    });

    const hasCollab = !!props.collabSession;

    const baseExtensions = [
      editorTheme,
      lineNumbers(),
      foldGutter(),
      highlightSpecialChars(),
      drawSelection(),
      dropCursor(),
      EditorState.allowMultipleSelections.of(true),
      indentOnInput(),
      syntaxHighlighting(defaultHighlightStyle),
      bracketMatching(),
      closeBrackets(),
      autocompletion(),
      rectangularSelection(),
      crosshairCursor(),
      highlightActiveLine(),
      highlightActiveLineGutter(),
      highlightSelectionMatches(),
      EditorView.updateListener.of((update) => {
        if (update.docChanged) {
          const value = update.state.doc.toString();
          props.onChange(value);
        }
      }),
    ];

    const historyExtension = hasCollab
      ? props.collabSession!.collabExtension
      : [history(), keymap.of(historyKeymap)];

    const baseKeymap = hasCollab
      ? [
          indentWithTab,
          ...closeBracketsKeymap,
          ...defaultKeymap,
          ...searchKeymap,
          ...foldKeymap,
          ...completionKeymap,
          ...lintKeymap,
        ]
      : [
          indentWithTab,
          ...closeBracketsKeymap,
          ...defaultKeymap,
          ...searchKeymap,
          ...historyKeymap,
          ...foldKeymap,
          ...completionKeymap,
          ...lintKeymap,
        ];

    editorView = new EditorView({
      state: EditorState.create({
        // With collab, ytext is the source of truth: CM starts empty and is
        // populated from ytext after sync (seeding a non-empty CM duplicates lines)
        doc: hasCollab ? "" : props.value,
        extensions: [
          ...baseExtensions,
          historyExtension,
          keymap.of(baseKeymap),
        ],
      }),

      parent: editorElement,
    });
  });

  /*
   * Update CodeMirror if the source changes externally.
   *
   * For example, if the diagram changes the source in the store,
   * the editor should reflect that change.
   *
   * When collab is active, push changes through Yjs so peers receive them.
   */
  createEffect(() => {
    const value = props.value;

    if (!editorView) return;

    if (props.collabSession) {
      // Don't apply external changes until sync completes
      if (!props.collabSession.isSynced()) return;
      
      const ytextContent = props.collabSession.ytext.toString();
      if (value !== ytextContent) {
        props.collabSession.applyExternalChange(value);
      }
    } else {
      const currentValue = editorView.state.doc.toString();
      if (value !== currentValue) {
        editorView.dispatch({
          changes: {
            from: 0,
            to: currentValue.length,
            insert: value,
          },
        });
      }
    }
  });

  onCleanup(() => {
    editorView?.destroy();
  });

  const parse = () => {
    setError("");

    const source = editorView.state.doc.toString();
    const result = turingParser(source);

    console.log(result);
  };

  return (
    <main
      class="parser h-full flex flex-col"
      style={{ "background-color": "var(--bg)" }}
    >
      <section ref={editorElement} class="codeEditor flex-1 min-h-0" />

      <button style={{ "font-family": "var(--font-retro)" }} onClick={parse}>Parse</button>

      {error() && <p>{error()}</p>}
    </main>
  );
};
