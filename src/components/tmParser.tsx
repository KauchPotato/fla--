import "./tmParser.css";
import { lexerHighlighting } from "../engine/compiler/lexerHighlighting";

import { createEffect, onMount, onCleanup } from "solid-js";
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

type ParserProps = {
  value: string;
  onChange: (value: string) => void;
};

export const Parser = (props: ParserProps) => {
  let editorElement!: HTMLElement;
  let editorView: EditorView;
  let syncingFromProps = false;

  onMount(() => {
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

    editorView = new EditorView({
      state: EditorState.create({
        doc: props.value,
        extensions: [
          editorTheme,
          lexerHighlighting,
          placeholder(
            "setAlpha(0,1);\nmakeStates(q0,q1); makeInit(q0); makeAccept(q1);\nmakeTransitions(q0/1->q1/1/R);",
          ),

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
          rectangularSelection(),
          crosshairCursor(),
          highlightActiveLine(),
          highlightActiveLineGutter(),
          highlightSelectionMatches(),

          keymap.of([
            indentWithTab,
            ...closeBracketsKeymap,
            ...defaultKeymap,
            ...searchKeymap,
            ...historyKeymap,
            ...foldKeymap,
            ...completionKeymap,
            ...lintKeymap,
          ]),

          EditorView.updateListener.of((update) => {
            if (update.docChanged && !syncingFromProps) {
              const value = update.state.doc.toString();
              props.onChange(value);
            }
          }),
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
   */
  createEffect(() => {
    const value = props.value;

    if (!editorView) return;

    const currentValue = editorView.state.doc.toString();

    if (value !== currentValue) {
      syncingFromProps = true;
      try {
        editorView.dispatch({
          changes: {
            from: 0,
            to: currentValue.length,
            insert: value,
          },
        });
      } finally {
        syncingFromProps = false;
      }
    }
  });

  onCleanup(() => {
    editorView?.destroy();
  });

  return (
    <main
      class="parser h-full flex flex-col"
      style={{ "background-color": "var(--bg)", "min-height": "0" }}
    >
      <section ref={editorElement} class="codeEditor flex-1 min-h-0" />
    </main>
  );
};
