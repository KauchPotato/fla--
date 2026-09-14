import { describe, it, expect } from "vitest";
import turingParser from "./parser";

describe("Parser Engine Edge Cases", () => {
  it("parses state definitions and returns defined structure", () => {
    const dsl = `
      setBlank(_);
      makeStates(q0, q1);
      makeInit(q0);
      makeAccept(q1);
    `;

    const parsed = turingParser(dsl);
    expect(parsed).toBeDefined();
    
    const tm = (parsed as any)?.TM || parsed;
    expect(tm).toBeDefined();
  });

  it("handles unknown commands without crashing", () => {
    const invalidDsl = `unknownCommand(arg1, arg2);`;
    const parsed = turingParser(invalidDsl);
    expect(parsed).toBeDefined();
  });
});
