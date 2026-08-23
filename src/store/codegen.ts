import type { State, Transition } from "../engine/types";

export function generateCode(
  states: State[],
  transitions: Transition[],
  inputAlphabet: string[],
  blank: string
): string {
  const lines: string[] = [];

  // setAlpha
  if (inputAlphabet.length > 0) {
    lines.push(`setAlpha(${inputAlphabet.join(",")});`);
  }

  // setBlank
  lines.push(`setBlank(${blank});`);

  // makeStates
  if (states.length > 0) {
    const stateLabels = states.map((s) => s.label).join(",");
    lines.push(`makeStates(${stateLabels});`);
  }

  // makeInit
  const startState = states.find((s) => s.isStart);
  if (startState) {
    lines.push(`makeInit(${startState.label});`);
  }

  // makeAccept
  const acceptStates = states.filter((s) => s.isAccept);
  for (const state of acceptStates) {
    lines.push(`makeAccept(${state.label});`);
  }

  // makeReject
  const rejectStates = states.filter((s) => s.isReject);
  for (const state of rejectStates) {
    lines.push(`makeReject(${state.label});`);
  }

  // makeTransitions - one per line to avoid parser issues
  for (const t of transitions) {
    const currState = states.find((s) => s.id === t.curr_state);
    const nextState = states.find((s) => s.id === t.next_state);
    if (currState && nextState) {
      lines.push(
        `makeTransitions(${currState.label}/${t.input}->${nextState.label}/${t.output}/${t.direction});`
      );
    }
  }

  return lines.join("\n");
}
