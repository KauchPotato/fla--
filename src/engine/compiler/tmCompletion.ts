import { autocompletion, type CompletionContext, type CompletionResult } from "@codemirror/autocomplete";
import { lex } from "./lexer";
import { isMultiTapeVariant } from "../tmUtils";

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
const variants = [
  "single-tape",
  "multi-tape",
  "multi-step",
  "multi-tape-multi-step",
  "computational",
  "nondeterministic",
];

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

export function tmCompletionSource(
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

  const isMultiTape = variant === "multi-tape" || variant === "multi-tape-multi-step";
  const isComputational = variant === "computational";

  // Only offer keywords that are valid for the current variant — mirrors the
  // analyzer's variant gating (makehalt vs makeaccept/makereject) and the
  // settapecount rule for multi-tape variants.
  const options = [
    ...tmKeywords
      .filter((kw) => {
        if (kw === "makehalt") return isComputational;
        if (kw === "makeaccept" || kw === "makereject") return !isComputational;
        if (kw === "settapecount") return isMultiTape;
        return true;
      })
      .map((kw) => ({
        label: kw,
        type: "function",
        apply: kw + "(",
        info: getKeywordInfo(kw, isMultiTape),
      })),
  ];

  for (const supportedVariant of variants) {
    options.push({
      label: supportedVariant,
      type: "enum",
      info: `${isMultiTapeVariant(supportedVariant) ? "Multi" : "Single"}-tape machine variant`,
    });
  }

  moveDirections.forEach((dir) => {
    options.push({
      label: dir,
      type: "text",
      info: `Move ${dir === "L" ? "left" : dir === "R" ? "right" : "stay"}`,
    });
  });

  return {
    from: word.from,
    options,
  };
}

function getKeywordInfo(keyword: string, isMultiTape: boolean): () => Node {
  const entries: Record<string, { desc: string; example: string }> = {
    setvariant: {
      desc: "Set a supported machine variant",
      example: "setvariant(single-tape);",
    },
    settapecount: {
      desc: "Set the number of tapes (for multi-tape variant)",
      example: "settapecount(3);",
    },
    setalpha: {
      desc: "Declare the input alphabet symbols",
      example: "setalpha(a, b);",
    },
    setblank: {
      desc: "Declare the blank symbol",
      example: "setblank(_);",
    },
    makestates: {
      desc: "Declare state names",
      example: "makeStates(q0, q1, q2);",
    },
    makeinit: {
      desc: "Mark a state as the initial state",
      example: "makeInit(q0);",
    },
    makeaccept: {
      desc: "Mark a state as the accept state",
      example: "makeAccept(q1);",
    },
    makereject: {
      desc: "Mark a state as the reject state",
      example: "makeReject(q2);",
    },
    makehalt: {
      desc: "Mark a state as the halt state",
      example: "makeHalt(qh);",
    },
    maketransitions: isMultiTape
      ? {
          desc: "Define a transition with brace tuples",
          example: "maketransitions(q0, {a, _} -> q1, {b, _}, {R, L});",
        }
      : {
          desc: "Define a transition",
          example: "maketransitions(q0, a -> q1, b, R);",
        },
  };

  return () => {
    const entry = entries[keyword];
    const container = document.createElement("div");
    container.className = "cm-completion-info";

    const descEl = document.createElement("div");
    descEl.textContent = entry?.desc ?? "";
    container.appendChild(descEl);

    if (entry?.example) {
      const exampleEl = document.createElement("div");
      exampleEl.className = "cm-completion-info-example";
      exampleEl.textContent = entry.example;
      container.appendChild(exampleEl);
    }

    return container;
  };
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
