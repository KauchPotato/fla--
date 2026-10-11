// Server-side puzzle construction. An admin supplies a machine and some inputs;
// everything else — the expected tapes, the observation cases, the starter DSL
// with transitions removed — is generated here, because hand-written answers
// drift from the machine they describe.
//
// Also holds the two checks that decide whether a "fill the table" puzzle is
// actually a puzzle: every hidden transition must fire in some recorded run, and
// no two hidden transitions may answer the same (state, symbol). Without them
// the blanks are decoration, or the puzzle has several right answers.
import { parse } from "~/engine/compiler/parser";
import { analyze } from "~/engine/compiler/analyzer";
import { assemble } from "~/engine/compiler/assembler";
import { BLANK } from "~/engine/types";
import type { Configuration, State, Transition, TuringMachine } from "~/engine/types";
import { finalizeProgram } from "~/engine/programMachine";
import { run } from "~/engine/simulator";
import { resultClass } from "~/engine/marker";
import { gradeAgainstProblem, parseSubmittedMachine, MAX_CUTOFF } from "~/engine/grader";
import { trimTape } from "~/engine/tapeText";
import { runProbe, validateProbeInput, type AnswerSlot } from "~/engine/trace";
import type { ProblemCase, ProblemDefinition } from "~/engine/problemTypes";
import { generateCode } from "~/store/codegen";
import type { MachineData } from "~/store/machineStore";

/** A machine plus the blank it was written with, for round-tripping to DSL. */
export interface ReferenceMachine extends TuringMachine {
  blank: string;
}

export interface CompileResult {
  machine: ReferenceMachine | null;
  /** Fatal: this source cannot be a puzzle's reference machine. */
  errors: string[];
  /** Non-fatal: states with no rule for some symbol. A blanked starter is
   *  supposed to have these — that is the puzzle. */
  warnings: string[];
}

function parseErrors(dsl: string): string[] {
  return parse(dsl).diagnostics.map((d) => `Line ${d.line}: ${d.message}`);
}

function analyseSource(dsl: string): { fatal: string[]; incomplete: string[] } {
  const { program, diagnostics } = parse(dsl);
  const fatal = diagnostics.map((d) => `Line ${d.line}: ${d.message}`);
  const incomplete: string[] = [];
  for (const d of analyze(program).diagnostics) {
    const text = `Line ${d.line ?? "?"}: ${d.message}`;
    if (d.code === "missing-transition") incomplete.push(text);
    else fatal.push(text);
  }
  return { fatal, incomplete };
}

/** DSL text → id-based machine, plus the fatal/warning split described above. */
export function machineFromSource(dsl: string): CompileResult {
  const { fatal, incomplete } = analyseSource(dsl);
  if (fatal.length) return { machine: null, errors: fatal, warnings: incomplete };

  const { program } = parse(dsl);
  const finalized = finalizeProgram(assemble(program));
  return {
    machine: {
      states: finalized.states,
      transitions: finalized.transitions,
      tape: [],
      inputAlphabet: finalized.inputAlphabet,
      tapeAlphabet: finalized.tapeAlphabet,
      variant: finalized.variant,
      tapeCount: finalized.tapeCount,
      blank: finalized.blank,
    },
    errors: finalized.errors,
    warnings: incomplete,
  };
}

/** A stored/JSON machine (the shape `serializeMachine` writes). */
export function machineFromJson(raw: unknown): CompileResult {
  const parsed = parseSubmittedMachine(raw);
  if (!parsed.machine) return { machine: null, errors: parsed.errors, warnings: [] };
  const blank = raw && typeof raw === "object" && typeof (raw as any).blank === "string"
    ? (raw as any).blank
    : BLANK;
  return { machine: { ...parsed.machine, blank }, errors: [], warnings: [] };
}

const stateLabel = (owner: { states: State[] }, id: string) =>
  owner.states.find((s) => s.id === id)?.label ?? id;

/** Label-based identity of a rule, so a machine can be compared to its own DSL. */
function transitionKeys(owner: { states: State[] }, transitions: Transition[]): string[] {
  return transitions
    .map((t) =>
      [
        stateLabel(owner, t.curr_state),
        stateLabel(owner, t.next_state),
        t.input.join(","),
        t.output.join(","),
        t.direction.join(","),
      ].join("|"),
    )
    .sort();
}

/** `q0, 0 → q1, 1, R` — what the admin sees next to a hide-this checkbox. */
export function describeTransition(machine: TuringMachine, transition: Transition): string {
  const read = transition.input.join(",");
  const write = transition.output.join(",");
  const move = transition.direction.join(",");
  return `${stateLabel(machine, transition.curr_state)}, ${read} → ${stateLabel(machine, transition.next_state)}, ${write}, ${move}`;
}

/**
 * Which transitions each recorded run actually uses. `step()` stores the id it
 * fired, so coverage is measured rather than assumed.
 */
export function transitionsUsedBy(machine: TuringMachine, inputs: string[]): Set<string> {
  const used = new Set<string>();
  for (const input of inputs) {
    const result = run(machine, input, MAX_CUTOFF);
    for (const config of result.configurations) {
      if (config.lastTransitionId) used.add(config.lastTransitionId);
    }
  }
  return used;
}

function tapeOf(config: Configuration): string {
  return config.tapes.map((t) => trimTape(t.content).join("")).join("|");
}

export interface SlotGeneration {
  slots: AnswerSlot[];
  errors: string[];
}

/**
 * Black box: run the hidden machine on each admin input and store what it did.
 * A run that never halts is rejected — "guess the tape of a machine that does
 * not stop" is not a puzzle, and it would also make the probe expensive.
 */
export function generateSlots(machine: TuringMachine, inputs: string[]): SlotGeneration {
  const slots: AnswerSlot[] = [];
  const errors: string[] = [];
  const seen = new Set<string>();

  inputs.forEach((raw, index) => {
    const invalid = validateProbeInput(raw);
    if (invalid) {
      errors.push(`input ${index + 1}: ${invalid}`);
      return;
    }
    if (seen.has(raw)) {
      errors.push(`input ${index + 1} ("${raw || "(empty)"}") is repeated`);
      return;
    }
    seen.add(raw);

    const probe = runProbe(machine, raw);
    if (probe.cutoff) {
      errors.push(`input "${raw || "(empty)"}" does not halt within ${MAX_CUTOFF} steps`);
      return;
    }
    slots.push({ input: raw, expectedTape: probe.tape, expected: probe.result });
  });

  if (inputs.length === 0) errors.push("a black box puzzle needs at least one input to predict");
  if (inputs.length > 8) errors.push("a black box puzzle may ask for at most 8 predictions");
  return { slots, errors };
}

export interface BuildGeneration {
  cases: ProblemCase[];
  starterSource: string;
  errors: string[];
  warnings: string[];
}

/**
 * Fill the table: recorded observations become public cases (the behaviour the
 * player is shown), extra inputs become private cases (the actual grading), and
 * the starter is the reference machine with `hiddenRefs` transitions removed.
 */
export function generateBuildPuzzle(
  machine: ReferenceMachine,
  options: {
    publicInputs: string[];
    privateInputs?: string[];
    hiddenRefs: string[];
  },
): BuildGeneration {
  const errors: string[] = [];
  const warnings: string[] = [];

  const publicInputs = options.publicInputs;
  const privateInputs = options.privateInputs ?? [];
  if (publicInputs.length === 0) errors.push("a build puzzle needs at least one shown observation");
  if (publicInputs.length + privateInputs.length > 20) {
    errors.push("a daily puzzle may carry at most 20 observations");
  }

  const ids = new Set(machine.transitions.map((t) => t.id));
  const unknownRefs = options.hiddenRefs.filter((ref) => !ids.has(ref));
  if (unknownRefs.length) {
    errors.push(`hidden transition(s) not in the machine: ${unknownRefs.join(", ")}`);
  }

  const cases: ProblemCase[] = [];
  const allInputs = [...publicInputs, ...privateInputs];
  for (const [index, input] of allInputs.entries()) {
    const invalid = validateProbeInput(input);
    if (invalid) {
      errors.push(`observation ${index + 1}: ${invalid}`);
      continue;
    }
    const result = run(machine, input, MAX_CUTOFF);
    const finalConfig = result.configurations[result.configurations.length - 1];
    if (!finalConfig.halted) {
      errors.push(`observation "${input || "(empty)"}" does not halt within ${MAX_CUTOFF} steps`);
      continue;
    }
    cases.push({
      id: String(index + 1),
      name: `${input || "(empty)"} → ${tapeOf(finalConfig)}`,
      input,
      expectedOutput: tapeOf(finalConfig),
      expected: resultClass(machine, finalConfig, false),
      cutoff: 0,
      visibility: index < publicInputs.length ? "public" : "private",
    });
  }

  if (errors.length) {
    return { cases: [], starterSource: "", errors, warnings };
  }

  // Coverage: a hidden transition that never fires is a blank nobody needs.
  const used = transitionsUsedBy(machine, allInputs);
  for (const ref of options.hiddenRefs) {
    if (!used.has(ref)) {
      const transition = machine.transitions.find((t) => t.id === ref);
      warnings.push(
        transition
          ? `hidden transition (${describeTransition(machine, transition)}) never fires in any observation — the blank is decoration`
          : `hidden transition ${ref} never fires in any observation`,
      );
    }
  }

  // Two hidden transitions answering the same (state, symbol) make the puzzle
  // accept several different answers.
  const bySource = new Map<string, string[]>();
  for (const ref of options.hiddenRefs) {
    const t = machine.transitions.find((x) => x.id === ref);
    if (!t) continue;
    const key = `${t.curr_state}|${t.input.join(",")}`;
    bySource.set(key, [...(bySource.get(key) ?? []), ref]);
  }
  for (const [key, refs] of bySource) {
    if (refs.length > 1) {
      const [stateId, symbols] = key.split("|");
      warnings.push(
        `hidden transitions ${refs.join(" and ")} both answer (${stateLabel(machine, stateId)}, ${symbols}) — the puzzle has more than one valid answer`,
      );
    }
  }

  const kept = machine.transitions.filter((t) => !options.hiddenRefs.includes(t.id));
  const starterSource = generateCode(
    machine.states,
    kept,
    machine.inputAlphabet,
    machine.blank,
    machine.variant,
    machine.tapeCount,
  );

  // The starter is the reference minus the blanks, so it can only be checked
  // two ways: it must still be readable text, and its rules must be exactly the
  // ones we intended to leave. The analyzer's completeness rule WILL complain
  // about the starter — those gaps are the puzzle — so its diagnostics are not
  // a publishing blocker here.
  const starterSyntaxErrors = parseErrors(starterSource);
  if (starterSyntaxErrors.length) {
    errors.push(`generated starter does not parse: ${starterSyntaxErrors.join(" | ")}`);
  } else {
    const roundTripped = finalizeProgram(assemble(parse(starterSource).program));
    const kept = machine.transitions.filter((t) => !options.hiddenRefs.includes(t.id));
    const expected = transitionKeys(machine, kept);
    const actual = transitionKeys(roundTripped, roundTripped.transitions);
    if (expected.join(";") !== actual.join(";")) {
      errors.push(
        `generated starter does not round-trip to the machine minus its blanks (expected ${expected.length} rules, got ${actual.length})`,
      );
    }
  }

  // And the reference machine must pass the cases we just derived from it.
  const definition: ProblemDefinition = {
    slug: "generated",
    title: "generated",
    difficulty: "medium",
    statement: "",
    variant: machine.variant,
    tapeCount: machine.tapeCount,
    starterSource,
    cases,
    constraints: {},
    isBuiltin: false,
    authorUserId: null,
  };
  const selfGrade = gradeAgainstProblem(definition, machine);
  if (!selfGrade.accepted) {
    errors.push(
      `the reference machine does not satisfy its own observations (${selfGrade.passed}/${selfGrade.total})`,
    );
  }

  return { cases, starterSource, errors, warnings };
}

/** The store's shape, for seeding an editor with a generated machine. */
export function toMachineData(machine: ReferenceMachine): MachineData {
  return {
    states: machine.states as State[],
    transitions: machine.transitions as Transition[],
    inputAlphabet: machine.inputAlphabet,
    tapeAlphabet: machine.tapeAlphabet,
    blank: machine.blank,
    variant: machine.variant,
    tapeCount: machine.tapeCount,
  };
}
