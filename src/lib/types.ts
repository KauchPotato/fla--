export type State = {
  id: string;
  label: string;
  x: number;
  y: number;
};

export type Transition = {
  id: string;
  curr_state: string;
  input: string;
  next_state: string;
  output: string;
  direction: string;
};
