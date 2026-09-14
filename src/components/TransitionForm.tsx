import { For, createEffect, createSignal } from "solid-js";
import type { State } from "../engine/types";
import { BLANK } from "../engine/types";
import { isValidMoveSequence } from "../engine/tmUtils";

const retroFont = "'Press Start 2P', monospace";
const darkBorder = "var(--dark-border, #4a3018)";
const panelBg = "var(--panel-bg, #f5e8c9)";
const frameBg = "var(--frame-bg, #e3d3b5)";
const btnGreen = "var(--btn-green, #4d9a38)";

const inputStyle = {
  "font-family": retroFont,
  "font-size": "8px",
  padding: "5px 6px",
  border: `2px solid ${darkBorder}`,
  "background-color": "white",
  color: darkBorder,
  "text-align": "center" as const,
  outline: "none",
  width: "100%",
  "box-sizing": "border-box" as const,
};

const selectStyle = {
  ...inputStyle,
  cursor: "pointer",
};

const labelStyle = {
  "font-family": retroFont,
  "font-size": "7px",
  color: darkBorder,
  opacity: 0.7,
  "text-transform": "uppercase" as const,
  "letter-spacing": "0.5px",
  "margin-bottom": "2px",
  display: "block",
};

export interface TransitionFormData {
  curr_state: string;
  next_state: string;
  input: string[];
  output: string[];
  direction: string[];
}

export interface TransitionFormProps {
  tapeCount: number;
  states: State[];
  initialFromId?: string;
  initialToId?: string;
  initialInput?: string[];
  initialOutput?: string[];
  initialDirection?: string[];
  submitLabel: string;
  onSubmit: (data: TransitionFormData) => void;
  onCancel?: () => void;
}

export default function TransitionForm(props: TransitionFormProps) {
  const [fromId, setFromId] = createSignal(props.initialFromId ?? "");
  const [toId, setToId] = createSignal(props.initialToId ?? "");
  const [input, setInput] = createSignal<string[]>([]);
  const [output, setOutput] = createSignal<string[]>([]);
  const [direction, setDirection] = createSignal<string[]>([]);
  const [error, setError] = createSignal<string | null>(null);

  function resetArrays() {
    const count = Math.max(1, props.tapeCount);
    setInput(
      Array.from({ length: count }, (_, i) => props.initialInput?.[i] ?? BLANK)
    );
    setOutput(
      Array.from({ length: count }, (_, i) => props.initialOutput?.[i] ?? BLANK)
    );
    setDirection(
      Array.from({ length: count }, (_, i) => props.initialDirection?.[i] ?? "S")
    );
  }

  createEffect(() => {
    const list = props.states;
    if (list.length === 0) return;
    if (!list.some((s) => s.id === fromId())) {
      setFromId(list[0].id);
    }
    if (!list.some((s) => s.id === toId())) {
      setToId(list[0].id);
    }
  });

  createEffect(() => {
    setFromId(props.initialFromId ?? "");
    setToId(props.initialToId ?? "");
    resetArrays();
    setError(null);
  });

  function updateInput(index: number, value: string) {
    setInput((prev) => {
      const next = [...prev];
      next[index] = value.trim() || BLANK;
      return next;
    });
  }

  function updateOutput(index: number, value: string) {
    setOutput((prev) => {
      const next = [...prev];
      next[index] = value.trim() || BLANK;
      return next;
    });
  }

  function updateDirection(index: number, value: string) {
    setDirection((prev) => {
      const next = [...prev];
      next[index] = value.toUpperCase();
      return next;
    });
  }

  function handleSubmit(e: Event) {
    e.preventDefault();
    const from = fromId();
    const to = toId();
    if (!from || !to) return;

    const dir = direction();
    for (let i = 0; i < dir.length; i++) {
      if (!isValidMoveSequence(dir[i])) {
        setError(`Tape ${i + 1} move must only contain L, R, or S.`);
        return;
      }
    }

    setError(null);
    props.onSubmit({
      curr_state: from,
      next_state: to,
      input: input().map((s) => (s.length > 1 ? s[0] : s)),
      output: output().map((s) => (s.length > 1 ? s[0] : s)),
      direction: dir,
    });
  }

  return (
    <form
      onSubmit={handleSubmit}
      style={{
        display: "flex",
        "flex-direction": "column",
        gap: "6px",
        "font-family": retroFont,
      }}
    >
      {/* From / To row */}
      <div style={{ display: "flex", gap: "6px" }}>
        <div style={{ flex: 1 }}>
          <label style={labelStyle}>FROM</label>
          <select
            value={fromId()}
            onInput={(e) => setFromId(e.currentTarget.value)}
            style={selectStyle}
          >
            <For each={props.states}>
              {(s) => <option value={s.id}>{s.label}</option>}
            </For>
          </select>
        </div>
        <div style={{ flex: 1 }}>
          <label style={labelStyle}>TO</label>
          <select
            value={toId()}
            onInput={(e) => setToId(e.currentTarget.value)}
            style={selectStyle}
          >
            <For each={props.states}>
              {(s) => <option value={s.id}>{s.label}</option>}
            </For>
          </select>
        </div>
      </div>

      {/* Per-tape read/write/move rows */}
      <For each={Array.from({ length: Math.max(1, props.tapeCount) })}>
        {(_, i) => (
          <div style={{ display: "flex", gap: "6px" }}>
            <div style={{ flex: 1 }}>
              <label style={labelStyle}>
                READ {props.tapeCount > 1 ? `${i() + 1}` : ""}
              </label>
              <input
                value={input()[i()] ?? BLANK}
                onInput={(e) => updateInput(i(), e.currentTarget.value)}
                placeholder="_"
                maxLength={3}
                spellcheck={false}
                style={inputStyle}
              />
            </div>
            <div style={{ flex: 1 }}>
              <label style={labelStyle}>
                WRITE {props.tapeCount > 1 ? `${i() + 1}` : ""}
              </label>
              <input
                value={output()[i()] ?? BLANK}
                onInput={(e) => updateOutput(i(), e.currentTarget.value)}
                placeholder="_"
                maxLength={3}
                spellcheck={false}
                style={inputStyle}
              />
            </div>
            <div style={{ flex: 1 }}>
              <label style={labelStyle}>
                MOVE {props.tapeCount > 1 ? `${i() + 1}` : ""}
              </label>
              <input
                value={direction()[i()] ?? "S"}
                onInput={(e) => updateDirection(i(), e.currentTarget.value)}
                placeholder="L/R/S"
                maxLength={10}
                spellcheck={false}
                style={inputStyle}
              />
            </div>
          </div>
        )}
      </For>

      {/* Error */}
      {error() && (
        <div
          style={{
            "font-size": "7px",
            color: "var(--btn-red, #d32f2f)",
            padding: "4px 6px",
            border: `2px solid var(--btn-red, #d32f2f)`,
            "background-color": "rgba(211,47,47,0.08)",
          }}
        >
          {error()}
        </div>
      )}

      {/* Buttons */}
      <div style={{ display: "flex", gap: "6px", "padding-top": "2px" }}>
        <button
          type="submit"
          style={{
            "font-family": retroFont,
            "font-size": "8px",
            color: "white",
            padding: "6px 12px",
            border: `3px solid ${darkBorder}`,
            "box-shadow": `0 3px 0 ${darkBorder}`,
            "background-color": btnGreen,
            cursor: "pointer",
            "text-shadow": "1px 1px 0 #000",
          }}
        >
          {props.submitLabel}
        </button>
        {props.onCancel && (
          <button
            type="button"
            style={{
              "font-family": retroFont,
              "font-size": "8px",
              color: darkBorder,
              padding: "6px 12px",
              border: `3px solid ${darkBorder}`,
              "box-shadow": `0 3px 0 ${darkBorder}`,
              "background-color": frameBg,
              cursor: "pointer",
            }}
            onClick={props.onCancel}
          >
            CANCEL
          </button>
        )}
      </div>
    </form>
  );
}
