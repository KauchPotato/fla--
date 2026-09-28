import { Show, createSignal } from "solid-js";
import { ComplexityDisplay } from "./ComplexityDisplay";
import ThemeToggle from "./ThemeToggle";
import type { ComplexityMetrics } from "../engine/simulator";
import { machine, setVariant, setTapeCount } from "../store/machineStore";
import type { State, Transition, Variant } from "../engine/types";
import { isMultiTapeVariant } from "../engine/tmUtils";

export interface ToolbarProps {
  complexity?: ComplexityMetrics | null;
  input: string;
  onInputChange: (v: string) => void;
  onPlay: () => void;
  onStep: () => void;
  onReset: () => void;
  playing: boolean;
  paused: boolean;
  onPause: () => void;
  speed: number;
  onSpeedChange: (v: number) => void;
  dynamicMode: boolean;
  onDynamicToggle: () => void;
  testMode: boolean;
  onTestModeToggle: () => void;
  onEditTestCases: () => void;
  onViewResults: () => void;
  hasResults: boolean;
  onSave?: () => void;
  saving?: boolean;
  saved?: boolean;
  filename?: string;
  fileId?: string;
  onRename?: (name: string) => void;
  onBack?: () => void;
  onInvite?: () => void;
  isOwner?: boolean;
}

const btnBase: Record<string, string> = {
  "font-family": "var(--font-retro)",
  "font-size": "11px",
  color: "white",
  padding: "6px 10px",
  border: "4px solid var(--ink)",
  "box-shadow": "6px 4px 0 var(--shadow)",
  cursor: "pointer",
  "text-shadow": "1px 1px 0 var(--black)",
  "white-space": "nowrap",
};

const btnBaseNoShadow: Record<string, string> = {
  ...btnBase,
  "box-shadow": "none",
};

const inputStyle: Record<string, string> = {
  padding: "6px 8px",
  border: "4px solid var(--ink)",
  "background-color": "var(--input-bg)",
  "font-family": "var(--font-retro)",
  "font-size": "11px",
  color: "var(--text)",
  "box-sizing": "border-box",
  outline: "none",
};

export default function Toolbar(props: ToolbarProps) {
  const [editingName, setEditingName] = createSignal(false);
  const [nameInput, setNameInput] = createSignal(props.filename || "Untitled");
  const [pngDialogOpen, setPngDialogOpen] = createSignal(false);

  const handlePNGButton = () => {
    props.onReset();
    setPngDialogOpen(true);
  };

  const handleSaveJSON = () => {
    const data = {
      states: machine.states,
      transitions: machine.transitions,
      inputAlphabet: machine.inputAlphabet,
      tapeAlphabet: machine.tapeAlphabet,
      blank: machine.blank,
      variant: machine.variant,
      tapeCount: machine.tapeCount,
    };
    const json = JSON.stringify(data, null, 2);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "turing-machine.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportPNG = (selection: "diagram" | "table" | "both") => {
    setPngDialogOpen(false);
    const srcCanvas = document.querySelector(
      ".diagram-container canvas",
    ) as HTMLCanvasElement;
    if (!srcCanvas) return;

    const dpr = window.devicePixelRatio || 1;
    const srcW = srcCanvas.width; // physical pixels
    const srcH = srcCanvas.height;
    const cssW = srcW / dpr; // CSS pixels
    const cssH = srcH / dpr;

    const states: State[] = machine.states;
    const transitions: Transition[] = machine.transitions;

    // --- Compute diagram bounding box in CSS pixels ---
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;
    for (const s of states) {
      if (s.x < minX) minX = s.x;
      if (s.y < minY) minY = s.y;
      if (s.x > maxX) maxX = s.x;
      if (s.y > maxY) maxY = s.y;
    }
    if (!isFinite(minX)) {
      minX = 0;
      minY = 0;
      maxX = cssW;
      maxY = cssH;
    }
    const pad = 50;
    const diagramW = Math.max(maxX - minX + pad * 2, cssW);
    const diagramH = Math.max(maxY - minY + pad * 2, cssH);

    // --- Table layout ---
    const numTrans = transitions.length;
    const useTwoCols = numTrans > 8;
    const leftCount = useTwoCols ? Math.ceil(numTrans / 2) : numTrans;
    const rightCount = useTwoCols ? numTrans - leftCount : 0;
    const maxRows = Math.max(leftCount, rightCount);

    const tableTop = selection === "table" ? 30 : diagramH + 30;
    const rowH = 30;
    const cellPadX = 14;
    const tablePadX = 30;
    const tablePadTop = 10;
    const titleH = 28;

    // Column widths
    const idxColW = 50;
    const ruleColW = 240;
    const colGap = 30;

    const singleTableW = idxColW + ruleColW + cellPadX * 2;
    const twoColTableW = singleTableW * 2 + colGap;
    const tableW = useTwoCols ? twoColTableW : singleTableW;
    const tableH = tablePadTop + titleH + maxRows * rowH + tablePadTop;

    const canvasW = selection === "diagram"
      ? diagramW
      : selection === "table"
        ? tableW + tablePadX * 2
        : Math.max(diagramW, tableW + tablePadX * 2);
    const canvasH = selection === "diagram" ? diagramH : tableTop + tableH + 30;

    // --- Create export canvas ---
    const tmp = document.createElement("canvas");
    tmp.width = canvasW * dpr;
    tmp.height = canvasH * dpr;
    const ctx = tmp.getContext("2d")!;
    ctx.scale(dpr, dpr);

    // White background
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvasW, canvasH);

    // --- Draw diagram portion ---
    if (selection !== "table") {
      const offsetX = (canvasW - diagramW) / 2;
      const offsetY = (diagramH - cssH) / 2;
      ctx.drawImage(srcCanvas, offsetX, offsetY, cssW, cssH);
    }

    if (selection !== "diagram") {
      // --- Draw transition table ---
      const tableX = (canvasW - tableW) / 2;
      const tableY = tableTop;

    // Table title
    ctx.fillStyle = "#1a1a1a";
    ctx.font = "bold 15px 'Times New Roman', Georgia, serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(
      "Transition Table",
      canvasW / 2,
      tableY + tablePadTop + titleH / 2,
    );

    const bodyTop = tableY + tablePadTop + titleH + 4;

    // Draw outer border
    ctx.strokeStyle = "#222";
    ctx.lineWidth = 2;
    ctx.strokeRect(tableX, bodyTop, tableW, maxRows * rowH);

    // Draw cells
    for (let r = 0; r < maxRows; r++) {
      const rowY = bodyTop + r * rowH;

      // Horizontal separator (skip first row top — already drawn)
      if (r > 0) {
        ctx.beginPath();
        ctx.moveTo(tableX, rowY);
        ctx.lineTo(tableX + tableW, rowY);
        ctx.strokeStyle = "#222";
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      // --- Left column ---
      if (r < leftCount) {
        const trans = transitions[r];
        const fromState = states.find((s) => s.id === trans.curr_state);
        const toState = states.find((s) => s.id === trans.next_state);
        const fromLabel = fromState?.label ?? "?";
        const toLabel = toState?.label ?? "?";

        // Vertical separator between index and rule columns
        const sepX = tableX + idxColW + cellPadX;
        ctx.beginPath();
        ctx.moveTo(sepX, rowY);
        ctx.lineTo(sepX, rowY + rowH);
        ctx.strokeStyle = "#222";
        ctx.lineWidth = 1;
        ctx.stroke();

        // Index cell
        ctx.fillStyle = "#1a1a1a";
        ctx.font = "italic 14px 'Times New Roman', Georgia, serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(
          `I${r + 1}`,
          tableX + (idxColW + cellPadX) / 2,
          rowY + rowH / 2,
        );

        // Rule cell
        const ruleText = `${fromLabel}, ${trans.input} \u2192 ${toLabel}, ${trans.output}, ${trans.direction}`;
        ctx.fillStyle = "#1a1a1a";
        ctx.font = "14px 'Times New Roman', Georgia, serif";
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillText(ruleText, sepX + cellPadX / 2, rowY + rowH / 2);
      }

      // --- Right column (two-column layout) ---
      if (useTwoCols && r < rightCount) {
        const trans = transitions[leftCount + r];
        const fromState = states.find((s) => s.id === trans.curr_state);
        const toState = states.find((s) => s.id === trans.next_state);
        const fromLabel = fromState?.label ?? "?";
        const toLabel = toState?.label ?? "?";

        const rightTableX = tableX + singleTableW + colGap;
        const rightTableEndX = rightTableX + singleTableW;

        // Left border of right column index cells
        ctx.beginPath();
        ctx.moveTo(rightTableX, rowY);
        ctx.lineTo(rightTableX, rowY + rowH);
        ctx.strokeStyle = "#222";
        ctx.lineWidth = 1;
        ctx.stroke();

        // Vertical separator between index and rule columns (right side)
        const sepX = rightTableX + idxColW + cellPadX;
        ctx.beginPath();
        ctx.moveTo(sepX, rowY);
        ctx.lineTo(sepX, rowY + rowH);
        ctx.strokeStyle = "#222";
        ctx.lineWidth = 1;
        ctx.stroke();

        // Right border of right column
        ctx.beginPath();
        ctx.moveTo(rightTableEndX, rowY);
        ctx.lineTo(rightTableEndX, rowY + rowH);
        ctx.strokeStyle = "#222";
        ctx.lineWidth = 1;
        ctx.stroke();

        // Index cell
        ctx.fillStyle = "#1a1a1a";
        ctx.font = "italic 14px 'Times New Roman', Georgia, serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(
          `I${leftCount + r + 1}`,
          rightTableX + (idxColW + cellPadX) / 2,
          rowY + rowH / 2,
        );

        // Rule cell
        const ruleText = `${fromLabel}, ${trans.input} \u2192 ${toLabel}, ${trans.output}, ${trans.direction}`;
        ctx.fillStyle = "#1a1a1a";
        ctx.font = "14px 'Times New Roman', Georgia, serif";
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillText(ruleText, sepX + cellPadX / 2, rowY + rowH / 2);
      }
    }

    }

    const link = document.createElement("a");
    link.download = `turing-machine-${selection}.png`;
    link.href = tmp.toDataURL("image/png");
    link.click();
  };

  return (
    <div
      class="toolbar-panel flex items-center gap-3 flex-wrap"
      style={{
        "background-color": "var(--primary-red)",
        "border-bottom": "4px solid var(--ink)",
        "border-right": "4px solid var(--ink)",
        "font-family": "var(--font-retro)",
        "font-size": "0.8rem",
        "box-shadow": "0 5px 0 var(--shadow)",
        "z-index": 10,
        padding: "8px",
      }}
    >
      <Show when={props.onBack}>
        <button
          style={{
            ...btnBase,
            "background-color": "var(--brand-bg)",
            "font-size": "11px",
            "font-weight": "bold",
          }}
          onClick={props.onBack}
          title="Back to home"
        >
          HOME
        </button>
      </Show>

      <Show
        when={editingName()}
        fallback={
          <button
            style={{
              "font-family": '"Lucida Console", Monaco, monospace',
              "font-size": "12px",
              color: "var(--text)",
              "font-weight": "bold",
              background: "var(--surface-light)",
              border: "4px solid var(--ink)",
              "box-shadow": "6px 4px 0 var(--shadow)",
              cursor: "pointer",
              "white-space": "nowrap",
              padding: "6px 10px",
            }}
            onClick={() => {
              setNameInput(props.filename || "Untitled");
              setEditingName(true);
            }}
            title="Click to rename"
          >
            {props.filename || "Untitled"}
          </button>
        }
      >
        <div class="flex items-center gap-1">
          <input
            style={{
              padding: "6px 8px",
              border: "4px solid var(--ink)",
              "background-color": "var(--input-bg)",
              "font-family": '"Lucida Console", Monaco, monospace',
              "font-size": "12px",
              "font-weight": "bold",
              color: "var(--text)",
              "box-sizing": "border-box",
              outline: "none",
              width: "160px",
            }}
            value={nameInput()}
            onInput={(e) => setNameInput(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                props.onRename?.(nameInput());
                setEditingName(false);
              } else if (e.key === "Escape") {
                setEditingName(false);
              }
            }}
            onBlur={() => {
              props.onRename?.(nameInput());
              setEditingName(false);
            }}
            autofocus
          />
        </div>
      </Show>

      <div class="flex items-center gap-2.5">
        {/* Mode toggle */}
        <button
          style={{
            "font-family": "var(--font-retro)",
            "font-size": "10px",
            "background-color": "var(--surface-light)",
            color: "var(--text)",
            "text-shadow": "none",
            border: "4px solid var(--ink)",
            "box-shadow": "none",
            padding: "6px 10px",
            cursor: "pointer",
            "white-space": "nowrap",
          }}
          onClick={() => props.onTestModeToggle()}
          title="Switch between Single Input and I/O Testing"
        >
          {props.testMode ? "I/O TESTING" : "SINGLE INPUT"} {"\u21C4"}
        </button>

        <div
          class="toolbar-control-group"
          style={{
            background: "var(--surface-light)",
            border: "4px solid var(--ink)",
            "box-shadow": "6px 4px 0 var(--shadow)",
            padding: "4px",
            display: "flex",
            gap: "4px",
          }}
        >
          {props.testMode && (
            <button
              style={{
                ...btnBaseNoShadow,
                "background-color": "var(--primary-blue)",
                "font-size": "10px",
                padding: "6px 10px",
                border: "3px solid var(--ink)",
              }}
              onClick={props.onEditTestCases}
              title="Edit test cases"
            >
              EDIT TESTS
            </button>
          )}
          {!props.testMode && (
            <label
              class="flex items-center gap-1"
              style={{ "font-size": "8px", color: "var(--text)" }}
            >
              <span style={{ "white-space": "nowrap" }}>INPUT</span>
              <input
                style={{ ...inputStyle, width: "80px", "font-family": "var(--font-retro)" }}
                value={props.input}
                onInput={(e) => props.onInputChange(e.currentTarget.value)}
                placeholder="1011"
                spellcheck={false}
              />
            </label>
          )}
          <button
            style={{
              ...btnBaseNoShadow,
              "background-color": props.paused
                ? "var(--accent-yellow)"
                : props.playing
                  ? "var(--primary-red)"
                  : "var(--primary-green)",
              "min-width": "36px",
              "text-align": "center",
              border: "3px solid var(--ink)",
            }}
            onClick={props.onPlay}
            title={
              props.testMode
                ? "Run All Tests"
                : props.paused
                  ? "Resume"
                  : props.playing
                    ? "Pause"
                    : "Run"
            }
          >
            {props.paused ? "\u25B6" : props.playing ? "\u25A0" : "\u25B6"}
          </button>
          {!props.testMode && (
            <>
              <button
                style={{ ...btnBaseNoShadow, "background-color": "var(--accent-yellow)", border: "3px solid var(--ink)" }}
                onClick={props.onStep}
                title="Step"
              >
                {"\u25B8"}
              </button>
              <button
                style={{ ...btnBaseNoShadow, "background-color": "var(--primary-blue)", border: "3px solid var(--ink)" }}
                onClick={props.onReset}
                title="Reset"
              >
                {"\u21BA"}
              </button>
            </>
          )}
          {!props.testMode && (
            <label
              class="flex items-center gap-1"
              style={{ "font-size": "10px", color: "var(--text)" }}
            >
              <span style={{ "white-space": "nowrap" }}>SPD</span>
              <input
                class="speed-slider cursor-pointer"
                style={{
                  width: "60px",
                  "--slider-progress": `${((props.speed - 1) / 19) * 100}%`,
                } as any}
                type="range"
                min={1}
                max={20}
                step={1}
                value={props.speed}
                onInput={(e) =>
                  props.onSpeedChange(Number(e.currentTarget.value))
                }
              />
              <span
                style={{
                  "min-width": "32px",
                  "text-align": "right",
                  "font-family": "var(--font-retro)",
                  "font-size": "10px",
                }}
              >
                {props.speed}/s
              </span>
            </label>
          )}
          {props.testMode && (
            <button
              style={{
                ...btnBaseNoShadow,
                "background-color": props.hasResults ? "var(--primary-blue)" : "#999",
                color: props.hasResults ? "white" : "var(--ink)",
                "text-shadow": props.hasResults ? "1px 1px 0 var(--black)" : "none",
                cursor: props.hasResults ? "pointer" : "default",
                border: "3px solid var(--ink)",
              }}
              onClick={props.onViewResults}
              title="View test results"
            >
              RESULTS
            </button>
          )}
        </div>

        {!props.testMode && (
          <button
            style={{
              ...btnBase,
              "background-color": props.dynamicMode ? "var(--primary-blue)" : "var(--frame-bg)",
              color: props.dynamicMode ? "white" : "var(--text)",
              "text-shadow": props.dynamicMode ? "1px 1px 0 var(--black)" : "none",
              "font-size": "7px",
            }}
            onClick={props.onDynamicToggle}
            title="Dynamic camera mode"
          >
            CAM {props.dynamicMode ? "ON" : "OFF"}
          </button>
        )}

        <div style={{ display: "flex", "align-items": "center", gap: "4px" }}>
          <select
            style={{
              "font-family": "var(--font-retro)",
              "font-size": "8px",
              padding: "4px 6px",
              background: "var(--surface-light)",
              color: "var(--text)",
              border: "4px solid var(--ink)",
              "border-radius": "0",
              cursor: "pointer",
            }}
            value={machine.variant}
            onChange={(e) => setVariant(e.currentTarget.value as Variant)}
          >
            <option value="single-tape">SINGLE TAPE</option>
            <option value="multi-tape">MULTI TAPE</option>
            <option value="multi-step">MULTI STEP</option>
            <option value="multi-tape-multi-step">MULTI TAPE+STEP</option>
            <option value="computational">COMPUTATIONAL</option>
            <option value="nondeterministic">NON-DETERMINISTIC</option>
          </select>
        </div>

        <Show when={isMultiTapeVariant(machine.variant)}>
          <div style={{ display: "flex", "align-items": "center", gap: "4px" }}>
            <span
              style={{
                "font-family": "var(--font-retro)",
                "font-size": "8px",
                color: "var(--text)",
              }}
            >
              TAPES
            </span>
            <input
              type="number"
              min={2}
              max={10}
              style={{
                "font-family": "var(--font-retro)",
                "font-size": "8px",
                width: "36px",
                padding: "4px",
                background: "var(--surface)",
                color: "var(--text)",
                border: "1px solid var(--ink)",
                "border-radius": "2px",
                "text-align": "center",
              }}
              value={machine.tapeCount}
              onInput={(e) => setTapeCount(Number(e.currentTarget.value))}
            />
          </div>
        </Show>
      </div>

      <div
        style={{
          width: "2px",
          height: "24px",
          "background-color": "var(--ink)",
          "flex-shrink": 0,
        }}
      />

      <ComplexityDisplay complexity={props.complexity} />
      <div class="flex items-center gap-2 ml-auto">
        <div
          class="toolbar-control-group"
          style={{
            background: "var(--surface-light)",
            border: "4px solid var(--ink)",
            "box-shadow": "6px 4px 0 var(--shadow)",
            padding: "4px",
            display: "flex",
            gap: "4px",
          }}
        >
          <Show when={props.onSave}>
            <button
              style={{
                ...btnBaseNoShadow,
                "font-size": "9px",
                "background-color": props.saving
                  ? "var(--frame-bg)"
                  : props.saved
                    ? "var(--primary-green)"
                    : "var(--primary-blue)",
                color: props.saving ? "var(--text)" : "white",
                cursor: props.saving ? "wait" : "pointer",
                "text-shadow": props.saving ? "none" : "1px 1px 0 var(--black)",
                border: "3px solid var(--ink)",
              }}
              onClick={props.onSave}
              disabled={props.saving}
            >
              {props.saving ? "..." : props.saved ? "SAVED" : "SAVE"}
            </button>
          </Show>
          <Show when={props.onInvite && props.isOwner && props.fileId}>
            <button
              style={{
                ...btnBaseNoShadow,
                "background-color": "var(--primary-blue)",
                color: "white",
                cursor: "pointer",
                "text-shadow": "1px 1px 0 var(--black)",
                border: "3px solid var(--ink)",
              }}
              onClick={props.onInvite}
            >
              INVITE
            </button>
          </Show>
          <button
            style={{ ...btnBaseNoShadow, "font-size": "9px", "background-color": "var(--accent-yellow)", border: "3px solid var(--ink)" }}
            onClick={handleSaveJSON}
          >
            JSON
          </button>
          <button
            style={{ ...btnBaseNoShadow, "font-size": "9px", "background-color": "var(--primary-green)", border: "3px solid var(--ink)" }}
            onClick={handlePNGButton}
          >
            PNG
          </button>
        </div>
      </div>
      <div class="ml-auto">
        <ThemeToggle />
      </div>

      <Show when={pngDialogOpen()}>
        <div
          class="toolbar-export-dialog"
          onClick={() => setPngDialogOpen(false)}
          style={{
            position: "fixed",
            inset: "0",
            "z-index": 1200,
            display: "flex",
            "align-items": "center",
            "justify-content": "center",
            background: "rgba(0,0,0,0.45)",
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Choose PNG export contents"
            onClick={(event) => event.stopPropagation()}
            style={{
              padding: "18px",
              display: "flex",
              "flex-direction": "column",
              gap: "10px",
              "min-width": "260px",
              background: "var(--surface)",
              border: "4px solid var(--ink)",
              "box-shadow": "8px 8px 0 var(--shadow)",
              "font-family": "var(--font-retro)",
            }}
          >
            <strong style={{ color: "var(--text)", "font-size": "12px" }}>
              SAVE PNG
            </strong>
            <button style={{ ...btnBase, "background-color": "var(--primary-blue)" }} onClick={() => handleExportPNG("diagram")}>
              DIAGRAM ONLY
            </button>
            <button style={{ ...btnBase, "background-color": "var(--accent-yellow)" }} onClick={() => handleExportPNG("table")}>
              INSTRUCTION TABLE ONLY
            </button>
            <button style={{ ...btnBase, "background-color": "var(--primary-green)" }} onClick={() => handleExportPNG("both")}>
              BOTH TOGETHER
            </button>
            <button style={{ ...btnBase, color: "var(--text)", "background-color": "var(--frame-bg)" }} onClick={() => setPngDialogOpen(false)}>
              CANCEL
            </button>
          </div>
        </div>
      </Show>
    </div>
  );
}
