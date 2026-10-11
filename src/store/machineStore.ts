import { createStore, produce } from "solid-js/store";
import { createSignal } from "solid-js";
import type { State, Transition, Variant } from "../engine/types";
import { BLANK } from "../engine/types";
import { parse as parseMachineSource } from "../engine/compiler/parser";
import { assemble } from "../engine/compiler/assembler";
import type { Group, Program } from "../engine/compiler/ast";
import { generateCode } from "./codegen";
import {
  isValidMoveSequence,
  normalizeTransition,
  normalizeVariant,
  isMultiTapeVariant,
  isComputationalVariant,
} from "../engine/tmUtils";
import { validateComputational } from "../engine/computational";
import type { CollabSession } from "../collab/collabSession";

export interface MachineData {
  states: State[];
  transitions: Transition[];
  inputAlphabet: string[];
  tapeAlphabet: string[];
  blank: string;
  variant: Variant;
  tapeCount: number;
}

const defaultMachine: MachineData = {
  states: [],
  transitions: [],
  inputAlphabet: [],
  tapeAlphabet: ["_", "0", "1"],
  blank: "_",
  variant: "single-tape",
  tapeCount: 1,
};

// --- Store ---
const [machine, setMachine] = createStore<MachineData>(defaultMachine);

const [source, setSource] = createSignal<string>("");
const [parseError, setParseError] = createSignal<string | null>(null);
const [smartModel, setSmartModelRaw] = createSignal(
  typeof localStorage !== "undefined" ? localStorage.getItem("ai-smart-model") !== "false" : true
);

function setSmartModel(val: boolean) {
  setSmartModelRaw(val);
  localStorage.setItem("ai-smart-model", String(val));
}

// Current user ID for tracking who created states/transitions
const [currentUserId, setCurrentUserId] = createSignal<string | null>(null);

// Collab session for broadcasting state positions
const [collabSession, setCollabSession] = createSignal<CollabSession | null>(null);

// --- Helpers ---

function effectiveTapeCount(variant: Variant, tapeCount: number): number {
  if (isMultiTapeVariant(variant)) return Math.max(2, tapeCount);
  return 1;
}

function sanitizeSymbol(s: string): string {
  if (!s || s.length === 0) return "_";
  if (s.length > 1) return s[0];
  return s;
}

/** Serialize current machine → code text and update source */
function resync() {
  const code = generateCode(
    [...machine.states],
    [...machine.transitions],
    [...machine.inputAlphabet],
    machine.blank,
    machine.variant,
    machine.tapeCount
  );
  setSource(code);
  setParseError(null);
}

type ParsedState = Pick<State, "label" | "isStart" | "isAccept" | "isReject" | "isHalt">;

interface ParsedMachine {
  states: ParsedState[];
  transitions: Pick<Transition, "curr_state" | "next_state" | "input" | "output" | "direction">[];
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

// --- Assembly toggle: old inline builder vs. new assembler stage ---
// The compiler pipeline is lexer -> parser -> analyzer -> assembler. The new
// assembler (engine/compiler/assembler.ts) does the same Program ->
// ParsedMachine flattening as machineFromProgram below; both produce
// identical output, and the label->id mapping, symbol sanitization and tape
// alphabet computation in updateFromSource stay shared either way.
// Flip USE_NEW_ASSEMBLER to false to fall back to the old inline builder.
// Code-level switch only (no UI) — flipped true now that the assembler has
// soaked; machineFromProgram is kept around as a fallback for now.
const USE_NEW_ASSEMBLER = true;

function machineFromProgram(program: Program): ParsedMachine {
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

  const states: ParsedState[] = [];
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

/** Parse code text → update machine. Leaves machine untouched on error. */
function updateFromSource(text: string, skipResync = false) {
  setSource(text);

  if (text.trim() === "") {
    setParseError(null);
    return;
  }

  try {
    const result = parseMachineSource(text);
    const errors: string[] = [];

    // Collect diagnostics but don't block diagram building
    if (result.diagnostics.length > 0) {
      errors.push(...result.diagnostics.map((diagnostic) =>
        `Line ${diagnostic.line}: ${diagnostic.message}`,
      ));
    }

    const assembled = assemble(result.program);
    const tm: ParsedMachine = USE_NEW_ASSEMBLER
      ? assembled
      : machineFromProgram(result.program);
    // Old pipeline active: assembler output is logged for inspection only.
    if (!USE_NEW_ASSEMBLER) console.log("[assembler]", assembled);

    const variant = normalizeVariant(tm.variant || "single-tape");
    const tapeCount = effectiveTapeCount(variant, tm.tapeCount || 1);

    // Preserve positions of existing states by label
    const posMap = new Map<string, { x: number; y: number }>();
    for (const s of machine.states) {
      posMap.set(s.label, { x: s.x, y: s.y });
    }

    // Deduplicate state labels
    const rawStates = tm.states;
    const labelSet = new Set<string>();
    const uniqueStates: any[] = [];
    for (const s of rawStates) {
      if (!s.label || s.label.trim() === "") {
        errors.push("Empty state label found");
        continue;
      }
      if (labelSet.has(s.label)) {
        errors.push(`Duplicate state label: ${s.label}`);
        continue;
      }
      labelSet.add(s.label);
      uniqueStates.push(s);
    }

    // During collab the shared position map is authoritative (it covers
    // positions synced before this client joined); fall back to local positions
    const remotePositions = collabSession()?.getStatePositions();

    const newStates: State[] = uniqueStates.map((s: any, i: number) => {
      const pos = remotePositions?.get(s.label) ?? posMap.get(s.label);
      return {
        id: String(i),
        label: s.label,
        x: pos ? pos.x : 100 + (i % 5) * 150,
        y: pos ? pos.y : 100 + Math.floor(i / 5) * 150,
        isStart: s.isStart || false,
        isAccept: s.isAccept || false,
        isReject: s.isReject || false,
        isHalt: s.isHalt || false,
      };
    });

    // Map labels → IDs for transitions
    const labelToId = new Map<string, string>();
    for (const s of newStates) {
      labelToId.set(s.label, s.id);
    }
    const validIds = new Set(newStates.map((s) => s.id));

    // Filter & sanitize transitions
    const newTransitions: Transition[] = [];
    let skipped = 0;
    for (const t of tm.transitions) {
      const currId = labelToId.get(t.curr_state);
      const nextId = labelToId.get(t.next_state);
      if (!currId || !nextId) {
        skipped++;
        continue;
      }

      const normalized = normalizeTransition(t, tapeCount);

      // Sanitize symbols to single characters
      for (let i = 0; i < tapeCount; i++) {
        normalized.input[i] = sanitizeSymbol(normalized.input[i]);
        normalized.output[i] = sanitizeSymbol(normalized.output[i]);
      }

      // Validate move sequences
      for (let i = 0; i < tapeCount; i++) {
        if (!isValidMoveSequence(normalized.direction[i])) {
          normalized.direction[i] = "S";
        }
      }

      if (
        validIds.has(currId) &&
        validIds.has(nextId) &&
        normalized.input.every((s) => s.length <= 1) &&
        normalized.output.every((s) => s.length <= 1)
      ) {
        newTransitions.push({
          ...normalized,
          id: String(newTransitions.length),
          curr_state: currId,
          next_state: nextId,
        });
      } else {
        skipped++;
      }
    }

    // Warnings
    if (newStates.length > 0 && !newStates.some((s) => s.isStart)) {
      errors.push("No start state defined");
    }
    if (isComputationalVariant(variant)) {
      if (newStates.length > 0 && !newStates.some((s) => s.isHalt)) {
        errors.push("No halt state defined");
      }
    } else if (newStates.length > 0 && !newStates.some((s) => s.isAccept)) {
      errors.push("No accept state defined");
    }
    if (skipped > 0) {
      errors.push(`${skipped} invalid transition(s) ignored`);
    }

    const tapeAlphaSet = new Set<string>([tm.blank, ...tm.inputAlphabet]);
    for (const transition of newTransitions) {
      for (const symbol of transition.input) tapeAlphaSet.add(symbol);
      for (const symbol of transition.output) tapeAlphaSet.add(symbol);
    }
    const tapeAlphabet = Array.from(tapeAlphaSet);

    // Apply to store
    setMachine(
      produce((m) => {
        m.states = newStates;
        m.transitions = newTransitions;
        m.inputAlphabet = tm.inputAlphabet;
        m.tapeAlphabet = tapeAlphabet;

        m.blank = tm.blank || BLANK;
        m.variant = variant;
        m.tapeCount = tapeCount;
      })
    );

    if (isComputationalVariant(variant)) {
      errors.push(
        ...validateComputational({
          states: newStates,
          transitions: newTransitions,
          tape: [],
          inputAlphabet: tm.inputAlphabet,
          tapeAlphabet,
          variant,
          tapeCount,
        })
      );
    }

    if (errors.length > 0) {
      setParseError(errors.join(" | "));
    } else {
      setParseError(null);
    }

    // Only resync if not skipping (e.g., when called from collab updates)
    if (!skipResync) {
      resync();
    }
  } catch (err) {
    setParseError("Parse error. Keep editing or fix syntax.");
  }
}

// --- Mutation functions (all call resync) ---

function addState(state: State) {
  const userId = currentUserId();
  if (userId && !state.createdBy) {
    state = { ...state, createdBy: userId };
  }
  setMachine(
    produce((m) => {
      m.states.push(state);
    })
  );

  // Broadcast initial position via collab
  const session = collabSession();
  if (session) {
    session.updateStatePosition(state.label, state.x, state.y);
  }

  resync();
}

function updateState(id: string, updates: Partial<State>) {
  setMachine(
    produce((m) => {
      const idx = m.states.findIndex((st) => st.id === id);
      if (idx !== -1) Object.assign(m.states[idx], updates);
    })
  );

  // Broadcast position changes via collab
  const session = collabSession();
  if (session && (updates.x !== undefined || updates.y !== undefined)) {
    const state = machine.states.find(s => s.id === id);
    if (state) {
      const x = updates.x ?? state.x;
      const y = updates.y ?? state.y;
      session.updateStatePosition(state.label, x, y);
    }
  }

  resync();
}

function removeState(id: string) {
  setMachine(
    produce((m) => {
      m.states = m.states.filter((st) => st.id !== id);
      m.transitions = m.transitions.filter(
        (t) => t.curr_state !== id && t.next_state !== id
      );
    })
  );
  resync();
}

function addTransition(transition: Transition) {
  const userId = currentUserId();
  if (userId && !transition.createdBy) {
    transition = { ...transition, createdBy: userId };
  }
  setMachine(
    produce((m) => {
      m.transitions.push(transition);
    })
  );
  resync();
}

function updateTransition(id: string, updates: Partial<Transition>) {
  setMachine(
    produce((m) => {
      const idx = m.transitions.findIndex((t) => t.id === id);
      if (idx !== -1) Object.assign(m.transitions[idx], updates);
    })
  );
  resync();
}

function removeTransition(id: string) {
  setMachine(
    produce((m) => {
      m.transitions = m.transitions.filter((t) => t.id !== id);
    })
  );
  resync();
}

/** Apply saved diagram positions by label; positions are not part of the code text, so no resync */
function applyStatePositions(positions: Map<string, { x: number; y: number }>) {
  setMachine(
    produce((m) => {
      for (const s of m.states) {
        const p = positions.get(s.label);
        if (p) {
          s.x = p.x;
          s.y = p.y;
        }
      }
    })
  );
}

/** Load a complete machine snapshot directly (e.g. from a saved JSON file).
 *  Sets the store atomically — positions, transitions, and all metadata are
 *  preserved without going through the code-text roundtrip. */
function loadMachine(data: {
  states: State[];
  transitions: Transition[];
  inputAlphabet?: string[];
  tapeAlphabet?: string[];
  blank?: string;
  variant?: string;
  tapeCount?: number;
}) {
  const variant = normalizeVariant(data.variant || "single-tape");
  const tapeCount = effectiveTapeCount(variant, data.tapeCount ?? 1);
  const blank = data.blank || "_";
  const inputAlphabet = data.inputAlphabet || [];

  // Compute tape alphabet if not provided or empty
  let tapeAlphabet = data.tapeAlphabet || [];
  if (tapeAlphabet.length === 0) {
    const tapeAlphaSet = new Set<string>([blank, ...inputAlphabet]);
    for (const t of data.transitions || []) {
      const input = Array.isArray(t.input) ? t.input : [t.input];
      const output = Array.isArray(t.output) ? t.output : [t.output];
      for (const sym of input) tapeAlphaSet.add(sym);
      for (const sym of output) tapeAlphaSet.add(sym);
    }
    tapeAlphabet = Array.from(tapeAlphaSet);
  }

  setMachine(
    produce((m) => {
      m.states = data.states.map((s) => ({
        id: s.id,
        label: s.label,
        x: typeof s.x === "number" ? s.x : 0,
        y: typeof s.y === "number" ? s.y : 0,
        isStart: s.isStart || false,
        isAccept: s.isAccept || false,
        isReject: s.isReject || false,
        isHalt: s.isHalt || false,
      }));
      m.transitions = data.transitions.map((t: any) => {
        const input = Array.isArray(t.input) ? t.input : [t.input];
        const output = Array.isArray(t.output) ? t.output : [t.output];
        const direction = Array.isArray(t.direction) ? t.direction : [t.direction];
        return normalizeTransition({ ...t, input, output, direction }, tapeCount);
      });
      m.inputAlphabet = inputAlphabet;
      m.tapeAlphabet = tapeAlphabet;
      m.blank = blank;
      m.variant = variant;
      m.tapeCount = tapeCount;
    })
  );
  resync();
}

function setVariant(variant: Variant) {
  setMachine(
    produce((m) => {
      m.variant = variant;
      const newTapeCount = effectiveTapeCount(variant, m.tapeCount);
      if (newTapeCount !== m.tapeCount) {
        m.tapeCount = newTapeCount;
        m.transitions = m.transitions.map((t) =>
          normalizeTransition(t, newTapeCount)
        );
      }
    })
  );
  if (source().trim() === "") {
    resync();
    return;
  }
  // Patch the settings lines in place instead of resync(): regenerating the
  // file would wipe comments and the #tests section, which live only in the
  // source text.
  const variantLine = `setVariant(${variant});`;
  const tapeCountLine = `setTapeCount(${machine.tapeCount});`;
  const isVariantLine = (line: string) => /^\s*setvariant\s*\(/i.test(line);
  const isTapeCountLine = (line: string) => /^\s*settapecount\s*\(/i.test(line);
  const out: string[] = [];
  let variantWritten = false;
  let tapeCountWritten = false;
  for (const line of source().split("\n")) {
    if (isVariantLine(line)) {
      if (!variantWritten) {
        out.push(variantLine);
        variantWritten = true;
      }
      continue;
    }
    if (isTapeCountLine(line)) {
      if (isMultiTapeVariant(variant) && !tapeCountWritten) {
        out.push(tapeCountLine);
        tapeCountWritten = true;
      }
      continue;
    }
    out.push(line);
  }
  if (!variantWritten) {
    out.unshift(variantLine);
    variantWritten = true;
  }
  if (isMultiTapeVariant(variant) && !tapeCountWritten) {
    out.splice(out.findIndex(isVariantLine) + 1, 0, tapeCountLine);
  }
  setSource(out.join("\n"));
}

function setTapeCount(tapeCount: number) {
  const newTapeCount = isMultiTapeVariant(machine.variant)
    ? Math.max(2, tapeCount)
    : 1;
  if (newTapeCount === machine.tapeCount) return;

  setMachine(
    produce((m) => {
      m.tapeCount = newTapeCount;
      m.transitions = m.transitions.map((t) =>
        normalizeTransition(t, newTapeCount)
      );
    })
  );
  // Same reasoning as setVariant: patch the line, don't regenerate the file.
  if (source().trim() === "") {
    resync();
    return;
  }
  const lines = source().split("\n");
  const tapeCountLine = `setTapeCount(${newTapeCount});`;
  const idx = lines.findIndex((line) => /^\s*settapecount\s*\(/i.test(line));
  if (idx !== -1) {
    lines[idx] = tapeCountLine;
  } else {
    const variantIdx = lines.findIndex((line) => /^\s*setvariant\s*\(/i.test(line));
    lines.splice(variantIdx !== -1 ? variantIdx + 1 : 0, 0, tapeCountLine);
  }
  setSource(lines.join("\n"));
}

function generateId(): string {
  return Date.now().toString(36) + Math.random().toString(36).substr(2);
}

export {
  machine,
  source,
  parseError,
  smartModel,
  setSmartModel,
  currentUserId,
  setCurrentUserId,
  collabSession,
  setCollabSession,
  updateFromSource,
  resync,
  addState,
  updateState,
  removeState,
  addTransition,
  updateTransition,
  removeTransition,
  applyStatePositions,
  loadMachine,
  setVariant,
  setTapeCount,
  generateId,
};
