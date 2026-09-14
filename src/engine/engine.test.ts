import { describe, it, expect } from "vitest";
import turingParser from "./parser";
import { initialConfiguration, step, run } from "./simulator";
import type { TuringMachine } from "./types";

describe("Turing Machine Engine & Simulator API", () => {
  const sampleMachine: TuringMachine = {
    states: [
      { id: "q0", label: "q0", isStart: true, isAccept: false, isHalt: false, x: 0, y: 0 },
      { id: "q1", label: "q1", isStart: false, isAccept: false, isHalt: false, x: 0, y: 0 },
      { id: "q_done", label: "q_done", isStart: false, isAccept: true, isHalt: true, x: 0, y: 0 },
    ],
    transitions: [
      { id: "t1", curr_state: "q0", input: "1", next_state: "q1", output: "0", direction: "R" },
      { id: "t2", curr_state: "q1", input: "0", next_state: "q_done", output: "1", direction: "S" },
    ],
    inputAlphabet: ["0", "1"],
    tapeAlphabet: ["0", "1", "_"],
    blankSymbol: "_",
    variant: "Standard",
    tapeCount: 1,
  };

  it("parses valid DSL and handles empty inputs", () => {
    const dsl = `
      setBlank(_);
      makeStates(q0, q_done);
      makeInit(q0);
      makeAccept(q_done);
    `;
    expect(turingParser(dsl)).toBeDefined();
    expect(turingParser("")).toBeDefined();
  });

  it("handles step execution when no matching transition exists", () => {
    const config = initialConfiguration(sampleMachine, "00");
    const nextConfig = step(sampleMachine, config);
    expect(nextConfig).toBeDefined();
    expect(nextConfig?.halted).toBe(true);
  });

  it("handles leftward head movement and tape expansion", () => {
    const leftMachine: TuringMachine = {
      ...sampleMachine,
      transitions: [
        { id: "t1", curr_state: "q0", input: "1", next_state: "q_done", output: "1", direction: "L" },
      ],
    };
    const config = initialConfiguration(leftMachine, "1");
    const nextConfig = step(leftMachine, config);
    expect(nextConfig).toBeDefined();
    expect(nextConfig?.tapes[0].headIndex).toBe(0);
  });

  it("runs execution loop until termination", () => {
    const runResult = run(sampleMachine, "10");
    expect(runResult.configurations.length).toBeGreaterThan(1);
    const lastConfig = runResult.configurations[runResult.configurations.length - 1];
    expect(lastConfig.halted).toBe(true);
  });
});
