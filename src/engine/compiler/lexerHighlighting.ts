import type { Extension } from "@codemirror/state";
import {
  Decoration,
  EditorView,
  ViewPlugin,
  type DecorationSet,
  type ViewUpdate,
} from "@codemirror/view";
import { lex } from "./lexer";
import type { TokenKind } from "./lexertokens";

const punctuation = Decoration.mark({ class: "cm-lexer-punctuation" });
const bracket = Decoration.mark({ class: "cm-lexer-bracket" });
const whitePunctuation = Decoration.mark({ class: "cm-lexer-white-punctuation" });

const tokenMarks: Record<Exclude<TokenKind, "EOF">, Decoration> = {
  Word: Decoration.mark({ class: "cm-lexer-word" }),
  FunctionName: Decoration.mark({ class: "cm-lexer-function" }),
  Comment: Decoration.mark({ class: "cm-lexer-comment" }),
  BlockComment: Decoration.mark({ class: "cm-lexer-block-comment" }),
  CommentDelimiter: Decoration.mark({ class: "cm-lexer-comment-delimiter" }),
  Arrow: Decoration.mark({ class: "cm-lexer-arrow" }),
  LeftParen: bracket,
  RightParen: bracket,
  LeftBrace: bracket,
  RightBrace: bracket,
  Comma: whitePunctuation,
  Slash: whitePunctuation,
  Semicolon: whitePunctuation,
};

function highlightTokens(view: EditorView): DecorationSet {
  const { tokens } = lex(view.state.doc.toString());
  const ranges = tokens.flatMap((token) =>
    token.kind === "EOF"
      ? []
      : [tokenMarks[token.kind].range(token.from, token.to)],
  );

  return Decoration.set(ranges);
}

const lexerPlugin = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;

    constructor(view: EditorView) {
      this.decorations = highlightTokens(view);
    }

    update(update: ViewUpdate) {
      if (update.docChanged) {
        this.decorations = highlightTokens(update.view);
      }
    }
  },
  { decorations: (plugin) => plugin.decorations },
);

const lexerTheme = EditorView.baseTheme({
  ".cm-lexer-word": {
    color: "var(--code-word)",
  },
  ".cm-lexer-function": {
    color: "var(--code-function)",
  },
  ".cm-lexer-comment": {
    color: "var(--code-comment)",
    fontStyle: "italic",
  },
  ".cm-lexer-block-comment": {
    color: "var(--code-block-comment)",
    fontStyle: "italic",
  },
  ".cm-lexer-comment-delimiter": {
    color: "var(--code-punctuation)",
  },
  ".cm-lexer-arrow": {
    color: "var(--code-arrow)",
    fontWeight: "bold",
  },
  ".cm-lexer-punctuation": {
    color: "var(--code-punctuation)",
  },
  ".cm-lexer-white-punctuation": {
    color: "var(--white)",
  },
  ".cm-lexer-bracket": {
    color: "var(--code-bracket)",
  },
});

export const lexerHighlighting: Extension = [lexerPlugin, lexerTheme];
