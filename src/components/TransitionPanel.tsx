import { For, createEffect, createSignal } from "solid-js";
import { machine, addTransition, updateTransition, removeTransition, generateId } from "../store/machineStore";
import { formatTransitionLabel } from "../engine/tmUtils";

const retroFont = "'Press Start 2P', monospace";
const darkBorder = "var(--dark-border, #4a3018)";
const panelBg = "var(--panel-bg, #f5e8c9)";
const frameBg = "var(--frame-bg, #e3d3b5)";
const btnGreen = "var(--btn-green, #4d9a38)";
const btnRed = "var(--btn-red, #d23c2a)";
const btnBlue = "var(--btn-blue, #376ec0)";

const inputStyle: Record<string, string> = {
  padding: "6px 8px",
  border: `3px solid ${darkBorder}`,
  "background-color": "white",
  "font-family": retroFont,
  "font-size": "9px",
  color: darkBorder,
  "box-sizing": "border-box",
  outline: "none",
  width: "100%",
};

const MOVES = [
  { value: "L", label: "L" },
  { value: "R", label: "R" },
  { value: "S", label: "S" },
];

export default function TransitionPanel() {
  const states = () => machine.states;
  const transitions = () => machine.transitions;
  const tapeCount = () => machine.tapeCount;

  const [fromId, setFromId] = createSignal("");
  const [toId, setToId] = createSignal("");
  const [readSym, setReadSym] = createSignal("");
  const [writeSym, setWriteSym] = createSignal("");
  const [moveDir, setMoveDir] = createSignal("R");
  const [editingId, setEditingId] = createSignal<string | null>(null);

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
    // For single-tape, just use first element; for multi-tape, join with comma
    setReadSym(t.input.join(","));
    setWriteSym(t.output.join(","));
    setMoveDir(t.direction.join(","));
  }

  function submit(e: Event) {
    e.preventDefault();
    const from = fromId();
    const to = toId();
    // Parse comma-separated values for multi-tape support
    const r = readSym().split(",").map(s => s.trim() || "_");
    const w = writeSym().split(",").map(s => s.trim() || "_");
    const d = moveDir().split(",").map(s => s.trim() || "R");
    if (!from || !to) return;

    // Ensure arrays match tapeCount
    while (r.length < tapeCount()) r.push("_");
    while (w.length < tapeCount()) w.push("_");
    while (d.length < tapeCount()) d.push("S");
    if (r.length > tapeCount()) r.length = tapeCount();
    if (w.length > tapeCount()) w.length = tapeCount();
    if (d.length > tapeCount()) d.length = tapeCount();

    const editing = editingId();
    if (editing) {
      updateTransition(editing, { curr_state: from, input: r, next_state: to, output: w, direction: d });
    } else {
      addTransition({
        id: generateId(),
        curr_state: from,
        input: r,
        next_state: to,
        output: w,
        direction: d,
      });
    }
    resetForm();
  }

  function remove(id: string) {
    if (editingId() === id) resetForm();
    removeTransition(id);
  }

  return (
    <div
      class="flex flex-col h-full overflow-hidden"
      style={{ "background-color": panelBg, border: `4px solid ${darkBorder}`, "font-family": retroFont }}
    >
      {/* Title bar */}
      <div
        style={{
          "background-color": darkBorder,
          color: panelBg,
          padding: "8px 12px",
          "font-size": "10px",
          "letter-spacing": "1px",
          display: "flex",
          "justify-content": "space-between",
          "align-items": "center",
        }}
      >
        <span>TRANSITIONS</span>
        <span style={{ "font-size": "7px", opacity: 0.7 }}>from / read / to / write / move</span>
      </div>

      {/* Form */}
      <form
        style={{ padding: "12px", "border-bottom": `3px solid ${darkBorder}`, display: "flex", "flex-direction": "column", gap: "8px" }}
        onSubmit={submit}
      >
        <div class="flex gap-2 items-end">
          <label class="flex flex-col gap-1 flex-1" style={{ "font-size": "8px", color: darkBorder }}>
            <span>FROM</span>
            <select value={fromId()} onInput={(e) => setFromId(e.currentTarget.value)} style={inputStyle}>
              <For each={states()}>{(s) => <option value={s.id}>{s.label}</option>}</For>
            </select>
          </label>
          <label class="flex flex-col gap-1" style={{ "font-size": "8px", color: darkBorder, "max-width": "70px", width: "100%" }}>
            <span>READ</span>
            <input
              value={readSym()}
              onInput={(e) => setReadSym(e.currentTarget.value)}
              placeholder="_"
              maxLength={7}
              spellcheck={false}
              style={{ ...inputStyle, "text-align": "center" }}
            />
          </label>
        </div>

        <div class="flex gap-2 items-end">
          <label class="flex flex-col gap-1 flex-1" style={{ "font-size": "8px", color: darkBorder }}>
            <span>TO</span>
            <select value={toId()} onInput={(e) => setToId(e.currentTarget.value)} style={inputStyle}>
              <For each={states()}>{(s) => <option value={s.id}>{s.label}</option>}</For>
            </select>
          </label>
          <label class="flex flex-col gap-1" style={{ "font-size": "8px", color: darkBorder, "max-width": "70px", width: "100%" }}>
            <span>WRITE</span>
            <input
              value={writeSym()}
              onInput={(e) => setWriteSym(e.currentTarget.value)}
              placeholder="_"
              maxLength={7}
              spellcheck={false}
              style={{ ...inputStyle, "text-align": "center" }}
            />
          </label>
        </div>

        <div class="flex gap-2 items-end">
          <label class="flex flex-col gap-1 flex-1" style={{ "font-size": "8px", color: darkBorder }}>
            <span>MOVE</span>
            <input
              value={moveDir()}
              onInput={(e) => setMoveDir(e.currentTarget.value)}
              placeholder="R"
              maxLength={7}
              spellcheck={false}
              style={{ ...inputStyle, "text-align": "center" }}
            />
          </label>
          <div class="flex gap-1 items-end">
            <button
              type="submit"
              style={{
                "font-family": retroFont,
                "font-size": "9px",
                color: "white",
                padding: "8px 14px",
                border: `3px solid ${darkBorder}`,
                "box-shadow": `0 3px 0 ${darkBorder}`,
                "background-color": btnGreen,
                cursor: "pointer",
                "text-shadow": "1px 1px 0 #000",
                "white-space": "nowrap",
              }}
            >
              {editingId() ? "UPDATE" : "ADD"}
            </button>
            {editingId() && (
              <button
                type="button"
                style={{
                  "font-family": retroFont,
                  "font-size": "9px",
                  color: darkBorder,
                  padding: "8px 14px",
                  border: `3px solid ${darkBorder}`,
                  "box-shadow": `0 3px 0 ${darkBorder}`,
                  "background-color": frameBg,
                  cursor: "pointer",
                  "white-space": "nowrap",
                }}
                onClick={resetForm}
              >
                CANCEL
              </button>
            )}
          </div>
        </div>
      </form>

      {/* Transition list */}
      <ul class="flex-1 overflow-y-auto" style={{ "list-style": "none", margin: 0, padding: 0 }}>
        <For
          each={transitions()}
          fallback={
            <li style={{ padding: "24px 16px", "text-align": "center", color: darkBorder, opacity: 0.5, "font-size": "8px", "line-height": 1.8 }}>
              No transitions yet. Add one above, or drag between states in the diagram.
            </li>
          }
        >
          {(t) => (
            <li
              style={{
                display: "flex",
                "align-items": "center",
                "border-bottom": `2px solid rgba(74,48,24,0.15)`,
                "background-color": t.id === editingId() ? "rgba(74,144,226,0.1)" : "transparent",
                "border-left": t.id === editingId() ? `4px solid ${btnBlue}` : "4px solid transparent",
              }}
            >
              <button
                style={{
                  flex: 1,
                  display: "flex",
                  "justify-content": "space-between",
                  "align-items": "center",
                  padding: "8px 12px",
                  border: "none",
                  background: "none",
                  cursor: "pointer",
                  "text-align": "left",
                  "font-family": retroFont,
                  "font-size": "9px",
                  color: darkBorder,
                }}
                onClick={() => loadForEdit(t.id)}
                title="Click to edit"
              >
                <span style={{ "font-weight": "bold" }}>
                  {labelOf(t.curr_state)} {"\u2192"} {labelOf(t.next_state)}
                </span>
                <span
                  style={{
                    "font-size": "8px",
                    opacity: 0.7,
                    "background-color": "rgba(74,48,24,0.08)",
                    padding: "2px 6px",
                  }}
                >
                  {formatTransitionLabel(t, tapeCount())}
                </span>
              </button>
              <button
                style={{
                  padding: "4px 10px",
                  border: "none",
                  background: "none",
                  cursor: "pointer",
                  color: btnRed,
                  "font-size": "14px",
                  "font-family": retroFont,
                  "line-height": 1,
                }}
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
