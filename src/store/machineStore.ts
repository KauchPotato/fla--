import { createStore, produce } from "solid-js/store";
import { createSignal } from "solid-js";
import type { State, Transition } from "../engine/types";
import turingParser from "../engine/parser";
import { generateCode } from "./codegen";

export interface MachineData {
  states: State[];
  transitions: Transition[];
  inputAlphabet: string[];
  tapeAlphabet: string[];
  blank: string;
  variant: string;
  tapeCount: number;
}

const defaultMachine: MachineData = {
  states: [],
  transitions: [],
  inputAlphabet: [],
  tapeAlphabet: ["_", "0", "1"],
  blank: "_",
  variant: "deterministic",
  tapeCount: 1,
};

// --- Store ---
const [machine, setMachine] = createStore<MachineData>(defaultMachine);

// Source text lives in the store (like the shared version)
const [source, setSource] = createSignal<string>("");
const [parseError, setParseError] = createSignal<string | null>(null);

// --- Helpers ---

function isValidMove(v: string): v is "L" | "R" {
  return v === "L" || v === "R";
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
    machine.blank
  );
  setSource(code);
  setParseError(null);
}

/** Parse code text → update machine. Leaves machine untouched on error. */
function updateFromSource(text: string) {
  setSource(text);

  if (text.trim() === "") {
    setParseError(null);
    return;
  }

  try {
    const result = turingParser(text);
    if (!result || !result.TM) {
      setParseError("Could not parse code. Check your syntax.");
      return;
    }

    const tm = result.TM;
    const errors: string[] = [];

    // WORKAROUND: The parser overwrites transitions on each makeTransitions call.
    // Extract ALL transition lines from the code and parse them manually.
    const allTransitions: any[] = [];
    const lines = text.split(";").map(l => l.trim()).filter(Boolean);
    for (const line of lines) {
      const match = line.match(/makeTransitions\((.+)\)/i);
      if (match && match[1]) {
        // Parse each transition: e.g. "q0/0->q1/0/R"
        const parts = match[1].split(",");
        for (const part of parts) {
          const trimmed = part.trim();
          if (!trimmed.includes("->")) continue;
          const [curr, next] = trimmed.split("->");
          const [q0, s0] = curr.split("/");
          const [q1, s1, dir] = next.split("/");
          if (q0 && s0 && q1 && s1 && dir) {
            allTransitions.push({
              curr_state: q0.trim(),
              input: s0.trim(),
              next_state: q1.trim(),
              output: s1.trim(),
              direction: dir.trim(),
            });
          }
        }
      }
    }
    // Override the parser's transitions with our complete list
    tm.transitions = allTransitions;

    // Preserve positions of existing states by label
    const posMap = new Map<string, { x: number; y: number }>();
    for (const s of machine.states) {
      posMap.set(s.label, { x: s.x, y: s.y });
    }

    // Deduplicate state labels
    const rawStates = tm.states || [];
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

    const newStates: State[] = uniqueStates.map((s: any, i: number) => {
      const existing = posMap.get(s.label);
      return {
        id: String(i),
        label: s.label,
        x: existing ? existing.x : 100 + (i % 5) * 150,
        y: existing ? existing.y : 100 + Math.floor(i / 5) * 150,
        isStart: s.isStart || false,
        isAccept: s.isAccept || false,
        isReject: s.isReject || false,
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
    for (const t of tm.transitions || []) {
      const currId = labelToId.get(t.curr_state);
      const nextId = labelToId.get(t.next_state);
      if (!currId || !nextId) {
        skipped++;
        continue;
      }

      const sanitizedInput = sanitizeSymbol(t.input);
      const sanitizedOutput = sanitizeSymbol(t.output);
      const direction = isValidMove(t.direction) ? t.direction : "R";

      if (
        validIds.has(currId) &&
        validIds.has(nextId) &&
        sanitizedInput.length <= 1 &&
        sanitizedOutput.length <= 1
      ) {
        newTransitions.push({
          id: String(newTransitions.length),
          curr_state: currId,
          input: sanitizedInput,
          next_state: nextId,
          output: sanitizedOutput,
          direction,
        });
      } else {
        skipped++;
      }
    }

    // Warnings
    if (newStates.length > 0 && !newStates.some((s) => s.isStart)) {
      errors.push("No start state defined");
    }
    if (newStates.length > 0 && !newStates.some((s) => s.isAccept)) {
      errors.push("No accept state defined");
    }
    if (skipped > 0) {
      errors.push(`${skipped} invalid transition(s) ignored`);
    }

    // Apply to store
    setMachine(
      produce((m) => {
        m.states = newStates;
        m.transitions = newTransitions;
        m.inputAlphabet = tm.inputAlphabet || [];
        m.tapeAlphabet = tm.tapeAlphabet || ["_"];
        m.blank = (tm as any).blank || "_";
        m.variant = "deterministic";
        m.tapeCount = 1;
      })
    );

    if (errors.length > 0) {
      setParseError(errors.join(" | "));
    } else {
      setParseError(null);
    }
  } catch (err) {
    setParseError("Parse error. Keep editing or fix syntax.");
    // Machine stays untouched — last valid state preserved
  }
}

// --- Mutation functions (all call resync) ---

function addState(state: State) {
  setMachine(produce((m) => { m.states.push(state); }));
  resync();
}

function updateState(id: string, updates: Partial<State>) {
  setMachine(
    produce((m) => {
      const idx = m.states.findIndex((st) => st.id === id);
      if (idx !== -1) Object.assign(m.states[idx], updates);
    })
  );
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
  setMachine(produce((m) => { m.transitions.push(transition); }));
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
      }));
      m.transitions = data.transitions.map((t) => ({
        id: t.id,
        curr_state: t.curr_state,
        input: t.input,
        next_state: t.next_state,
        output: t.output,
        direction: t.direction,
      }));
      m.inputAlphabet = data.inputAlphabet || [];
      m.tapeAlphabet = data.tapeAlphabet || ["_"];
      m.blank = data.blank || "_";
      m.variant = data.variant || "deterministic";
      m.tapeCount = data.tapeCount ?? 1;
    })
  );
  resync();
}

function generateId(): string {
  return Date.now().toString(36) + Math.random().toString(36).substr(2);
}

export {
  machine,
  source,
  parseError,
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
  generateId,
};
