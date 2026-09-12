import { BLANK } from "./types";
import type { IOTest, Configuration, TuringMachine } from "./types";
import { initialConfiguration, step } from "./simulator";

export interface TestResult {
  testId: string;
  title: string;
  passed: boolean;
  reason: "ok" | "mismatch" | "result_mismatch" | "cutoff" | "error";
  expectedTape: string[];
  actualTape: string[];
  expectedResult: string;
  actualResult: string;
  finalStateId: string;
  cutoff: boolean;
  steps: number;
  maxTapeLength: number;
}

export interface RunResult {
  configurations: Configuration[];
  accepted: boolean;
  cutoff: boolean;
  steps: number;
  maxTapeLength: number;
}

export function run(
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
  if (!config.halted && config.step >= maxSteps) {
    cutoff = true;
  }

  return {
    configurations,
    accepted: !!config.accepted,
    cutoff: cutoff,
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
  tests: IOTest[],
  defaultCutoff = 10_000,
): TestResult[] {
  return tests.map((test) => {
    try {
      const cutoff = test.cutoff > 0 ? test.cutoff : defaultCutoff;
      const result = run(machine, test.input, cutoff);
      const finalConfig =
        result.configurations[result.configurations.length - 1];
      const finalState = machine.states.find(
        (s) => s.id === finalConfig.stateId,
      );

      const expectedTape = parseExpected(test.output);
      const actualTape = trimTape(finalConfig.tapes[0].content);

      const tapeMatches =
        expectedTape.length === actualTape.length &&
        expectedTape.every((s, i) => s === actualTape[i]);

      let actualResult: "accepted" | "rejected" | "halted" | "cutoff";
      if (result.cutoff) {
        actualResult = "cutoff";
      } else if (finalState?.isAccept) {
        actualResult = "accepted";
      } else if (finalState?.isReject) {
        actualResult = "rejected";
      } else {
        actualResult = "halted";
      }

      const resultMatches = test.result === actualResult;
      const passed = tapeMatches && resultMatches && !result.cutoff;

      let reason: TestResult["reason"];
      if (result.cutoff) reason = "cutoff";
      else if (!tapeMatches) reason = "mismatch";
      else if (!resultMatches) reason = "result_mismatch";
      else reason = "ok";

      return {
        testId: test.id,
        title: test.title,
        passed,
        reason,
        expectedTape,
        actualTape,
        expectedResult: test.result,
        actualResult,
        finalStateId: finalConfig.stateId,
        cutoff: result.cutoff,
        steps: result.steps,
        maxTapeLength: result.maxTapeLength,
      };
    } catch (err) {
      return {
        testId: test.id,
        title: test.title,
        passed: false,
        reason: "error",
        expectedTape: parseExpected(test.output),
        actualTape: [],
        expectedResult: test.result,
        actualResult: "error",
        finalStateId: "",
        cutoff: false,
        steps: 0,
        maxTapeLength: 0,
      };
    }
  });
}
