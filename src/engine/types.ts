export const BLANK = "_";

export type Variant =
  | "single-tape"
  | "multi-tape"
  | "multi-step"
  | "multi-tape-multi-step"
  | "computational"
  | "nondeterministic";

export interface State {
  id: string;
  label: string;
  x: number;
  y: number;
  isStart: boolean;
  isReject: boolean;
  isAccept: boolean;
  /** Computational machines halt when they enter this state; the tape at
   *  that moment is the machine's output. */
  isHalt?: boolean;
  /** User ID of the collaborator who created this state */
  createdBy?: string;
}

export interface Transition {
  id: string;
  curr_state: string;
  fromPort?: number;
  input: string[]; // one read symbol per tape
  next_state: string;
  toPort?: number;
  output: string[]; // one write symbol per tape
  direction: string[]; // one move sequence per tape, e.g. "R", "RR", "S"
  /** User ID of the collaborator who created this transition */
  createdBy?: string;
}

export interface TuringMachine {
  states: State[];
  transitions: Transition[];
  tape: Tape[];
  inputAlphabet: string[];
  tapeAlphabet: string[];
  variant: Variant;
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
  lastTransitionId?: string;
}
