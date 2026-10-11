import { BLANK } from "./types";

/** Blank-padded tape → the significant run of symbols. */
export function trimTape(tape: string[]): string[] {
  let start = 0;
  let end = tape.length;
  while (start < end && tape[start] === BLANK) start++;
  while (end > start && tape[end - 1] === BLANK) end--;
  return tape.slice(start, end);
}

/**
 * An expected-output string → symbols. `""` and the blank both mean "do not
 * check this tape", which is how `*` survives from the test editor.
 */
export function parseExpected(output: string): string[] {
  if (output === BLANK || output === "") return [];
  return output.split("");
}

export function formatTape(symbols: string[]): string {
  return symbols.join("");
}

/** Per-tape strings joined with `|`, the multi-tape expected-output syntax. */
export function joinTapes(tapes: string[][]): string {
  return tapes.map(formatTape).join("|");
}
