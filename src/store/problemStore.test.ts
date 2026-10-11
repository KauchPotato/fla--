import { describe, it, expect, beforeEach } from "vitest";
import {
  clearProblem,
  isDailyBuild,
  isProblemMode,
  loadDailyBuild,
  problem,
} from "./problemStore";
import type { DailyPublicPuzzle } from "~/engine/dailyTypes";

function generated(overrides: Partial<DailyPublicPuzzle> = {}): DailyPublicPuzzle {
  return {
    date: "2026-10-14",
    slug: "daily-2026-10-14",
    kind: "build",
    statement: "## Fill The Table",
    probeBudget: 0,
    answerBudget: 3,
    inputs: [],
    starterSource: "setVariant(single-tape);\nmakeStates(q0,qYes);\n",
    cases: [{ id: "1", name: "00", input: "00", expectedOutput: "00", expected: "acc", cutoff: 0 }],
    privateCaseCount: 4,
    problemSlug: null,
    variant: "single-tape",
    tapeCount: 1,
    ...overrides,
  };
}

beforeEach(() => clearProblem());

describe("loadDailyBuild", () => {
  it("opens a generated puzzle as the problem the editor is solving", () => {
    expect(loadDailyBuild(generated())).toBe(true);
    expect(isProblemMode()).toBe(true);
    expect(isDailyBuild()).toBe(true);
    expect(problem()).toMatchObject({
      slug: "daily-2026-10-14",
      privateCaseCount: 4,
      variant: "single-tape",
    });
    // The public view has already been trimmed; nothing here can reach the answer.
    expect(JSON.stringify(problem())).not.toContain("hidden_refs");
  });

  it("refuses a black box and a catalog-sourced build", () => {
    expect(loadDailyBuild(generated({ kind: "blackbox", cases: [], starterSource: "" }))).toBe(false);
    expect(loadDailyBuild(generated({ problemSlug: "tape-copy", slug: "tape-copy" }))).toBe(false);
    expect(isProblemMode()).toBe(false);
  });

  it("refuses a puzzle with nothing to grade and nothing to edit", () => {
    expect(loadDailyBuild(generated({ cases: [] }))).toBe(false);
    expect(loadDailyBuild(generated({ starterSource: "" }))).toBe(false);
  });

  it("stops being the daily once a real problem is loaded", () => {
    loadDailyBuild(generated());
    clearProblem();
    expect(isDailyBuild()).toBe(false);
    expect(isProblemMode()).toBe(false);
  });
});
