import { describe, it, expect } from "vitest";
import {
  isValidSlug,
  projectForClient,
  rowToDefinition,
  validateCase,
  validateCases,
  validateProblemInput,
} from "~/lib/problemRepo";

const goodCase = {
  id: "1",
  name: "accepts one",
  input: "1",
  expectedOutput: "1",
  expected: "acc",
  cutoff: 0,
  visibility: "public",
};

const goodProblem = {
  slug: "my-problem",
  title: "My Problem",
  difficulty: "easy",
  statement: "## Do the thing",
  variant: "single-tape",
  tapeCount: 1,
  starterSource: "setVariant(single-tape);",
  cases: [goodCase, { ...goodCase, id: "2", name: "hidden", visibility: "private" }],
};

describe("isValidSlug", () => {
  it("accepts dash-separated lowercase slugs", () => {
    expect(isValidSlug("even-ones")).toBe(true);
    expect(isValidSlug("a1")).toBe(true);
  });

  it("rejects paths, case, and lengths outside 2-63", () => {
    expect(isValidSlug("A")).toBe(false);
    expect(isValidSlug("a")).toBe(false);
    expect(isValidSlug("-leading")).toBe(false);
    expect(isValidSlug("has space")).toBe(false);
    expect(isValidSlug("../../etc/passwd")).toBe(false);
    expect(isValidSlug("x".repeat(64))).toBe(false);
    expect(isValidSlug(42)).toBe(false);
  });
});

describe("validateCase", () => {
  it("normalizes the wildcard tape expectation to empty", () => {
    const result = validateCase({ ...goodCase, expectedOutput: "*" });
    expect(result.errors).toEqual([]);
    expect(result.case?.expectedOutput).toBe("");
  });

  it("rejects unknown results and visibility values", () => {
    expect(validateCase({ ...goodCase, expected: "maybe" }).errors.join()).toContain("expected");
    expect(validateCase({ ...goodCase, visibility: "secret" }).errors.join()).toContain("visibility");
  });

  it("rejects an out-of-range step budget", () => {
    expect(validateCase({ ...goodCase, cutoff: 5_000_000 }).errors.join()).toContain("cutoff");
  });

  it("rejects oversized inputs", () => {
    expect(validateCase({ ...goodCase, name: "n".repeat(200) }).errors.join()).toContain("name");
  });
});

describe("validateCases", () => {
  it("rejects an empty or non-array set", () => {
    expect(validateCases([]).errors.length).toBeGreaterThan(0);
    expect(validateCases("nope").errors.length).toBeGreaterThan(0);
  });

  it("requires at least one public case so the solver sees something", () => {
    const allPrivate = [{ ...goodCase, visibility: "private" }];
    expect(validateCases(allPrivate).errors.join()).toContain("public");
  });

  it("caps the number of cases", () => {
    const many = Array.from({ length: 40 }, (_, i) => ({ ...goodCase, id: String(i) }));
    expect(validateCases(many).errors.join()).toContain("at most");
  });

  it("fills in missing ids positionally", () => {
    const { id: _id, ...withoutId } = goodCase;
    const result = validateCases([withoutId]);
    expect(result.cases[0].id).toBe("1");
  });
});

describe("validateProblemInput", () => {
  it("accepts a well-formed draft", () => {
    const result = validateProblemInput(goodProblem);
    expect(result.errors).toEqual([]);
    expect(result.definition?.cases).toHaveLength(2);
    expect(result.definition?.isBuiltin).toBe(false);
  });

  it("collects every field error instead of failing on the first", () => {
    const result = validateProblemInput({
      ...goodProblem,
      slug: "Bad Slug",
      difficulty: "impossible",
      variant: "telepathic",
      tapeCount: 99,
    });
    expect(result.definition).toBeNull();
    expect(result.errors.length).toBeGreaterThanOrEqual(4);
  });

  it("rejects non-object bodies", () => {
    expect(validateProblemInput(null).errors.length).toBe(1);
    expect(validateProblemInput("[]").errors.length).toBe(1);
  });
});

describe("rowToDefinition + projectForClient", () => {
  const row = {
    slug: "even-ones",
    title: "Even Number Of Ones",
    difficulty: "easy",
    statement: "## Even",
    variant: "single-tape",
    tape_count: 1,
    starter_source: "setVariant(single-tape);",
    cases: [goodCase, { ...goodCase, id: "2", name: "secret case", expectedOutput: "11", visibility: "private" }],
    constraints: {},
    is_builtin: true,
    author_user_id: null,
  };

  it("maps snake_case columns onto the definition", () => {
    const definition = rowToDefinition(row);
    expect(definition.tapeCount).toBe(1);
    expect(definition.isBuiltin).toBe(true);
    expect(definition.cases).toHaveLength(2);
  });

  it("hides private cases from a solver, keeping only the count", () => {
    const view = projectForClient(rowToDefinition(row), false);
    expect(view.cases).toHaveLength(1);
    expect(view.privateCaseCount).toBe(1);
    const serialized = JSON.stringify(view);
    expect(serialized).not.toContain("secret case");
    expect(serialized).not.toContain('"visibility"');
    expect(serialized).not.toContain("visibility");
  });

  it("gives the author the tagged set back", () => {
    const view = projectForClient(rowToDefinition(row), true);
    expect(view.cases).toHaveLength(2);
    expect(view.cases.map((c) => c.visibility)).toEqual(["public", "private"]);
    expect(view.privateCaseCount).toBe(1);
  });
});
