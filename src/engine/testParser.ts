import type { IOTest } from "./types";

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

    tests.push({
      id: tests.length.toString(),
      title: args[0],
      cutoff: Number(args[1]) || 0,
      input: args[2],
      output: args[3],
      result: args[4] as IOTest["result"],
    });
  }

  return tests;
}
