import type { Group, Program } from "./ast";
import { BLANK, type Variant } from "../types";
import { normalizeVariant } from "../tmUtils";

// Final compiler stage: flattens a validated Program AST into the label-based
// machine shape the store consumes. Must stay behaviour-identical to
// machineFromProgram in store/machineStore.ts — it does not map labels to ids,
// sanitize symbols, or compute the tape alphabet; those remain in
// updateFromSource so both assembly paths share them.

export interface AssembledState {
  label: string;
  isStart: boolean;
  isAccept: boolean;
  isReject: boolean;
  isHalt: boolean;
}

export interface AssembledTransition {
  curr_state: string;
  next_state: string;
  input: string[];
  output: string[];
  direction: string[];
}

export interface AssembledMachine {
  states: AssembledState[];
  transitions: AssembledTransition[];
  inputAlphabet: string[];
  blank: string;
  variant: Variant;
  tapeCount: number;
}

function groupSymbols(group: Group): string[] {
  return group.kind === "tuple"
    ? group.elements.map((symbol) => symbol.text)
    : [group.text];
}

export function assemble(program: Program): AssembledMachine {
  let variant: Variant = "single-tape";
  let tapeCount = 1;
  let inputAlphabet: string[] = [];
  let blank = BLANK;

  for (const setting of program.settings) {
    const value = setting.args[0]?.text;
    if (!value) continue;
    if (setting.kind === "variant") {
      const normalized = normalizeVariant(value);
      if (normalized === value) variant = normalized;
    } else {
      const parsedCount = parseInt(value, 10);
      if (!isNaN(parsedCount) && parsedCount >= 1) tapeCount = parsedCount;
    }
  }

  const states: AssembledState[] = [];
  const declarations = [...program.declarations].sort((a, b) => a.loc.from - b.loc.from);
  for (const declaration of declarations) {
    switch (declaration.kind) {
      case "alphabet":
        inputAlphabet = declaration.symbols.map((symbol) => symbol.text);
        break;
      case "blank":
        blank = declaration.args[0]?.text || BLANK;
        break;
      case "states":
        states.splice(
          0,
          states.length,
          ...declaration.names.map((name) => ({
            label: name.name,
            isStart: false,
            isAccept: false,
            isReject: false,
            isHalt: false,
          })),
        );
        break;
      case "marker": {
        const state = states.find((candidate) => candidate.label === declaration.args[0]?.name);
        if (!state) break;
        if (declaration.role === "init") state.isStart = true;
        else if (declaration.role === "accept") state.isAccept = true;
        else if (declaration.role === "reject") state.isReject = true;
        else state.isHalt = true;
        break;
      }
    }
  }

  return {
    states,
    transitions: program.transitions.map((transition) => ({
      curr_state: transition.from.name,
      next_state: transition.to.name,
      input: groupSymbols(transition.read),
      output: groupSymbols(transition.write),
      direction: groupSymbols(transition.move),
    })),
    inputAlphabet,
    blank,
    variant,
    tapeCount,
  };
}
