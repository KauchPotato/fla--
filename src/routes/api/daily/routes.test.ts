import { describe, it, expect, vi, beforeEach } from "vitest";

// A tiny fake of the three daily tables. Deliberately stateful so the budget
// gate is exercised as a race-free counter rather than a mocked return value.
const state = vi.hoisted(() => ({
  puzzle: null as Record<string, unknown> | null,
  progress: new Map<string, { probes: number; answers: number; solved: boolean }>(),
  attempts: [] as Record<string, unknown>[],
  problemsBySlug: new Map<string, Record<string, unknown>>(),
  queries: [] as { sql: string; params: unknown[] }[],
  sessionUser: null as { id: string; email: string } | null,
  role: "user" as string,
}));

const progressKey = (playerId: string, puzzleId: string) => `${playerId}|${puzzleId}`;

const pool = {
  query: vi.fn(async (sql: string, params: unknown[] = []) => {
    state.queries.push({ sql, params });
    const [first, second, third] = params as string[];

    if (sql.includes("FROM daily_puzzles p") && sql.includes("LEFT JOIN problems pr")) {
      return { rows: state.puzzle && state.puzzle.puzzle_date === first ? [state.puzzle] : [] };
    }
    if (sql.includes("* FROM problems WHERE slug")) {
      const row = state.problemsBySlug.get(first);
      return { rows: row ? [row] : [] };
    }
    if (sql.includes("SELECT id FROM problems WHERE slug")) {
      const row = state.problemsBySlug.get(first);
      return { rows: row ? [{ id: row.id }] : [] };
    }
    if (sql.includes("SELECT role, email FROM \"user\"")) {
      return { rows: state.sessionUser ? [{ role: state.role, email: state.sessionUser.email }] : [] };
    }
    if (sql.includes("INSERT INTO daily_progress")) {
      const key = progressKey(first, second);
      const existing = state.progress.get(key) ?? { probes: 0, answers: 0, solved: false };
      if (third && !existing.solved) existing.solved = existing.solved;
      state.progress.set(key, existing);
      return {
        rows: [{ probes_used: existing.probes, answers_used: existing.answers, solved: existing.solved }],
      };
    }
    if (sql.includes("SET probes_used = probes_used + 1")) {
      const budget = Number(third);
      const entry = state.progress.get(progressKey(first, second));
      // Faithful to Postgres: updating a row that does not exist changes nothing.
      if (!entry || entry.probes >= budget) return { rows: [] };
      entry.probes += 1;
      return { rows: [{ probes_used: entry.probes }] };
    }
    if (sql.includes("SET answers_used = answers_used + 1")) {
      const budget = Number(third);
      const entry = state.progress.get(progressKey(first, second));
      if (!entry || entry.answers >= budget) return { rows: [] };
      entry.answers += 1;
      return { rows: [{ answers_used: entry.answers }] };
    }
    if (sql.includes("SET solved = true")) {
      const entry = state.progress.get(progressKey(first, second));
      if (entry) entry.solved = true;
      return { rows: [] };
    }
    if (sql.includes("INSERT INTO daily_attempts")) {
      state.attempts.push({ params });
      return { rows: [] };
    }
    if (sql.includes("FROM daily_attempts")) {
      return { rows: [] };
    }
    if (sql.includes("LEFT JOIN daily_progress s")) {
      return { rows: [] };
    }
    return { rows: [] };
  }),
};

vi.mock("~/lib/db", () => ({ pool }));
vi.mock("~/lib/auth", () => ({
  auth: {
    api: {
      getSession: async () => (state.sessionUser ? { user: state.sessionUser, session: {} } : null),
    },
  },
}));

const { GET: getToday } = await import("./today");
const { POST: postProbe } = await import("./probe");
const { POST: postAnswer } = await import("./answer");
const { todayPuzzleDate } = await import("~/lib/dailyClock");

const PLAYER = "11111111-2222-3333-4444-555555555555";

function makeEvent(url: string, body?: unknown, cookie = `fla_daily=${PLAYER}`) {
  const headers = new Headers();
  if (cookie) headers.set("cookie", cookie);
  return {
    params: {} as Record<string, string>,
    request: {
      url: `http://localhost:3000${url}`,
      headers,
      json: async () => (body === undefined ? (body as never) : body),
    },
  };
}

beforeEach(() => {
  state.puzzle = incrementPuzzleRow(todayPuzzleDate());
  state.progress = new Map();
  state.attempts = [];
  state.problemsBySlug = new Map([["tape-copy", tapeCopyProblemRow()]]);
  state.sessionUser = null;
  state.role = "user";
  state.queries.length = 0;
});

describe("GET /api/daily/today", () => {
  it("mints a player cookie for a brand-new browser", async () => {
    const res = await getToday(makeEvent("/api/daily/today", undefined, ""));
    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie")).toContain("fla_daily=");
  });

  it("shows the puzzle without its answers", async () => {
    const body = await (await getToday(makeEvent("/api/daily/today"))).json();
    expect(body.puzzle.kind).toBe("blackbox");
    expect(body.puzzle.inputs).toEqual(["1011", "111"]);
    expect(body.probesLeft).toBe(6);
    expect(body.answersLeft).toBe(3);
    expect(body.streak).toEqual({ current: 0, best: 0 });
    const text = JSON.stringify(body);
    expect(text).not.toContain("1100"); // no expected tape
    expect(text).not.toContain('"machine"'); // no hidden machine
  });

  it("says there is no puzzle when the admin has not scheduled today", async () => {
    state.puzzle = null;
    const body = await (await getToday(makeEvent("/api/daily/today"))).json();
    expect(body.puzzle).toBeNull();
    expect(body.secondsUntilRollover).toBeGreaterThan(0);
  });
});

describe("POST /api/daily/probe", () => {
  it("returns the tape the hidden machine produced", async () => {
    const res = await postProbe(makeEvent("/api/daily/probe", { input: "1001" }));
    const body = await res.json();
    expect(body.tape).toBe("1010");
    expect(body.result).toBe("halt");
    expect(body.probesLeft).toBe(5);
  });

  it("spends probes and never touches the answer budget", async () => {
    await postProbe(makeEvent("/api/daily/probe", { input: "0" }));
    const body = await (await postProbe(makeEvent("/api/daily/probe", { input: "1" }))).json();
    expect(body.probesLeft).toBe(4);
    expect(body.answersLeft).toBe(3);
    expect(state.progress.get(`${PLAYER}|p1`)!.answers).toBe(0);
  });

  it("runs out of probes and then refuses", async () => {
    for (let i = 0; i < 6; i++) {
      const res = await postProbe(makeEvent("/api/daily/probe", { input: "0" }));
      expect(res.status).toBe(200);
    }
    const res = await postProbe(makeEvent("/api/daily/probe", { input: "0" }));
    expect(res.status).toBe(429);
    const body = await res.json();
    expect(body.retryAfter).toBeGreaterThan(0);
    expect(state.progress.get(`${PLAYER}|p1`)!.probes).toBe(6);
  });

  it("rejects an oversized input without spending anything", async () => {
    const res = await postProbe(makeEvent("/api/daily/probe", { input: "1".repeat(80) }));
    expect(res.status).toBe(400);
    expect(state.progress.get(`${PLAYER}|p1`)?.probes ?? 0).toBe(0);
  });

  it("refuses to probe an input the player has been asked to predict", async () => {
    // The listed inputs are 1011 and 111. A probe prints the whole run, so these
    // would be the answer rather than evidence — and probes outnumber predictions.
    const res = await postProbe(makeEvent("/api/daily/probe", { input: "1011" }));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error.join(" ")).toMatch(/prediction/i);
    expect(state.progress.get(`${PLAYER}|p1`)?.probes ?? 0).toBe(0);
    expect(state.attempts).toHaveLength(0);

    // Padding the same question with whitespace is the same question.
    await postProbe(makeEvent("/api/daily/probe", { input: "  111  " }));
    expect(state.progress.get(`${PLAYER}|p1`)?.probes ?? 0).toBe(0);
  });

  it("still probes the neighbourhood of a prediction", async () => {
    const res = await postProbe(makeEvent("/api/daily/probe", { input: "10111" }));
    expect(res.status).toBe(200);
    expect((await res.json()).probesLeft).toBe(5);
  });

  it("refuses a probe containing symbols the machine cannot read", async () => {
    // The machine has no rule for `→` or a space: it would halt on the spot and
    // hand the junk back as a "tape", so the board fills with meaningless rows.
    const res = await postProbe(makeEvent("/api/daily/probe", { input: "1011 → 1100" }));
    expect(res.status).toBe(400);
    const message = (await res.json()).error.join(" ");
    expect(message).toMatch(/can read|not part of its alphabet/i);
    // The first offender is the space, which a backtick would render invisible.
    expect(message).toContain("a space");
    // It names what you typed and nothing else: Σ of a marker machine contains
    // the marker, so enumerating it would solve half the puzzle.
    expect(message).not.toContain("may only contain");
    expect(state.progress.get(`${PLAYER}|p1`)?.probes ?? 0).toBe(0);
    expect(state.attempts).toHaveLength(0);

    const letters = await postProbe(makeEvent("/api/daily/probe", { input: "ghjkg" }));
    expect(letters.status).toBe(400);
    expect(((await letters.json()).error.join(" ") as string)).toContain("`g`");
  });

  it("has nothing to probe on a build day", async () => {
    state.puzzle = catalogPuzzleRow(todayPuzzleDate());
    const res = await postProbe(makeEvent("/api/daily/probe", { input: "1" }));
    expect(res.status).toBe(405);
  });
});

describe("POST /api/daily/answer", () => {
  it("accepts a fully correct prediction and locks the day", async () => {
    const res = await postAnswer(
      makeEvent("/api/daily/answer", {
        predictions: [
          { tape: "1100", result: "halt" },
          { tape: "1000", result: "halt" },
        ],
      }),
    );
    const body = await res.json();
    expect(body.accepted).toBe(true);
    expect(body.solved).toBe(true);
    expect(body.reveal).toBeUndefined();
    expect(state.progress.get(`${PLAYER}|p1`)!.solved).toBe(true);

    // Wordle's rule: once cleared, the day is done.
    const again = await postAnswer(makeEvent("/api/daily/answer", {
      predictions: [{ tape: "x", result: "halt" }, { tape: "y", result: "halt" }],
    }));
    expect(again.status).toBe(409);
  });

  it("shows tiles for a wrong answer and hides the truth", async () => {
    const res = await postAnswer(
      makeEvent("/api/daily/answer", {
        predictions: [
          { tape: "1101", result: "halt" },
          { tape: "1000", result: "halt" },
        ],
      }),
    );
    const body = await res.json();
    expect(body.accepted).toBe(false);
    expect(body.answersLeft).toBe(2);
    expect(body.locked).toBe(false);
    expect(body.slots[0].cellTiles).toEqual(["exact", "exact", "exact", "wrong"]);
    const text = JSON.stringify(body);
    expect(text).not.toContain('"expectedTape"');
    expect(text).not.toContain("1100");
    expect(text).not.toContain('"machine"');
  });

  it("reveals the machine to the player who runs out, and nobody else", async () => {
    const wrong = { predictions: [{ tape: "0", result: "rej" as const }, { tape: "0", result: "rej" as const }] };
    await postAnswer(makeEvent("/api/daily/answer", wrong));
    await postAnswer(makeEvent("/api/daily/answer", wrong));
    const last = await postAnswer(makeEvent("/api/daily/answer", wrong));
    const body = await last.json();

    expect(body.locked).toBe(true);
    expect(body.answersLeft).toBe(0);
    expect(body.reveal.machine.states).toBeTruthy();
    expect(body.reveal.slots.map((s: any) => s.expectedTape)).toEqual(["1100", "1000"]);

    // A fourth attempt is refused outright — nothing more to learn.
    expect((await postAnswer(makeEvent("/api/daily/answer", wrong))).status).toBe(429);
  });

  it("keeps the reveal back when the puzzle says archive_only", async () => {
    state.puzzle = { ...incrementPuzzleRow(todayPuzzleDate()), reveal_policy: "archive_only" };
    const wrong = { predictions: [{ tape: "0", result: "rej" as const }, { tape: "0", result: "rej" as const }] };
    await postAnswer(makeEvent("/api/daily/answer", wrong));
    await postAnswer(makeEvent("/api/daily/answer", wrong));
    const body = await (await postAnswer(makeEvent("/api/daily/answer", wrong))).json();
    expect(body.locked).toBe(true);
    expect(body.reveal).toBeUndefined();
  });

  it("refuses a prediction set that does not match the puzzle", async () => {
    const res = await postAnswer(makeEvent("/api/daily/answer", { predictions: [{ tape: "1", result: "halt" }] }));
    expect(res.status).toBe(400);
    expect(state.progress.get(`${PLAYER}|p1`)!.answers).toBe(0);
  });

  it("grades a build day through the problem engine and counts hidden cases", async () => {
    state.puzzle = catalogPuzzleRow(todayPuzzleDate());
    const res = await postAnswer(makeEvent("/api/daily/answer", { machine: tapeCopyMachine() }));
    const body = await res.json();
    expect(body.accepted).toBe(true);
    expect(body.total).toBe(5);
    expect(body.cases.filter((c: any) => c.hidden).length).toBe(3);
    expect(JSON.stringify(body)).not.toContain("1101|1101");
  });

  it("does not accept a build machine of the wrong variant", async () => {
    state.puzzle = catalogPuzzleRow(todayPuzzleDate());
    const body = await (
      await postAnswer(makeEvent("/api/daily/answer", { machine: { ...tapeCopyMachine(), variant: "single-tape" } }))
    ).json();
    expect(body.accepted).toBe(false);
    expect(body.notes.join(" ")).toContain("multi-tape");
  });
});

// The catalog copy machine from src/examples/multitape-copy's simpler sibling.
function tapeCopyMachine() {
  return {
    states: [
      { id: "0", label: "qcopy", x: 0, y: 0, isStart: true, isAccept: false, isReject: false, isHalt: false },
      { id: "1", label: "qdone", x: 0, y: 0, isStart: false, isAccept: true, isReject: false, isHalt: false },
    ],
    transitions: [
      { id: "0", curr_state: "0", input: ["0", "_"], next_state: "0", output: ["0", "0"], direction: ["R", "R"] },
      { id: "1", curr_state: "0", input: ["1", "_"], next_state: "0", output: ["1", "1"], direction: ["R", "R"] },
      { id: "2", curr_state: "0", input: ["_", "_"], next_state: "1", output: ["_", "_"], direction: ["S", "S"] },
    ],
    inputAlphabet: ["0", "1"],
    tapeAlphabet: ["_", "0", "1"],
    blank: "_",
    variant: "multi-tape",
    tapeCount: 2,
  };
}

// ─── Row shapes (kept here: a non-route file in routes/api would be a route) ───

const INCREMENT_MACHINE = {
  states: [
    { id: "0", label: "qscan", x: 200, y: 200, isStart: true, isAccept: false, isReject: false, isHalt: false },
    { id: "1", label: "qcarry", x: 440, y: 200, isStart: false, isAccept: false, isReject: false, isHalt: false },
    { id: "2", label: "qhalt", x: 680, y: 200, isStart: false, isAccept: false, isReject: false, isHalt: true },
  ],
  transitions: [
    { id: "0", curr_state: "0", input: ["0"], next_state: "0", output: ["0"], direction: ["R"] },
    { id: "1", curr_state: "0", input: ["1"], next_state: "0", output: ["1"], direction: ["R"] },
    { id: "2", curr_state: "0", input: ["_"], next_state: "1", output: ["_"], direction: ["L"] },
    { id: "3", curr_state: "1", input: ["1"], next_state: "1", output: ["0"], direction: ["L"] },
    { id: "4", curr_state: "1", input: ["0"], next_state: "2", output: ["1"], direction: ["L"] },
    { id: "5", curr_state: "1", input: ["_"], next_state: "2", output: ["1"], direction: ["L"] },
  ],
  inputAlphabet: ["0", "1"],
  tapeAlphabet: ["_", "0", "1"],
  blank: "_",
  variant: "computational",
  tapeCount: 1,
};

/** Black box: predict the tape of the binary incrementer on two inputs. */
function incrementPuzzleRow(date: string): Record<string, unknown> {
  return {
    id: "p1",
    puzzle_date: date,
    kind: "blackbox",
    statement: "## Black box",
    probe_budget: 6,
    answer_budget: 3,
    reveal_policy: "lockout",
    machine: INCREMENT_MACHINE,
    answer_slots: [
      { input: "1011", expectedTape: "1100", expected: "halt" },
      { input: "111", expectedTape: "1000", expected: "halt" },
    ],
    cases: [],
    starter_source: "",
    hidden_refs: [],
    problem_slug: null,
    created_by: null,
  };
}

/** A catalog problem scheduled as the day's build puzzle. */
function catalogPuzzleRow(date: string): Record<string, unknown> {
  return {
    id: "p2",
    puzzle_date: date,
    kind: "build",
    statement: "",
    probe_budget: 0,
    answer_budget: 3,
    reveal_policy: "lockout",
    machine: null,
    answer_slots: [],
    cases: [],
    starter_source: "",
    hidden_refs: [],
    problem_slug: "tape-copy",
    created_by: null,
  };
}

function tapeCopyProblemRow(): Record<string, unknown> {
  return {
    id: "prob-1",
    slug: "tape-copy",
    title: "Tape Copy",
    difficulty: "easy",
    statement: "## Tape Copy",
    variant: "multi-tape",
    tape_count: 2,
    starter_source: "setVariant(multi-tape);",
    constraints: {},
    is_builtin: true,
    author_user_id: null,
    cases: [
      { id: "1", name: "copy 1010", input: "1010", expectedOutput: "1010|1010", expected: "acc", cutoff: 0, visibility: "public" },
      { id: "2", name: "copy single", input: "0", expectedOutput: "0|0", expected: "acc", cutoff: 0, visibility: "public" },
      { id: "3", name: "copy empty", input: "", expectedOutput: "", expected: "acc", cutoff: 0, visibility: "private" },
      { id: "4", name: "copy all ones", input: "111", expectedOutput: "111|111", expected: "acc", cutoff: 0, visibility: "private" },
      { id: "5", name: "copy long", input: "1001", expectedOutput: "1001|1001", expected: "acc", cutoff: 0, visibility: "private" },
    ],
  };
}
