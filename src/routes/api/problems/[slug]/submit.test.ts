import { describe, it, expect, vi, beforeEach } from "vitest";

const queries: { sql: string; params: unknown[] }[] = [];
let problemRow: Record<string, unknown> | null = null;
let sessionUser: { id: string } | null = null;

const pool = {
  query: vi.fn(async (sql: string, params: unknown[] = []) => {
    queries.push({ sql, params });
    if (sql.includes("FROM problems")) {
      return problemRow ? { rows: [problemRow] } : { rows: [] };
    }
    return { rows: [{ attempts: 3, accepted: true }] };
  }),
};

vi.mock("~/lib/db", () => ({ pool }));
vi.mock("~/lib/auth", () => ({
  auth: {
    api: {
      getSession: async () =>
        sessionUser ? { user: sessionUser, session: {} } : null,
    },
  },
}));

const { POST } = await import("./submit");

const cases = [
  { id: "1", name: "visible one", input: "1", expectedOutput: "1", expected: "acc", cutoff: 0, visibility: "public" },
  { id: "2", name: "secret pair", input: "11", expectedOutput: "00", expected: "acc", cutoff: 0, visibility: "private" },
];

function rowFor(overrides: Record<string, unknown> = {}) {
  return {
    id: "p1",
    slug: "toggle",
    title: "Toggle",
    difficulty: "easy",
    statement: "## Toggle",
    variant: "single-tape",
    tape_count: 1,
    starter_source: "",
    constraints: {},
    is_builtin: true,
    author_user_id: null,
    cases,
    ...overrides,
  };
}

// q0 --1/R--> q1(accept), writing the symbol it read.
const passingMachine = {
  states: [
    { id: "q0", label: "q0", x: 0, y: 0, isStart: true, isAccept: false, isReject: false },
    { id: "q1", label: "q1", x: 0, y: 0, isStart: false, isAccept: true, isReject: false },
  ],
  transitions: [
    { id: "t0", curr_state: "q0", input: ["1"], next_state: "q1", output: ["1"], direction: ["R"] },
  ],
  inputAlphabet: ["1"],
  tapeAlphabet: ["1", "_"],
  blank: "_",
  variant: "single-tape",
  tapeCount: 1,
};

function submitRequest(body: unknown) {
  return {
    params: { slug: "toggle" },
    request: new Request("http://localhost/api/problems/toggle/submit", {
      method: "POST",
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  };
}

beforeEach(() => {
  queries.length = 0;
  problemRow = rowFor();
  sessionUser = { id: "u1" };
});

describe("POST /api/problems/:slug/submit", () => {
  it("grades against private cases the client never saw", async () => {
    const res = await POST(submitRequest({ machine: passingMachine }));
    const body = await res.json();

    // The machine satisfies the public case but not the hidden "00" expectation.
    expect(body.accepted).toBe(false);
    expect(body.passed).toBe(1);
    expect(body.total).toBe(2);
  });

  it("does not leak hidden expectations or names into the response", async () => {
    const res = await POST(submitRequest({ machine: passingMachine }));
    const text = await res.text();
    expect(text).not.toContain("secret pair");
    expect(text).not.toContain('"expectedOutput":"00"');
    expect(text).toContain("HIDDEN CASE 1");
    expect(text).toContain("visible one");
  });

  it("records a submission for a signed-in solver", async () => {
    const res = await POST(submitRequest({ machine: passingMachine }));
    const body = await res.json();
    expect(body.recorded).toBe(true);
    expect(body.attempts).toBe(3);
    expect(queries.some((q) => q.sql.includes("INSERT INTO problem_submissions"))).toBe(true);
  });

  it("grades anonymously without writing progress", async () => {
    sessionUser = null;
    const res = await POST(submitRequest({ machine: passingMachine }));
    const body = await res.json();
    expect(body.recorded).toBe(false);
    expect(body.total).toBe(2);
    expect(queries.some((q) => q.sql.includes("INSERT INTO problem_submissions"))).toBe(false);
  });

  it("returns the verdict shape, marking hidden rows by label only", async () => {
    const res = await POST(submitRequest({ machine: passingMachine }));
    const body = await res.json();
    expect(body.cases[1]).toMatchObject({ label: "hidden-1", hidden: true, name: "HIDDEN CASE 1" });
    expect(body.cases[1].detail).toBeUndefined();
    expect(body.cases[0].detail).toBeDefined();
  });

  it("rejects a malformed machine before simulating it", async () => {
    const res = await POST(submitRequest({ machine: { states: [], transitions: "nope" } }));
    expect(res.status).toBe(400);
    expect(queries.filter((q) => q.sql.includes("INSERT"))).toHaveLength(0);
  });

  it("rejects a non-JSON body", async () => {
    const res = await POST(submitRequest("not json"));
    expect(res.status).toBe(400);
  });

  it("404s for an unknown or unsafe slug", async () => {
    problemRow = null;
    expect((await POST(submitRequest({ machine: passingMachine }))).status).toBe(404);

    const res = await POST({
      params: { slug: "../../etc/passwd" },
      request: new Request("http://localhost/api/problems/x/submit", {
        method: "POST",
        body: JSON.stringify({ machine: passingMachine }),
      }),
    });
    expect(res.status).toBe(404);
  });
});
