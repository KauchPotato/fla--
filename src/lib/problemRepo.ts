// Server-side helpers for the problem catalog: shape validation for untrusted
// problem JSON, row mapping, and the projection that decides what a caller may
// see. Only imported by /api/problems routes — never from client components.
import type { ProblemCase, ProblemDefinition, ProblemPublicView } from "~/engine/problemTypes";
import type { TestCase } from "~/components/TestModal";

export const MAX_CASES = 20;
const MAX_TITLE = 80;
const MAX_NAME = 80;
const MAX_INPUT = 64;
const MAX_OUTPUT = 128;
const MAX_TEXT = 20_000;
const MAX_CUTOFF = 10_000;

const VARIANTS = ["single-tape", "multi-tape", "multi-step", "multi-tape-multi-step", "computational", "nondeterministic"];
const DIFFICULTIES = ["easy", "medium", "hard"];
const RESULTS = ["acc", "rej", "halt", "cut"];
const VISIBILITIES = ["public", "private"];

const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,62}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function textErrors(value: unknown, max: number, field: string, required: boolean): string[] {
  if (typeof value !== "string") {
    return required ? [`${field} must be a string`] : [];
  }
  if (value.length > max) return [`${field} must be at most ${max} characters`];
  return [];
}

export function isValidSlug(slug: unknown): slug is string {
  return typeof slug === "string" && SLUG_RE.test(slug);
}

/** One test case as stored in `problems.cases`. */
export function validateCase(raw: unknown): { case: ProblemCase | null; errors: string[] } {
  if (!isRecord(raw)) return { case: null, errors: ["each case must be an object"] };
  const errors = [
    ...textErrors(raw.name, MAX_NAME, "case.name", true),
    ...textErrors(raw.input, MAX_INPUT, "case.input", false),
    ...textErrors(raw.expectedOutput, MAX_OUTPUT, "case.expectedOutput", false),
  ];
  if (typeof raw.name !== "string" || raw.name.trim() === "") errors.push("case.name is required");
  if (typeof raw.input !== "string") errors.push("case.input must be a string");
  if (typeof raw.expectedOutput !== "string") errors.push("case.expectedOutput must be a string");
  if (!RESULTS.includes(String(raw.expected))) errors.push(`case.expected must be one of ${RESULTS.join(", ")}`);
  if (!VISIBILITIES.includes(String(raw.visibility))) errors.push("case.visibility must be public or private");

  const cutoffRaw = typeof raw.cutoff === "number" ? raw.cutoff : 0;
  if (!Number.isFinite(cutoffRaw) || cutoffRaw < 0 || cutoffRaw > MAX_CUTOFF) {
    errors.push(`case.cutoff must be between 0 and ${MAX_CUTOFF}`);
  }

  if (errors.length) return { case: null, errors };
  return {
    case: {
      id: typeof raw.id === "string" ? raw.id : "",
      name: (raw.name as string).trim(),
      input: raw.input as string,
      // "" means "do not check the tape" — the wildcard is a parser concern,
      // not a storage one, so normalize it here.
      expectedOutput: (raw.expectedOutput as string) === "*" ? "" : (raw.expectedOutput as string),
      expected: raw.expected as ProblemCase["expected"],
      cutoff: Math.floor(cutoffRaw),
      visibility: raw.visibility as ProblemCase["visibility"],
    },
    errors: [],
  };
}

export function validateCases(raw: unknown): { cases: ProblemCase[]; errors: string[] } {
  if (!Array.isArray(raw)) return { cases: [], errors: ["cases must be an array"] };
  if (raw.length === 0) return { cases: [], errors: ["a problem needs at least one test case"] };
  if (raw.length > MAX_CASES) return { cases: [], errors: [`a problem may have at most ${MAX_CASES} test cases`] };

  const cases: ProblemCase[] = [];
  const errors: string[] = [];
  raw.forEach((entry, index) => {
    const result = validateCase(entry);
    if (result.case) cases.push({ ...result.case, id: result.case.id || String(index + 1) });
    else errors.push(...result.errors.map((e) => `case ${index + 1}: ${e}`));
  });
  if (errors.length) return { cases: [], errors };
  if (!cases.some((c) => c.visibility === "public")) {
    return { cases: [], errors: ["a problem needs at least one public test case"] };
  }
  return { cases, errors: [] };
}

/** Validates an authored problem POST/PUT body. */
export function validateProblemInput(raw: unknown): { definition: ProblemDefinition | null; errors: string[] } {
  if (!isRecord(raw)) return { definition: null, errors: ["body must be a JSON object"] };

  const errors: string[] = [];
  if (!isValidSlug(raw.slug)) {
    errors.push("slug must be 2-63 lowercase letters, digits or dashes, starting with a letter or digit");
  }
  errors.push(...textErrors(raw.title, MAX_TITLE, "title", true));
  if (typeof raw.title === "string" && !raw.title.trim()) errors.push("title is required");
  errors.push(...textErrors(raw.statement, MAX_TEXT, "statement", false));
  errors.push(...textErrors(raw.starterSource, MAX_TEXT, "starterSource", false));
  if (!DIFFICULTIES.includes(String(raw.difficulty))) {
    errors.push(`difficulty must be one of ${DIFFICULTIES.join(", ")}`);
  }
  if (!VARIANTS.includes(String(raw.variant))) {
    errors.push(`variant must be one of ${VARIANTS.join(", ")}`);
  }
  const tapeCount = typeof raw.tapeCount === "number" ? raw.tapeCount : 1;
  if (!Number.isInteger(tapeCount) || tapeCount < 1 || tapeCount > 8) {
    errors.push("tapeCount must be between 1 and 8");
  }

  const { cases, errors: caseErrors } = validateCases(raw.cases);
  errors.push(...caseErrors);

  if (errors.length) return { definition: null, errors };

  return {
    definition: {
      slug: raw.slug as string,
      title: (raw.title as string).trim(),
      difficulty: raw.difficulty as ProblemDefinition["difficulty"],
      statement: typeof raw.statement === "string" ? raw.statement : "",
      variant: raw.variant as ProblemDefinition["variant"],
      tapeCount,
      starterSource: typeof raw.starterSource === "string" ? raw.starterSource : "",
      cases,
      constraints: {},
      isBuiltin: false,
      authorUserId: null,
    },
    errors: [],
  };
}

export function rowToDefinition(row: Record<string, unknown>): ProblemDefinition {
  return {
    slug: row.slug as string,
    title: row.title as string,
    difficulty: row.difficulty as ProblemDefinition["difficulty"],
    statement: (row.statement as string) ?? "",
    variant: row.variant as ProblemDefinition["variant"],
    tapeCount: row.tape_count as number,
    starterSource: (row.starter_source as string) ?? "",
    cases: (row.cases ?? []) as ProblemCase[],
    constraints: (row.constraints ?? {}) as ProblemDefinition["constraints"],
    isBuiltin: !!row.is_builtin,
    authorUserId: (row.author_user_id as string | null) ?? null,
  };
}

/**
 * Strips private cases for everyone but the author. Authors get the
 * `visibility` tag back so they can edit the split.
 */
export function projectForClient(
  definition: ProblemDefinition,
  isAuthor: boolean,
): ProblemPublicView & { cases: ProblemCase[] } {
  const { cases, ...rest } = definition;
  const privateCaseCount = cases.filter((c) => c.visibility === "private").length;
  if (isAuthor) return { ...rest, privateCaseCount, cases };
  return {
    ...rest,
    privateCaseCount,
    cases: cases
      .filter((c) => c.visibility === "public")
      .map(({ visibility: _visibility, ...testCase }: ProblemCase): TestCase => testCase),
  };
}
