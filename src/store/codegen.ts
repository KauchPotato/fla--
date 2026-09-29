import type { State, Transition, Variant } from "../engine/types";
import { isMultiTapeVariant } from "../engine/tmUtils";

export function generateCode(
  states: State[],
  transitions: Transition[],
  inputAlphabet: string[],
  blank: string,
  variant: Variant,
  tapeCount: number
): string {
  const lines: string[] = [];

  lines.push(`setVariant(${variant});`);
  if (isMultiTapeVariant(variant)) {
    lines.push(`setTapeCount(${tapeCount});`);
  }

  if (inputAlphabet.length > 0) {
    lines.push(`setAlpha(${inputAlphabet.join(",")});`);
  }

  lines.push(`setBlank(${blank});`);

  const formatGroup = (symbols: string[]) =>
    isMultiTapeVariant(variant)
      ? `{${symbols.join(",")}}`
      : symbols[0] ?? blank;

  if (states.length > 0) {
    const stateLabels = states.map((s) => s.label).join(",");
    lines.push(`makeStates(${stateLabels});`);
  }

  const startState = states.find((s) => s.isStart);
  if (startState) {
    lines.push(`makeInit(${startState.label});`);
  }

  const acceptStates = states.filter((s) => s.isAccept);
  for (const state of acceptStates) {
    lines.push(`makeAccept(${state.label});`);
  }

  const rejectStates = states.filter((s) => s.isReject);
  for (const state of rejectStates) {
    lines.push(`makeReject(${state.label});`);
  }

  const haltStates = states.filter((s) => s.isHalt);
  for (const state of haltStates) {
    lines.push(`makeHalt(${state.label});`);
  }

  for (const t of transitions) {
    const currState = states.find((s) => s.id === t.curr_state);
    const nextState = states.find((s) => s.id === t.next_state);
    if (currState && nextState) {
      const input = formatGroup(t.input);
      const output = formatGroup(t.output);
      const direction = formatGroup(t.direction);
      lines.push(
        `makeTransitions(${currState.label}, ${input} -> ${nextState.label}, ${output}, ${direction});`
      );
    }
  }

  return lines.join("\n");
}
