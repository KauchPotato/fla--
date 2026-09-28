import { BLANK } from "./types";
import type { Variant } from "./types";

type State = {
  id: string;
  label: string;
  x: number;
  y: number;
  isStart: boolean;
  isReject: boolean;
  isAccept: boolean;
  isHalt: boolean;
};

type Transition = {
  id: string;
  curr_state: string;
  input: string[];
  next_state: string;
  output: string[];
  direction: string[];
};

function lineSplit(rawCode: string): string[] {
  return rawCode.split(";");
}

function argsSplit(argsStr: string): string[] {
  return argsStr.split(",").map((a) => a.trim());
}

function getFunc(cline: string): [string, string] {
  let buffer = "";
  let valbuffer = "";
  let position = 0;

  while (position < cline.length && cline[position] != "(") {
    buffer += cline[position];
    position++;
  }

  if (position === cline.length) {
    return ["ERROR!", ""];
  }
  position++;

  // Capture arguments up to the matching closing parenthesis so tuple
  // syntax like (0,_) works inside makeTransitions(...).
  let depth = 1;
  while (position < cline.length && depth > 0) {
    const char = cline[position];
    if (char === "(") {
      depth++;
    } else if (char === ")") {
      depth--;
      if (depth === 0) {
        position++;
        break;
      }
    }
    valbuffer += char;
    position++;
  }

  return [buffer, valbuffer];
}

function setAlpha(args: string[]): string[] {
  return args;
}

function makeStates(args: string[]): State[] {
  const states: State[] = [];
  let i = 0;
  for (const arg of args) {
    states.push({
      id: i.toString(),
      label: arg,
      x: 0,
      y: 0,
      isStart: false,
      isReject: false,
      isAccept: false,
      isHalt: false,
    });
    i++;
  }
  return states;
}

function setAccept(arg: string, states: State[]): State[] {
  const state = states.find((state) => state.label === arg);
  if (state) state.isAccept = true;
  return states;
}

function setReject(arg: string, states: State[]): State[] {
  const state = states.find((state) => state.label === arg);
  if (state) state.isReject = true;
  return states;
}

function setInit(arg: string, states: State[]): State[] {
  const state = states.find((state) => state.label === arg);
  if (state) state.isStart = true;
  return states;
}

function setHalt(arg: string, states: State[]): State[] {
  const state = states.find((state) => state.label === arg);
  if (state) state.isHalt = true;
  return states;
}

/** Split on commas that are not inside parentheses. */
function splitTopLevel(str: string, separator: string = ","): string[] {
  const result: string[] = [];
  let depth = 0;
  let current = "";
  for (const char of str) {
    if (char === "(") {
      depth++;
      current += char;
    } else if (char === ")") {
      depth--;
      current += char;
    } else if (char === separator && depth === 0) {
      result.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  if (current.length > 0) result.push(current);
  return result;
}

function parseSymbolOrTuple(value: string): string[] {
  const trimmed = value.trim();
  if (trimmed.startsWith("(") && trimmed.endsWith(")")) {
    return trimmed
      .slice(1, -1)
      .split(",")
      .map((s) => s.trim() || BLANK);
  }
  return [trimmed];
}

function makeTransitions(args: string[]): Transition[] {
  const transitions: Transition[] = [];
  let i = 0;
  for (const arg of args) {
    const trimmed = arg.trim();
    if (!trimmed.includes("->")) continue;
    const [curr, next] = trimmed.split("->");
    const currParts = curr.split("/");
    const nextParts = next.split("/");
    if (currParts.length < 2 || nextParts.length < 3) continue;

    const q0 = currParts[0].trim();
    const input = parseSymbolOrTuple(currParts.slice(1).join("/"));
    const q1 = nextParts[0].trim();
    const output = parseSymbolOrTuple(
      nextParts.slice(1, nextParts.length - 1).join("/"),
    );
    const direction = parseSymbolOrTuple(nextParts[nextParts.length - 1]);

    transitions.push({
      id: i.toString(),
      curr_state: q0,
      input,
      next_state: q1,
      output,
      direction,
    });
    i++;
  }
  return transitions;
}

function assembleTM(
  states: State[],
  inputAlpha: string[],
  tapeAlpha: string[],
  tapeBlank: string,
  transitions: Transition[],
  variant: Variant,
  tapeCount: number,
) {
  return {
    TM: {
      states,
      transitions,
      inputAlphabet: inputAlpha,
      tapeAlphabet: tapeAlpha,
      blank: tapeBlank,
      variant,
      tapeCount,
    },
  };
}

export default function turingParser(rawCode: string) {
  let inputAlpha: string[] = [];
  let tapeBlank: string = BLANK;
  let variant: Variant = "single-tape";
  let tapeCount = 1;
  let states: State[] = [];
  let transitions: Transition[] = [];

  let hasAlpha = false;
  let hasBlank = false;
  let hasTests = false;
  let hasStates = false;
  let hasAccept = false;
  let hasReject = false;
  let hasInit = false;
  let hasHalt = false;

  const lineSplitCode: string[] = lineSplit(rawCode);

  for (let i = 0; i < lineSplitCode.length; i++) {
    if (lineSplitCode[i] == "#tests") {
      hasTests = true;
      break;
    } else {
      let cline = lineSplitCode[i].trim();
      if (cline === "") continue;
      let [func, argsStr] = getFunc(cline);

      if (func == "ERROR!") {
        console.log("invalid function at line" + i);
        return;
      } else {
        let args = argsSplit(argsStr);

        if (func.toLowerCase() == "setalpha") {
          inputAlpha = setAlpha(args);
          hasAlpha = true;
        } else if (func.toLowerCase() == "setblank") {
          tapeBlank = args[0]?.trim() || BLANK;
          hasBlank = true;
        } else if (func.toLowerCase() == "makestates") {
          states = makeStates(args);
          hasStates = true;
        } else if (func.toLowerCase() == "makeinit") {
          states = setInit(args[0], states);
          hasInit = true;
        } else if (func.toLowerCase() == "makeaccept") {
          states = setAccept(args[0], states);
          hasAccept = true;
        } else if (func.toLowerCase() == "makereject") {
          states = setReject(args[0], states);
          hasReject = true;
        } else if (func.toLowerCase() == "makehalt") {
          states = setHalt(args[0], states);
          hasHalt = true;
        } else if (func.toLowerCase() == "setvariant") {
          const v = args[0]?.trim();
          if (
            v === "single-tape" ||
            v === "multi-tape" ||
            v === "multi-step" ||
            v === "multi-tape-multi-step" ||
            v === "computational" ||
            v === "nondeterministic"
          ) {
            variant = v;
          }
        } else if (func.toLowerCase() == "settapecount") {
          const n = parseInt(args[0], 10);
          if (!isNaN(n) && n >= 1) tapeCount = n;
        } else if (func.toLowerCase() == "maketransitions") {
          const parsed = makeTransitions(splitTopLevel(argsStr));
          transitions = transitions.concat(parsed);
          hasAlpha = true;
        }
      }
    }
  }

  // Compute tape alphabet: blank + input alphabet + all symbols used in transitions
  const tapeAlphaSet = new Set<string>([tapeBlank, ...inputAlpha]);
  for (const t of transitions) {
    for (const sym of t.input) tapeAlphaSet.add(sym);
    for (const sym of t.output) tapeAlphaSet.add(sym);
  }
  const tapeAlpha = Array.from(tapeAlphaSet);

  return assembleTM(
    states,
    inputAlpha,
    tapeAlpha,
    tapeBlank,
    transitions,
    variant,
    tapeCount,
  );
}
