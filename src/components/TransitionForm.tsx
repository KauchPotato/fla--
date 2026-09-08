import { For, createEffect, createSignal } from "solid-js";
import type { State } from "../engine/types";
import { BLANK } from "../engine/types";
import { isValidMoveSequence } from "../engine/tmUtils";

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
      Array.from(
        { length: count },
        (_, i) => props.initialInput?.[i] ?? BLANK
      )
    );
    setOutput(
      Array.from(
        { length: count },
        (_, i) => props.initialOutput?.[i] ?? BLANK
      )
    );
    setDirection(
      Array.from(
        { length: count },
        (_, i) => props.initialDirection?.[i] ?? "S"
      )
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
    // Reset form whenever the initial transition or tape count changes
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
        setError(
          `Tape ${i + 1} move sequence must only contain L, R, or S.`
        );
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
    <form class="flex flex-col gap-2" onSubmit={handleSubmit}>
      <div class="flex gap-2 items-end">
        <label class="flex flex-col gap-0.5 flex-1">
          <span class="text-[11px] font-semibold text-[#868e96] uppercase tracking-wide">
            From
          </span>
          <select
            value={fromId()}
            onInput={(e) => setFromId(e.currentTarget.value)}
            class="px-2 py-1.5 border border-[#ced4da] rounded text-[13px] bg-white text-[#333] outline-none transition-colors focus:border-[#007bff] focus:ring-2 focus:ring-[rgba(0,123,255,0.15)]"
          >
            <For each={props.states}>
              {(s) => <option value={s.id}>{s.label}</option>}
            </For>
          </select>
        </label>
        <label class="flex flex-col gap-0.5 flex-1">
          <span class="text-[11px] font-semibold text-[#868e96] uppercase tracking-wide">
            To
          </span>
          <select
            value={toId()}
            onInput={(e) => setToId(e.currentTarget.value)}
            class="px-2 py-1.5 border border-[#ced4da] rounded text-[13px] bg-white text-[#333] outline-none transition-colors focus:border-[#007bff] focus:ring-2 focus:ring-[rgba(0,123,255,0.15)]"
          >
            <For each={props.states}>
              {(s) => <option value={s.id}>{s.label}</option>}
            </For>
          </select>
        </label>
      </div>

      <For each={Array.from({ length: Math.max(1, props.tapeCount) })}>
        {(_, i) => (
          <div class="flex gap-2 items-end">
            <label class="flex flex-col gap-0.5 flex-1">
              <span class="text-[11px] font-semibold text-[#868e96] uppercase tracking-wide">
                Read {props.tapeCount > 1 ? `(tape ${i() + 1})` : ""}
              </span>
              <input
                value={input()[i()] ?? BLANK}
                onInput={(e) => updateInput(i(), e.currentTarget.value)}
                placeholder="_"
                maxLength={3}
                spellcheck={false}
                class="px-2 py-1.5 border border-[#ced4da] rounded text-[13px] bg-white text-[#333] outline-none transition-colors text-center font-mono focus:border-[#007bff] focus:ring-2 focus:ring-[rgba(0,123,255,0.15)]"
              />
            </label>
            <label class="flex flex-col gap-0.5 flex-1">
              <span class="text-[11px] font-semibold text-[#868e96] uppercase tracking-wide">
                Write {props.tapeCount > 1 ? `(tape ${i() + 1})` : ""}
              </span>
              <input
                value={output()[i()] ?? BLANK}
                onInput={(e) => updateOutput(i(), e.currentTarget.value)}
                placeholder="_"
                maxLength={3}
                spellcheck={false}
                class="px-2 py-1.5 border border-[#ced4da] rounded text-[13px] bg-white text-[#333] outline-none transition-colors text-center font-mono focus:border-[#007bff] focus:ring-2 focus:ring-[rgba(0,123,255,0.15)]"
              />
            </label>
            <label class="flex flex-col gap-0.5 flex-1">
              <span class="text-[11px] font-semibold text-[#868e96] uppercase tracking-wide">
                Move {props.tapeCount > 1 ? `(tape ${i() + 1})` : ""}
              </span>
              <input
                value={direction()[i()] ?? "S"}
                onInput={(e) => updateDirection(i(), e.currentTarget.value)}
                placeholder="L/R/S"
                maxLength={10}
                spellcheck={false}
                class="px-2 py-1.5 border border-[#ced4da] rounded text-[13px] bg-white text-[#333] outline-none transition-colors text-center font-mono focus:border-[#007bff] focus:ring-2 focus:ring-[rgba(0,123,255,0.15)]"
              />
            </label>
          </div>
        )}
      </For>

      {error() && (
        <p class="text-[12px] text-[#d32f2f]">{error()}</p>
      )}

      <div class="flex gap-1.5 items-end pb-px">
        <button
          type="submit"
          class="px-3.5 py-1.5 border border-[#007bff] rounded text-[13px] cursor-pointer bg-[#007bff] text-white transition-colors whitespace-nowrap hover:bg-[#0069d9]"
        >
          {props.submitLabel}
        </button>
        {props.onCancel && (
          <button
            type="button"
            class="px-3.5 py-1.5 border border-[#ced4da] rounded text-[13px] cursor-pointer bg-white text-[#495057] transition-colors whitespace-nowrap hover:bg-[#e9ecef]"
            onClick={props.onCancel}
          >
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
