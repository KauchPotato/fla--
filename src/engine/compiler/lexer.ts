import type { Token, TokenKind } from "./lexertokens";

// Source spans preserve the exact error location for later line and excerpt formatting.
export interface LexerDiagnostic {
  phase: "lexer";
  message: string;
  span: {
    from: number;
    to: number;
  };
}

// Return diagnostics alongside tokens so lexical errors do not prevent further parsing.
export interface LexerResult {
  tokens: Token[];
  diagnostics: LexerDiagnostic[];
  lineStarts: number[];
}

// Only single-character delimiters belong here; arrows require lookahead.
const punctuation: Partial<Record<string, TokenKind>> = {
  "(": "LeftParen",
  ")": "RightParen",
  "{": "LeftBrace",
  "}": "RightBrace",
  ",": "Comma",
  "/": "Slash",
  ";": "Semicolon",
};

// Exclude ASCII control codes except whitespace handled separately by the scanner.
function isUnsupportedControlCharacter(character: string): boolean {
  const code = character.charCodeAt(0);
  return code <= 8 || (code >= 14 && code <= 31) || code === 127;
}

export function lex(source: string): LexerResult {
  const tokens: Token[] = [];
  const diagnostics: LexerDiagnostic[] = [];
  // Keep original UTF-16 offsets; the first line starts at offset zero.
  const lineStarts = [0];
  let offset = 0;

  // Slicing unchanged source keeps token text aligned with its exclusive-end range.
  function emit(kind: TokenKind, from: number): void {
    tokens.push({ kind, text: source.slice(from, offset), from, to: offset });
  }

  // Every branch must advance the cursor to avoid looping on malformed input.
  while (offset < source.length) {
    const from = offset;
    const character = source[offset];

    // Consume CRLF together so Windows line endings count as one newline.
    if (character === "\r" || character === "\n") {
      offset += character === "\r" && source[offset + 1] === "\n" ? 2 : 1;
      lineStarts.push(offset);
      continue;
    }

    // Skip whitespace without trimming the source or shifting token positions.
    if (/\s/u.test(character)) {
      offset++;
      continue;
    }

    // Multiline comments use """ delimiters and can span multiple lines.
    if (source.startsWith('"""', offset)) {
      offset += 3;
      emit("CommentDelimiter", from);
      const textStart = offset;
      while (offset < source.length && !source.startsWith('"""', offset)) {
        if (source[offset] === "\r" || source[offset] === "\n") {
          offset += source[offset] === "\r" && source[offset + 1] === "\n" ? 2 : 1;
          lineStarts.push(offset);
        } else {
          offset++;
        }
      }
      if (offset > textStart) {
        emit("BlockComment", textStart);
      }
      if (offset < source.length) {
        const delimiterStart = offset;
        offset += 3;
        emit("CommentDelimiter", delimiterStart);
      }
      continue;
    }

    // Leave the newline for line tracking; punctuation inside a comment is ordinary text.
    if (source.startsWith("###", offset)) {
      offset += 3;
      emit("CommentDelimiter", from);
      const textStart = offset;
      while (
        offset < source.length &&
        source[offset] !== "\r" &&
        source[offset] !== "\n"
      ) {
        offset++;
      }
      if (offset > textStart) {
        emit("Comment", textStart);
      }
      continue;
    }

    // Recognize arrows before words without reserving ordinary hyphens in variant names.
    if (source.startsWith("->", offset)) {
      offset += 2;
      emit("Arrow", from);
      continue;
    }

    // Consume delimiters independently even when no whitespace surrounds them.
    const kind = punctuation[character];
    if (kind !== undefined) {
      offset++;
      emit(kind, from);
      continue;
    }

    // Report and skip bad control characters rather than aborting the remaining scan.
    if (isUnsupportedControlCharacter(character)) {
      offset++;
      diagnostics.push({
        phase: "lexer",
        message: `Unexpected control character ${JSON.stringify(character)}`,
        span: { from, to: offset },
      });
      continue;
    }

    // Defer word meanings to the parser; stop before delimiters and adjacent arrows.
    offset++;
    while (offset < source.length) {
      const next = source[offset];
      if (
        /\s/u.test(next) ||
        source.startsWith("###", offset) ||
        source.startsWith('"""', offset) ||
        punctuation[next] !== undefined ||
        source.startsWith("->", offset) ||
        isUnsupportedControlCharacter(next)
      ) {
        break;
      }
      offset++;
    }
    // Check if this word is immediately followed by ( to mark it as a function name.
    let lookahead = offset;
    while (lookahead < source.length && /\s/u.test(source[lookahead])) {
      lookahead++;
    }
    if (lookahead < source.length && source[lookahead] === "(") {
      emit("FunctionName", from);
    } else {
      emit("Word", from);
    }
  }

  // An explicit zero-width end token lets the parser detect incomplete statements.
  emit("EOF", offset);
  return { tokens, diagnostics, lineStarts };
}
