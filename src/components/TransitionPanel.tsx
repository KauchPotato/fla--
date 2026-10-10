import { For, createSignal } from "solid-js";
import {
  machine,
  addTransition,
  updateTransition,
  removeTransition,
  generateId,
} from "../store/machineStore";
import TransitionForm, { TransitionFormData } from "./TransitionForm";
import { formatInput, formatOutput, formatDirection } from "../engine/tmUtils";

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
        "background-color": "var(--bg)",
        "font-family": "var(--font-retro)",
      }}
    >
      {/* Form area */}
      <div
        style={{
          padding: "8px",
          "flex-shrink": 0,
        }}
      >
        <div
          style={{
            background: "var(--surface-light)",
            border: "4px solid var(--ink)",
            "box-shadow": "6px 4px 0 var(--shadow)",
            padding: "8px",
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
      </div>

      {/* Transition list */}
      <div
        style={{
          flex: 1,
          "min-height": 0,
          "overflow-y": "auto",
          "scrollbar-width": "thin",
          "scrollbar-color": "var(--ink) var(--frame-bg)",
          padding: "8px 0",
        }}
      >
        <div
          style={{
            border: "3px solid var(--ink)",
            "background-color": "var(--frame-bg)",
            overflow: "hidden",
          }}
        >
          <table
            style={{
              width: "100%",
              "border-collapse": "collapse",
              "font-family": "var(--font-retro)",
              "font-size": "10px",
              color: "var(--text)",
            }}
          >
            <thead>
              <tr
                style={{
                  "background-color": "var(--primary-red)",
                  "border-bottom": "2px solid var(--ink)",
                  color: "white",
                  "text-shadow": "1px 1px 0 var(--black)",
                }}
              >
                <th style={{ padding: "8px 10px", "text-align": "center" }}>
                  FROM → TO
                </th>
                <th style={{ padding: "8px 10px", "text-align": "center", "border-left": "2px solid var(--ink)" }}>
                  READ
                </th>
                <th style={{ padding: "8px 10px", "text-align": "center", "border-left": "2px solid var(--ink)" }}>
                  WRITE
                </th>
                <th style={{ padding: "8px 10px", "text-align": "center", "border-left": "2px solid var(--ink)" }}>
                  MOVE
                </th>
                <th style={{ padding: "8px 10px", width: "40px", "border-left": "2px solid var(--ink)" }}></th>
              </tr>
            </thead>
            <tbody>
              <For
                each={transitions()}
                fallback={
                  <tr>
                    <td
                      colspan="5"
                      style={{
                        padding: "16px",
                        "text-align": "center",
                        "font-size": "10px",
                        color: "var(--text)",
                        opacity: 0.5,
                        "line-height": 1.8,
                        "background-color": "var(--surface-light)",
                      }}
                    >
                      No transitions yet. Add one above, or drag between states
                      in the diagram.
                    </td>
                  </tr>
                }
              >
                {(t) => {
                  const isEditing = () => t.id === editingId();
                  return (
                    <tr
                      style={{
                        "border-top": isEditing()
                          ? "2px solid var(--ink)"
                          : "none",
                        "border-bottom": isEditing()
                          ? "2px solid var(--ink)"
                          : "2px solid var(--ink)",
                        "background-color": isEditing()
                          ? "var(--surface-light)"
                          : "var(--surface)",
                        "border-left": isEditing()
                          ? "3px solid var(--ink)"
                          : "3px solid transparent",
                        cursor: "pointer",
                        "font-family": '"Lucida Console", Monaco, monospace',
                        "font-size": "12px",
                        "text-align": "center",
                      }}
                      onClick={() => loadForEdit(t.id)}
                    >
                      <td
                        style={{
                          padding: "4px 10px",
                          "font-weight": "bold",
                          "font-size": "14px",
                          "white-space": "nowrap",
                          overflow: "hidden",
                          "text-overflow": "ellipsis",
                        }}
                      >
                        {states().find((s) => s.id === t.curr_state)?.label ?? "?"}
                        <span
                          style={{
                            color: "var(--primary-red)",
                            margin: "0 4px",
                            "font-size": "16px",
                          }}
                        >
                          {"\u2192"}
                        </span>
                        {states().find((s) => s.id === t.next_state)?.label ?? "?"}
                      </td>
                      <td style={{ padding: "4px 10px", "border-left": "2px solid var(--ink)", "font-weight": "bold" }}>
                        {formatInput(t.input, machine.tapeCount)}
                      </td>
                      <td style={{ padding: "4px 10px", "border-left": "2px solid var(--ink)", "font-weight": "bold" }}>
                        {formatOutput(t.output, machine.tapeCount)}
                      </td>
                      <td style={{ padding: "4px 10px", "border-left": "2px solid var(--ink)", "font-weight": "bold" }}>
                        {formatDirection(t.direction, machine.tapeCount)}
                      </td>
                      <td style={{ padding: "4px 10px", "text-align": "center", "border-left": "2px solid var(--ink)" }}>
                        <button
                          style={{
                            background: "var(--danger-red)",
                            border: "2px solid var(--ink)",
                            color: "var(--white)",
                            cursor: "pointer",
                            "font-size": "14px",
                            "line-height": 1,
                            padding: "2px 6px",
                            "font-family": '"Lucida Console", Monaco, monospace',
                            "box-shadow": "2px 2px 0 var(--shadow)",
                          }}
                          onClick={(e) => {
                            e.stopPropagation();
                            remove(t.id);
                          }}
                          title="Delete transition"
                        >
                          {"\u00d7"}
                        </button>
                      </td>
                    </tr>
                  );
                }}
              </For>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
