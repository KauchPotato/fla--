import { autocompletion, type CompletionContext, type CompletionResult } from "@codemirror/autocomplete";
import { lex } from "./lexer";

const tmKeywords = [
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

const moveDirections = ["L", "R", "S"];

const markerRoles = new Set(["makeinit", "makeaccept", "makereject", "makehalt"]);

interface ExtractedContext {
  states: string[];
  alphabet: string[];
  blank: string | null;
  variant: string | null;
  tapeCount: number | null;
}

function extractContextFromDoc(doc: string): ExtractedContext {
  const result: ExtractedContext = {
    states: [],
    alphabet: [],
    blank: null,
    variant: null,
    tapeCount: null,
  };

  const { tokens } = lex(doc);
  let i = 0;

  while (i < tokens.length) {
    const token = tokens[i];

    if (token.kind === "FunctionName" || token.kind === "Word") {
      const name = token.text.toLowerCase();

      if (name === "makestates" || markerRoles.has(name)) {
        const args = extractArgs(tokens, i);
        result.states.push(...args);
        i = skipPastArgs(tokens, i);
        continue;
      }

      if (name === "setalpha") {
        const args = extractArgs(tokens, i);
        result.alphabet.push(...args);
        i = skipPastArgs(tokens, i);
        continue;
      }

      if (name === "setblank") {
        const args = extractArgs(tokens, i);
        if (args.length > 0) {
          result.blank = args[0];
        }
        i = skipPastArgs(tokens, i);
        continue;
      }

      if (name === "setvariant") {
        const args = extractArgs(tokens, i);
        if (args.length > 0) {
          result.variant = args[0].toLowerCase();
        }
        i = skipPastArgs(tokens, i);
        continue;
      }

      if (name === "settapecount") {
        const args = extractArgs(tokens, i);
        if (args.length > 0) {
          const count = parseInt(args[0], 10);
          if (!isNaN(count)) {
            result.tapeCount = count;
          }
        }
        i = skipPastArgs(tokens, i);
        continue;
      }
    }

    i++;
  }

  return result;
}

function extractArgs(tokens: any[], startIndex: number): string[] {
  const args: string[] = [];
  let i = startIndex + 1;

  while (i < tokens.length) {
    const token = tokens[i];

    if (token.kind === "LeftParen") {
      i++;
      continue;
    }

    if (token.kind === "RightParen" || token.kind === "Semicolon" || token.kind === "EOF") {
      break;
    }

    if (token.kind === "Word" || token.kind === "FunctionName") {
      args.push(token.text);
    }

    i++;
  }

  return args;
}

function skipPastArgs(tokens: any[], startIndex: number): number {
  let i = startIndex + 1;
  let depth = 0;

  while (i < tokens.length) {
    const token = tokens[i];

    if (token.kind === "LeftParen") {
      depth++;
    } else if (token.kind === "RightParen") {
      depth--;
      if (depth === 0) {
        return i;
      }
    } else if (token.kind === "Semicolon" && depth === 0) {
      return i;
    } else if (token.kind === "EOF") {
      return i;
    }

    i++;
  }

  return i;
}

function detectTransitionContext(doc: string, pos: number): { inTransition: boolean; position: string } {
  const beforeCursor = doc.slice(0, pos);
  const lastTransitionStart = beforeCursor.lastIndexOf("maketransitions(");
  
  if (lastTransitionStart === -1) {
    return { inTransition: false, position: "" };
  }

  const afterTransition = beforeCursor.slice(lastTransitionStart);
  const lines = afterTransition.split("\n");
  const currentLine = lines[lines.length - 1];
  
  const parts = currentLine.split(/[,\->]/);
  const partIndex = parts.length - 1;

  return {
    inTransition: true,
    position: `part-${partIndex}`,
  };
}

function tmCompletionSource(
  context: CompletionContext,
  machineData?: {
    states: string[];
    alphabet: string[];
    blank: string;
    variant: string;
    tapeCount: number;
  }
): CompletionResult | null {
  const word = context.matchBefore(/\w*/);
  if (!word || (word.from === word.to && !context.explicit)) {
    return null;
  }

  const doc = context.state.doc.toString();
  const ctx = extractContextFromDoc(doc);

  // Merge document context with machine store data (store takes precedence)
  const states = machineData?.states ?? ctx.states;
  const alphabet = machineData?.alphabet ?? ctx.alphabet;
  const blank = machineData?.blank ?? ctx.blank;
  const variant = machineData?.variant ?? ctx.variant;
  const tapeCount = machineData?.tapeCount ?? ctx.tapeCount ?? 1;

  const isMultiTape = variant === "multi" || variant === "multi-tape";

  const options = [
    ...tmKeywords.map((kw) => ({
      label: kw,
      type: "function",
      apply: kw + "(",
      info: getKeywordInfo(kw, isMultiTape),
    })),
  ];

  if (isMultiTape) {
    options.push({
      label: "multi",
      type: "enum",
      info: "Multi-tape variant",
    });
    for (let i = 1; i <= tapeCount; i++) {
      options.push({
        label: `L${i}`,
        type: "text",
        info: `Move tape ${i} left`,
      });
      options.push({
        label: `R${i}`,
        type: "text",
        info: `Move tape ${i} right`,
      });
      options.push({
        label: `S${i}`,
        type: "text",
        info: `Stay tape ${i}`,
      });
    }
  } else {
    options.push({
      label: "single",
      type: "enum",
      info: "Single-tape variant",
    });
    moveDirections.forEach((dir) => {
      options.push({
        label: dir,
        type: "text",
        info: `Move ${dir === "L" ? "left" : dir === "R" ? "right" : "stay"}`,
      });
    });
  }

  return {
    from: word.from,
    options,
  };
}

function getKeywordInfo(keyword: string, isMultiTape: boolean): string {
  const info: Record<string, string> = {
    setvariant: "Set the TM variant (single or multi tape)",
    settapecount: "Set the number of tapes (for multi-tape variant)",
    setalpha: "Declare the input alphabet symbols",
    setblank: "Declare the blank symbol",
    makestates: "Declare all states (first state is initial, last is accept)",
    makeinit: "Mark a state as the initial state",
    makeaccept: "Mark a state as the accept state",
    makereject: "Mark a state as the reject state",
    makehalt: "Mark a state as the halt state",
    maketransitions: isMultiTape
      ? "Define transitions (from, read1, read2, ... -> to, write1, write2, ..., move1, move2, ...)"
      : "Define transitions (from, read -> to, write, move)",
  };
  return info[keyword] || "";
}

export function createTmAutocompletion(
  getMachineData?: () => {
    states: string[];
    alphabet: string[];
    blank: string;
    variant: string;
    tapeCount: number;
  } | undefined
) {
  return autocompletion({
    override: [
      (context) => tmCompletionSource(context, getMachineData?.()),
    ],
    defaultKeymap: true,
    optionClass: () => "",
    icons: () => null,
    tooltipClass: () => "cm-tooltip-autocomplete-left",
  });
}

export const tmAutocompletion = createTmAutocompletion();
