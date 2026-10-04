export interface Loc {
  from: number;
  to: number;
  line: number;
}

// State names are case-sensitive and matched exactly.
export interface Identifier {
  name: string;
  loc: Loc;
}

// Alphabet symbols, the blank, direction symbols, and setting values.
export interface SymbolRef {
  kind: "symbol";
  text: string;
  loc: Loc;
}

export type Setting =
  | { kind: "variant"; args: SymbolRef[]; loc: Loc }
  | { kind: "tapeCount"; args: SymbolRef[]; loc: Loc };

export type MarkerRole = "init" | "accept" | "reject" | "halt";

export type Declaration =
  | { kind: "alphabet"; symbols: SymbolRef[]; loc: Loc }
  | { kind: "blank"; args: SymbolRef[]; loc: Loc }
  | { kind: "states"; names: Identifier[]; loc: Loc }
  | { kind: "marker"; role: MarkerRole; args: Identifier[]; loc: Loc };

export interface Tuple {
  kind: "tuple";
  elements: SymbolRef[];
  loc: Loc;
}

// One read/write/move group: brace tuple for multi-tape, bare symbol allowed.
export type Group = Tuple | SymbolRef;

export interface Transition {
  from: Identifier;
  read: Group;
  to: Identifier;
  write: Group;
  move: Group;
  loc: Loc;
}

export interface Program {
  settings: Setting[];
  declarations: Declaration[];
  transitions: Transition[];
}
