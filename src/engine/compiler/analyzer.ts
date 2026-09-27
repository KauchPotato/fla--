import type {
  Program,
  Setting,
  Declaration,
  Transition,
  Group,
  Loc,
} from "./ast";
import { BLANK } from "../types";

// Semantic analysis validates the AST after parsing. It checks:
// - Ordering: settings (setvariant/settapecount) must appear before declarations/transitions
// - Settings: arity, valid variant values, positive integer tape count, no duplicates
// - Declarations: arity, no duplicate alphabet/state declarations, no state-alphabet overlap
// - Transitions: states must be declared, symbols must be in tape alphabet, valid directions, tuple sizes match tape count
//
// The analyzer produces diagnostics but does not block machine construction — validation errors
// are reported but the machine can still be built from the recovered AST.

export interface SemanticDiagnostic {
  phase: "semantic";
  line: number;
  message: string;
  from: number;
  to: number;
}

export interface AnalysisResult {
  diagnostics: SemanticDiagnostic[];
}

const VALID_VARIANTS: ReadonlySet<string> = new Set([
  "single-tape",
  "multi-tape",
  "multi-step",
  "multi-tape-multi-step",
  "computational",
]);

const VALID_DIR_CHARS: ReadonlySet<string> = new Set(["l", "r", "s"]);

function diag(loc: Loc, message: string): SemanticDiagnostic {
  return { phase: "semantic", line: loc.line, message, from: loc.from, to: loc.to };
}

export function analyze(program: Program): AnalysisResult {
  const diags: SemanticDiagnostic[] = [];

  checkOrdering(program, diags);
  const tapeCount = validateSettings(program.settings, diags);
  const ctx = validateDeclarations(program.declarations, diags);
  validateTransitions(program.transitions, ctx, tapeCount, diags);

  return { diagnostics: diags };
}

function checkOrdering(program: Program, diags: SemanticDiagnostic[]): void {
  if (program.settings.length === 0) return;

  const nonSettings = [...program.declarations, ...program.transitions];
  if (nonSettings.length === 0) return;

  const earliestNonSetting = nonSettings.reduce((min, node) =>
    node.loc.from < min.loc.from ? node : min
  );

  for (const setting of program.settings) {
    if (setting.loc.from > earliestNonSetting.loc.from) {
      const kind = setting.kind === "variant" ? "setvariant" : "settapecount";
      diags.push(diag(setting.loc, `'${kind}' must appear before any declarations or transitions`));
    }
  }
}

function validateSettings(settings: Setting[], diags: SemanticDiagnostic[]): number {
  let tapeCount = 1;
  let variantCount = 0;
  let tapeCountCount = 0;

  for (const setting of settings) {
    if (setting.kind === "variant") {
      variantCount++;
      if (variantCount > 1) {
        diags.push(diag(setting.loc, "duplicate 'setvariant'"));
        continue;
      }
      if (setting.args.length !== 1) {
        diags.push(diag(setting.loc, `'setvariant' takes exactly 1 argument, got ${setting.args.length}`));
        continue;
      }
      if (!VALID_VARIANTS.has(setting.args[0].text)) {
        diags.push(diag(setting.args[0].loc, `unknown variant '${setting.args[0].text}'`));
      }
    } else {
      tapeCountCount++;
      if (tapeCountCount > 1) {
        diags.push(diag(setting.loc, "duplicate 'settapecount'"));
        continue;
      }
      if (setting.args.length !== 1) {
        diags.push(diag(setting.loc, `'settapecount' takes exactly 1 argument, got ${setting.args.length}`));
        continue;
      }
      const text = setting.args[0].text;
      const n = parseInt(text, 10);
      if (isNaN(n) || n < 1 || String(n) !== text) {
        diags.push(diag(setting.args[0].loc, `tape count must be a positive integer, got '${text}'`));
      } else {
        tapeCount = n;
      }
    }
  }

  return tapeCount;
}

interface AnalysisContext {
  states: Map<string, Loc>;
  alphabet: Set<string>;
  blank: string;
}

function validateDeclarations(declarations: Declaration[], diags: SemanticDiagnostic[]): AnalysisContext {
  const states = new Map<string, Loc>();
  const alphabet = new Set<string>();
  let blank = BLANK;
  let alphaCount = 0;
  let blankCount = 0;

  for (const decl of declarations) {
    switch (decl.kind) {
      case "alphabet": {
        alphaCount++;
        if (alphaCount > 1) {
          diags.push(diag(decl.loc, "duplicate 'setalpha' — a second alphabet declaration is not allowed"));
          continue;
        }
        if (decl.symbols.length === 0) {
          diags.push(diag(decl.loc, "'setalpha' requires at least one symbol"));
          continue;
        }
        const seen = new Set<string>();
        for (const sym of decl.symbols) {
          if (states.has(sym.text)) {
            diags.push(diag(sym.loc, `'${sym.text}' conflicts with a declared state`));
          }
          if (seen.has(sym.text)) {
            diags.push(diag(sym.loc, `duplicate alphabet symbol '${sym.text}'`));
          }
          seen.add(sym.text);
          alphabet.add(sym.text);
        }
        break;
      }
      case "blank": {
        blankCount++;
        if (blankCount > 1) {
          diags.push(diag(decl.loc, "duplicate 'setblank'"));
          continue;
        }
        if (decl.args.length !== 1) {
          diags.push(diag(decl.loc, `'setblank' takes exactly 1 argument, got ${decl.args.length}`));
          continue;
        }
        blank = decl.args[0].text;
        break;
      }
      case "states": {
        if (decl.names.length === 0) {
          diags.push(diag(decl.loc, "'makestates' requires at least one state name"));
          continue;
        }
        for (const name of decl.names) {
          if (alphabet.has(name.name)) {
            diags.push(diag(name.loc, `state '${name.name}' conflicts with a declared alphabet symbol`));
          }
          if (states.has(name.name)) {
            diags.push(diag(name.loc, `state '${name.name}' is already declared`));
          } else {
            states.set(name.name, name.loc);
          }
        }
        break;
      }
      case "marker": {
        if (decl.args.length !== 1) {
          const fnName = `make${decl.role}`;
          diags.push(diag(decl.loc, `'${fnName}' takes exactly 1 argument, got ${decl.args.length}`));
          continue;
        }
        const name = decl.args[0];
        if (!states.has(name.name)) {
          diags.push(diag(name.loc, `state '${name.name}' is not declared`));
        }
        break;
      }
    }
  }

  return { states, alphabet, blank };
}

function validateTransitions(
  transitions: Transition[],
  ctx: AnalysisContext,
  tapeCount: number,
  diags: SemanticDiagnostic[],
): void {
  const tapeAlphabet = new Set([...ctx.alphabet, ctx.blank]);

  for (const trans of transitions) {
    if (!ctx.states.has(trans.from.name)) {
      diags.push(diag(trans.from.loc, `state '${trans.from.name}' is not declared`));
    }
    if (!ctx.states.has(trans.to.name)) {
      diags.push(diag(trans.to.loc, `state '${trans.to.name}' is not declared`));
    }

    checkSymbolGroup(trans.read, tapeAlphabet, tapeCount, "read", diags);
    checkSymbolGroup(trans.write, tapeAlphabet, tapeCount, "write", diags);
    checkMoveGroup(trans.move, tapeCount, diags);
  }
}

function checkSymbolGroup(
  group: Group,
  tapeAlphabet: Set<string>,
  tapeCount: number,
  role: string,
  diags: SemanticDiagnostic[],
): void {
  if (group.kind === "symbol") {
    if (tapeCount > 1) {
      diags.push(diag(group.loc, `'${role}' requires a tuple of ${tapeCount} symbols for multi-tape machines`));
    } else if (!tapeAlphabet.has(group.text)) {
      diags.push(diag(group.loc, `'${group.text}' is not a declared alphabet symbol or blank`));
    }
  } else {
    if (group.elements.length !== tapeCount) {
      diags.push(diag(group.loc, `'${role}' tuple has ${group.elements.length} symbols but tape count is ${tapeCount}`));
    }
    for (const sym of group.elements) {
      if (!tapeAlphabet.has(sym.text)) {
        diags.push(diag(sym.loc, `'${sym.text}' is not a declared alphabet symbol or blank`));
      }
    }
  }
}

function checkMoveGroup(group: Group, tapeCount: number, diags: SemanticDiagnostic[]): void {
  if (group.kind === "symbol") {
    if (tapeCount > 1) {
      diags.push(diag(group.loc, `'move' requires a tuple of ${tapeCount} directions for multi-tape machines`));
    } else if (!isValidDirection(group.text)) {
      diags.push(diag(group.loc, `'${group.text}' is not a valid direction (use L, R, or S)`));
    }
  } else {
    if (group.elements.length !== tapeCount) {
      diags.push(diag(group.loc, `'move' tuple has ${group.elements.length} directions but tape count is ${tapeCount}`));
    }
    for (const sym of group.elements) {
      if (!isValidDirection(sym.text)) {
        diags.push(diag(sym.loc, `'${sym.text}' is not a valid direction (use L, R, or S)`));
      }
    }
  }
}

function isValidDirection(text: string): boolean {
  if (text.length === 0) return false;
  for (const ch of text) {
    if (!VALID_DIR_CHARS.has(ch.toLowerCase())) return false;
  }
  return true;
}
