export type TokenKind =
  | "Word"
  | "LeftParen"
  | "RightParen"
  | "LeftBrace"
  | "RightBrace"
  | "Comma"
  | "Arrow"
  | "Semicolon"
  | "Comment"
  | "EOF";

export interface Token {
  kind: TokenKind;
  text: string;
  // Zero-based UTF-16 offsets, with an exclusive end.
  from: number;
  to: number;
}
