import type { IOTest } from "./types";

const RESULT_ALIASES: Record<string, IOTest["result"]> = {
  acc: "acc",
  accepted: "acc",
  rej: "rej",
  rejected: "rej",
  halt: "halt",
  halted: "halt",
  cut: "cut",
  cutoff: "cut",
};

export default function testParser(rawCode: string): IOTest[] {
  const tests: IOTest[] = [];

  const lines = rawCode.split(";");
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (line === "") continue;

    const match = line.match(/^makeiotest\((.*)\)$/i);
    if (!match) continue;

    const args = match[1].split(",").map((a) => a.trim());
    if (args.length < 5) continue;

    const result = RESULT_ALIASES[args[4].toLowerCase()];
    if (!result) continue;

    tests.push({
      id: tests.length.toString(),
      title: args[0],
      cutoff: Number(args[1]) || 0,
      input: args[2],
      output: args[3],
      result,
    });
  }

  return tests;
}
