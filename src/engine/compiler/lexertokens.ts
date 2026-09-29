export type TokenKind =
  | "Word"
  | "FunctionName"
  | "LeftParen"
  | "RightParen"
  | "LeftBrace"
  | "RightBrace"
  | "Comma"
  | "Arrow"
  | "Slash"
  | "Semicolon"
  | "Comment"
  | "BlockComment"
  | "CommentDelimiter"
  | "EOF";

export interface Token {
  kind: TokenKind;
  text: string;
  // Zero-based UTF-16 offsets, with an exclusive end.
  from: number;
  to: number;
}
