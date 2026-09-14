import { BLANK } from "./types";
import type { Configuration, Tape, TuringMachine } from "./types";

export function initialConfiguration(
  machine: TuringMachine,
  input: string
): Configuration {
  const start = machine.states.find((s) => s.isStart);
  const tapeCount = Math.max(1, machine.tapeCount);
  const tapes: Tape[] = [];
  for (let i = 0; i < tapeCount; i++) {
    tapes.push({
      content:
        i === 0 ? (input.length ? input.split("") : [BLANK]) : [BLANK],
      headIndex: 0,
    });
  }
  return {
    stateId: start?.id ?? "",
    tapes,
    step: 0,
    halted: !start,
    accepted: false,
  };
}

function readSymbol(tape: Tape): string {
function readSymbol(tape: Tape): string {
  return tape.content[tape.headIndex] ?? BLANK;
}

function growToHead(tape: Tape): { cells: string[]; headIndex: number } {
  const cells = tape.content.slice();
  let headIndex = tape.headIndex;
  while (headIndex >= cells.length) cells.push(BLANK);
  while (headIndex < 0) {
    cells.unshift(BLANK);
    headIndex++;
  }
  return { cells, headIndex };
}

function writeSymbol(tape: Tape, write: string): Tape {
  const { cells, headIndex } = growToHead(tape);
  cells[headIndex] = write;
  return { content: cells, headIndex };
}

function moveHead(tape: Tape, move: string): Tape {
  if (move !== "L" && move !== "R") {
    // S or any other character means stay
    return tape;
  }
  const { cells, headIndex } = growToHead(tape);
  let nextHead = headIndex;
  if (move === "L") nextHead -= 1;
  if (move === "R") nextHead += 1;
  if (nextHead < 0) {
    cells.unshift(BLANK);
    nextHead = 0;
  }
  return { content: cells, headIndex: nextHead };
}

function applyMoveSequence(tape: Tape, write: string, moves: string): Tape {
  let result = writeSymbol(tape, write);
  for (const move of moves) {
    result = moveHead(result, move);
  }
  return result;
}

function tapesEqual(a: Tape[], b: Tape[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i].headIndex !== b[i].headIndex) return false;
    if (a[i].content.length !== b[i].content.length) return false;
    for (let j = 0; j < a[i].content.length; j++) {
      if (a[i].content[j] !== b[i].content[j]) return false;
    }
  }
  return true;
}

function inputTupleMatches(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

/**
 * Returns every configuration reachable in one step. For a deterministic
 * machine this array has length 0 or 1; for nondeterministic machines it
 * may have several.
 */
export function stepAll(
  machine: TuringMachine,
  config: Configuration
): Configuration[] {
  if (config.halted) return [];

  const readSymbols = config.tapes.map(readSymbol);
  const matches = machine.transitions.filter(
    (t) =>
      t.curr_state === config.stateId &&
      inputTupleMatches(t.input, readSymbols)
  );

  if (matches.length === 0) {
    const state = machine.states.find((s) => s.id === config.stateId);
    return [
      {
        ...config,
        halted: true,
        accepted: !!state?.isAccept,
      },
    ];
  }

  return matches.map((t) => {
    const newTapes = config.tapes.map((tape, i) =>
      applyMoveSequence(tape, t.output[i] ?? BLANK, t.direction[i] ?? "")
    );
    const state = machine.states.find((s) => s.id === t.next_state);
    return {
      stateId: t.next_state,
      tapes: newTapes,
      step: config.step + 1,
      halted: false,
      accepted: !!state?.isAccept,
      lastTransitionId: t.id,
    };
  });
}

/** Deterministic convenience wrapper — takes the first available move. */
export function step(
  machine: TuringMachine,
  config: Configuration
): Configuration | null {
  const next = stepAll(machine, config);
  return next.length ? next[0] : null;
}

// --- Complexity Metrics ---------------------------------------------------

export interface ComplexityMetrics {
  timeComplexity: number;
  spaceComplexity: number;
  spacePerTape: number[];
  haltedByStepLimit: boolean;
}

/**
 * Computes time and space complexity from a sequence of configurations.
 * Multi-tape machines sum visited unique cell indices across all tapes.
 */
export function computeComplexity(
  configurations: Configuration[],
  maxSteps = 10_000
): ComplexityMetrics {
  if (configurations.length === 0) {
    return { timeComplexity: 0, spaceComplexity: 0, spacePerTape: [], haltedByStepLimit: false };
  }
  const tapeCount = configurations[0].tapes.length;
  const visitedPerTape: Set<number>[] = Array.from({ length: tapeCount }, () => new Set());

  for (const config of configurations) {
    config.tapes.forEach((tape, i) => {
      visitedPerTape[i].add(tape.headIndex);
    });
  }

  const lastConfig = configurations[configurations.length - 1];
  const timeComplexity = lastConfig.step;
  const spacePerTape = visitedPerTape.map((set) => set.size);
  const spaceComplexity = spacePerTape.reduce((sum, n) => sum + n, 0);
  const haltedByStepLimit = timeComplexity >= maxSteps && !lastConfig.halted;

  return { timeComplexity, spaceComplexity, spacePerTape, haltedByStepLimit };
}

// --- Complexity Metrics ---------------------------------------------------

export interface ComplexityMetrics {
  timeComplexity: number;
  spaceComplexity: number;
  spacePerTape: number[];
  haltedByStepLimit: boolean;
}

/**
 * Computes time and space complexity from a sequence of configurations.
 * Multi-tape machines sum visited unique cell indices across all tapes.
 */
export function computeComplexity(
  configurations: Configuration[],
  maxSteps = 10_000
): ComplexityMetrics {
  if (configurations.length === 0) {
    return { timeComplexity: 0, spaceComplexity: 0, spacePerTape: [], haltedByStepLimit: false };
  }
  const tapeCount = configurations[0].tapes.length;
  const visitedPerTape: Set<number>[] = Array.from({ length: tapeCount }, () => new Set());

  for (const config of configurations) {
    config.tapes.forEach((tape, i) => {
      visitedPerTape[i].add(tape.headIndex);
    });
  }

  const lastConfig = configurations[configurations.length - 1];
  const timeComplexity = lastConfig.step;
  const spacePerTape = visitedPerTape.map((set) => set.size);
  const spaceComplexity = spacePerTape.reduce((sum, n) => sum + n, 0);
  const haltedByStepLimit = timeComplexity >= maxSteps && !lastConfig.halted;

  return { timeComplexity, spaceComplexity, spacePerTape, haltedByStepLimit };
}

export interface RunResult {
  configurations: Configuration[];
  accepted: boolean;
  steps: number;
  maxTapeLength: number;
  complexity: ComplexityMetrics;
  complexity: ComplexityMetrics;
}

export function run(
  machine: TuringMachine,
  input: string,
  maxSteps = 10_000
): RunResult {
  let config = initialConfiguration(machine, input);
  const configurations: Configuration[] = [config];
  let maxTapeLength = Math.max(
    ...config.tapes.map((t) => t.content.length)
  );

  while (!config.halted && config.step < maxSteps) {
    const next = step(machine, config);
    if (!next) break;
    config = next;
    configurations.push(config);
    maxTapeLength = Math.max(
      maxTapeLength,
      ...config.tapes.map((t) => t.content.length)
    );
  }

  const complexity = computeComplexity(configurations, maxSteps);

  const complexity = computeComplexity(configurations, maxSteps);

  return {
    configurations,
    accepted: !!config.accepted,
    steps: config.step,
    maxTapeLength,
    complexity,
    complexity,
  };
}

// --- Nondeterministic computation tree -------------------------------------

export interface TreeNode {
  config: Configuration;
  children: TreeNode[];
}

export function buildComputationTree(
  machine: TuringMachine,
  input: string,
  maxDepth = 50
): TreeNode {
  const root: TreeNode = {
    config: initialConfiguration(machine, input),
    children: [],
  };

  function expand(node: TreeNode, depth: number) {
    if (depth >= maxDepth || node.config.halted) return;
    const nexts = stepAll(machine, node.config);
    for (const n of nexts) {
      const child: TreeNode = { config: n, children: [] };
      node.children.push(child);
      expand(child, depth + 1);
    }
  }

  expand(root, 0);
  return root;
}