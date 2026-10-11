import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, type DisposeFunction } from "solid-js/web";
import ProblemPanel, { parseStatement, parseInline } from "./ProblemPanel";
import ProblemTestCaseList from "./ProblemTestCaseList";
import {
  clearProblem,
  loadProblem,
  markProgress,
  problemRole,
  submitCurrentProblem,
  verdict,
  submitting,
} from "../store/problemStore";
import type { ProblemListItem, ProblemPublicView } from "../engine/problemTypes";
import type { SubmissionResult } from "../lib/problems";

const mocks = vi.hoisted(() => ({
  problem: null as unknown,
  submission: null as unknown,
  list: [] as unknown,
}));

vi.mock("~/lib/problems", () => ({
  fetchProblem: async () => mocks.problem,
  fetchProblemList: async () => mocks.list,
  submitProblem: async () => mocks.submission,
  publishProblem: async () => ({ problem: null, errors: [] }),
}));

const view: ProblemPublicView = {
  slug: "even-ones",
  title: "Even Number Of Ones",
  difficulty: "easy",
  statement: "## Even Ones\n\nAccept inputs with an **even** number of `1`s.",
  variant: "single-tape",
  tapeCount: 1,
  starterSource: "",
  constraints: {},
  isBuiltin: true,
  authorUserId: null,
  privateCaseCount: 2,
  cases: [
    { id: "1", name: "no ones", input: "00", expectedOutput: "00", expected: "acc", cutoff: 0 },
    { id: "2", name: "single one", input: "1", expectedOutput: "1", expected: "rej", cutoff: 0 },
  ],
};

function verdictFixture(overrides: Partial<SubmissionResult> = {}): SubmissionResult {
  return {
    accepted: true,
    passed: 4,
    total: 4,
    cases: [
      {
        label: "1",
        name: "no ones",
        hidden: false,
        passed: true,
        reason: "ok",
        steps: 3,
        detail: {
          name: "no ones", input: "00", expectedOutput: "00", expected: "acc",
          actualOutput: "00", actual: "acc",
        },
      },
      { label: "hidden-1", name: "HIDDEN CASE 1", hidden: true, passed: true, reason: "ok", steps: 4 },
    ],
    notes: [],
    recorded: true,
    attempts: 2,
    ...overrides,
  };
}

let container: HTMLDivElement;
let dispose: DisposeFunction | undefined;

function mount() {
  dispose = render(
    () => (
      <ProblemPanel
        onCollapse={collapseSpy}
        onSubmit={submitSpy}
        onSave={saveSpy}
        saving={false}
        saved={false}
      />
    ),
    container,
  );
}

const collapseSpy = vi.fn();
const submitSpy = vi.fn();
const saveSpy = vi.fn();

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  mocks.problem = view;
  mocks.submission = null;
  mocks.list = [];
});

afterEach(() => {
  dispose?.();
  dispose = undefined;
  container.remove();
  clearProblem();
  vi.clearAllMocks();
});

const text = () => container.textContent ?? "";
const buttonFor = (selector: string) =>
  container.querySelector<HTMLButtonElement>(selector);

describe("ProblemPanel", () => {
  it("renders the QUEST frame with no problem loaded", () => {
    mocks.problem = null;
    mount();
    expect(text()).toContain("QUEST");
  });

  it("shows the title, difficulty and the cases the solver may see", async () => {
    await loadProblem("even-ones", null);
    mount();

    expect(text()).toContain("Even Number Of Ones");
    expect(text()).toContain("EASY");
    expect(text()).toContain("no ones");
    expect(text()).toContain("EXAMPLES");
    expect(text()).toContain("2 HIDDEN CASES ALSO RUN ON SUBMIT");
    expect(text()).toContain("Even Ones");
  });

  it("renders the statement as elements, not markdown syntax", async () => {
    await loadProblem("even-ones", null);
    mount();

    const statement = container.querySelector(".retro-problem-statement");
    expect(statement?.querySelector("h2")?.textContent).toBe("Even Ones");
    expect(statement?.querySelector("code")?.textContent).toBe("1");
    expect(statement?.querySelector("strong")?.textContent).toBe("even");
    expect(text()).not.toContain("**even**");
    expect(text()).not.toContain("## ");
  });

  it("shows the cleared stamp and attempt count from progress", async () => {
    await loadProblem("even-ones", null);
    markProgress(true, 5);
    mount();
    expect(text()).toContain("CLEARED");
    expect(text()).toContain("5 TRIES");
  });

  it("renders an accepted verdict with a score", async () => {
    await loadProblem("even-ones", null);
    mocks.submission = verdictFixture();
    await submitCurrentProblem({});

    mount();
    expect(text()).toContain("STAGE CLEARED");
    expect(text()).toContain("4/4");
    expect(text()).toContain("HIDDEN CASE 1");
    expect(verdict()?.accepted).toBe(true);
  });

  it("labels a failed public case and prints what it wanted", async () => {
    await loadProblem("even-ones", null);
    mocks.submission = verdictFixture({
      accepted: false,
      passed: 1,
      total: 2,
      cases: [
        {
          label: "1",
          name: "no ones",
          hidden: false,
          passed: false,
          reason: "mismatch",
          steps: 3,
          detail: {
            name: "no ones", input: "00", expectedOutput: "00", expected: "acc",
            actualOutput: "0", actual: "acc",
          },
        },
      ],
      notes: ['This problem requires the "multi-tape" variant, not "single-tape"'],
    });
    await submitCurrentProblem({});

    mount();
    expect(text()).toContain("GAME OVER");
    expect(text()).toContain("1/2");
    expect(text()).toContain("TAPE DIFFERS");
    expect(text()).toContain("WANT 00");
    expect(text()).toContain("multi-tape");
  });

  it("warns when a verdict was not recorded", async () => {
    await loadProblem("even-ones", null);
    mocks.submission = verdictFixture({ recorded: false, attempts: null });
    await submitCurrentProblem({});

    mount();
    expect(text()).toContain("NOT RECORDED");
  });

  it("labels the author and shows their private set", async () => {
    mocks.problem = { ...view, authorUserId: "u1", cases: [...view.cases, { ...view.cases[1], visibility: "private" }] };
    await loadProblem("even-ones", "u1");
    mount();

    expect(problemRole()).toBe("author");
    expect(text()).toContain("YOU PUBLISHED THIS PROBLEM");
    expect(text()).toContain("PRIVATE");
  });

  it("calls back on submit and collapse", () => {
    mount();
    buttonFor(".retro-problem-submit")?.click();
    expect(submitSpy).toHaveBeenCalledTimes(1);
    buttonFor(".retro-problem-collapse")?.click();
    expect(collapseSpy).toHaveBeenCalledTimes(1);
  });

  it("enables submit when idle and shows SAVE", () => {
    mount();
    expect(submitting()).toBe(false);
    expect(buttonFor(".retro-problem-submit")?.disabled).toBe(false);
    expect(buttonFor(".retro-problem-save")?.textContent).toBe("SAVE");
  });

  it("shows a spinner label while submitting", async () => {
    let release: (v: SubmissionResult) => void = () => {};
    mocks.problem = view;
    mocks.submission = new Promise<SubmissionResult>((resolve) => {
      release = resolve;
    });
    await loadProblem("even-ones", null);
    void submitCurrentProblem({});

    mount();
    expect(buttonFor(".retro-problem-submit")?.disabled).toBe(true);
    expect(buttonFor(".retro-problem-submit")?.textContent).toBe("…");

    release(verdictFixture());
    await Promise.resolve();
  });
});

describe("ProblemTestCaseList", () => {
  function mountList(cases: ProblemPublicView["cases"]) {
    dispose = render(() => <ProblemTestCaseList cases={cases as never} />, container);
  }

  it("lists input, expected tape and result per case", () => {
    mountList(view.cases);
    expect(text()).toContain("INPUT");
    expect(text()).toContain("00");
    expect(text()).toContain("ACC");
    expect(text()).toContain("REJ");
  });

  it("tags private cases in the author view", () => {
    mountList([{ ...view.cases[0], visibility: "private" } as never]);
    expect(text()).toContain("PRIVATE");
  });

  it("says (empty) for a zero-length input and (any) for an unchecked tape", () => {
    mountList([{ ...view.cases[0], input: "", expectedOutput: "" }]);
    expect(text()).toContain("(empty)");
    expect(text()).toContain("(any)");
  });
});

describe("statement markdown subset", () => {
  it("maps headings, paragraphs and lists to blocks", () => {
    expect(parseStatement("## T\n\ntext\nmore\n- a\n- b")).toEqual([
      { kind: "h2", text: "T" },
      { kind: "p", text: "text more" },
      { kind: "ul", items: ["a", "b"] },
    ]);
  });

  it("starts a list on its own line but keeps it in one block", () => {
    expect(parseStatement("intro\n- one\n- two")).toEqual([
      { kind: "p", text: "intro" },
      { kind: "ul", items: ["one", "two"] },
    ]);
  });

  it("renders sub-headings", () => {
    expect(parseStatement("### Sub")).toEqual([{ kind: "h3", text: "Sub" }]);
  });

  it("parses inline code, bold and emphasis", () => {
    expect(parseInline("use `L` and **bold** and *em*")).toEqual([
      "use ",
      { kind: "code", text: "L" },
      " and ",
      { kind: "strong", text: "bold" },
      " and ",
      { kind: "em", text: "em" },
    ]);
  });

  it("leaves plain text untouched", () => {
    expect(parseInline("nothing fancy")).toEqual(["nothing fancy"]);
  });
});
