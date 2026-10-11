import { Show, For, createEffect, createSignal, onCleanup, onMount } from "solid-js";
import { ComplexityDisplay } from "./ComplexityDisplay";
import ThemeToggle from "./ThemeToggle";
import type { ComplexityMetrics } from "../engine/simulator";
import { machine, setVariant, setTapeCount } from "../store/machineStore";
import type { State, Transition, Variant } from "../engine/types";
import { isMultiTapeVariant } from "../engine/tmUtils";
import { lex } from "../engine/compiler/lexer";
import type { Peer } from "../collab/collabSession";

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
  onFork?: () => void;
  forkMode?: boolean;
  showAutosave?: boolean;
  autosave?: boolean;
  autosaveLocked?: boolean;
  onToggleAutosave?: () => void;
  peers?: Peer[];
  onSubmit?: () => void;
  submitting?: boolean;
  filename?: string;
  /** False on a problem page: the name shown is the question's, not editable. */
  nameEditable?: boolean;
  fileId?: string;
  onRename?: (name: string) => void;
  onBack?: () => void;
  onInvite?: () => void;
  isOwner?: boolean;
}

// Outer buttons and control-box outer height.
const CONTROL_HEIGHT = "34px";
// Buttons inside a control box shrink by 2x the container's 4px padding.
const INNER_HEIGHT = "26px";

const centerContent: Record<string, string> = {
  display: "inline-flex",
  "align-items": "center",
  "justify-content": "center",
  "box-sizing": "border-box",
};

const btnBase: Record<string, string> = {
  ...centerContent,
  "font-family": "var(--font-retro)",
  "font-size": "11px",
  color: "white",
  height: CONTROL_HEIGHT,
  padding: "0 10px",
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

const fullHeightBtn: Record<string, string> = {};

function highlightCode(text: string) {
  const { tokens } = lex(text);
  return tokens
    .filter((t) => t.kind !== "EOF")
    .map((token) => {
      const content = text.slice(token.from, token.to);
      const className =
        token.kind === "FunctionName"
          ? "hl-function"
          : token.kind === "Word"
            ? "hl-word"
            : token.kind === "Comment" || token.kind === "BlockComment"
              ? "hl-comment"
              : token.kind === "Arrow"
                ? "hl-arrow"
                : token.kind === "LeftParen" ||
                    token.kind === "RightParen" ||
                    token.kind === "LeftBrace" ||
                    token.kind === "RightBrace"
                  ? "hl-bracket"
                  : "hl-punctuation";
      return `<span class="${className}">${content}</span>`;
    })
    .join("");
}

const inputStyle: Record<string, string> = {
  ...centerContent,
  height: CONTROL_HEIGHT,
  padding: "0px 6px",
  border: "4px solid var(--ink)",
  "background-color": "var(--input-bg)",
  "font-family": "var(--font-retro)",
  "font-size": "9px",
  color: "var(--text)",
  outline: "none",
};

export default function Toolbar(props: ToolbarProps) {
  const [editingName, setEditingName] = createSignal(false);
  const [nameInput, setNameInput] = createSignal(props.filename || "Untitled");
  const [pngDialogOpen, setPngDialogOpen] = createSignal(false);
  const [helpOpen, setHelpOpen] = createSignal(false);
  const [helpOffset, setHelpOffset] = createSignal({ x: 0, y: 0 });
  const [helpTab, setHelpTab] = createSignal("build");
  const HELP_TABS = ["build", "move", "run", "test", "code", "ai", "save"] as const;
  function cycleHelpTab(dir: 1 | -1) {
    const idx = HELP_TABS.indexOf(helpTab() as (typeof HELP_TABS)[number]);
    const next = (idx + dir + HELP_TABS.length) % HELP_TABS.length;
    setHelpTab(HELP_TABS[next]);
  }
  let helpButton: HTMLButtonElement | undefined;
  let helpCloseButton: HTMLButtonElement | undefined;
  let helpDialog: HTMLElement | undefined;
  let dragStartX = 0;
  let dragStartY = 0;
  let dragOffsetX = 0;
  let dragOffsetY = 0;
  let helpDragCleanup: (() => void) | undefined;

  function stopHelpDrag() {
    if (!helpDragCleanup) return;
    helpDragCleanup();
    helpDragCleanup = undefined;
    if (typeof document !== "undefined") {
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    }
  }

  function startHelpDrag(event: MouseEvent) {
    if (event.button !== 0 || (event.target as HTMLElement).closest("button"))
      return;
    event.preventDefault();
    dragStartX = event.clientX;
    dragStartY = event.clientY;
    dragOffsetX = helpOffset().x;
    dragOffsetY = helpOffset().y;
    document.body.style.cursor = "move";
    document.body.style.userSelect = "none";

    const handleMove = (moveEvent: MouseEvent) => {
      const maxX = Math.max(
        0,
        (window.innerWidth - (helpDialog?.offsetWidth ?? 0)) / 2 - 12,
      );
      const maxY = Math.max(
        0,
        (window.innerHeight - (helpDialog?.offsetHeight ?? 0)) / 2 - 12,
      );
      setHelpOffset({
        x: Math.max(
          -maxX,
          Math.min(maxX, dragOffsetX + moveEvent.clientX - dragStartX),
        ),
        y: Math.max(
          -maxY,
          Math.min(maxY, dragOffsetY + moveEvent.clientY - dragStartY),
        ),
      });
    };
    const handleUp = () => stopHelpDrag();
    document.addEventListener("mousemove", handleMove);
    document.addEventListener("mouseup", handleUp);
    helpDragCleanup = () => {
      document.removeEventListener("mousemove", handleMove);
      document.removeEventListener("mouseup", handleUp);
    };
  }

  onCleanup(stopHelpDrag);

  createEffect(() => {
    if (!helpOpen()) return;
    const handleHelpKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        closeHelp();
        return;
      }

      if (event.ctrlKey && event.altKey) {
        if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
          event.preventDefault();
          event.stopPropagation();
          cycleHelpTab(event.key === "ArrowRight" ? 1 : -1);
          return;
        }

        const num = parseInt(event.key);
        if (num >= 1 && num <= HELP_TABS.length) {
          event.preventDefault();
          event.stopPropagation();
          setHelpTab(HELP_TABS[num - 1]);
        }
      }
    };
    window.addEventListener("keydown", handleHelpKeyDown, true);
    onCleanup(() => window.removeEventListener("keydown", handleHelpKeyDown, true));
    queueMicrotask(() => helpCloseButton?.focus());
  });

  onMount(() => {
    const openHelpAIHandler = () => {
      setHelpTab("ai");
      setHelpOpen(true);
    };
    window.addEventListener("open-help-ai", openHelpAIHandler);
    onCleanup(() => window.removeEventListener("open-help-ai", openHelpAIHandler));
  });

  function closeHelp() {
    stopHelpDrag();
    setHelpOpen(false);
    helpButton?.focus();
  }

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

  const [copiedUrl, setCopiedUrl] = createSignal(false);
  let copiedResetHandle: number | undefined;

  const handleCopyUrl = () => {
    const url = window.location.href;
    const done = () => {
      setCopiedUrl(true);
      window.clearTimeout(copiedResetHandle);
      copiedResetHandle = window.setTimeout(() => setCopiedUrl(false), 2000);
    };
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(url).then(done).catch(() => {});
    } else {
      const ta = document.createElement("textarea");
      ta.value = url;
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand("copy");
        done();
      } catch {
        // clipboard unavailable — nothing to do
      }
      ta.remove();
    }
  };

  onCleanup(() => window.clearTimeout(copiedResetHandle));

  const handleExportPNG = (selection: "diagram" | "table" | "both") => {
    setPngDialogOpen(false);
    const srcCanvas = document.querySelector(
      ".diagram-container canvas",
    ) as HTMLCanvasElement;
    if (!srcCanvas) return;

    const dpr = window.devicePixelRatio || 1;
    const srcW = srcCanvas.width;
    const srcH = srcCanvas.height;
    const cssW = srcW / dpr;
    const cssH = srcH / dpr;

    const states: State[] = machine.states;
    const transitions: Transition[] = machine.transitions;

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

    const idxColW = 50;
    const ruleColW = 240;
    const colGap = 30;

    const singleTableW = idxColW + ruleColW + cellPadX * 2;
    const twoColTableW = singleTableW * 2 + colGap;
    const tableW = useTwoCols ? twoColTableW : singleTableW;
    const tableH = tablePadTop + titleH + maxRows * rowH + tablePadTop;

    const canvasW =
      selection === "diagram"
        ? diagramW
        : selection === "table"
          ? tableW + tablePadX * 2
          : Math.max(diagramW, tableW + tablePadX * 2);
    const canvasH = selection === "diagram" ? diagramH : tableTop + tableH + 30;

    const tmp = document.createElement("canvas");
    tmp.width = canvasW * dpr;
    tmp.height = canvasH * dpr;
    const ctx = tmp.getContext("2d")!;
    ctx.scale(dpr, dpr);

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvasW, canvasH);

    if (selection !== "table") {
      const offsetX = (canvasW - diagramW) / 2;
      const offsetY = (diagramH - cssH) / 2;
      ctx.drawImage(srcCanvas, offsetX, offsetY, cssW, cssH);
    }

    if (selection !== "diagram") {
      const tableX = (canvasW - tableW) / 2;
      const tableY = tableTop;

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

      ctx.strokeStyle = "#222";
      ctx.lineWidth = 2;
      ctx.strokeRect(tableX, bodyTop, tableW, maxRows * rowH);

      for (let r = 0; r < maxRows; r++) {
        const rowY = bodyTop + r * rowH;

        if (r > 0) {
          ctx.beginPath();
          ctx.moveTo(tableX, rowY);
          ctx.lineTo(tableX + tableW, rowY);
          ctx.strokeStyle = "#222";
          ctx.lineWidth = 1;
          ctx.stroke();
        }

        if (r < leftCount) {
          const trans = transitions[r];
          const fromState = states.find((s) => s.id === trans.curr_state);
          const toState = states.find((s) => s.id === trans.next_state);
          const fromLabel = fromState?.label ?? "?";
          const toLabel = toState?.label ?? "?";

          const sepX = tableX + idxColW + cellPadX;
          ctx.beginPath();
          ctx.moveTo(sepX, rowY);
          ctx.lineTo(sepX, rowY + rowH);
          ctx.strokeStyle = "#222";
          ctx.lineWidth = 1;
          ctx.stroke();

          ctx.fillStyle = "#1a1a1a";
          ctx.font = "italic 14px 'Times New Roman', Georgia, serif";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(
            `I${r + 1}`,
            tableX + (idxColW + cellPadX) / 2,
            rowY + rowH / 2,
          );

          const ruleText = `${fromLabel}, ${trans.input} \u2192 ${toLabel}, ${trans.output}, ${trans.direction}`;
          ctx.fillStyle = "#1a1a1a";
          ctx.font = "14px 'Times New Roman', Georgia, serif";
          ctx.textAlign = "left";
          ctx.textBaseline = "middle";
          ctx.fillText(ruleText, sepX + cellPadX / 2, rowY + rowH / 2);
        }

        if (useTwoCols && r < rightCount) {
          const trans = transitions[leftCount + r];
          const fromState = states.find((s) => s.id === trans.curr_state);
          const toState = states.find((s) => s.id === trans.next_state);
          const fromLabel = fromState?.label ?? "?";
          const toLabel = toState?.label ?? "?";

          const rightTableX = tableX + singleTableW + colGap;
          const rightTableEndX = rightTableX + singleTableW;

          ctx.beginPath();
          ctx.moveTo(rightTableX, rowY);
          ctx.lineTo(rightTableX, rowY + rowH);
          ctx.strokeStyle = "#222";
          ctx.lineWidth = 1;
          ctx.stroke();

          const sepX = rightTableX + idxColW + cellPadX;
          ctx.beginPath();
          ctx.moveTo(sepX, rowY);
          ctx.lineTo(sepX, rowY + rowH);
          ctx.strokeStyle = "#222";
          ctx.lineWidth = 1;
          ctx.stroke();

          ctx.beginPath();
          ctx.moveTo(rightTableEndX, rowY);
          ctx.lineTo(rightTableEndX, rowY + rowH);
          ctx.strokeStyle = "#222";
          ctx.lineWidth = 1;
          ctx.stroke();

          ctx.fillStyle = "#1a1a1a";
          ctx.font = "italic 14px 'Times New Roman', Georgia, serif";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(
            `I${leftCount + r + 1}`,
            rightTableX + (idxColW + cellPadX) / 2,
            rowY + rowH / 2,
          );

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
      class="toolbar-panel flex items-center gap-2 flex-wrap"
      style={{
        "background-color": "var(--primary-red)",
        "border-bottom": "4px solid var(--ink)",
        "border-right": "4px solid var(--ink)",
        "font-family": "var(--font-retro)",
        "font-size": "0.8rem",
        "box-shadow": "0 8px 0 var(--shadow)",
        "z-index": 10,
        padding: "8px",
        "align-items": "center",
      }}
    >
      <Show when={props.onBack}>
        <button
          style={{
            ...btnBase,
            ...fullHeightBtn,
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
              ...centerContent,
              ...fullHeightBtn,
              height: CONTROL_HEIGHT,
              "font-family": '"Lucida Console", Monaco, monospace',
              "font-size": "12px",
              color: "var(--text)",
              "font-weight": "bold",
              background: "var(--surface-light)",
              border: "4px solid var(--ink)",
              "box-shadow": "6px 4px 0 var(--shadow)",
              cursor: props.nameEditable === false ? "default" : "pointer",
              "white-space": "nowrap",
              padding: "0 10px",
            }}
            onClick={() => {
              if (props.nameEditable === false) return;
              setNameInput(props.filename || "Untitled");
              setEditingName(true);
            }}
            title={props.nameEditable === false ? undefined : "Click to rename"}
          >
            {props.filename || "Untitled"}
          </button>
        }
      >
        <div class="flex items-center gap-1" style={{ height: CONTROL_HEIGHT }}>
          <input
            style={{
              ...centerContent,
              height: CONTROL_HEIGHT,
              padding: "0 8px",
              border: "4px solid var(--ink)",
              "background-color": "var(--input-bg)",
              "font-family": '"Lucida Console", Monaco, monospace',
              "font-size": "12px",
              "font-weight": "bold",
              color: "var(--text)",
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

      <div class="flex items-center gap-2" style={{ height: CONTROL_HEIGHT }}>
        {/* Mode toggle */}
        <button
          style={{
            ...centerContent,
            ...fullHeightBtn,
            height: CONTROL_HEIGHT,
            "font-family": "var(--font-retro)",
            "font-size": "8px",
            "background-color": "var(--surface-light)",
            color: "var(--text)",
            "text-shadow": "none",
            border: "4px solid var(--ink)",
            "box-shadow": "none",
            padding: "0 10px",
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
            height: CONTROL_HEIGHT,
            "align-items": "center",
            "box-sizing": "border-box",
          }}
        >
          {props.testMode && (
            <button
              style={{
                ...btnBaseNoShadow,
                height: INNER_HEIGHT,
                "background-color": "var(--primary-blue)",
                "font-size": "10px",
                padding: "0 10px",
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
              style={{
                "font-size": "7px",
                color: "var(--text)",
                height: INNER_HEIGHT,
              }}
            >
              <span style={{ "white-space": "nowrap" }}>INPUT</span>
              <input
                style={{
                  ...inputStyle,
                  height: INNER_HEIGHT,
                  width: "70px",
                  "font-family": "var(--font-retro)",
                }}
                value={props.input}
                onInput={(e) => props.onInputChange(e.currentTarget.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    props.onPlay();
                  }
                }}
                placeholder="1011"
                spellcheck={false}
              />
            </label>
          )}
          <button
            style={{
              ...btnBaseNoShadow,
              height: INNER_HEIGHT,
              "background-color": props.paused
                ? "var(--accent-yellow)"
                : props.playing
                  ? "var(--primary-red)"
                  : "var(--primary-green)",
              "min-width": "36px",
              "text-align": "center",
              padding: "0 10px",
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
                style={{
                  ...btnBaseNoShadow,
                  height: INNER_HEIGHT,
                  "background-color": "var(--accent-yellow)",
                  padding: "0 10px",
                  border: "3px solid var(--ink)",
                }}
                onClick={props.onStep}
                title="Step"
              >
                {"\u25B8"}
              </button>
              <button
                style={{
                  ...btnBaseNoShadow,
                  height: INNER_HEIGHT,
                  "background-color": "var(--primary-blue)",
                  padding: "0 10px",
                  border: "3px solid var(--ink)",
                }}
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
              style={{
                "font-size": "8px",
                color: "var(--text)",
                height: INNER_HEIGHT,
              }}
            >
              <span style={{ "white-space": "nowrap" }}>SPD</span>
              <input
                class="speed-slider cursor-pointer"
                style={
                  {
                    width: "50px",
                    "--slider-progress": `${((props.speed - 1) / 19) * 100}%`,
                  } as any
                }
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
                  "min-width": "24px",
                  "text-align": "right",
                  "font-family": "var(--font-retro)",
                  "font-size": "8px",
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
                height: INNER_HEIGHT,
                "background-color": props.hasResults
                  ? "var(--primary-blue)"
                  : "#999",
                color: props.hasResults ? "white" : "var(--ink)",
                "text-shadow": props.hasResults
                  ? "1px 1px 0 var(--black)"
                  : "none",
                cursor: props.hasResults ? "pointer" : "default",
                padding: "0 10px",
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
              ...fullHeightBtn,
              "background-color": props.dynamicMode
                ? "var(--primary-green)"
                : "var(--surface-light)",
              color: props.dynamicMode ? "white" : "var(--text)",
              "text-shadow": props.dynamicMode
                ? "1px 1px 0 var(--black)"
                : "none",
              "font-size": "7px",
            }}
            onClick={props.onDynamicToggle}
            title={`Dynamic camera mode: ${props.dynamicMode ? "on" : "off"}`}
          >
            CAM
          </button>
        )}

        <div
          style={{
            display: "flex",
            "align-items": "center",
            gap: "4px",
            height: CONTROL_HEIGHT,
          }}
        >
          <select
            style={{
              ...centerContent,
              height: CONTROL_HEIGHT,
              "font-family": "var(--font-retro)",
              "font-size": "7px",
              padding: "0 6px",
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
          <div
            style={{
              display: "flex",
              "align-items": "center",
              gap: "4px",
              height: CONTROL_HEIGHT,
            }}
          >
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
                ...centerContent,
                height: CONTROL_HEIGHT,
                "font-family": "var(--font-retro)",
                "font-size": "8px",
                width: "58px",
                padding: "0 4px",
                background: "var(--surface)",
                color: "var(--text)",
                border: "1px solid var(--ink)",
                "border-radius": "2px",
                "text-align": "left",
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
      <div
        class="flex items-center gap-2 ml-auto"
        style={{ height: CONTROL_HEIGHT }}
      >
        <div
          class="toolbar-control-group"
          style={{
            background: "var(--surface-light)",
            border: "4px solid var(--ink)",
            "box-shadow": "6px 4px 0 var(--shadow)",
            padding: "4px",
            display: "flex",
            gap: "4px",
            height: CONTROL_HEIGHT,
            "align-items": "center",
            "box-sizing": "border-box",
          }}
        >
          {/* Kept beside SAVE so a collapsed question panel never hides the
              only way to submit. */}
          <Show when={props.onSubmit}>
            <button
              onClick={props.onSubmit}
              disabled={props.submitting}
              aria-label="Submit your machine for grading"
              style={{
                ...btnBaseNoShadow,
                height: INNER_HEIGHT,
                "font-size": "9px",
                padding: "0 8px",
                "background-color": "var(--primary-green)",
                color: "white",
                cursor: props.submitting ? "wait" : "pointer",
                "text-shadow": "1px 1px 0 var(--black)",
                border: "3px solid var(--ink)",
              }}
            >
              {props.submitting ? "..." : "SUBMIT"}
            </button>
          </Show>
          <Show when={props.onFork}>
            <button
              onClick={props.onFork}
              disabled={props.saving}
              aria-label="Save a copy of this shared machine to your account"
              style={{
                ...btnBaseNoShadow,
                height: INNER_HEIGHT,
                "font-size": "9px",
                padding: "0 8px",
                "background-color": props.saving
                  ? "var(--frame-bg)"
                  : "var(--accent-yellow)",
                color: props.saving ? "var(--text)" : "white",
                cursor: props.saving ? "wait" : "pointer",
                "text-shadow": props.saving ? "none" : "1px 1px 0 var(--black)",
                border: "3px solid var(--ink)",
              }}
            >
              {props.saving ? "..." : "FORK"}
            </button>
          </Show>
          <Show when={props.onSave}>
            <button
              onClick={props.onSave}
              disabled={props.saving}
              style={{
                ...btnBaseNoShadow,
                height: INNER_HEIGHT,
                "font-size": "9px",
                padding: "0 8px",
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
            >
              {props.saving ? "..." : props.saved ? "SAVED" : "SAVE"}
            </button>
          </Show>
          <Show when={props.showAutosave}>
            <button
              onClick={props.onToggleAutosave}
              disabled={props.autosaveLocked}
              aria-label={
                props.autosaveLocked
                  ? "Autosave is always on while collaborating"
                  : "Toggle autosave"
              }
              title={
                props.autosaveLocked
                  ? "Autosave is always on while collaborating"
                  : undefined
              }
              style={{
                ...btnBaseNoShadow,
                height: INNER_HEIGHT,
                "font-size": "9px",
                padding: "0 8px",
                "background-color": props.autosave
                  ? "var(--primary-green)"
                  : "var(--frame-bg)",
                color: "white",
                "text-shadow": "1px 1px 0 var(--black)",
                border: "3px solid var(--ink)",
                cursor: props.autosaveLocked ? "not-allowed" : "pointer",
                opacity: props.autosaveLocked ? 0.85 : 1,
              }}
            >
              AUTO:{props.autosave ? "ON" : "OFF"}
            </button>
          </Show>
          <Show when={props.onInvite && props.isOwner && props.fileId}>
            <button
              style={{
                ...btnBaseNoShadow,
                height: INNER_HEIGHT,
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
          <Show when={props.fileId}>
            <button
              onClick={handleCopyUrl}
              aria-label="Copy the share link for this machine"
              style={{
                ...btnBaseNoShadow,
                height: INNER_HEIGHT,
                "font-size": "9px",
                padding: "0 8px",
                "background-color": copiedUrl()
                  ? "var(--primary-green)"
                  : "var(--primary-blue)",
                color: "white",
                cursor: "pointer",
                "text-shadow": "1px 1px 0 var(--black)",
                border: "3px solid var(--ink)",
              }}
            >
              {copiedUrl() ? "COPIED" : "URL"}
            </button>
          </Show>
          <button
            style={{
              ...btnBaseNoShadow,
              height: INNER_HEIGHT,
              "font-size": "9px",
              padding: "0 8px",
              "background-color": "var(--accent-yellow)",
              border: "3px solid var(--ink)",
            }}
            onClick={handleSaveJSON}
          >
            JSON
          </button>
          <button
            style={{
              ...btnBaseNoShadow,
              height: INNER_HEIGHT,
              "font-size": "9px",
              padding: "0 8px",
              "background-color": "var(--primary-green)",
              border: "3px solid var(--ink)",
            }}
            onClick={handlePNGButton}
          >
            PNG
          </button>
        </div>
      </div>
      <div
        class="ml-auto flex items-center gap-2"
        style={{ height: CONTROL_HEIGHT }}
      >
        <button
          ref={helpButton}
          type="button"
          aria-label="Editor help"
          title="Editor help"
          onClick={() => {
            setHelpOffset({ x: 0, y: 0 });
            setHelpOpen(true);
          }}
          style={{
            ...btnBaseNoShadow,
            ...centerContent,
            width: CONTROL_HEIGHT,
            height: CONTROL_HEIGHT,
            padding: 0,
            "font-size": "16px",
            "line-height": "1",
            "background-color": "var(--primary-blue)",
            color: "white",
            border: "3px solid var(--ink)",
          }}
        >
          ?
        </button>
        <div
          style={{
            height: CONTROL_HEIGHT,
            display: "flex",
            "align-items": "center",
          }}
        >
          <ThemeToggle />
        </div>
      </div>
      <Show when={props.peers && props.peers.length > 0}>
        <div
          class="ml-auto flex items-center gap-2"
          style={{ height: CONTROL_HEIGHT }}
        >
          <For each={props.peers}>
            {(peer) => (
              <div
                title={peer.userName}
                aria-label={`${peer.userName} is collaborating`}
                style={{
                  width: CONTROL_HEIGHT,
                  height: CONTROL_HEIGHT,
                  "border-radius": "50%",
                  "background-color": peer.color,
                  border: "3px solid var(--ink)",
                  color: "white",
                  display: "inline-flex",
                  "align-items": "center",
                  "justify-content": "center",
                  "font-size": "11px",
                  "font-weight": "bold",
                  "text-shadow": "1px 1px 0 rgba(0,0,0,0.4)",
                  flexShrink: 0,
                }}
              >
                {peer.userName[0]?.toUpperCase() || "?"}
              </div>
            )}
          </For>
        </div>
      </Show>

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
            <button
              style={{ ...btnBase, "background-color": "var(--primary-blue)" }}
              onClick={() => handleExportPNG("diagram")}
            >
              DIAGRAM ONLY
            </button>
            <button
              style={{ ...btnBase, "background-color": "var(--accent-yellow)" }}
              onClick={() => handleExportPNG("table")}
            >
              INSTRUCTION TABLE ONLY
            </button>
            <button
              style={{ ...btnBase, "background-color": "var(--primary-green)" }}
              onClick={() => handleExportPNG("both")}
            >
              BOTH TOGETHER
            </button>
            <button
              style={{
                ...btnBase,
                color: "var(--text)",
                "background-color": "var(--frame-bg)",
              }}
              onClick={() => setPngDialogOpen(false)}
            >
              CANCEL
            </button>
          </div>
        </div>
      </Show>

      <Show when={helpOpen()}>
        <div
          class="fixed inset-0 flex items-center justify-center p-4"
          style={{
            "z-index": 1300,
            "background-color": "rgba(0,0,0,0.6)",
          }}
          onClick={closeHelp}
        >
          <section
            ref={helpDialog}
            role="dialog"
            aria-modal="true"
            aria-labelledby="editor-help-title"
            class="flex flex-col"
            style={{
              width: "min(760px, 100%)",
              "max-height": "min(82vh, 760px)",
              overflow: "hidden",
              transform: `translate(${helpOffset().x}px, ${helpOffset().y}px)`,
              background: "var(--surface)",
              color: "var(--text)",
              border: "4px solid var(--ink)",
              "box-shadow": "12px 12px 0 var(--shadow)",
              "font-family": '"Lucida Console", Monaco, monospace',
            }}
            onClick={(event) => event.stopPropagation()}
          >
            <header
              class="flex items-center justify-between gap-4 px-5"
              style={{
                "background-color": "var(--primary-red)",
                color: "white",
                "border-bottom": "4px solid var(--ink)",
                "box-shadow": "0 10px 0 var(--shadow)",
                cursor: "move",
                "user-select": "none",
                "padding-top": "12px",
                "padding-bottom": "12px",
                position: "relative",
                "z-index": 1,
              }}
              onMouseDown={startHelpDrag}
            >
              <div style={{ "padding-left": "16px" }}>
                <p
                  style={{
                    "font-family": "var(--font-retro)",
                    "font-size": "8px",
                    opacity: 0.8,
                    margin: "8px 0",
                  }}
                >
                  FIELD GUIDE
                </p>
                <h2
                  id="editor-help-title"
                  style={{
                    "font-family": "var(--font-retro)",
                    "font-size": "12px",
                    "line-height": "1.7",
                    "margin-top": "8px",
                  }}
                >
                  EDITOR HELP
                </h2>
              </div>
              <div class="flex items-center gap-3" style={{ "padding-left": "8px", "padding-right": "4px" }}>
                <a
                  href="https://docs-fla-three.pages.dev/docs/Tutorials"
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    "font-family": "var(--font-retro)",
                    "font-size": "8px",
                    padding: "6px 12px",
                    border: "3px solid var(--ink)",
                    "background-color": "var(--primary-green)",
                    color: "var(--white)",
                    "font-weight": "bold",
                    "text-decoration": "none",
                    "white-space": "nowrap",
                    "box-shadow": "4px 3px 0 var(--shadow)",
                  }}
                >
                  VIEW TUTORIALS
                </a>
                <button
                  ref={helpCloseButton}
                  type="button"
                  aria-label="Close editor help"
                  title="Close"
                  onClick={closeHelp}
                  style={{
                    width: "36px",
                    height: "36px",
                    flex: "none",
                    border: "3px solid var(--ink)",
                    "background-color": "var(--surface-light)",
                    color: "var(--text)",
                    "font-family": "var(--font-retro)",
                    "font-size": "22px",
                    cursor: "pointer",
                    display: "flex",
                    "align-items": "center",
                    "justify-content": "center",
                    padding: "0",
                  }}
                >
                  ×
                </button>
              </div>
            </header>

            <style>{`
              .toolbar-help-list {
                display: block;
                list-style: disc;
                padding-left: 22px;
                margin: 0;
                color: var(--text);
                font-size: 13px;
                line-height: 1.65;
              }
              .toolbar-help-list li {
                display: list-item;
                padding-left: 4px;
                margin-bottom: 9px;
              }
              .toolbar-help-list li:last-child { margin-bottom: 0; }
              .toolbar-help-list li::marker {
                color: var(--primary-red);
                font-size: 1.15em;
              }
              .toolbar-help-list code {
                display: inline-block;
                max-width: 100%;
                padding: 2px 6px;
                border: 2px solid var(--ink);
                background: var(--bg);
                font-size: 12px;
                font-weight: bold;
                overflow-wrap: anywhere;
                vertical-align: baseline;
              }
              .toolbar-help-list code .hl-function {
                color: var(--code-function);
              }
              .toolbar-help-list code .hl-word {
                color: var(--code-word);
              }
              .toolbar-help-list code .hl-comment {
                color: var(--code-comment);
                font-style: italic;
              }
              .toolbar-help-list code .hl-arrow {
                color: var(--code-arrow);
                font-weight: bold;
              }
              .toolbar-help-list code .hl-bracket {
                color: var(--code-bracket);
              }
              .toolbar-help-list code .hl-punctuation {
                color: var(--code-punctuation);
              }
            `}</style>
            <div
              style={{
                display: "flex",
                "background-color": "var(--surface)",
                "border-bottom": "3px solid var(--ink)",
              }}
            >
              <For each={HELP_TABS}>
                {(tab) => (
                  <button
                    type="button"
                    class="help-tab"
                    onClick={() => setHelpTab(tab)}
                    style={{
                      "font-family": "var(--font-retro)",
                      "font-size": "10px",
                      padding: "8px 12px",
                      border: "none",
                      "border-bottom": helpTab() === tab ? "none" : "3px solid var(--ink)",
                      "border-right": helpTab() === tab ? "3px solid var(--tab-active)" : "2px solid var(--ink)",
                      "background-color": helpTab() === tab ? "var(--tab-active)" : "transparent",
                      color: helpTab() === tab ? "white" : "var(--tab-text)",
                      cursor: "pointer",
                      "letter-spacing": "0.5px",
                      "text-shadow": helpTab() === tab ? "1px 1px 0 var(--black)" : "none",
                      "font-weight": "bold",
                    }}
                  >
                    {tab === "build"
                      ? "BUILD"
                      : tab === "move"
                        ? "MOVE"
                        : tab === "run"
                          ? "RUN"
                          : tab === "test"
                            ? "TEST"
                            : tab === "code"
                              ? "CODE"
                              : tab === "ai"
                                ? "AI"
                                : "SAVE"}
                  </button>
                )}
              </For>
              <div style={{ flex: 1, "border-bottom": "3px solid var(--ink)" }} />
            </div>
            <div class="overflow-y-auto" style={{ "background-color": "var(--surface-light)", padding: "20px 24px", height: "420px" }}>
              <Show when={helpTab() === "build"}>
                <section class="toolbar-help-section">
                  <h3
                    class="mb-3"
                    style={{
                      "font-family": "var(--font-retro)",
                      "font-size": "9px",
                      color: "var(--white)",
                      "line-height": "1.7",
                      "background-color": "var(--accent-yellow)",
                      border: "3px solid var(--ink)",
                      padding: "4px 8px",
                      "font-weight": "bold",
                    }}
                  >
                    BUILD THE MACHINE
                  </h3>
                  <ul class="toolbar-help-list">
                    <li>
                      Click empty canvas space to add a state. Drag states to reposition them. Right-click a state to rename it or set it as start, accept, reject, or halt.
                    </li>
                    <li>
                      Drag from a state's port to another state to create a transition. Hold Shift while dragging to a state to create a self-loop.
                    </li>
                    <li>
                      Right-click a transition to edit its read/write symbols, direction, or delete it.
                    </li>
                    <li>
                      Use the variant selector to switch between single-tape, multi-tape, multi-step, computational, and nondeterministic machines.
                    </li>
                  </ul>
                </section>
              </Show>
              <Show when={helpTab() === "move"}>
                <section class="toolbar-help-section">
                  <h3
                    class="mb-3"
                    style={{
                      "font-family": "var(--font-retro)",
                      "font-size": "9px",
                      color: "var(--white)",
                      "line-height": "1.7",
                      "background-color": "var(--accent-yellow)",
                      border: "3px solid var(--ink)",
                      padding: "4px 8px",
                      "font-weight": "bold",
                    }}
                  >
                    MOVE AROUND
                  </h3>
                  <ul class="toolbar-help-list">
                    <li>
                      Drag empty canvas space to pan. Scroll the mouse wheel to zoom in and out.
                    </li>
                    <li>
                      Middle-click drag, or hold Space and left-drag, to pan without moving states.
                    </li>
                    <li>
                      Click the grid button in the diagram toolbar to toggle snap-to-grid alignment.
                    </li>
                    <li>
                      Use CAM to toggle automatic camera tracking that follows the active state during execution.
                    </li>
                  </ul>
                </section>
              </Show>
              <Show when={helpTab() === "run"}>
                <section class="toolbar-help-section">
                  <h3
                    class="mb-3"
                    style={{
                      "font-family": "var(--font-retro)",
                      "font-size": "9px",
                      color: "var(--white)",
                      "line-height": "1.7",
                      "background-color": "var(--accent-yellow)",
                      border: "3px solid var(--ink)",
                      padding: "4px 8px",
                      "font-weight": "bold",
                    }}
                  >
                    RUN AND DEBUG
                  </h3>
                  <ul class="toolbar-help-list">
                    <li>
                      Enter an input string, then use Play to animate execution, Step to advance one transition at a time, or Reset to return to the initial configuration.
                    </li>
                    <li>
                      Adjust SPD to control animation speed. Pause halts execution mid-run.
                    </li>
                    <li>
                      Multi-tape variants let you set the number of tapes. Nondeterministic machines show a computation tree in the TREE panel.
                    </li>
                    <li>
                      The simulator tracks accept, reject, and halt states. Computational machines output the tape contents when they halt.
                    </li>
                  </ul>
                </section>
              </Show>
              <Show when={helpTab() === "test"}>
                <section class="toolbar-help-section">
                  <h3
                    class="mb-3"
                    style={{
                      "font-family": "var(--font-retro)",
                      "font-size": "9px",
                      color: "var(--white)",
                      "line-height": "1.7",
                      "background-color": "var(--accent-yellow)",
                      border: "3px solid var(--ink)",
                      padding: "4px 8px",
                      "font-weight": "bold",
                    }}
                  >
                    TEST INPUTS
                  </h3>
                  <ul class="toolbar-help-list">
                    <li>
                      Toggle from SINGLE INPUT to I/O TESTING mode, then click EDIT TESTS to write test cases.
                    </li>
                    <li>
                      Write tests as <code innerHTML={highlightCode("makeiotest(name, cutoff, input, expectedOutput, acc);")} /> for acceptance or use <code innerHTML={highlightCode("rej")} /> for rejection.
                    </li>
                    <li>
                      Use <code innerHTML={highlightCode("*")} /> for expectedOutput when you only care about acceptance. The cutoff parameter limits execution steps.
                    </li>
                    <li>
                      For multi-tape machines, separate expected tape contents with <code innerHTML={highlightCode("|")} />. Click VIEW RESULTS to see pass/fail status for each test.
                    </li>
                  </ul>
                </section>
              </Show>
              <Show when={helpTab() === "code"}>
                <section class="toolbar-help-section">
                  <h3
                    class="mb-3"
                    style={{
                      "font-family": "var(--font-retro)",
                      "font-size": "9px",
                      color: "var(--white)",
                      "line-height": "1.7",
                      "background-color": "var(--accent-yellow)",
                      border: "3px solid var(--ink)",
                      padding: "4px 8px",
                      "font-weight": "bold",
                    }}
                  >
                    EDIT AS CODE
                  </h3>
                  <ul class="toolbar-help-list">
                    <li>
                      The CODE panel provides syntax highlighting, autocomplete, and live error detection for the machine description language.
                    </li>
                    <li>
                      Compiler errors appear below the editor. Click an error to jump to its line. Use the lightbulb icon to apply quick fixes for missing transitions or unknown states.
                    </li>
                    <li>
                      TRANSITIONS lists all rules in tabular form. TESTS shows test outcomes. COMPLEXITY plots execution cost over time. TREE visualizes nondeterministic computation branches.
                    </li>
                    <li>
                      The AI panel provides an experimental chat interface for asking questions about your machine.
                    </li>
                  </ul>
                </section>
              </Show>
              <Show when={helpTab() === "ai"}>
                <section class="toolbar-help-section">
                  <h3
                    class="mb-3"
                    style={{
                      "font-family": "var(--font-retro)",
                      "font-size": "9px",
                      color: "var(--white)",
                      "line-height": "1.7",
                      "background-color": "var(--accent-yellow)",
                      border: "3px solid var(--ink)",
                      padding: "4px 8px",
                      "font-weight": "bold",
                    }}
                  >
                    FL-AI ASSISTANT
                  </h3>
                  <ul class="toolbar-help-list">
                    <li>
                      Get your free API key (see below) and{" "}
                      <a
                        href="#"
                        onClick={(e) => { e.preventDefault(); window.dispatchEvent(new CustomEvent("open-groq-key-modal")); }}
                        style={{ color: "var(--primary-blue)", "text-decoration": "underline" }}
                      >
                        paste it here
                      </a>
                      .
                    </li>
                    <li>
                      Open the FL-AI panel from the editor tabs to start chatting with the FL-AI assistant.
                    </li>
                    <li>
                      Type questions in the input box. Ask FL-AI to build new machines, explain existing ones, suggest optimizations, or fix errors.
                    </li>
                    <li>
                      When FL-AI outputs code, click APPLY TO EDITOR to insert it. Use CLEAR to reset the conversation.
                    </li>
                  </ul>
                  <h3
                    class="mb-3"
                    style={{
                      "font-family": "var(--font-retro)",
                      "font-size": "9px",
                      color: "var(--white)",
                      "line-height": "1.7",
                      "background-color": "var(--primary-green)",
                      border: "3px solid var(--ink)",
                      padding: "4px 8px",
                      "font-weight": "bold",
                      "margin-top": "16px",
                    }}
                  >
                    HOW TO GET YOUR API KEY
                  </h3>
                  <ol class="toolbar-help-list" style={{ "list-style-type": "decimal", "padding-left": "20px" }}>
                    <li>
                      Go to{" "}
                      <a
                        href="https://console.groq.com/home"
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ color: "var(--primary-blue)", "text-decoration": "underline" }}
                      >
                        console.groq.com
                      </a>{" "}
                      and create a free account.
                    </li>
                    <li>
                      Go to{" "}
                      <a
                        href="https://console.groq.com/settings/billing/plans"
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ color: "var(--primary-blue)", "text-decoration": "underline" }}
                      >
                        Settings → Billing → Plans
                      </a>{" "}
                      and make sure you are on the <strong>Free</strong> tier.
                    </li>
                    <li>
                      Navigate to the <strong>API Keys</strong> section in your dashboard.
                    </li>
                    <li>
                      Click the <strong>CREATE API KEY</strong> button.
                    </li>
                    <li>
                      Give your key a name (e.g., "fla-- assistant").
                    </li>
                    <li>
                      Set an expiration date—we recommend 1 week for security.
                    </li>
                    <li>
                      Copy the generated key (it starts with <code>gsk_</code>).
                    </li>
                    <li>
                      Click the <strong>ADD KEY</strong> button in the AI panel and paste your key.
                    </li>
                  </ol>
                </section>
              </Show>
              <Show when={helpTab() === "save"}>
                <section class="toolbar-help-section">
                  <h3
                    class="mb-3"
                    style={{
                      "font-family": "var(--font-retro)",
                      "font-size": "9px",
                      color: "var(--white)",
                      "line-height": "1.7",
                      "background-color": "var(--accent-yellow)",
                      border: "3px solid var(--ink)",
                      padding: "4px 8px",
                      "font-weight": "bold",
                    }}
                  >
                    SAVE AND SHARE
                  </h3>
                  <ul class="toolbar-help-list">
                    <li>
                      Click the machine name to rename it. SAVE stores the current machine to your account.
                    </li>
                    <li>
                      JSON exports the complete machine definition as a file. PNG offers three export modes: diagram only, instruction table only, or both combined.
                    </li>
                    <li>
                      INVITE generates a collaboration link for saved machines. Collaborators with permission can edit the machine in real-time.
                    </li>
                    <li>
                      Use the theme toggle to switch between light and dark modes. Your preferences are saved automatically.
                    </li>
                  </ul>
                </section>
              </Show>
            </div>
            <div
              style={{
                display: "flex",
                "justify-content": "center",
                gap: "12px",
                padding: "12px 16px",
                "border-top": "3px solid var(--ink)",
                "background-color": "var(--surface)",
              }}
            >
              <Show when={helpTab() !== HELP_TABS[0]}>
                <button
                  type="button"
                  onClick={() => cycleHelpTab(-1)}
                  style={{
                    "font-family": "var(--font-retro)",
                    "font-size": "10px",
                    padding: "6px 14px",
                    border: "3px solid var(--ink)",
                    "background-color": "var(--primary-blue)",
                    color: "var(--white)",
                    cursor: "pointer",
                    "font-weight": "bold",
                  }}
                >
                  ◀ PREV
                </button>
              </Show>
              <Show when={helpTab() !== HELP_TABS[HELP_TABS.length - 1]}>
                <button
                  type="button"
                  onClick={() => cycleHelpTab(1)}
                  style={{
                    "font-family": "var(--font-retro)",
                    "font-size": "10px",
                    padding: "6px 14px",
                    border: "3px solid var(--ink)",
                    "background-color": "var(--primary-blue)",
                    color: "var(--white)",
                    cursor: "pointer",
                    "font-weight": "bold",
                  }}
                >
                  NEXT ▶
                </button>
              </Show>
            </div>
          </section>
        </div>
      </Show>
    </div>
  );
}
