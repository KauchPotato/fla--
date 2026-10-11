import type { ProblemCase, Visibility } from "./problemTypes";
import type { TestCase } from "../components/TestModal";

const RESULT_ALIASES: Record<string, ProblemCase["expected"]> = {
  acc: "acc",
  accepted: "acc",
  accept: "acc",
  rej: "rej",
  rejected: "rej",
  reject: "rej",
  halt: "halt",
  halted: "halt",
  cut: "cut",
  cutoff: "cut",
};

/** Optional 6th argument is the visibility tag; untagged cases are public. */
function parseVisibility(raw: string | undefined): Visibility {
  const value = (raw ?? "").toLowerCase();
  return value === "private" ? "private" : "public";
}

/**
 * Inverse of the parser above. `*` means "do not check the tape"; the
 * visibility tag is only written when the case carries one, so plain test cases
 * round-trip unchanged.
 */
export function serializeTests(cases: TestCase[]): string {
  return cases
    .map((c) => {
      const visibility = "visibility" in c ? `, ${(c as ProblemCase).visibility}` : "";
      return `makeiotest(${c.name}, ${c.cutoff}, ${c.input}, ${c.expectedOutput || "*"}, ${c.expected}${visibility});`;
    })
    .join("\n");
}

export default function testParser(rawCode: string): ProblemCase[] {
  const tests: ProblemCase[] = [];

  const lines = rawCode.split(";");
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (line === "") continue;

    const match = line.match(/^makeiotests?\((.*)\)$/i);
    if (!match) continue;

    const args = match[1].split(",").map((a) => a.trim());
    if (args.length < 5) continue;

    const result = RESULT_ALIASES[args[4].toLowerCase()];
    if (!result) continue;

    tests.push({
      id: tests.length.toString(),
      name: args[0],
      input: args[2],
      expectedOutput: args[3] === "*" ? "" : args[3],
      expected: result,
      cutoff: Number(args[1]) || 0,
      visibility: parseVisibility(args[5]),
    });
  }

  return tests;
}
