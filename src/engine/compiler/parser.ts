import type {
  Group,
  Identifier,
  Loc,
  Program,
  Setting,
  SymbolRef,
  Transition,
} from "./ast";
import { lex } from "./lexer";
import type { Token, TokenKind } from "./lexertokens";

// Recursive-descent parser over the lexer's token stream.
//
// Grammar (statement-oriented; every statement is `name(args)`):
//   program    := (statement ";")* EOF
//   statement  := setvariant(args) | settapecount(args) | setalpha(args)
//               | setblank(args) | makestates(args) | marker(args)
//               | maketransitions(transition)
//   args       := "(" [ WORD ("," WORD)* ] ")"        — zero args allowed;
//                                                      arity is checked in the
//                                                      semantic stage, not here
//   transition := NAME (","|"/") group ["->"] NAME (","|"/") group (","|"/") group
//                                                      — the arrow is optional;
//                                                        comma/slash-separated and
//                                                        arrow forms are equivalent
//   group      := "{" SYMBOL ((","|"/") SYMBOL)* "}" | SYMBOL
//
// Function names are case-insensitive; symbols and state names are not
// (they are passed through verbatim). Arity, duplicate declarations, and
// membership rules are deliberately NOT enforced here — this stage only
// checks shape, and the semantic stage checks meaning.
//
// Error handling is panic-mode: a failed expectation records one diagnostic
// and throws Panic, which unwinds to the statement level; parseStatement then
// calls synchronize() to skip the rest of the broken statement so one mistake
// produces one error instead of a cascade. Comments are trivia: a `###` or
// `"""` comment swallows the rest of its line's tokens in the lexer, so a
// statement may continue on the next physical line but not after a comment
// on the same line.
//
// The parser never throws on bad input — every failure becomes a Diagnostic —
// and never returns undefined; the program is built best-effort even when
// parts of it are malformed.

export interface QuickFix {
  title: string;
  type: "insert-char" | "missing-transitions" | "replace";
  insertLine: number;
  insertOffset?: number;
  insertText: string;
  fromOffset?: number;
  toOffset?: number;
}

export interface Diagnostic {
  phase: "lexer" | "parser";
  line: number;
  message: string;
  from: number;
  to: number;
  quickFix?: QuickFix;
}

export interface ParseResult {
  program: Program;
  diagnostics: Diagnostic[];
}

// Comment tokens carry no syntactic meaning; the parser skips over them
// everywhere. (A `###` comment still swallows the rest of its line in the
// lexer, so tokens after it on the same line never reach the parser.)
const trivia: ReadonlySet<TokenKind> = new Set([
  "CommentDelimiter",
  "Comment",
  "BlockComment",
]);

// Thrown to abort a statement after its diagnostic has been recorded; caught
// only in parseStatement. Never escapes the parser.
class Panic extends Error {}

// The four marker functions share one AST node shape; the role is the
// function name minus the "make" prefix (makeinit -> init, etc.).
const markerRoles = new Set(["makeinit", "makeaccept", "makereject", "makehalt"]);

const VALID_FUNCTIONS = [
  "setvariant",
  "settapecount",
  "setalpha",
  "setblank",
  "makestates",
  "makeinit",
  "makeaccept",
  "makereject",
  "makehalt",
  "maketransitions",
];

function levenshtein(a: string, b: string): number {
  const m = a.length, n = b.length;
  const dp: number[] = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const tmp = dp[j];
      dp[j] = a[i - 1] === b[j - 1]
        ? prev
        : 1 + Math.min(prev, dp[j], dp[j - 1]);
      prev = tmp;
    }
  }
  return dp[n];
}

function closestFunction(input: string): string | null {
  const lower = input.toLowerCase();
  // A typed prefix of a valid name (e.g. 'maketransit') is almost certainly
  // that name mid-typing, so it wins over edit-distance candidates that tie.
  const prefixMatch = VALID_FUNCTIONS.find((fn) => fn.startsWith(lower));
  if (prefixMatch) return prefixMatch;
  let best: string | null = null;
  let bestDist = Infinity;
  for (const v of VALID_FUNCTIONS) {
    const dist = levenshtein(lower, v);
    if (dist < bestDist) {
      bestDist = dist;
      best = v;
    }
  }
  if (best && bestDist <= 4) return best;
  return null;
}

// Single entry point: lexes the source, runs the parser over the tokens, and
// merges both diagnostic streams (lexer's span offsets are converted to line
// numbers here so consumers only deal with one Diagnostic shape).
export function parse(source: string): ParseResult {
  const lexerResult = lex(source);
  const parser = new Parser(lexerResult.tokens, lexerResult.lineStarts, source);
  const program = parser.parseProgram();
  const diagnostics: Diagnostic[] = lexerResult.diagnostics.map((d) => ({
    phase: "lexer",
    line: parser.lineOf(d.span.from),
    message: d.message,
    from: d.span.from,
    to: d.span.to,
  }));
  diagnostics.push(...parser.diagnostics);
  return { program, diagnostics };
}

class Parser {
  private pos = 0;
  readonly diagnostics: Diagnostic[] = [];

  constructor(
    private tokens: Token[],
    private lineStarts: number[],
    private source: string,
  ) {}

  // Maps a source offset to a 1-based line number via binary search over the
  // lexer's lineStarts table (each entry is the offset where that line begins).
  lineOf(offset: number): number {
    let low = 0;
    let high = this.lineStarts.length - 1;
    while (low < high) {
      const mid = Math.ceil((low + high) / 2);
      if (this.lineStarts[mid] <= offset) low = mid;
      else high = mid - 1;
    }
    return low + 1;
  }

  // Top level: dispatch each statement, tolerate stray ';' silently, and
  // recover from anything else so the rest of the file still parses.
  parseProgram(): Program {
    const program: Program = { settings: [], declarations: [], transitions: [] };
    while (true) {
      this.skipTrivia();
      const token = this.current();
      if (token.kind === "EOF") break;
      if (token.kind === "Semicolon") {
        this.pos++;
        continue;
      }
      if (token.kind === "FunctionName") {
        this.parseStatement(program);
        continue;
      }
      this.error(`expected a function call, found ${found(token)}`, token);
      this.synchronize();
    }
    return program;
  }

  // Parses one `name(args)` statement. Every branch stores its arguments
  // best-effort without checking count or content — semantic analysis owns
  // those rules. On Panic the statement is abandoned (nothing is stored) and
  // synchronize() positions us at the next statement; only if parsing
  // succeeded do we check for the terminating ';'.
  private parseStatement(program: Program): void {
    const fn = this.advance();
    const name = fn.text.toLowerCase();
    let panicked = false;
    try {
      if (name === "setvariant" || name === "settapecount") {
        const args = this.parseArgs("a variant name");
        const setting: Setting = {
          kind: name === "setvariant" ? "variant" : "tapeCount",
          args,
          loc: this.loc(fn.from, this.previous().to),
        };
        program.settings.push(setting);
      } else if (name === "setalpha") {
        const symbols = this.parseArgs("an alphabet symbol");
        program.declarations.push({
          kind: "alphabet",
          symbols,
          loc: this.loc(fn.from, this.previous().to),
        });
      } else if (name === "setblank") {
        const args = this.parseArgs("a blank symbol");
        program.declarations.push({
          kind: "blank",
          args,
          loc: this.loc(fn.from, this.previous().to),
        });
      } else if (name === "makestates") {
        const names = this.parseArgs("a state name").map(toIdentifier);
        program.declarations.push({
          kind: "states",
          names,
          loc: this.loc(fn.from, this.previous().to),
        });
      } else if (markerRoles.has(name)) {
        const role = name.slice("make".length) as "init" | "accept" | "reject" | "halt";
        const args = this.parseArgs("a state name").map(toIdentifier);
        program.declarations.push({
          kind: "marker",
          role,
          args,
          loc: this.loc(fn.from, this.previous().to),
        });
      } else if (name === "maketransitions") {
        this.expect("LeftParen", "'('");
        const transition = this.parseTransition();
        program.transitions.push(transition);
        this.expect("RightParen", "')'");
      } else {
        const suggestion = closestFunction(fn.text);
        const msg = suggestion
          ? `unknown function '${fn.text}'. Did you mean '${suggestion}'?`
          : `unknown function '${fn.text}'`;
        const quickFix: QuickFix | undefined = suggestion
          ? {
              title: `Replace with '${suggestion}'`,
              type: "replace",
              insertLine: this.lineOf(fn.from),
              insertText: suggestion,
              fromOffset: fn.from,
              toOffset: fn.to,
            }
          : undefined;
        this.error(msg, fn, quickFix);
        throw new Panic();
      }
    } catch (error) {
      if (!(error instanceof Panic)) throw error;
      panicked = true;
      this.synchronize();
    }
    if (panicked) return;
    if (this.at("Semicolon")) {
      this.pos++;
    } else if (this.at("EOF") || this.at("FunctionName")) {
      const current = this.current();
      this.error(`expected ';', found ${found(current)}`, current);
    } else {
      const current = this.current();
      this.error(`expected ';', found ${found(current)}`, current);
      this.synchronize();
    }
  }

  // Parses "( item, item, ... )" and consumes the closing paren. Zero args is
  // allowed here; arity is a semantic-stage concern.
  private parseArgs(what: string): SymbolRef[] {
    this.expect("LeftParen", "'('");
    const args: SymbolRef[] = [];
    if (this.at("RightParen")) {
      this.pos++;
      return args;
    }
    while (true) {
      const token = this.expect("Word", what);
      args.push({ kind: "symbol", text: token.text, loc: this.loc(token.from, token.to) });
      if (this.at("Comma")) {
        this.pos++;
        continue;
      }
      if (this.at("RightParen")) {
        this.pos++;
        return args;
      }
      const current = this.current();
      this.error(`expected ',' or ')', found ${found(current)}`, current);
      throw new Panic();
    }
  }

  // Parses exactly one transition: `from, read -> to, write, move`. The arrow
  // may be omitted, giving the comma form `from, read, to, write, move`. Each
  // read/write/move group is a bare symbol or a `{a,b}` tuple, so single-tape
  // and multi-tape machines share this shape. Slashes may replace commas
  // throughout: `from / read / to / write / move`.
  private parseTransition(): Transition {
    const from = this.expectIdentifier("a state name");
    this.expectCommaOrSlash();
    const read = this.parseGroup();
    if (this.at("Arrow")) {
      this.pos++;
    } else {
      this.expectCommaOrSlash();
    }
    const to = this.expectIdentifier("a state name");
    this.expectCommaOrSlash();
    const write = this.parseGroup();
    this.expectCommaOrSlash();
    const move = this.parseGroup();
    return {
      from,
      read,
      to,
      write,
      move,
      loc: this.loc(from.loc.from, move.loc.to),
    };
  }

  // Parses a read/write/move group: a `{a,b}` tuple or a bare symbol. An empty
  // tuple `{}` is recorded as an error but still returned, so the enclosing
  // transition survives with a usable (if empty) node. The EOF/Semicolon/
  // FunctionName guard inside the tuple loop reports a missing '}' instead of
  // swallowing the rest of the file.
  private parseGroup(): Group {
    if (this.at("LeftBrace")) {
      const open = this.advance();
      const elements: SymbolRef[] = [];
      if (this.at("RightBrace")) {
        const close = this.advance();
        this.errorAt("tuple must contain at least one symbol", open.from, close.to);
        return { kind: "tuple", elements, loc: this.loc(open.from, close.to) };
      }
      while (true) {
        if (this.at("EOF") || this.at("Semicolon") || this.at("FunctionName")) {
          this.error(`expected a symbol or '}', found ${found(this.current())}`, this.current());
          throw new Panic();
        }
        const token = this.expectWord("a symbol");
        elements.push({ kind: "symbol", text: token.text, loc: this.loc(token.from, token.to) });
        if (this.at("Comma") || this.at("Slash")) {
          this.pos++;
          continue;
        }
        if (this.at("RightBrace")) break;
        this.error(`expected ',' or '}', found ${found(this.current())}`, this.current());
        throw new Panic();
      }
      const close = this.expect("RightBrace", "'}'");
      return { kind: "tuple", elements, loc: this.loc(open.from, close.to) };
    }
    const token = this.expectWord("a symbol or '{'");
    return { kind: "symbol", text: token.text, loc: this.loc(token.from, token.to) };
  }

  // Panic-mode recovery: skip to the end of the broken statement. Stops before
  // the next statement's function name or at EOF; consumes the closing ')' or
  // ';' of the broken statement when present. `depth` tracks nested parens and
  // braces so a ';' or function name inside an unbalanced call doesn't end
  // recovery early.
  private synchronize(): void {
    let depth = 0;
    while (true) {
      const token = this.current();
      switch (token.kind) {
        case "EOF":
          return;
        case "Semicolon":
          this.pos++;
          if (depth === 0) return;
          break;
        case "FunctionName":
          if (depth === 0) return;
          this.pos++;
          break;
        case "RightParen":
          if (depth === 0) {
            this.pos++;
            return;
          }
          depth--;
          this.pos++;
          break;
        case "LeftParen":
        case "LeftBrace":
          depth++;
          this.pos++;
          break;
        case "RightBrace":
          if (depth > 0) depth--;
          this.pos++;
          break;
        default:
          this.pos++;
          break;
      }
    }
  }

  // Consume the expected token or record one error and panic — the standard
  // recursive-descent expectation used by every grammar rule.
  private expect(kind: TokenKind, what: string): Token {
    if (this.at(kind)) return this.advance();
    const current = this.current();
    this.error(`expected ${what}, found ${found(current)}`, current);
    throw new Panic();
  }

  private expectWord(what: string): Token {
    return this.expect("Word", what);
  }

  // Accepts either a comma or a slash as a separator; used inside transitions
  // so users can write `q0 / a / q1 / b / R` instead of commas.
  private expectCommaOrSlash(): void {
    if (this.at("Comma") || this.at("Slash")) {
      this.pos++;
      return;
    }
    const current = this.current();
    this.error(`expected ',' or '/', found ${found(current)}`, current);
    throw new Panic();
  }

  private expectIdentifier(what: string): Identifier {
    const token = this.expectWord(what);
    return { name: token.text, loc: this.loc(token.from, token.to) };
  }

  // All cursor helpers skip trivia (comment tokens) first, so grammar rules
  // never see comments; the parser is therefore immune to comment placement
  // except where the lexer already dropped swallowed tokens.
  private at(kind: TokenKind): boolean {
    this.skipTrivia();
    return this.tokens[this.pos].kind === kind;
  }

  private current(): Token {
    this.skipTrivia();
    return this.tokens[this.pos];
  }

  private advance(): Token {
    this.skipTrivia();
    return this.tokens[this.pos++];
  }

  private previous(): Token {
    return this.tokens[this.pos - 1];
  }

  private skipTrivia(): void {
    while (trivia.has(this.tokens[this.pos].kind)) this.pos++;
  }

  private loc(from: number, to: number): Loc {
    return { from, to, line: this.lineOf(from) };
  }

  private error(message: string, token: Token, quickFix?: QuickFix): void {
    this.errorAt(message, token.from, token.to, quickFix);
  }

  // Takes raw offsets rather than a Token so spans that span several tokens
  // (e.g. an empty tuple `{}`) still get a precise diagnostic range.
  private errorAt(message: string, from: number, to: number, quickFix?: QuickFix): void {
    this.diagnostics.push({
      phase: "parser",
      line: this.lineOf(from),
      message,
      from,
      to,
      quickFix,
    });
  }
}

function toIdentifier(symbol: SymbolRef): Identifier {
  return { name: symbol.text, loc: symbol.loc };
}

// Renders a token for "expected X, found Y" messages; EOF reads as
// "end of input" rather than an empty string.
function found(token: Token): string {
  if (token.kind === "EOF") return "end of input";
  return `'${token.text}'`;
}
