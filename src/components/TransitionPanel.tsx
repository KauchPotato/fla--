import { For, createEffect, createSignal } from "solid-js";
import { machine, addTransition, updateTransition, removeTransition, generateId } from "../store/machineStore";
import type { Move } from "../engine/types";


const MOVES: { value: Move; label: string }[] = [
  { value: "L", label: "L \u00b7 left" },
  { value: "R", label: "R \u00b7 right" },
];

export default function TransitionPanel() {
  const states = () => machine.states;
  const transitions = () => machine.transitions;

  const [fromId, setFromId] = createSignal("");
  const [toId, setToId] = createSignal("");
  const [readSym, setReadSym] = createSignal("");
  const [writeSym, setWriteSym] = createSignal("");
  const [moveDir, setMoveDir] = createSignal<Move>("R");
  const [editingId, setEditingId] = createSignal<string | null>(null);

  // Keep From/To selectors pointing at states that actually exist.
  createEffect(() => {
    const list = states();
    if (list.length === 0) return;
    if (!list.some((s) => s.id === fromId())) setFromId(list[0].id);
    if (!list.some((s) => s.id === toId())) setToId(list[0].id);
  });

  const labelOf = (id: string) => states().find((s) => s.id === id)?.label ?? "?";

  function resetForm() {
    setEditingId(null);
    setReadSym("");
    setWriteSym("");
    setMoveDir("R");
  }

  function loadForEdit(id: string) {
    const t = transitions().find((t) => t.id === id);
    if (!t) return;
    setEditingId(t.id);
    setFromId(t.curr_state);
    setToId(t.next_state);
    setReadSym(t.input);
    setWriteSym(t.output);
    setMoveDir(t.direction);
  }

  function submit(e: Event) {
    e.preventDefault();
    const from = fromId();
    const to = toId();
    const r = readSym().trim() || "_";
    const w = writeSym().trim() || "_";
    if (!from || !to) return;

    const editing = editingId();
    if (editing) {
      updateTransition(editing, { curr_state: from, input: r, next_state: to, output: w, direction: moveDir() });
    } else {
      addTransition({
        id: generateId(),
        curr_state: from,
        input: r,
        next_state: to,
        output: w,
        direction: moveDir(),
      });
    }
    resetForm();
  }

  function remove(id: string) {
    if (editingId() === id) resetForm();
    removeTransition(id);
  }

  return (
    <div class="flex flex-col h-full overflow-hidden bg-white border border-[#ddd] rounded">
      <div class="px-3 py-2 bg-[#f1f3f5] border-b border-[#ddd] text-sm font-semibold text-[#495057] flex justify-between items-center">
        <span>Transitions</span>
        <span class="font-normal text-[11px] text-[#868e96]">{"from \u00b7 read \u2192 to \u00b7 write \u00b7 move"}</span>
      </div>

      <form class="px-3 py-2.5 border-b border-[#eee] flex flex-col gap-2" onSubmit={submit}>
        <div class="flex gap-2 items-end">
          <label class="flex flex-col gap-0.5 flex-1">
            <span class="text-[11px] font-semibold text-[#868e96] uppercase tracking-wide">From</span>
            <select value={fromId()} onInput={(e) => setFromId(e.currentTarget.value)} class="px-2 py-1.5 border border-[#ced4da] rounded text-[13px] bg-white text-[#333] outline-none transition-colors focus:border-[#007bff] focus:ring-2 focus:ring-[rgba(0,123,255,0.15)]">
              <For each={states()}>{(s) => <option value={s.id}>{s.label}</option>}</For>
            </select>
          </label>
          <label class="flex flex-col gap-0.5 flex-1 max-w-[70px]">
            <span class="text-[11px] font-semibold text-[#868e96] uppercase tracking-wide">Read</span>
            <input
              value={readSym()}
              onInput={(e) => setReadSym(e.currentTarget.value)}
              placeholder="_"
              maxLength={3}
              spellcheck={false}
              class="px-2 py-1.5 border border-[#ced4da] rounded text-[13px] bg-white text-[#333] outline-none transition-colors text-center font-mono focus:border-[#007bff] focus:ring-2 focus:ring-[rgba(0,123,255,0.15)]"
            />
          </label>
        </div>

        <div class="flex gap-2 items-end">
          <label class="flex flex-col gap-0.5 flex-1">
            <span class="text-[11px] font-semibold text-[#868e96] uppercase tracking-wide">To</span>
            <select value={toId()} onInput={(e) => setToId(e.currentTarget.value)} class="px-2 py-1.5 border border-[#ced4da] rounded text-[13px] bg-white text-[#333] outline-none transition-colors focus:border-[#007bff] focus:ring-2 focus:ring-[rgba(0,123,255,0.15)]">
              <For each={states()}>{(s) => <option value={s.id}>{s.label}</option>}</For>
            </select>
          </label>
          <label class="flex flex-col gap-0.5 flex-1 max-w-[70px]">
            <span class="text-[11px] font-semibold text-[#868e96] uppercase tracking-wide">Write</span>
            <input
              value={writeSym()}
              onInput={(e) => setWriteSym(e.currentTarget.value)}
              placeholder="_"
              maxLength={3}
              spellcheck={false}
              class="px-2 py-1.5 border border-[#ced4da] rounded text-[13px] bg-white text-[#333] outline-none transition-colors text-center font-mono focus:border-[#007bff] focus:ring-2 focus:ring-[rgba(0,123,255,0.15)]"
            />
          </label>
        </div>

        <div class="flex gap-2 items-end">
          <label class="flex flex-col gap-0.5 flex-1">
            <span class="text-[11px] font-semibold text-[#868e96] uppercase tracking-wide">Move</span>
            <select value={moveDir()} onInput={(e) => setMoveDir(e.currentTarget.value as Move)} class="px-2 py-1.5 border border-[#ced4da] rounded text-[13px] bg-white text-[#333] outline-none transition-colors focus:border-[#007bff] focus:ring-2 focus:ring-[rgba(0,123,255,0.15)]">
              <For each={MOVES}>{(m) => <option value={m.value}>{m.label}</option>}</For>
            </select>
          </label>
          <div class="flex gap-1.5 items-end pb-px">
            <button type="submit" class="px-3.5 py-1.5 border border-[#007bff] rounded text-[13px] cursor-pointer bg-[#007bff] text-white transition-colors whitespace-nowrap hover:bg-[#0069d9]">
              {editingId() ? "Update" : "Add"}
            </button>
            {editingId() && (
              <button type="button" class="px-3.5 py-1.5 border border-[#ced4da] rounded text-[13px] cursor-pointer bg-white text-[#495057] transition-colors whitespace-nowrap hover:bg-[#e9ecef]" onClick={resetForm}>
                Cancel
              </button>
            )}
          </div>
        </div>
      </form>

      <ul class="flex-1 overflow-y-auto list-none m-0 p-0">
        <For
          each={transitions()}
          fallback={
            <li class="px-4 py-6 text-center text-[#adb5bd] text-[13px] leading-relaxed">
              {"No transitions yet \u2014 add one above, or long-press a state in the diagram and drag to another."}
            </li>
          }
        >
          {(t) => (
            <li
              class={`flex items-center border-b border-[#f1f3f5] transition-colors hover:bg-[#f8f9fa] ${t.id === editingId() ? "bg-[#e7f1ff] border-l-[3px] border-l-[#007bff]" : ""}`}
            >
              <button class="flex-1 flex justify-between items-center px-3 py-2 border-none bg-none cursor-pointer text-left text-[13px] text-[#333]" onClick={() => loadForEdit(t.id)} title="Click to edit">
                <span class="font-semibold text-[#495057]">
                  {labelOf(t.curr_state)} <span class="text-[#007bff] mx-0.5">{"\u2192"}</span> {labelOf(t.next_state)}
                </span>
                <span class="font-mono text-xs text-[#868e96] bg-[#f1f3f5] px-1.5 py-0.5 rounded-sm">
                  {t.input} / {t.output} , {t.direction}
                </span>
              </button>
              <button
                class="px-2.5 py-1 border-none bg-none cursor-pointer text-[#adb5bd] text-lg leading-none transition-colors hover:text-[#d32f2f]"
                onClick={() => remove(t.id)}
                title="Delete"
                aria-label="Delete transition"
              >
                {"\u00d7"}
              </button>
            </li>
          )}
        </For>
      </ul>
    </div>
  );
}
