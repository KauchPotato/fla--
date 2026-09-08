import { Show, createSignal } from "solid-js";
import { machine, setVariant, setTapeCount } from "../store/machineStore";
import type { Variant } from "../engine/types";
import { isMultiTapeVariant } from "../engine/tmUtils";


export interface ToolbarProps {
  input: string;
  onInputChange: (v: string) => void;
  onPlay: () => void;
  onStep: () => void;
  onReset: () => void;
  playing: boolean;
  speed: number;
  onSpeedChange: (v: number) => void;
  dynamicMode: boolean;
  onDynamicToggle: () => void;
  onSave?: () => void;
  saving?: boolean;
  saved?: boolean;
  filename?: string;
  fileId?: string;
  onRename?: (name: string) => void;
  onBack?: () => void;
}

export default function Toolbar(props: ToolbarProps) {
  const [editingName, setEditingName] = createSignal(false);
  const [nameInput, setNameInput] = createSignal(props.filename || "Untitled");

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

  const handleExportPNG = () => {
    const canvas = document.querySelector(".diagram-container canvas") as HTMLCanvasElement;
    if (!canvas) return;

    const tmp = document.createElement("canvas");
    tmp.width = canvas.width;
    tmp.height = canvas.height;
    const ctx = tmp.getContext("2d")!;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, tmp.width, tmp.height);
    ctx.drawImage(canvas, 0, 0);

    const link = document.createElement("a");
    link.download = "turing-machine-diagram.png";
    link.href = tmp.toDataURL("image/png");
    link.click();
  };

  return (
    <div class="flex items-center gap-3 px-4 py-2 bg-[#343a40] text-white border-b border-[#495057] flex-wrap">
      <Show when={props.onBack}>
        <button
          class="px-2 py-1 bg-[#495057] text-white border border-[#6c757d] rounded cursor-pointer text-[13px] hover:bg-[#6c757d] whitespace-nowrap"
          onClick={props.onBack}
          title="Back to home"
        >
          ← Home
        </button>
      </Show>

      <Show
        when={editingName()}
        fallback={
          <button
            class="text-sm font-medium text-white hover:text-[#adb5bd] px-2 py-1 rounded hover:bg-[#495057] whitespace-nowrap"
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
            class="w-40 px-2 py-1 border border-[#6c757d] rounded bg-[#495057] text-white text-sm outline-none focus:border-[#007bff]"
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
        <label class="flex items-center gap-1 text-xs text-[#adb5bd]">
          <span class="whitespace-nowrap">Input</span>
          <input
            class="w-20 px-2 py-1 border border-[#6c757d] rounded bg-[#495057] text-white text-[13px] font-mono outline-none focus:border-[#007bff] placeholder:text-[#868e96]"
            value={props.input}
            onInput={(e) => props.onInputChange(e.currentTarget.value)}
            placeholder="e.g. 1011"
            spellcheck={false}
          />
        </label>

        <div class="flex gap-0.5">
          <button
            class={`px-3 py-[5px] text-white border rounded cursor-pointer text-[13px] transition-colors whitespace-nowrap ${props.playing ? "bg-[#dc3545] border-[#dc3545] hover:bg-[#c82333]" : "bg-[#28a745] border-[#28a745] text-[15px] min-w-[36px] text-center hover:bg-[#218838]"}`}
            onClick={props.onPlay}
            title={props.playing ? "Stop" : "Run"}
          >
            {props.playing ? "\u25A0" : "\u25B6"}
          </button>
          <button class="px-2 py-[5px] bg-[#495057] text-white border border-[#6c757d] rounded cursor-pointer text-sm transition-colors whitespace-nowrap hover:bg-[#6c757d]" onClick={props.onStep} title="Step">
            {"\u25B8|"}
          </button>
          <button class="px-2 py-[5px] bg-[#495057] text-white border border-[#6c757d] rounded cursor-pointer text-sm transition-colors whitespace-nowrap hover:bg-[#6c757d]" onClick={props.onReset} title="Reset">
            {"\u21BA"}
          </button>
        </div>

        <label class="flex items-center gap-1 text-xs text-[#adb5bd]">
          <span class="whitespace-nowrap">Speed</span>
          <input
            class="w-[60px] h-1 accent-[#007bff] cursor-pointer"
            type="range"
            min={1}
            max={20}
            step={1}
            value={props.speed}
            onInput={(e) => props.onSpeedChange(Number(e.currentTarget.value))}
          />
          <span class="min-w-[28px] text-right text-[11px] font-mono">{props.speed}/s</span>
        </label>

        <button
          class={`px-3 py-[5px] text-white border border-[#6c757d] rounded cursor-pointer transition-colors whitespace-nowrap text-[13px] hover:bg-[#6c757d] ${props.dynamicMode ? "bg-[#007bff] border-[#007bff] hover:bg-[#0069d9]" : "bg-[#495057]"}`}
          onClick={props.onDynamicToggle}
          title="Dynamic camera mode"
        >
          {"\uD83C\uDFA5"} {props.dynamicMode ? "\u2713" : ""}
        </button>

        <label class="flex items-center gap-1 text-xs text-[#adb5bd]">
          <span class="whitespace-nowrap">Variant</span>
          <select
            class="px-2 py-1 border border-[#6c757d] rounded bg-[#495057] text-white text-[13px] outline-none focus:border-[#007bff]"
            value={machine.variant}
            onChange={(e) => setVariant(e.currentTarget.value as Variant)}
          >
            <option value="single-tape">Single-tape</option>
            <option value="multi-tape">Multi-tape</option>
            <option value="multi-step">Multi-step</option>
            <option value="multi-tape-multi-step">Multi-tape + Multi-step</option>
          </select>
        </label>

        <Show when={isMultiTapeVariant(machine.variant)}>
          <label class="flex items-center gap-1 text-xs text-[#adb5bd]">
            <span class="whitespace-nowrap">Tapes</span>
            <input
              type="number"
              min={2}
              max={10}
              class="w-14 px-2 py-1 border border-[#6c757d] rounded bg-[#495057] text-white text-[13px] font-mono outline-none focus:border-[#007bff]"
              value={machine.tapeCount}
              onInput={(e) => setTapeCount(Number(e.currentTarget.value))}
            />
          </label>
        </Show>
      </div>

      <div class="w-px h-6 bg-[#6c757d] shrink-0" />

      <div class="flex gap-2 ml-auto">
        <Show when={props.onSave}>
          <button
            class={`px-3 py-[5px] border border-[#6c757d] rounded cursor-pointer text-[13px] transition-colors whitespace-nowrap ${
              props.saving
                ? "bg-[#6c757d] text-white cursor-wait"
                : props.saved
                ? "bg-[#28a745] border-[#28a745] text-white hover:bg-[#218838]"
                : "bg-[#007bff] border-[#007bff] text-white hover:bg-[#0069d9]"
            }`}
            onClick={props.onSave}
            disabled={props.saving}
          >
            {props.saving ? "Saving..." : props.saved ? "✓ Saved" : "💾 Save"}
          </button>
        </Show>
        <button class="px-3 py-[5px] bg-[#495057] text-white border border-[#6c757d] rounded cursor-pointer text-[13px] transition-colors whitespace-nowrap hover:bg-[#6c757d]" onClick={handleSaveJSON}>
          Save JSON
        </button>
        <button class="px-3 py-[5px] bg-[#495057] text-white border border-[#6c757d] rounded cursor-pointer text-[13px] transition-colors whitespace-nowrap hover:bg-[#6c757d]" onClick={handleExportPNG}>
          Export PNG
        </button>
      </div>
    </div>
  );
}
