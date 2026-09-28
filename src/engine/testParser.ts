import type { TestCase } from "../components/TestModal";

const RESULT_ALIASES: Record<string, TestCase["expected"]> = {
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

export default function testParser(rawCode: string): TestCase[] {
  const tests: TestCase[] = [];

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
    });
  }

  return tests;
}
