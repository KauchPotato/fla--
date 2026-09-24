import { BLANK } from "./types";
import type { TuringMachine } from "./types";

/**
 * Validating machines against the Computational TM definition
 * M = (Q, Γ, Δ, δ, q_init, q_halt):
 *   - δ is a finite set of instructions q_i, s_n → q_j, s_m, D
 *   - D ∈ {L, R} (no stay)
 *   - for all q ∈ Q \ {q_halt} and all s ∈ Δ there is exactly one instruction
 *
 * Note on the definition: rule δ.2 restricts s_n, s_m to Γ while rule δ.4
 * quantifies over s ∈ Δ. Since ␣ ∈ Δ \ Γ, instructions must be able to read
 * and write tape symbols outside Γ, otherwise totality on Δ is impossible.
 * We therefore treat read/write symbols as ranging over
 * Δ = Γ ∪ {␣} ∪ symbols used in δ.
 */

/** Effective tape alphabet: input alphabet ∪ blank ∪ symbols used in δ. */
export function tapeAlphabetOf(machine: TuringMachine): string[] {
  const symbols = new Set<string>([
    ...(machine.inputAlphabet ?? []),
    ...(machine.tapeAlphabet ?? []),
    BLANK,
  ]);
  for (const t of machine.transitions) {
    for (const s of t.input) symbols.add(s);
    for (const s of t.output) symbols.add(s);
  }
  symbols.delete("");
  return [...symbols];
}

export function validateComputational(machine: TuringMachine): string[] {
  const errors: string[] = [];
  const states = machine.states;
  const transitions = machine.transitions;
  const labelOf = (id: string) =>
    states.find((s) => s.id === id)?.label ?? id;

  if (states.length === 0) {
    return ["Machine has no states"];
  }

  const startStates = states.filter((s) => s.isStart);
  if (startStates.length !== 1) {
    errors.push("Exactly one initial state q_init is required");
  }

  const haltStates = states.filter((s) => s.isHalt);
  if (haltStates.length !== 1) {
    errors.push("Exactly one halt state q_halt is required");
  }
  const haltId = haltStates[0]?.id;

  for (const s of states) {
    if (s.isAccept) {
      errors.push(`State ${s.label} is marked accept — computational machines have no accept state`);
    }
    if (s.isReject) {
      errors.push(`State ${s.label} is marked reject — computational machines have no reject state`);
    }
  }

  // Q ∩ Γ = ∅ (states and input symbols must be disjoint sets)
  for (const s of states) {
    if ((machine.inputAlphabet ?? []).includes(s.label)) {
      errors.push(`State label ${s.label} collides with an input symbol (Q ∩ Γ must be ∅)`);
    }
  }

  // D ∈ {L, R}
  for (const t of transitions) {
    const move = t.direction[0] ?? "";
    if (move !== "L" && move !== "R") {
      errors.push(
        `Instruction ${labelOf(t.curr_state)}, ${t.input[0]} → ${labelOf(t.next_state)} uses move "${move}" — only L or R are allowed`,
      );
    }
  }

  // Transitions out of q_halt never fire (the machine halts on entry)
  for (const t of transitions) {
    if (t.curr_state === haltId) {
      errors.push(
        `Instruction at ${labelOf(t.curr_state)} is unreachable — the machine halts when it enters q_halt`,
      );
    }
  }

  // Determinism: at most one instruction per (q, s)
  const seen = new Map<string, string[]>();
  for (const t of transitions) {
    if (t.curr_state === haltId) continue;
    const key = `${t.curr_state}|${t.input[0] ?? BLANK}`;
    const list = seen.get(key) ?? [];
    list.push(t.id);
    seen.set(key, list);
  }
  for (const [key, ids] of seen) {
    if (ids.length > 1) {
      const sep = key.indexOf("|");
      errors.push(
        `Nondeterministic: state ${labelOf(key.slice(0, sep))} has ${ids.length} instructions for symbol ${key.slice(sep + 1)}`,
      );
    }
  }

  // Totality: every (q, s) with q ≠ q_halt needs exactly one instruction
  const delta = tapeAlphabetOf(machine);
  for (const s of states) {
    if (s.id === haltId) continue;
    for (const symbol of delta) {
      const key = `${s.id}|${symbol}`;
      if (!seen.has(key)) {
        errors.push(
          `Missing instruction: no transition for state ${s.label} on symbol ${symbol}`,
        );
      }
    }
  }

  return errors;
}
