import { BLANK } from "./types";
import type { Configuration, Move, Tape, TuringMachine } from "./types";

export function initialConfiguration(machine: TuringMachine, input: string): Configuration {
  const start = machine.states.find((s) => s.isStart);
  const tapeCount = Math.max(1, machine.tapeCount);
  const tapes: Tape[] = [];
  for (let i = 0; i < tapeCount; i++) {
    tapes.push({
      content: i === 0 ? (input.length ? input.split("") : [BLANK]) : [BLANK],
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
  return tape.content[tape.headIndex] ?? BLANK;
}

function applyMove(tape: Tape, write: string, move: Move): Tape {
  const cells = tape.content.slice();
  // Grow the tape if the head sits past an end.
  while (tape.headIndex >= cells.length) cells.push(BLANK);
  while (tape.headIndex < 0) cells.unshift(BLANK);
  const headIndex = tape.headIndex < 0 ? 0 : tape.headIndex;
  cells[headIndex] = write;

  let nextHead = headIndex;
  if (move === "L") nextHead -= 1;
  if (move === "R") nextHead += 1;
  if (nextHead < 0) {
    cells.unshift(BLANK);
    nextHead = 0;
  }
  return { content: cells, headIndex: nextHead };
}

/**
 * Returns every configuration reachable in one step. For a deterministic
 * machine this array has length 0 or 1; for a nondeterministic machine it
 * may have several — the debugger, test runner, and computation-tree
 * explorer all call this same function.
 */
export function stepAll(machine: TuringMachine, config: Configuration): Configuration[] {
  if (config.halted) return [];

  const symbol = readSymbol(config.tapes[0]);
  const matches = machine.transitions.filter(
    (t) => t.curr_state === config.stateId && t.input === symbol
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
    const newTape = applyMove(config.tapes[0], t.output, t.direction);
    const restTapes = config.tapes.slice(1);
    const state = machine.states.find((s) => s.id === t.next_state);
    return {
      stateId: t.next_state,
      tapes: [newTape, ...restTapes],
      step: config.step + 1,
      halted: false,
      accepted: !!state?.isAccept,
    };
  });
}

/** Deterministic convenience wrapper — takes the first available move. */
export function step(machine: TuringMachine, config: Configuration): Configuration | null {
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

export interface RunResult {
  configurations: Configuration[];
  accepted: boolean;
  steps: number;
  maxTapeLength: number;
  complexity: ComplexityMetrics;
}

export function run(
  machine: TuringMachine,
  input: string,
  maxSteps = 10_000
): RunResult {
  let config = initialConfiguration(machine, input);
  const configurations: Configuration[] = [config];
  let maxTapeLength = config.tapes[0].content.length;

  while (!config.halted && config.step < maxSteps) {
    const next = step(machine, config);
    if (!next) break;
    config = next;
    configurations.push(config);
    maxTapeLength = Math.max(maxTapeLength, config.tapes[0].content.length);
  }

  const complexity = computeComplexity(configurations, maxSteps);

  return {
    configurations,
    accepted: !!config.accepted,
    steps: config.step,
    maxTapeLength,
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
  const root: TreeNode = { config: initialConfiguration(machine, input), children: [] };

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