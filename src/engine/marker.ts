import { BLANK } from "./types";
import type { Configuration, TuringMachine } from "./types";
import type { TestCase } from "../components/TestModal";
import { initialConfiguration, step } from "./simulator";

export interface MarkerTestResult {
  testId: string;
  title: string;
  passed: boolean;
  reason: "ok" | "mismatch" | "result_mismatch" | "cutoff" | "error";
  expectedTapes: string[][];
  actualTapes: string[][];
  expectedResult: string;
  actualResult: string;
  finalStateId: string;
  finalStateName: string;
  acceptStateId: string;
  rejectStateId: string;
  initialStateId: string;
  cutoff: boolean;
  steps: number;
  maxTapeLength: number;
}

interface RunResult {
  configurations: Configuration[];
  accepted: boolean;
  cutoff: boolean;
  steps: number;
  maxTapeLength: number;
}

function runWithCutoff(
  machine: TuringMachine,
  input: string,
  maxSteps = 10_000,
): RunResult {
  let config = initialConfiguration(machine, input);
  const configurations: Configuration[] = [config];
  let maxTapeLength = Math.max(...config.tapes.map((t) => t.content.length));
  let cutoff = false;

  while (!config.halted && config.step < maxSteps) {
    const next = step(machine, config);
    if (!next) break;
    config = next;
    configurations.push(config);
    maxTapeLength = Math.max(
      maxTapeLength,
      ...config.tapes.map((t) => t.content.length),
    );
  }

  // Boundary: if the budget ran out without halting, the machine may
  // still halt on the very next step. Take that step so a genuine halt
  // is not reported as a cutoff.
  if (!config.halted && config.step >= maxSteps) {
    const next = step(machine, config);
    if (next?.halted) {
      config = next;
      configurations.push(config);
      maxTapeLength = Math.max(
        maxTapeLength,
        ...config.tapes.map((t) => t.content.length),
      );
    }
  }

  if (!config.halted && config.step >= maxSteps) {
    cutoff = true;
  }

  return {
    configurations,
    accepted: !!config.accepted,
    cutoff,
    steps: config.step,
    maxTapeLength,
  };
}

function trimTape(tape: string[]): string[] {
  let start = 0;
  let end = tape.length;
  while (start < end && tape[start] === BLANK) start++;
  while (end > start && tape[end - 1] === BLANK) end--;
  return tape.slice(start, end);
}

function parseExpected(output: string): string[] {
  if (output === BLANK || output === "") return [];
  return output.split("");
}

export function runTests(
  machine: TuringMachine,
  tests: TestCase[],
  defaultCutoff = 10_000,
): MarkerTestResult[] {
  return tests.map((test) => {
    try {
      const cutoff = test.cutoff > 0 ? test.cutoff : defaultCutoff;
      const result = runWithCutoff(machine, test.input, cutoff);
      const finalConfig =
        result.configurations[result.configurations.length - 1];
      const finalState = machine.states.find(
        (s) => s.id === finalConfig.stateId,
      );

      // Split expected output on "|" for multi-tape: "out0|out1" checks both tapes
      // Single value (no "|") checks only tape 0 (backward compatible)
      const expectedParts = test.expectedOutput.split("|");
      const expectedTapes = expectedParts.map((p) =>
        trimTape(parseExpected(p)),
      );
      const actualTapes = finalConfig.tapes.map((t) => trimTape(t.content));

      // Compare each specified expected tape against the corresponding actual tape
      const tapeMatches = expectedParts.every((part, i) => {
        if (part.trim() === "" || part === BLANK) return true; // empty = skip this tape
        const expected = expectedTapes[i];
        const actual = actualTapes[i] ?? [];
        return (
          expected.length === actual.length &&
          expected.every((s, j) => s === actual[j])
        );
      });

      let actualResult: TestCase["expected"];
      if (result.cutoff) {
        actualResult = "cut";
      } else if (finalState?.isAccept) {
        actualResult = "acc";
      } else if (finalState?.isReject) {
        actualResult = "rej";
      } else {
        actualResult = "halt";
      }

      const resultMatches = test.expected === actualResult;
      const passed = tapeMatches && resultMatches;

      let reason: MarkerTestResult["reason"];
      if (!tapeMatches) reason = "mismatch";
      else if (!resultMatches) reason = "result_mismatch";
      else reason = "ok";

      // Find the accept and reject states the machine visited during the run
      let acceptStateId = "";
      let rejectStateId = "";
      for (const cfg of result.configurations) {
        const s = machine.states.find((st) => st.id === cfg.stateId);
        if (!acceptStateId && s?.isAccept) acceptStateId = cfg.stateId;
        if (!rejectStateId && s?.isReject) rejectStateId = cfg.stateId;
        if (acceptStateId && rejectStateId) break;
      }

      return {
        testId: test.id,
        title: test.name,
        passed,
        reason,
        expectedTapes,
        actualTapes,
        expectedResult: test.expected,
        actualResult,
        finalStateId: finalConfig.stateId,
        finalStateName: finalState?.label ?? finalConfig.stateId,
        acceptStateId,
        rejectStateId,
        initialStateId: result.configurations[0].stateId,
        cutoff: result.cutoff,
        steps: result.steps,
        maxTapeLength: result.maxTapeLength,
      };
    } catch (err) {
      return {
        testId: test.id,
        title: test.name,
        passed: false,
        reason: "error",
        expectedTapes: test.expectedOutput
          .split("|")
          .map((p) => trimTape(parseExpected(p))),
        actualTapes: [],
        expectedResult: test.expected,
        actualResult: "error",
        finalStateId: "",
        finalStateName: "",
        acceptStateId: "",
        rejectStateId: "",
        initialStateId: "",
        cutoff: false,
        steps: 0,
        maxTapeLength: 0,
      };
    }
  });
}
