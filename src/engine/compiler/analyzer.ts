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

export interface QuickFix {
  title: string;
  type: "insert-char" | "missing-transitions" | "replace";
  insertLine: number;
  insertOffset?: number;
  insertText: string;
  fromOffset?: number;
  toOffset?: number;
}

export interface SemanticDiagnostic {
  phase: "semantic";
  line: number;
  message: string;
  from: number;
  to: number;
  quickFix?: QuickFix;
  /**
   * Set when the diagnostic describes an *incomplete* machine rather than an
   * illegal one. Halting-by-having-no-rule is a legitimate design (it is how
   * most deciders reject), so tooling must be able to tell "unfinished" from
   * "wrong" without matching on message text.
   */
  code?: "missing-transition";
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
  "nondeterministic",
]);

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

function closestVariant(input: string): string | null {
  const lower = input.toLowerCase();
  let best: string | null = null;
  let bestDist = Infinity;
  for (const v of VALID_VARIANTS) {
    const dist = levenshtein(lower, v);
    if (dist < bestDist) {
      bestDist = dist;
      best = v;
    }
  }
  if (best && bestDist <= 4) return best;
  return null;
}

const VALID_DIR_CHARS: ReadonlySet<string> = new Set(["l", "r", "s"]);

function diag(loc: Loc, message: string): SemanticDiagnostic {
  return { phase: "semantic", line: loc.line, message, from: loc.from, to: loc.to };
}

export function analyze(program: Program): AnalysisResult {
  const diags: SemanticDiagnostic[] = [];

  checkOrdering(program, diags);
  const settingsInfo = validateSettings(program.settings, diags);
  const ctx = validateDeclarations(program.declarations, diags, settingsInfo.variant);
  validateTransitions(program.transitions, ctx, settingsInfo.tapeCount, settingsInfo.variant, diags);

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

const MULTI_TAPE_VARIANTS: ReadonlySet<string> = new Set([
  "multi-tape",
  "multi-tape-multi-step",
]);

function validateSettings(
  settings: Setting[],
  diags: SemanticDiagnostic[],
): { tapeCount: number; tapeCountExplicit: boolean; variant: string | null; tapeCountLoc: Loc | null } {
  let tapeCount = 1;
  let tapeCountExplicit = false;
  let tapeCountLoc: Loc | null = null;
  let variant: string | null = null;
  let variantCount = 0;
  let tapeCountCount = 0;
  let hasVariantDeclaration = false;

  for (const setting of settings) {
    if (setting.kind === "variant") {
      hasVariantDeclaration = true;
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
        const suggestion = closestVariant(setting.args[0].text);
        const msg = suggestion
          ? `unknown variant '${setting.args[0].text}'. Did you mean '${suggestion}'?`
          : `unknown variant '${setting.args[0].text}'`;
        const diagnostic = diag(setting.args[0].loc, msg);
        if (suggestion) {
          diagnostic.quickFix = {
            title: `Replace with '${suggestion}'`,
            type: "replace",
            insertLine: setting.args[0].loc.line,
            insertText: suggestion,
            fromOffset: setting.args[0].loc.from,
            toOffset: setting.args[0].loc.to,
          };
        }
        diags.push(diagnostic);
      } else {
        variant = setting.args[0].text;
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
        tapeCountExplicit = true;
        tapeCountLoc = setting.loc;
      }
    }
  }

  if (!hasVariantDeclaration) {
    diags.push({
      phase: "semantic",
      line: 0,
      message: "'setvariant' is required",
      from: 0,
      to: 0,
    });
  }

  if (variant && MULTI_TAPE_VARIANTS.has(variant) && !tapeCountExplicit) {
    diags.push({
      phase: "semantic",
      line: 0,
      message: `'setvariant(${variant})' requires an explicit 'settapecount'`,
      from: 0,
      to: 0,
    });
  }

  if (variant && !MULTI_TAPE_VARIANTS.has(variant) && tapeCountExplicit && tapeCountLoc) {
    diags.push(diag(tapeCountLoc, `'settapecount' is not valid for variant '${variant}'`));
  }

  return { tapeCount, tapeCountExplicit, variant, tapeCountLoc };
}

interface AnalysisContext {
  states: Map<string, Loc>;
  alphabet: Set<string>;
  blank: string;
  terminalStates: Set<string>;
}

function validateDeclarations(declarations: Declaration[], diags: SemanticDiagnostic[], variant: string | null): AnalysisContext {
  const states = new Map<string, Loc>();
  const alphabet = new Set<string>();
  let blank = BLANK;
  let alphaCount = 0;
  let blankCount = 0;
  const markerRoles = new Map<string, Loc>();
  const stateMarkerRoles = new Map<string, string>();
  const terminalStates = new Set<string>();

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
        const fnName = `make${decl.role}`;
        if (decl.args.length !== 1) {
          diags.push(diag(decl.loc, `'${fnName}' takes exactly 1 argument, got ${decl.args.length}`));
          continue;
        }
        if (decl.role === "init" && markerRoles.has(decl.role)) {
          diags.push(diag(decl.loc, `duplicate '${fnName}' — only one ${decl.role} state is allowed`));
          continue;
        }
        // Variant gating: computational machines use 'makehalt' for halting states,
        // all other variants use 'makeaccept'/'makereject'. These errors deliberately
        // don't 'continue' so the marker is still recorded — skipping would cascade
        // into spurious missing-transition/terminal-state errors.
        if (decl.role === "halt" && variant !== "computational") {
          const diagnostic = diag(decl.loc, `'makehalt' is only valid for the 'computational' variant — use 'makeaccept' or 'makereject'`);
          diagnostic.quickFix = {
            title: "Replace with 'makeaccept'",
            type: "replace",
            insertLine: decl.loc.line,
            insertText: "makeaccept",
            fromOffset: decl.loc.from,
            toOffset: decl.loc.from + fnName.length,
          };
          diags.push(diagnostic);
        } else if ((decl.role === "accept" || decl.role === "reject") && variant === "computational") {
          const diagnostic = diag(decl.loc, `'${fnName}' is not valid for the 'computational' variant — use 'makehalt'`);
          // No quickFix for reject: converting a reject state to halt silently
          // changes machine semantics, unlike accept->halt.
          if (decl.role === "accept") {
            diagnostic.quickFix = {
              title: "Replace with 'makehalt'",
              type: "replace",
              insertLine: decl.loc.line,
              insertText: "makehalt",
              fromOffset: decl.loc.from,
              toOffset: decl.loc.from + fnName.length,
            };
          }
          diags.push(diagnostic);
        }
        const name = decl.args[0];
        if (!states.has(name.name)) {
          diags.push(diag(name.loc, `state '${name.name}' is not declared`));
        } else if (stateMarkerRoles.has(name.name) && stateMarkerRoles.get(name.name) !== decl.role) {
          const existingRole = stateMarkerRoles.get(name.name)!;
          diags.push(diag(name.loc, `state '${name.name}' is already marked as ${existingRole} — cannot also be ${decl.role}`));
        } else {
          stateMarkerRoles.set(name.name, decl.role);
        }
        if (decl.role === "init") markerRoles.set(decl.role, decl.loc);
        if (decl.role === "accept" || decl.role === "reject" || decl.role === "halt") {
          terminalStates.add(name.name);
        }
        break;
      }
    }
  }

  if (alphaCount === 0) {
    diags.push({
      phase: "semantic",
      line: 0,
      message: "'setalpha' is required — declare the input alphabet",
      from: 0,
      to: 0,
    });
  }

  if (blankCount === 0) {
    diags.push({
      phase: "semantic",
      line: 0,
      message: "'setblank' is required — declare the blank symbol",
      from: 0,
      to: 0,
    });
  }

  if (states.size < 2) {
    diags.push({
      phase: "semantic",
      line: 0,
      message: `at least 2 states are required, got ${states.size}`,
      from: 0,
      to: 0,
    });
  }

  return { states, alphabet, blank, terminalStates };
}

function cartesianProduct(symbols: string[], arity: number): string[] {
  if (arity === 1) return symbols;
  const rest = cartesianProduct(symbols, arity - 1);
  const result: string[] = [];
  for (const sym of symbols) {
    for (const tuple of rest) {
      result.push(`${sym},${tuple}`);
    }
  }
  return result;
}

function validateTransitions(
  transitions: Transition[],
  ctx: AnalysisContext,
  tapeCount: number,
  variant: string | null,
  diags: SemanticDiagnostic[],
): void {
  const tapeAlphabet = new Set([...ctx.alphabet, ctx.blank]);
  const seenTransitions = new Map<string, Loc>();
  const stateReadSymbols = new Map<string, Set<string>>();

  for (const trans of transitions) {
    if (!ctx.states.has(trans.from.name)) {
      diags.push(diag(trans.from.loc, `state '${trans.from.name}' is not declared`));
    }
    if (!ctx.states.has(trans.to.name)) {
      diags.push(diag(trans.to.loc, `state '${trans.to.name}' is not declared`));
    }

    if (ctx.terminalStates.has(trans.from.name)) {
      diags.push(diag(trans.from.loc, `terminal state '${trans.from.name}' cannot have outgoing transitions`));
    }

    const readKey = extractGroupKey(trans.read);
    // Nondeterministic machines require several transitions from the same
    // state reading the same symbol, so the duplicate rule only applies to
    // deterministic variants.
    if (variant !== "nondeterministic") {
      const transitionKey = `${trans.from.name}:${readKey}`;
      if (seenTransitions.has(transitionKey)) {
        diags.push(diag(trans.loc, `duplicate transition from '${trans.from.name}' reading '${readKey}'`));
      } else {
        seenTransitions.set(transitionKey, trans.loc);
      }
    }

    if (!stateReadSymbols.has(trans.from.name)) {
      stateReadSymbols.set(trans.from.name, new Set());
    }
    stateReadSymbols.get(trans.from.name)!.add(readKey);

    checkSymbolGroup(trans.read, tapeAlphabet, tapeCount, "read", diags);
    checkSymbolGroup(trans.write, tapeAlphabet, tapeCount, "write", diags);
    checkMoveGroup(trans.move, tapeCount, diags);
  }

  for (const stateName of ctx.states.keys()) {
    if (ctx.terminalStates.has(stateName)) continue;

    const readSymbols = stateReadSymbols.get(stateName) || new Set<string>();
    const requiredKeys = tapeCount === 1
      ? [...tapeAlphabet]
      : cartesianProduct([...tapeAlphabet], tapeCount);
    const missingKeys = requiredKeys.filter(k => !readSymbols.has(k));

    if (missingKeys.length > 0) {
      const stateLoc = ctx.states.get(stateName)!;
      diags.push({
        ...diag(stateLoc, `state '${stateName}' is missing transitions for: ${missingKeys.join(", ")}`),
        code: "missing-transition",
      });
    }
  }
}

function extractGroupKey(group: Group): string {
  if (group.kind === "symbol") {
    return group.text;
  }
  return group.elements.map(e => e.text).join(",");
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
