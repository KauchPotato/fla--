import { createSignal, onCleanup, onMount, createEffect } from "solid-js";
import { useParams } from "@solidjs/router";
import type { Configuration, TuringMachine } from "../engine/types";
import { initialConfiguration, step, run, type ComplexityMetrics } from "../engine/simulator";
import { machine, source, updateFromSource, applyStatePositions } from "../store/machineStore";
import { generateCode } from "../store/codegen";
import { authClient } from "~/lib/auth-client";
import { examples } from "~/lib/examples";
import DiagramView from "./DiagramView";
import CodeEditor from "./CodeEditor";
import Toolbar from "./Toolbar";
import { TapeVisualizer } from "./TapeVisualizer";

const PENDING_SAVE_KEY = "fla-pending-machine";

/** Adapt store MachineData to engine TuringMachine interface */
function toEngineMachine(): TuringMachine {
  return {
    states: machine.states.map((s) => ({
      ...s,
      isHalt: false,
    })),
    transitions: machine.transitions.map((t) => ({
      ...t,
    })),
    tape: [],
    inputAlphabet: machine.inputAlphabet,
    tapeAlphabet: machine.tapeAlphabet,
    variant: machine.variant,
    tapeCount: machine.tapeCount,
  } as unknown as TuringMachine;
}

function serializeMachine(): string {
  return JSON.stringify(
    {
      states: machine.states,
      transitions: machine.transitions,
      inputAlphabet: machine.inputAlphabet,
      tapeAlphabet: machine.tapeAlphabet,
      blank: machine.blank,
      variant: machine.variant,
      tapeCount: machine.tapeCount,
    },
    null,
    2
  );
}

function deserializeMachine(data: any) {
  if (!data || !data.states || !data.transitions) return;

  const code = generateCode(
    data.states,
    data.transitions,
    data.inputAlphabet || [],
    data.blank || "_"
  );

  if (code) {
    updateFromSource(code);
    const positions = new Map<string, { x: number; y: number }>(
      data.states
        .filter((s: any) => typeof s.x === "number" && typeof s.y === "number")
        .map((s: any) => [s.label, { x: s.x, y: s.y }])
    );
    applyStatePositions(positions);
  }
}

export default function Editor() {
  const params = useParams<{ fileId?: string; name?: string }>();
  const session = authClient.useSession();
  const [complexity, setComplexity] = createSignal<ComplexityMetrics | null>(null);
  const [input, setInput] = createSignal("1011");
  const [config, setConfig] = createSignal<Configuration | undefined>(undefined);
  const [speed, setSpeed] = createSignal(6);
  const [activeStateId, setActiveStateId] = createSignal<string | undefined>(undefined);
  const [activeTransitionId, setActiveTransitionId] = createSignal<string | undefined>(undefined);
  const [playing, setPlaying] = createSignal(false);
  const [dynamicMode, setDynamicMode] = createSignal(false);

  // Save state
  const [fileId, setFileId] = createSignal<string | undefined>(params.fileId);
  const [filename, setFilename] = createSignal("Untitled document");
  const [saving, setSaving] = createSignal(false);
  const [saved, setSaved] = createSignal(false);
  const [dirty, setDirty] = createSignal(false);

  // Playback state
  let playHandle: number | undefined;
  let playConfigs: Configuration[] = [];
  let playIndex = 0;

  function restorePendingSave(): boolean {
    let raw: string | null = null;
    try {
      raw = localStorage.getItem(PENDING_SAVE_KEY);
    } catch {
      return false;
    }
    if (!raw) return false;

    let pending: { href?: string; filename?: string; machine?: any };
    try {
      pending = JSON.parse(raw);
    } catch {
      localStorage.removeItem(PENDING_SAVE_KEY);
      return false;
    }

    let samePath = false;
    try {
      samePath =
        new URL(pending.href ?? "", window.location.href).pathname ===
        window.location.pathname;
    } catch {
      samePath = false;
    }
    if (!samePath) return false;

    localStorage.removeItem(PENDING_SAVE_KEY);
    if (pending.filename) setFilename(pending.filename);
    if (pending.machine) deserializeMachine(pending.machine);
    return true;
  }

  onMount(async () => {
    if (restorePendingSave()) return;

    if (params.name) {
      const data = examples[params.name];
      if (data) {
        deserializeMachine(data);
        setFilename(params.name);
      }
      return;
    }

    if (params.fileId) {
      try {
        const res = await fetch(`/api/files/${params.fileId}`, { credentials: 'include' });
        if (res.ok) {
          const text = await res.text();
          const name = res.headers.get("Content-Disposition")?.match(/filename="(.+)"/)?.[1];
          if (name) setFilename(decodeURIComponent(name).replace(/\.json$/, ""));

          const owned = res.headers.get("X-Owned") !== "false";
          if (!owned) setFileId(undefined);

          try {
            const data = JSON.parse(text);
            if (data.states && data.transitions) {
              deserializeMachine(data);
              if (owned) setSaved(true);
              return;
            }
          } catch {
            // Treat as raw code
          }

          updateFromSource(text);
          if (owned) setSaved(true);
        }
      } catch (err) {
        console.error("Failed to load file:", err);
      }
    }
  });

  createEffect(() => {
    const _ = source();
    if (fileId()) {
      setDirty(true);
      setSaved(false);
    }
  });

  onCleanup(() => {
    stopPlaying();
  });

  function stopPlaying() {
    if (playHandle !== undefined) window.clearTimeout(playHandle);
    playHandle = undefined;
    setPlaying(false);
  }

  function transitionBetween(prev?: Configuration, cur?: Configuration): string | undefined {
    if (!prev || !cur) return undefined;
    const tape = prev.tapes[0];
    const symbol = tape.content[tape.headIndex] ?? "_";
    const t = machine.transitions.find(
      (t) => t.curr_state === prev.stateId && t.input === symbol && t.next_state === cur.stateId
    );
    return t?.id;
  }

  function handleReset() {
    stopPlaying();
    setActiveStateId(undefined);
    setActiveTransitionId(undefined);
    setConfig(undefined);
  }

  function handleStep() {
    stopPlaying();
    const engineMachine = toEngineMachine();
    const current = config() ?? initialConfiguration(engineMachine, input());
    const next = step(engineMachine, current);
    if (next) {
      setActiveStateId(next.stateId);
      setActiveTransitionId(transitionBetween(current, next));
      setConfig(next);
    } else {
      setActiveTransitionId(undefined);
      setConfig({ ...current, halted: true });
    }
  }

  function tick() {
    if (playIndex >= playConfigs.length) {
      stopPlaying();
      setActiveTransitionId(undefined);
      return;
    }
    const cur = playConfigs[playIndex];
    setActiveStateId(cur.stateId);
    setActiveTransitionId(transitionBetween(playConfigs[playIndex - 1], cur));
    setConfig(cur);
    playIndex++;
    playHandle = window.setTimeout(tick, 1000 / speed());
  }

  function handlePlay() {
    if (playing()) {
      stopPlaying();
      return;
    }
    const engineMachine = toEngineMachine();
    const result = run(engineMachine, input());
    setComplexity(result.complexity);
    if (result.configurations.length <= 1) {
      setConfig(result.configurations[0]);
      setActiveStateId(result.configurations[0].stateId);
      return;
    }
    playConfigs = result.configurations;
    playIndex = 0;
    setPlaying(true);
    tick();
  }

  async function handleSave() {
    if (!session().data?.user) {
      try {
        localStorage.setItem(
          PENDING_SAVE_KEY,
          JSON.stringify({
            href: window.location.href,
            filename: filename(),
            machine: JSON.parse(serializeMachine()),
          })
        );
      } catch (err) {
        console.error("Failed to stash machine before login:", err);
      }
      window.location.href = `/login?redirect=${encodeURIComponent(
        window.location.pathname + window.location.search
      )}`;
      return;
    }

    setSaving(true);
    try {
      const content = serializeMachine();
      const blob = new Blob([content], { type: "application/json" });
      const fd = new FormData();
      fd.append("file", new File([blob], `${filename()}.json`));

      let res: Response;
      if (fileId()) {
        res = await fetch(`/api/files/${fileId()}`, { method: "PUT", body: fd, credentials: 'include' });
      } else {
        res = await fetch("/api/files", { method: "POST", body: fd, credentials: 'include' });
      }

      if (res.ok) {
        const data = await res.json();
        if (!fileId()) {
          const newFileId = data.file_id || data.id;
          setFileId(newFileId);
          window.history.replaceState({}, "", `/documents/${newFileId}`);
        }
        setSaved(true);
        setDirty(false);
      } else {
        console.error("Save failed:", res.status, await res.text());
      }
    } catch (err) {
      console.error("Save error:", err);
    } finally {
      setSaving(false);
    }
  }

  function handleBack() {
    window.location.href = "/";
  }

  async function handleRename(newName: string) {
    if (!fileId() || !newName.trim()) return;
    try {
      const res = await fetch(`/api/files/${fileId()}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ filename: newName.trim() }),
        credentials: 'include',
      });
      if (res.ok) {
        setFilename(newName.trim());
      }
    } catch (err) {
      console.error("Rename error:", err);
    }
  }

  return (
    <div class="flex flex-col h-screen w-screen overflow-hidden">
      <Toolbar
        complexity={complexity()}
        input={input()}
        onInputChange={setInput}
        onPlay={handlePlay}
        onStep={handleStep}
        onReset={handleReset}
        playing={playing()}
        speed={speed()}
        onSpeedChange={setSpeed}
        dynamicMode={dynamicMode()}
        onDynamicToggle={() => setDynamicMode((v) => !v)}
        onSave={handleSave}
        saving={saving()}
        saved={saved() && !dirty()}
        filename={filename()}
        fileId={fileId()}
        onRename={handleRename}
        onBack={handleBack}
      />
      <div class="flex flex-1 overflow-hidden">
        {/* Left Column: Diagram + Tape */}
        <div class="overflow-hidden flex-[3] p-2 flex flex-col gap-2">
          <div class="flex-1 min-h-0 relative">
            <DiagramView
              currentStateId={config()?.stateId}
              activeTransitionId={activeTransitionId()}
              dynamicMode={dynamicMode()}
            />
          </div>

          <TapeVisualizer
            content={config()?.tapes[0]?.content ?? input().split("")}
            headIndex={config()?.tapes[0]?.headIndex ?? 0}
            currentState={
              machine.states.find((s) => s.id === config()?.stateId)?.label ??
              config()?.stateId ??
              "q0"
            }
            stepCount={config()?.step ?? 0}
            spaceCount={config()?.tapes[0]?.content.length ?? input().length}
          />
        </div>

        {/* Right Column: Code Editor */}
        <div class="overflow-hidden flex-[2] p-2 border-l border-[#ddd]">
          <CodeEditor />
        </div>
      </div>
    </div>
  );
}