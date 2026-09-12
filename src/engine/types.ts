export type Move = "L" | "R";

export const BLANK = "_";

export interface State {
  id: string;
  label: string;
  x: number;
  y: number;
  isStart: boolean;
  isReject: boolean;
  isAccept: boolean;
}

export interface Transition {
  id: string;
  curr_state: string;
  input: string;
  next_state: string;
  output: string;
  direction: Move;
}

export interface TuringMachine {
  states: State[];
  transitions: Transition[];
  tape: Tape[];
  inputAlphabet: string[];
  tapeAlphabet: string[];
  variant: string;
  tapeCount: number;
}

export interface Tape {
  content: string[];
  headIndex: number;
}

export interface Configuration {
  stateId: string;
  tapes: Tape[];
  step: number;
  halted: boolean;
  accepted?: boolean;
}

export interface IOTest {
  id: string;
  title: string;
  cutoff: number;
  input: string;
  output: string;
  result: "accepted" | "rejected" | "halted";
}
