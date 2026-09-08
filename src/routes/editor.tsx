import { createSignal, onCleanup } from "solid-js";
import type { Configuration, TuringMachine } from "../engine/types";
import { initialConfiguration, step, run } from "../engine/simulator";
import { machine } from "../store/machineStore";
import DiagramView from "../components/DiagramView";
import CodeEditor from "../components/CodeEditor";
import Toolbar from "../components/Toolbar";
import { TapeVisualizer } from "../components/TapeVisualizer";

/** Adapt our store's MachineData to the engine's TuringMachine interface */
export function toEngineMachine(): TuringMachine {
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

export default function Editor() {
  const [complexity, setComplexity] = createSignal<import("../engine/simulator").ComplexityMetrics | null>(null);
  const [input, setInput] = createSignal("1011");
  const [config, setConfig] = createSignal<Configuration | undefined>(undefined);
  const [speed, setSpeed] = createSignal(6);
  const [activeStateId, setActiveStateId] = createSignal<string | undefined>(undefined);
  const [activeTransitionId, setActiveTransitionId] = createSignal<string | undefined>(undefined);
  const [playing, setPlaying] = createSignal(false);
  const [dynamicMode, setDynamicMode] = createSignal(false);

  // Playback state
  let playHandle: number | undefined;
  let playConfigs: Configuration[] = [];
  let playIndex = 0;

  function stopPlaying() {
    if (playHandle !== undefined) window.clearTimeout(playHandle);
    playHandle = undefined;
    setPlaying(false);
  }

  // Find which transition was taken between two configs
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
      // Nothing to play — just show initial config
      setConfig(result.configurations[0]);
      setActiveStateId(result.configurations[0].stateId);
      return;
    }
    playConfigs = result.configurations;
    playIndex = 0;
    setPlaying(true);
    tick();
  }

  onCleanup(stopPlaying);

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

          {/* Slate & Blue Interactive Tape Visualizer */}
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