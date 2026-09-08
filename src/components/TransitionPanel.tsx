import { For, createSignal } from "solid-js";
import {
  machine,
  addTransition,
  updateTransition,
  removeTransition,
  generateId,
} from "../store/machineStore";
import TransitionForm, { TransitionFormData } from "./TransitionForm";
import { formatTransitionLabel } from "../engine/tmUtils";

export default function TransitionPanel() {
  const states = () => machine.states;
  const transitions = () => machine.transitions;

  const [editingId, setEditingId] = createSignal<string | null>(null);

  function resetForm() {
    setEditingId(null);
  }

  function handleSubmit(data: TransitionFormData) {
    const editing = editingId();
    if (editing) {
      updateTransition(editing, {
        curr_state: data.curr_state,
        input: data.input,
        next_state: data.next_state,
        output: data.output,
        direction: data.direction,
      });
    } else {
      addTransition({
        id: generateId(),
        curr_state: data.curr_state,
        input: data.input,
        next_state: data.next_state,
        output: data.output,
        direction: data.direction,
      });
    }
    resetForm();
  }

  function remove(id: string) {
    if (editingId() === id) resetForm();
    removeTransition(id);
  }

  function loadForEdit(id: string) {
    const t = transitions().find((t) => t.id === id);
    if (!t) return;
    setEditingId(t.id);
  }

  const editingTransition = () =>
    transitions().find((t) => t.id === editingId());

  return (
    <div class="flex flex-col h-full overflow-hidden bg-white border border-[#ddd] rounded">
      <div class="px-3 py-2 bg-[#f1f3f5] border-b border-[#ddd] text-sm font-semibold text-[#495057] flex justify-between items-center">
        <span>Transitions</span>
        <span class="font-normal text-[11px] text-[#868e96]">
          {"from \u2192 to \u00b7 read / write / move"}
        </span>
      </div>

      <div class="px-3 py-2.5 border-b border-[#eee]">
        <TransitionForm
          tapeCount={machine.tapeCount}
          states={states()}
          initialFromId={editingTransition()?.curr_state}
          initialToId={editingTransition()?.next_state}
          initialInput={editingTransition()?.input}
          initialOutput={editingTransition()?.output}
          initialDirection={editingTransition()?.direction}
          submitLabel={editingId() ? "Update" : "Add"}
          onSubmit={handleSubmit}
          onCancel={editingId() ? resetForm : undefined}
        />
      </div>

      <ul class="flex-1 overflow-y-auto list-none m-0 p-0">
        <For
          each={transitions()}
          fallback={
            <li class="px-4 py-6 text-center text-[#adb5bd] text-[13px] leading-relaxed">
              {
                "No transitions yet \u2014 add one above, or long-press a state in the diagram and drag to another."
              }
            </li>
          }
        >
          {(t) => (
            <li
              class={`flex items-center border-b border-[#f1f3f5] transition-colors hover:bg-[#f8f9fa] ${
                t.id === editingId()
                  ? "bg-[#e7f1ff] border-l-[3px] border-l-[#007bff]"
                  : ""
              }`}
            >
              <button
                class="flex-1 flex justify-between items-center px-3 py-2 border-none bg-none cursor-pointer text-left text-[13px] text-[#333]"
                onClick={() => loadForEdit(t.id)}
                title="Click to edit"
              >
                <span class="font-semibold text-[#495057]">
                  {states().find((s) => s.id === t.curr_state)?.label ?? "?"}{" "}
                  <span class="text-[#007bff] mx-0.5">{"\u2192"}</span>{" "}
                  {states().find((s) => s.id === t.next_state)?.label ?? "?"}
                </span>
                <span class="font-mono text-xs text-[#868e96] bg-[#f1f3f5] px-1.5 py-0.5 rounded-sm">
                  {formatTransitionLabel(t, machine.tapeCount)}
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
