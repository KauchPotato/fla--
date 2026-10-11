import "./tmParser.css";
import { lexerHighlighting } from "../engine/compiler/lexerHighlighting";
import { createTmAutocompletion } from "../engine/compiler/tmCompletion";
import { machine, getDiagramEditEpoch } from "../store/machineStore";

import { createEffect, onMount, onCleanup } from "solid-js";
import { indentWithTab } from "@codemirror/commands";
import { EditorState, StateField, StateEffect } from "@codemirror/state";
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
  Decoration,
  tooltips,
  type DecorationSet,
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
  completionKeymap,
  closeBrackets,
  closeBracketsKeymap,
  acceptCompletion,
} from "@codemirror/autocomplete";
import { lintKeymap } from "@codemirror/lint";
import type { CollabSession } from "../collab/collabSession";

interface Diagnostic {
  phase: string;
  line: number;
  message: string;
  from: number;
  to: number;
}

type ParserProps = {
  value: string;
  onChange: (value: string) => void;
  collabSession?: CollabSession | null;
  onReady?: (api: { goToLine: (line: number) => void }) => void;
  diagnostics?: Diagnostic[];
};

export const Parser = (props: ParserProps) => {
  let editorElement!: HTMLElement;
  let editorView: EditorView;
  let syncingFromProps = false;

  const setDiagnosticsEffect = StateEffect.define<Diagnostic[]>();

  const diagnosticsField = StateField.define<DecorationSet>({
    create() {
      return Decoration.none;
    },
    update(decorations, tr) {
      for (const effect of tr.effects) {
        if (effect.is(setDiagnosticsEffect)) {
          const diags = effect.value;
          const doc = tr.state.doc;
          const marks: Array<{ from: number; to: number }> = [];

          for (const diag of diags) {
            if (diag.from >= 0 && diag.to > diag.from && diag.to <= doc.length) {
              marks.push({ from: diag.from, to: diag.to });
            }
          }

          marks.sort((a, b) => a.from - b.from || a.to - b.to);
          const decorations = marks.map(m => errorMark.range(m.from, m.to));
          return Decoration.set(decorations);
        }
      }
      return decorations.map(tr.changes);
    },
    provide(field) {
      return EditorView.decorations.from(field);
    },
  });

  const errorMark = Decoration.mark({ class: "cm-error-squiggle" });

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

      ".cm-tooltip": {
        zIndex: "2000",
      },
    });

    const hasCollab = !!props.collabSession;

    const baseExtensions = [
      editorTheme,
      lexerHighlighting,
      placeholder(
        "setVariant(single-tape); setAlpha(0,1);\nmakeStates(q0,q1); makeInit(q0); makeAccept(q1);\nmakeTransitions(q0, 0 -> q1, 1, R);",
      ),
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
      createTmAutocompletion(() => ({
        states: machine.states.map((s) => s.label),
        alphabet: machine.inputAlphabet,
        blank: machine.blank,
        variant: machine.variant,
        tapeCount: machine.tapeCount,
      })),
      diagnosticsField,
      rectangularSelection(),
      crosshairCursor(),
      highlightActiveLine(),
      highlightActiveLineGutter(),
      highlightSelectionMatches(),
      EditorView.updateListener.of((update) => {
        if (update.docChanged && (!syncingFromProps || hasCollab)) {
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
          { key: "Tab", run: acceptCompletion },
          { key: "Ctrl-Alt-ArrowLeft", run: () => true },
          { key: "Ctrl-Alt-ArrowRight", run: () => true },
          { key: "Ctrl-Alt-1", run: () => true },
          { key: "Ctrl-Alt-2", run: () => true },
          { key: "Ctrl-Alt-3", run: () => true },
          { key: "Ctrl-Alt-4", run: () => true },
          { key: "Ctrl-Alt-5", run: () => true },
          { key: "Ctrl-Alt-6", run: () => true },
          ...completionKeymap,
          indentWithTab,
          ...closeBracketsKeymap,
          ...defaultKeymap,
          ...searchKeymap,
          ...foldKeymap,
          ...lintKeymap,
        ]
      : [
          { key: "Tab", run: acceptCompletion },
          { key: "Ctrl-Alt-ArrowLeft", run: () => true },
          { key: "Ctrl-Alt-ArrowRight", run: () => true },
          { key: "Ctrl-Alt-1", run: () => true },
          { key: "Ctrl-Alt-2", run: () => true },
          { key: "Ctrl-Alt-3", run: () => true },
          { key: "Ctrl-Alt-4", run: () => true },
          { key: "Ctrl-Alt-5", run: () => true },
          { key: "Ctrl-Alt-6", run: () => true },
          ...completionKeymap,
          indentWithTab,
          ...closeBracketsKeymap,
          ...defaultKeymap,
          ...searchKeymap,
          ...historyKeymap,
          ...foldKeymap,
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
          tooltips({
            parent: document.body,
          }),
        ],
      }),

      parent: editorElement,
    });

    props.onReady?.({
      goToLine: (line: number) => {
        const lineInfo = editorView.state.doc.line(line);
        editorView.dispatch({
          selection: { anchor: lineInfo.from, focus: true },
          effects: EditorView.scrollIntoView(lineInfo.from, { y: "center" }),
        });
        editorView.focus();
      },
    });
  });

  /*
   * Update CodeMirror if the source changes externally.
   *
   * For example, if the diagram changes the source in the store,
   * the editor should reflect that change.
   *
   * When collab is active, push changes through Yjs so peers receive them —
   * but ONLY when the divergence came from a local diagram edit. A stale or
   * empty local source() (loaded file, fresh store) must NEVER overwrite the
   * shared room; the room's content is adopted instead (yCollab drives it
   * into the editor and back into the store).
   */
  let adoptedEpoch = -1;
  let lastSeenYtext: string | null = null;

  createEffect(() => {
    const value = props.value;

    if (!editorView) return;

    if (props.collabSession) {
      // Don't apply external changes until sync completes
      if (!props.collabSession.isSynced()) return;

      const session = props.collabSession;
      const ytextContent = session.ytext.toString();

      if (ytextContent !== lastSeenYtext) {
        // The room moved (remote edit, seed, or our own push) — re-baseline
        lastSeenYtext = ytextContent;
        adoptedEpoch = getDiagramEditEpoch();
      }

      if (value === ytextContent) {
        adoptedEpoch = getDiagramEditEpoch();
        return;
      }

      if (getDiagramEditEpoch() <= adoptedEpoch) {
        // No local diagram edit since we matched the room: our source is
        // stale relative to the room — the room wins, don't push.
        console.log(`[collab] skip push (room wins, epoch=${getDiagramEditEpoch()} adopted=${adoptedEpoch})`);
        return;
      }

      console.log(`[collab] pushing ${value.length} chars (epoch=${getDiagramEditEpoch()} adopted=${adoptedEpoch})`);
      session.applyExternalChange(value);
      lastSeenYtext = value;
      adoptedEpoch = getDiagramEditEpoch();
    } else {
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
    }
  });

  createEffect(() => {
    const diags = props.diagnostics ?? [];

    if (!editorView) return;

    editorView.dispatch({
      effects: setDiagnosticsEffect.of(diags),
    });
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
