import { BLANK } from "./types";
import type { Configuration, TuringMachine } from "./types";
import type { TestCase } from "../components/TestModal";
import { initialConfiguration, step } from "./simulator";

export interface MarkerTestResult {
  testId: string;
  title: string;
  passed: boolean;
  reason: "ok" | "mismatch" | "result_mismatch" | "cutoff" | "error";
  expectedTape: string[];
  actualTape: string[];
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
  let maxTapeLength = config.tapes[0].content.length;
  let cutoff = false;

  while (!config.halted && config.step < maxSteps) {
    const next = step(machine, config);
    if (!next) break;
    config = next;
    configurations.push(config);
    maxTapeLength = Math.max(maxTapeLength, config.tapes[0].content.length);
  }

  // Boundary: if the budget ran out without halting, the machine may
  // still halt on the very next step. Take that step so a genuine halt
  // is not reported as a cutoff.
  if (!config.halted && config.step >= maxSteps) {
    const next = step(machine, config);
    if (next?.halted) {
      config = next;
      configurations.push(config);
      maxTapeLength = Math.max(maxTapeLength, config.tapes[0].content.length);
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

      const expectedTape = trimTape(parseExpected(test.expectedOutput));
      const actualTape = trimTape(finalConfig.tapes[0].content);

      const tapeMatches =
        expectedTape.length === 0 && test.expectedOutput.trim() === ""
          ? true // no expected output specified: skip tape comparison
          : expectedTape.length === actualTape.length &&
            expectedTape.every((s, i) => s === actualTape[i]);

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
        expectedTape,
        actualTape,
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
        expectedTape: trimTape(parseExpected(test.expectedOutput)),
        actualTape: [],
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
