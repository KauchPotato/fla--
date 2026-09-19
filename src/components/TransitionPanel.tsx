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
    <div
      style={{
        display: "flex",
        "flex-direction": "column",
        height: "100%",
        overflow: "hidden",
        "background-color": "var(--panel-bg)",
        "font-family": "var(--font-retro)",
      }}
    >
      {/* Title bar */}
      <div
        style={{
          "background-color": "var(--dark-border)",
          color: "#f5e8c9",
          padding: "8px 12px",
          "font-size": "12px",
          "font-family": "var(--font-retro)",
          "letter-spacing": "1px",
          display: "flex",
          "justify-content": "space-between",
          "align-items": "center",
          "flex-shrink": 0,
          "text-shadow": "1px 1px 0 #000",
        }}
      >
        <span>TRANSITIONS</span>
        <span style={{ "font-size": "9px", opacity: 0.7 }}>
          read / write / move
        </span>
      </div>

      {/* Form area */}
      <div
        style={{
          padding: "8px",
          "border-bottom": "3px solid var(--dark-border)",
          "flex-shrink": 0,
        }}
      >
        <TransitionForm
          tapeCount={machine.tapeCount}
          states={states()}
          initialFromId={editingTransition()?.curr_state}
          initialToId={editingTransition()?.next_state}
          initialInput={editingTransition()?.input}
          initialOutput={editingTransition()?.output}
          initialDirection={editingTransition()?.direction}
          submitLabel={editingId() ? "UPDATE" : "ADD"}
          onSubmit={handleSubmit}
          onCancel={editingId() ? resetForm : undefined}
        />
      </div>

      {/* Transition list */}
      <div
        style={{
          flex: 1,
          "min-height": 0,
          "overflow-y": "auto",
          "scrollbar-width": "thin",
          "scrollbar-color": "var(--dark-border) var(--frame-bg)",
        }}
      >
        <For
          each={transitions()}
          fallback={
            <div
              style={{
                padding: "16px",
                "text-align": "center",
                "font-size": "8px",
                color: "var(--dark-border)",
                opacity: 0.5,
                "line-height": 1.8,
              }}
            >
              No transitions yet. Add one above, or drag between states in the
              diagram.
            </div>
          }
        >
          {(t) => {
            const isEditing = () => t.id === editingId();
            return (
              <div
                style={{
                  display: "flex",
                  "align-items": "center",
                  padding: "6px 8px",
                  "border-bottom": `1px solid rgba(74,48,24,0.15)`,
                  "background-color": isEditing() ? "var(--frame-bg)" : "transparent",
                  "border-left": isEditing()
                    ? "3px solid var(--btn-blue)"
                    : "3px solid transparent",
                  cursor: "pointer",
                  gap: "6px",
                }}
                onClick={() => loadForEdit(t.id)}
              >
                {/* From -> To */}
                <span
                  style={{
                    "font-size": "8px",
                    "font-weight": "bold",
                    color: "var(--dark-border)",
                    "white-space": "nowrap",
                  }}
                >
                  {states().find((s) => s.id === t.curr_state)?.label ?? "?"}
                  <span style={{ color: "var(--btn-blue)", margin: "0 3px" }}>
                    {"\u2192"}
                  </span>
                  {states().find((s) => s.id === t.next_state)?.label ?? "?"}
                </span>

                {/* Transition label */}
                <span
                  style={{
                    "font-size": "7px",
                    "font-family": "monospace",
                    color: "var(--dark-border)",
                    opacity: 0.7,
                    "background-color": "var(--frame-bg)",
                    padding: "2px 4px",
                    overflow: "hidden",
                    "text-overflow": "ellipsis",
                    "white-space": "nowrap",
                    flex: 1,
                  }}
                >
                  {formatTransitionLabel(t, machine.tapeCount)}
                </span>

                {/* Delete button */}
                <button
                  style={{
                    background: "none",
                    border: "none",
                    color: "var(--dark-border)",
                    opacity: 0.3,
                    cursor: "pointer",
                    "font-size": "14px",
                    "line-height": 1,
                    padding: "0 2px",
                    "font-family": "var(--font-retro)",
                    "flex-shrink": 0,
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    remove(t.id);
                  }}
                  title="Delete"
                >
                  {"\u00d7"}
                </button>
              </div>
            );
          }}
        </For>
      </div>
    </div>
  );
}
