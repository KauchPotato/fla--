import { describe, it, expect, vi, beforeEach } from "vitest";

const queries: { sql: string; params: unknown[] }[] = [];
let nextRows: Record<string, any>[] = [];
let problemRow: Record<string, any> | null = null;

const pool = {
  query: vi.fn(async (sql: string, params: unknown[] = []) => {
    queries.push({ sql, params });
    if (sql.includes("FROM problems WHERE slug")) return { rows: problemRow ? [problemRow] : [] };
    if (sql.includes("SELECT id FROM problems")) return { rows: problemRow ? [{ id: "prob-1" }] : [] };
    if (sql.includes("FROM daily_puzzles p") && sql.includes("LEFT JOIN daily_progress")) {
      return { rows: nextRows };
    }
    return { rows: nextRows };
  }),
};

vi.mock("~/lib/db", () => ({ pool }));
vi.mock("~/lib/auth", () => ({
  auth: { api: { getSession: async () => ({ user: { id: "u1", email: "a@b.c" } }) } },
}));

const repo = await import("./dailyRepo");
const {
  attemptRowToClient,
  loadStreak,
  prepareDailyDraft,
  publicView,
  rowToPuzzle,
  validateDailyDraft,
  validatePredictions,
} = repo;

const EVEN_ONES_DSL = `
setVariant(single-tape);
setAlpha(0,1);
setBlank(_);
makeStates(q0,q1,qYes,qNo);
makeInit(q0);
makeAccept(qYes);
makeReject(qNo);
makeTransitions(q0, 0 -> q0, 0, R);
makeTransitions(q0, 1 -> q1, 1, R);
makeTransitions(q0, _ -> qYes, _, R);
makeTransitions(q1, 0 -> q1, 0, R);
makeTransitions(q1, 1 -> q0, 1, R);
makeTransitions(q1, _ -> qNo, _, R);
`;

function puzzleFixture(overrides: Record<string, any> = {}) {
  return {
    id: "p1",
    puzzle_date: "2026-10-11",
    kind: "blackbox",
    statement: "## Black box",
    probe_budget: 6,
    answer_budget: 3,
    reveal_policy: "lockout",
    machine: { states: [], transitions: [] },
    answer_slots: [{ input: "1011", expectedTape: "1100", expected: "halt" }],
    cases: [],
    starter_source: "",
    hidden_refs: [],
    problem_slug: null,
    created_by: null,
    ...overrides,
  };
}

beforeEach(() => {
  queries.length = 0;
  nextRows = [];
  problemRow = null;
});

describe("rowToPuzzle", () => {
  it("reads the date as the column says, not as UTC says", () => {
    expect(rowToPuzzle(puzzleFixture()).date).toBe("2026-10-11");
    // A `date` column arrives as a JS Date at local midnight; re-reading it
    // through UTC would shift it back a day for any server east of Greenwich.
    expect(rowToPuzzle(puzzleFixture({ puzzle_date: new Date(2026, 9, 11) })).date)
      .toBe("2026-10-11");
    // The query's `puzzle_date::text` is authoritative when present.
    expect(rowToPuzzle(puzzleFixture({
      puzzle_date: new Date(2026, 9, 11),
      puzzle_date_text: "2026-10-11",
    })).date).toBe("2026-10-11");
    expect(rowToPuzzle(puzzleFixture({
      puzzle_date: new Date(2026, 9, 11),
      puzzle_date_text: "2026-11-02",
    })).date).toBe("2026-11-02");
  });
});

describe("publicView — what a solver may be told", () => {
  it("publishes the variant but never the alphabets", () => {
    const view = publicView(
      rowToPuzzle(
        puzzleFixture({
          machine: {
            states: [{ id: "0", label: "q0", isStart: true }],
            transitions: [],
            inputAlphabet: ["0", "1", "x"],
            tapeAlphabet: ["_", "0", "1", "x"],
            blank: "_",
            variant: "single-tape",
            tapeCount: 1,
          },
        }),
      ),
      { isPast: false },
    );
    expect(view.variant).toBe("single-tape");
    expect(view.tapeCount).toBe(1);
    // Σ carries the marker for a crossing-off machine (the DSL has to declare it),
    // so publishing it would name `x` — the symbol the black box is hiding. The
    // probe route checks against it server-side instead.
    const text = JSON.stringify(view);
    expect(text).not.toContain("inputAlphabet");
    expect(text).not.toContain("tapeAlphabet");
    expect(text).not.toContain('"x"');
  });

  it("names the puzzle by its problem slug, or by its date when generated", () => {
    expect(publicView(rowToPuzzle(puzzleFixture()), { isPast: false }).slug).toBe("daily-2026-10-11");
    expect(
      publicView(
        rowToPuzzle(puzzleFixture({ kind: "build", problem_slug: "tape-copy" })),
        { isPast: false },
      ).slug,
    ).toBe("tape-copy");
  });

  it("gives black box inputs but never their expected tapes", () => {
    const view = publicView(rowToPuzzle(puzzleFixture()), { isPast: false });
    expect(view.inputs).toEqual(["1011"]);
    expect(JSON.stringify(view)).not.toContain("1100");
    expect((view as any).slots).toBeUndefined();
    expect((view as any).machine).toBeUndefined();
  });

  it("keeps private cases off a live build puzzle but counts them", () => {
    const view = publicView(
      rowToPuzzle(
        puzzleFixture({
          kind: "build",
          machine: null,
          starter_source: "makeStates(q0);",
          cases: [
            { id: "1", name: "shown", input: "00", expectedOutput: "00", expected: "acc", cutoff: 0, visibility: "public" },
            { id: "2", name: "secret", input: "111", expectedOutput: "111", expected: "rej", cutoff: 0, visibility: "private" },
          ],
        }),
      ),
      { isPast: false },
    );

    expect(view.cases).toHaveLength(1);
    expect(view.privateCaseCount).toBe(1);
    const text = JSON.stringify(view);
    expect(text).not.toContain("secret");
    expect(text).not.toContain("111");
  });

  it("opens everything once the date has rolled over", () => {
    const view = publicView(
      rowToPuzzle(
        puzzleFixture({
          kind: "build",
          cases: [
            { id: "1", name: "shown", input: "00", expectedOutput: "00", expected: "acc", cutoff: 0, visibility: "public" },
            { id: "2", name: "secret", input: "111", expectedOutput: "111", expected: "rej", cutoff: 0, visibility: "private" },
          ],
        }),
      ),
      { isPast: true },
    );
    expect(view.cases).toHaveLength(2);
    expect(JSON.stringify(view)).toContain("secret");
  });
});

describe("attemptRowToClient", () => {
  it("keeps the tape on a probe — the player paid a probe for it", () => {
    const row = attemptRowToClient({
      id: "a1", kind: "probe", created_at: new Date("2026-10-11T10:00:00Z"),
      payload: { input: "1011" }, accepted: false,
      result: { tape: "1100", result: "halt", steps: 8, cutoff: false },
    });
    expect(row.tape).toBe("1100");
    expect(row.steps).toBe(8);
  });

  it("reduces an answer row to tiles", () => {
    const row = attemptRowToClient({
      id: "a2", kind: "answer", created_at: "2026-10-11T10:05:00Z",
      payload: { predictions: [{ tape: "1101", result: "halt" }] }, accepted: false,
      result: {
        accepted: false, matched: 0, total: 1,
        slots: [{ input: "1011", cellTiles: ["exact", "exact", "exact", "wrong"], resultTile: "exact", matched: false, steps: 8, actualTape: "1100" }],
      },
    });
    expect(row.tape).toBeUndefined();
    expect(row.slots?.[0].cellTiles).toEqual(["exact", "exact", "exact", "wrong"]);
    // The stored verdict may hold a reveal; the client projection must not. The
    // player's own (wrong) guess comes back, and it says "1101".
    expect(JSON.stringify(row)).not.toContain("1100");
  });
});

describe("validatePredictions", () => {
  it("accepts one entry per slot", () => {
    const result = validatePredictions([{ tape: "1100", result: "halt" }], 1);
    expect(result.error).toBeUndefined();
    expect(result.predictions).toEqual([{ tape: "1100", result: "halt" }]);
  });

  it("requires the count to match the puzzle", () => {
    expect(validatePredictions([], 2).error).toContain("2 predictions");
    expect(validatePredictions("nope", 1).error).toContain("array");
  });

  it("rejects an unknown outcome and an absurd tape", () => {
    expect(validatePredictions([{ tape: "1", result: "maybe" }], 1).error).toContain("result must be");
    expect(validatePredictions([{ tape: "1".repeat(200), result: "halt" }], 1).error).toContain("at most");
  });
});

describe("validateDailyDraft", () => {
  const base = {
    date: "2026-10-11",
    kind: "blackbox",
    statement: "## Black box",
    probeBudget: 6,
    answerBudget: 3,
    revealPolicy: "lockout",
    machineSource: EVEN_ONES_DSL,
    inputs: ["1011"],
  };

  it("accepts a well-formed black box draft", () => {
    const { draft, errors } = validateDailyDraft(base);
    expect(errors).toEqual([]);
    expect(draft?.kind).toBe("blackbox");
    expect(draft?.probeBudget).toBe(6);
  });

  it("rejects a malformed date and an unknown kind", () => {
    expect(validateDailyDraft({ ...base, date: "tomorrow" }).errors.join()).toContain("YYYY-MM-DD");
    expect(validateDailyDraft({ ...base, kind: "sudoku" }).errors.join()).toContain("kind");
  });

  it("requires a machine or a problem, not both and not neither", () => {
    expect(validateDailyDraft({ ...base, problemSlug: "even-ones" }).errors.join()).toContain("cannot also reference");
    const build = { ...base, kind: "build", machineSource: "", inputs: [] };
    expect(validateDailyDraft(build).errors.join()).toContain("machine (fill the table) or a problemSlug");
  });

  it("gives a build puzzle no probes, because the editor's RUN is free", () => {
    const build = {
      kind: "build", date: "2026-10-12", statement: "", probeBudget: 4, answerBudget: 3,
      revealPolicy: "lockout", machineSource: EVEN_ONES_DSL, inputs: ["00"], privateInputs: [], hiddenRefs: [],
    };
    expect(validateDailyDraft(build).errors.join()).toContain("no probes");
  });

  it("rejects out-of-range budgets", () => {
    expect(validateDailyDraft({ ...base, answerBudget: 0 }).errors.join()).toContain("answerBudget");
    expect(validateDailyDraft({ ...base, probeBudget: 99 }).errors.join()).toContain("probeBudget");
  });
});

describe("prepareDailyDraft", () => {
  it("computes the black box answers from the machine itself", async () => {
    const { draft } = validateDailyDraft({
      date: "2026-10-11", kind: "blackbox", statement: "", probeBudget: 6, answerBudget: 3,
      revealPolicy: "lockout", machineSource: EVEN_ONES_DSL, inputs: ["1011", "1111"],
    });
    const prepared = await prepareDailyDraft(draft!);
    expect(prepared.errors).toEqual([]);
    // An odd number of 1s is rejected, an even one accepted, tape untouched.
    expect(prepared.values.answerSlots).toEqual([
      { input: "1011", expectedTape: "1011", expected: "rej" },
      { input: "1111", expectedTape: "1111", expected: "acc" },
    ]);
    expect((prepared.values.machine as any).states.length).toBe(4);
  });

  it("reports an uncompilable machine instead of storing garbage", async () => {
    const { draft, errors } = validateDailyDraft({
      date: "2026-10-11", kind: "blackbox", statement: "", probeBudget: 6, answerBudget: 3,
      revealPolicy: "lockout", machineSource: "setVariant(", inputs: ["1"],
    });
    // The shape is fine — it is compilation that has to fail here.
    expect(errors).toEqual([]);
    const prepared = await prepareDailyDraft(draft!);
    expect(prepared.errors.join(" ")).toContain("machine:");
    expect(prepared.values.machine).toBeNull();
  });

  it("generates cases and a blanked starter for a fill-the-table puzzle", async () => {
    const { draft } = validateDailyDraft({
      date: "2026-10-11", kind: "build", statement: "", probeBudget: 0, answerBudget: 3,
      revealPolicy: "lockout", machineSource: EVEN_ONES_DSL,
      inputs: ["00", "1"], privateInputs: ["101"], hiddenRefs: [],
    });
    const compiled = await prepareDailyDraft(draft!);
    expect(compiled.errors).toEqual([]);
    expect(compiled.values.cases.map((c) => c.visibility)).toEqual(["public", "public", "private"]);
    expect(compiled.values.machine).not.toBeNull();
  });

  it("links a catalog puzzle by id and stores no duplicate cases", async () => {
    problemRow = { id: "prob-1", slug: "tape-copy" };
    const { draft } = validateDailyDraft({
      date: "2026-10-12", kind: "build", statement: "", probeBudget: 0, answerBudget: 4,
      revealPolicy: "lockout", machineSource: "", problemSlug: "tape-copy", inputs: [],
    });
    const prepared = await prepareDailyDraft(draft!);
    expect(prepared.errors).toEqual([]);
    expect(prepared.values.problemId).toBe("prob-1");
    expect(prepared.values.cases).toEqual([]);
  });

  it("says so when the referenced problem does not exist", async () => {
    problemRow = null;
    const { draft } = validateDailyDraft({
      date: "2026-10-12", kind: "build", statement: "", probeBudget: 0, answerBudget: 4,
      revealPolicy: "lockout", machineSource: "", problemSlug: "nope-not-here", inputs: [],
    });
    const prepared = await prepareDailyDraft(draft!);
    expect(prepared.errors.join(" ")).toContain("no problem named");
  });
});

describe("loadStreak", () => {
  const scheduled = (rows: { date: string; solved: boolean }[]) => {
    nextRows = rows;
  };

  it("counts back through consecutive solved, scheduled days", async () => {
    scheduled([
      { date: "2026-10-11", solved: true },
      { date: "2026-10-10", solved: true },
      { date: "2026-10-09", solved: true },
      { date: "2026-10-08", solved: false },
    ]);
    expect(await loadStreak("player", "2026-10-11")).toEqual({ current: 3, best: 3 });
  });

  it("does not break a streak over today being unfinished", async () => {
    scheduled([
      { date: "2026-10-11", solved: false },
      { date: "2026-10-10", solved: true },
      { date: "2026-10-09", solved: true },
    ]);
    expect(await loadStreak("player", "2026-10-11")).toMatchObject({ current: 2 });
  });

  it("is unbothered by dates the admin never scheduled", async () => {
    // No row for the 9th: the calendar skipped it, which is not the player's fault.
    scheduled([
      { date: "2026-10-10", solved: true },
      { date: "2026-10-08", solved: true },
      { date: "2026-10-07", solved: false },
    ]);
    expect(await loadStreak("player", "2026-10-10")).toMatchObject({ current: 2 });
  });

  it("keeps the best streak from before a break", async () => {
    scheduled([
      { date: "2026-10-11", solved: false },
      { date: "2026-10-10", solved: true },
      { date: "2026-10-09", solved: false },
      { date: "2026-10-08", solved: true },
      { date: "2026-10-07", solved: true },
      { date: "2026-10-06", solved: true },
    ]);
    expect(await loadStreak("player", "2026-10-11")).toEqual({ current: 1, best: 3 });
  });

  it("is zero with nothing scheduled", async () => {
    scheduled([]);
    expect(await loadStreak("player", "2026-10-11")).toEqual({ current: 0, best: 0 });
  });
});
