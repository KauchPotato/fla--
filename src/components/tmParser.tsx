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

type ParserProps = {
  value: string;
  onChange: (value: string) => void;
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
        backgroundColor: "#9e7969",
        color: "white",
      },

      ".cm-scroller": {
        overflow: "auto",
        fontFamily: "JetBrains Mono, Consolas, monospace",
      },

      ".cm-content": {
        padding: "8px",
        caretColor: "#f4a261",
      },

      ".cm-gutters": {
        backgroundColor: "#836150",
        color: "#d9c8b8",
        border: "none",
        paddingRight: "8px",
      },

      ".cm-activeLineGutter": {
        backgroundColor: "#2a211d",
        color: "#d9b8a5",
      },

      ".cm-activeLine": {
        backgroundColor: "rgba(38, 32, 29, 0.4)",
      },

      ".cm-focused .cm-selectionBackground, .cm-selectionBackground": {
        backgroundColor: "#7a5540 !important",
      },

      ".cm-cursor": {
        borderLeftColor: "#f4a261",
      },

      ".cm-matchingBracket": {
        backgroundColor: "#4a3429",
        outline: "1px solid #a66a4c",
      },
    });

    editorView = new EditorView({
      state: EditorState.create({
        doc: props.value,
        extensions: [
          editorTheme,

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
            if (update.docChanged) {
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
      editorView.dispatch({
        changes: {
          from: 0,
          to: currentValue.length,
          insert: value,
        },
      });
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
      style={{ "background-color": "#9e7969" }}
    >
      {/* Title bar */}
      <div
        style={{
          "background-color": "#4a3018",
          color: "#f5e8c9",
          padding: "8px 12px",
          "font-family": "'Press Start 2P', monospace",
          "font-size": "12px",
          "letter-spacing": "1px",
          display: "flex",
          "justify-content": "space-between",
          "align-items": "center",
          "flex-shrink": 0,
          "text-shadow": "1px 1px 0 #000",
        }}
      >
        <span>CODE</span>
        <span style={{ "font-size": "9px", opacity: 0.7 }}>
          define your machine
        </span>
      </div>
      <section ref={editorElement} class="codeEditor flex-1 min-h-0" />

      <button onClick={parse}>Parse</button>

      {error() && <p>{error()}</p>}
    </main>
  );
};
