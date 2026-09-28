import { createSignal, onCleanup, onMount, createEffect, untrack, Show } from "solid-js";
import { useParams } from "@solidjs/router";
import type { Configuration, TuringMachine } from "../engine/types";
import { initialConfiguration, step, run, buildComputationTree, isAccepted, bfsFlatten, computeComplexity, type TreeNode } from "../engine/simulator";
import { isNondeterministicVariant } from "../engine/tmUtils";
import { runTests } from "../engine/marker";
import type { MarkerTestResult } from "../engine/marker";
import {
  machine,
  source,
  updateFromSource,
  loadMachine,
  setCurrentUserId,
  setCollabSession as setMachineCollabSession,
  applyStatePositions,
} from "../store/machineStore";
import { authClient } from "~/lib/auth-client";
import { examples } from "~/lib/examples";
import DiagramView from "./DiagramView";
import CodeEditor from "./CodeEditor";
import Toolbar from "./Toolbar";
import TestModal from "./TestModal";
import type { TestCase, TestResult } from "./TestModal";
import { TapeVisualizer } from "./TapeVisualizer";
import type { ComplexityMetrics } from "../engine/simulator";
import { createCollabSession, type CollabSession } from "../collab/collabSession";
import InviteModal from "./InviteModal";

const PENDING_SAVE_KEY = "fla-pending-machine";

/** Adapt our store's MachineData to the engine's TuringMachine interface */
export function toEngineMachine(): TuringMachine {
  return {
    states: machine.states.map((s) => ({ ...s })),
    transitions: machine.transitions.map((t) => ({ ...t })),
    tape: [],
    inputAlphabet: machine.inputAlphabet,
    tapeAlphabet: machine.tapeAlphabet,
    variant: machine.variant,
    tapeCount: machine.tapeCount,
  };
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
    2,
  );
}

function deserializeMachine(data: any) {
  if (!data || !data.states || !data.transitions) return;
  loadMachine({
    states: data.states,
    transitions: data.transitions,
    inputAlphabet: data.inputAlphabet || [],
    tapeAlphabet: data.tapeAlphabet || ["_"],
    blank: data.blank || "_",
    variant: data.variant || "deterministic",
    tapeCount: data.tapeCount ?? 1,
  });
}

export default function Editor() {
  const params = useParams<{ fileId?: string; name?: string }>();
  const session = authClient.useSession();
  const [complexity, setComplexity] = createSignal<ComplexityMetrics | null>(
    null,
  );
  const [input, setInput] = createSignal("1011");
  const [config, setConfig] = createSignal<Configuration | undefined>(
    undefined,
  );
  const [speed, setSpeed] = createSignal(6);
  const [activeStateId, setActiveStateId] = createSignal<string | undefined>(
    undefined,
  );
  const [activeTransitionId, setActiveTransitionId] = createSignal<
    string | undefined
  >(undefined);
  const [playing, setPlaying] = createSignal(false);
  const [paused, setPaused] = createSignal(false);
  const [dynamicMode, setDynamicMode] = createSignal(false);
  const [diagramHeight, setDiagramHeight] = createSignal(300);
  const [diagramResetKey, setDiagramResetKey] = createSignal(0);
  let diagramStartY = 0;
  let diagramStartHeight = 300;

  function onDiagramResizeStart(e: MouseEvent) {
    e.preventDefault();
    diagramStartY = e.clientY;
    diagramStartHeight = diagramHeight();
    document.body.style.cursor = "ns-resize";
    document.body.style.userSelect = "none";
    const onMove = (ev: MouseEvent) => {
      const delta = ev.clientY - diagramStartY;
      const newH = Math.min(600, Math.max(150, diagramStartHeight + delta));
      setDiagramHeight(newH);
    };
    const onUp = () => {
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
    };
    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
  }

  // Test mode state
  const [testMode, setTestMode] = createSignal(false);
  const [testCases, setTestCases] = createSignal<TestCase[]>([]);
  const [testResults, setTestResults] = createSignal<TestResult[] | undefined>(
    undefined,
  );
  const [markerResults, setMarkerResults] = createSignal<
    MarkerTestResult[] | undefined
  >(undefined);
  const [modalOpen, setModalOpen] = createSignal(false);
  const [modalMode, setModalMode] = createSignal<"edit" | "results">("edit");
  const [modalSlid, setModalSlid] = createSignal(false);
  const [runningIndividually, setRunningIndividually] = createSignal(false);
  const [debugging, setDebugging] = createSignal(false);
  const [debuggingTestCaseId, setDebuggingTestCaseId] = createSignal<
    string | undefined
  >(undefined);

  // Save state
  const [fileId, setFileId] = createSignal<string | undefined>(params.fileId);
  const [filename, setFilename] = createSignal("Untitled document");
  const [saving, setSaving] = createSignal(false);
  const [saved, setSaved] = createSignal(false);
  const [dirty, setDirty] = createSignal(false);

  // Collab state
  const [collabSession, setCollabSession] = createSignal<CollabSession | null>(null);
  const [collabReady, setCollabReady] = createSignal(false);
  const [fileLoaded, setFileLoaded] = createSignal(false);
  const [isOwner, setIsOwner] = createSignal(false);
  const [inviteModalOpen, setInviteModalOpen] = createSignal(false);
  let unsubscribePositions: (() => void) | null = null;
  let collabDecided = false;
  let componentAlive = true;

  // Playback state
  let playHandle: number | undefined;
  let playConfigs: Configuration[] = [];
  let playIndex = 0;
  let stepPhase: "arrow" | "state" = "arrow";

  // Load the computational starter for its dedicated machine variant.
  // NTM tree state
  let ntmTree: TreeNode | null = null;
  let ntmStepIndex = 0;
  createEffect(() => {
    const v = machine.variant;
    untrack(() => {
      if (v === "computational") {
        if (examples["computational-increment"]) {
          deserializeMachine(examples["computational-increment"]);
        }
      }
    });
  });

  // Invalidate NTM tree cache when input or variant changes
  createEffect(() => {
    const _i = input();
    const _v = machine.variant;
    ntmTree = null;
    ntmStepIndex = 0;
  });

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
    if (restorePendingSave()) {
      setFileLoaded(true);
      return;
    }

    if (params.name) {
      const data = examples[params.name];
      if (data) {
        deserializeMachine(data);
        setFilename(params.name);
      }
      setFileLoaded(true);
      return;
    }

    if (params.fileId) {
      try {
        const res = await fetch(`/api/files/${params.fileId}`, {
          credentials: "include",
        });
        if (res.ok) {
          const text = await res.text();
          const name = res.headers
            .get("Content-Disposition")
            ?.match(/filename="(.+)"/)?.[1];
          if (name)
            setFilename(decodeURIComponent(name).replace(/\.json$/, ""));

          const owned = res.headers.get("X-Owned") !== "false";
          setIsOwner(owned);
          if (!owned) setFileId(undefined);

          try {
            const data = JSON.parse(text);
            if (data.states && data.transitions) {
              deserializeMachine(data);
              if (owned) setSaved(true);
            }
          } catch {
            updateFromSource(text);
            if (owned) setSaved(true);
          }
        }
      } catch (err) {
        console.error("Failed to load file:", err);
      }
    }
    setFileLoaded(true);
  });

  // Collab setup must wait for BOTH the file content and the auth session to
  // resolve — reading session() in onMount races the auth fetch and silently
  // skips collab whenever the file fetch wins
  createEffect(() => {
    if (!fileLoaded()) return;
    if (collabDecided) return;

    const user = session().data?.user;
    const sessionPending = session().isPending ?? (session() as any).loading;
    if (!user && sessionPending) return;

    collabDecided = true;

    if (!user) {
      setCollabReady(true);
      return;
    }

    const fileIdVal = params.fileId;
    if (!fileIdVal) {
      setCollabReady(true);
      return;
    }

    fetch(`/api/files/${fileIdVal}/contributors/check`, {
      credentials: "include",
    })
      .then((r) => (r.ok ? r.json() : { canCollab: false }))
      .then(({ canCollab }) => {
        if (!componentAlive) return;
        if (canCollab) {
          setCurrentUserId(user.id);
          const collab = createCollabSession({
            fileId: fileIdVal,
            userName: user.name || user.email || "Anonymous",
            userId: user.id,
            initialContent: source(),
          });
          setCollabSession(collab);
          setMachineCollabSession(collab);

          // Listen for remote state position changes
          unsubscribePositions = collab.onStatePositionsChange(() => {
            const positions = collab.getStatePositions();
            applyStatePositions(positions);
          });
        }
        setCollabReady(true);
      })
      .catch(() => {
        if (componentAlive) setCollabReady(true);
      });
  });

  createEffect(() => {
    const _ = source();
    if (fileId()) {
      setDirty(true);
      setSaved(false);
    }
  });

  onCleanup(() => {
    componentAlive = false;
    stopPlaying();
    unsubscribePositions?.();
    collabSession()?.destroy();
    setCurrentUserId(null);
  });

  function stopPlaying() {
    if (playHandle !== undefined) window.clearTimeout(playHandle);
    playHandle = undefined;
    setPlaying(false);
    setPaused(false);
  }

  function handlePause() {
    setPaused(true);
    if (playHandle !== undefined) window.clearTimeout(playHandle);
    playHandle = undefined;
    setPlaying(false);
  }

  function transitionBetween(
    prev?: Configuration,
    cur?: Configuration,
  ): string | undefined {
    if (!prev || !cur) return undefined;
    // Use the transition ID recorded by the simulator if available
    if (cur.lastTransitionId) return cur.lastTransitionId;
    // Fallback: match by state pair and input symbols
    const readSymbols = prev.tapes.map(
      (tape) => tape.content[tape.headIndex] ?? "_",
    );
    const t = machine.transitions.find(
      (t) =>
        t.curr_state === prev.stateId &&
        t.next_state === cur.stateId &&
        t.input.length === readSymbols.length &&
        t.input.every((sym, i) => sym === readSymbols[i]),
    );
    return t?.id;
  }

  function handleReset() {
    stopPlaying();
    setDiagramResetKey((key) => key + 1);
    setActiveStateId(undefined);
    setActiveTransitionId(undefined);
    setConfig(undefined);
    setComplexity(null);
    stepPhase = "arrow";
    ntmTree = null;
    ntmStepIndex = 0;
  }

  function handleRunAllTests() {
    const cases = testCases();
    if (cases.length === 0) return;
    const engineMachine = toEngineMachine();
    const rawResults = runTests(engineMachine, cases);
    setMarkerResults(rawResults);
    const results: TestResult[] = rawResults.map((r) => {
      const tc = cases.find((c) => c.id === r.testId)!;
      const haltedState = machine.states.find((s) => s.id === r.finalStateId);
      return {
        testCase: tc,
        passed: r.passed,
        haltedStateId: r.finalStateId,
        haltedStateLabel: haltedState?.label ?? r.finalStateName,
        acceptStateId: r.acceptStateId || undefined,
        rejectStateId: r.rejectStateId || undefined,
        initialStateId: r.initialStateId || undefined,
        reason: r.reason,
        expectedTapes: r.expectedTapes,
        actualTapes: r.actualTapes,
        actualResult: r.actualResult,
        steps: r.steps,
      };
    });
    setTestResults(results);
  }

  function computeTestLeds():
    | Map<
        string,
        {
          greenCount: number;
          redCount: number;
          blueCount: number;
          orangeCount: number;
        }
      >
    | undefined {
    const results = testResults();
    if (!results || testMode() === false) return undefined;
    const leds = new Map<
      string,
      {
        greenCount: number;
        redCount: number;
        blueCount: number;
        orangeCount: number;
      }
    >();

    const getEntry = (stateId: string) =>
      leds.get(stateId) || {
        greenCount: 0,
        redCount: 0,
        blueCount: 0,
        orangeCount: 0,
      };

    for (const r of results) {
      if (r.passed) {
        // Green LED for acc/rej, blue for halt, orange for cut
        let ledStateId: string | undefined;
        let color: "greenCount" | "blueCount" | "orangeCount" = "greenCount";

        if (r.testCase.expected === "acc") {
          ledStateId = r.acceptStateId || r.haltedStateId;
          color = "greenCount";
        } else if (r.testCase.expected === "rej") {
          ledStateId = r.rejectStateId || r.haltedStateId;
          color = "greenCount";
        } else if (r.testCase.expected === "halt") {
          ledStateId = r.haltedStateId;
          color = "blueCount";
        } else {
          // cut: machine never stops, place orange LED at the start state
          ledStateId = r.initialStateId || r.haltedStateId;
          color = "orangeCount";
        }
        if (!ledStateId) continue;
        const entry = getEntry(ledStateId);
        entry[color]++;
        leds.set(ledStateId, entry);
      } else {
        // Red LED on the state where the machine halted
        if (!r.haltedStateId) continue;
        const entry = getEntry(r.haltedStateId);
        entry.redCount++;
        leds.set(r.haltedStateId, entry);
      }
    }
    return leds;
  }

  function handleTestModeToggle() {
    const newMode = !testMode();
    setTestMode(newMode);
    if (!newMode) {
      // Switching back to single input: clear test results, LEDs, and complexity
      setTestResults(undefined);
      setComplexity(null);
    }
    stopPlaying();
    setActiveStateId(undefined);
    setActiveTransitionId(undefined);
    setConfig(undefined);
    stepPhase = "arrow";
  }

  function handleEditTestCases() {
    setModalMode("edit");
    setModalOpen(true);
  }

  function handleViewResults() {
    if (!testResults()) return;
    setModalMode("results");
    setModalOpen(true);
  }

  function handleConfirmTestCases(cases: TestCase[]) {
    setTestCases(cases);
    setTestResults(undefined);
    setMarkerResults(undefined);
    setModalOpen(false);
  }

  function handleTestCasesChange(cases: TestCase[]) {
    setTestCases(cases);
    setTestResults(undefined);
    setMarkerResults(undefined);
  }

  function handleStartDebug(tc: TestCase) {
    stopPlaying();
    setActiveStateId(undefined);
    setActiveTransitionId(undefined);
    stepPhase = "arrow";
    setInput(tc.input);
    // Compute all configurations so play/step can use them
    const engineMachine = toEngineMachine();
    const result = run(engineMachine, tc.input);
    playConfigs = result.configurations;
    playIndex = 0;
    // Show initial configuration
    const initConfig = playConfigs[0];
    setConfig(initConfig);
    setActiveStateId(initConfig.stateId);
    setPaused(true);
    setDebugging(true);
    setDebuggingTestCaseId(tc.id);
  }

  function handleEndDebug() {
    stopPlaying();
    setDebugging(false);
    setDebuggingTestCaseId(undefined);
    setActiveStateId(undefined);
    setActiveTransitionId(undefined);
    setConfig(undefined);
    stepPhase = "arrow";
  }

  function handleRunIndividually(tc: TestCase) {
    if (runningIndividually()) return;
    // Save batch LEDs to restore after
    const savedLeds = computeTestLeds();
    // Stop current playback
    stopPlaying();
    setActiveStateId(undefined);
    setActiveTransitionId(undefined);
    stepPhase = "arrow";
    // Set input to this test case
    setInput(tc.input);
    // Slide modal away
    setModalSlid(true);
    setRunningIndividually(true);
    // Run animation after slide
    setTimeout(() => {
      const engineMachine = toEngineMachine();
      const result = run(engineMachine, tc.input);
      setComplexity(result.complexity);
      if (result.configurations.length <= 1) {
        setConfig(result.configurations[0]);
        setActiveStateId(result.configurations[0].stateId);
        finishIndividualRun(savedLeds);
        return;
      }
      playConfigs = result.configurations;
      playIndex = 0;
      setPlaying(true);
      // Override tick to stop at halt and restore
      const origPlayConfigs = playConfigs;
      const runAnim = () => {
        if (playIndex >= origPlayConfigs.length) {
          const last = origPlayConfigs[origPlayConfigs.length - 1];
          setActiveStateId(last.stateId);
          setConfig(last);
          finishIndividualRun(savedLeds);
          return;
        }
        const interval = 1000 / speed();
        const cur = origPlayConfigs[playIndex];
        setConfig(cur);
        setActiveStateId(cur.stateId);
        setActiveTransitionId(
          transitionBetween(origPlayConfigs[playIndex - 1], cur),
        );
        playIndex++;
        playHandle = window.setTimeout(runAnim, interval);
      };
      runAnim();
    }, 400);
  }

  function finishIndividualRun(
    savedLeds:
      | Map<
          string,
          {
            greenCount: number;
            redCount: number;
            blueCount: number;
            orangeCount: number;
          }
        >
      | undefined,
  ) {
    setTimeout(() => {
      setModalSlid(false);
      setRunningIndividually(false);
      setPlaying(false);
      // Restore batch LEDs
      if (savedLeds) {
        // Force re-render by toggling test results
        const current = testResults();
        setTestResults(undefined);
        setTimeout(() => setTestResults(current), 50);
      }
    }, 800);
  }

  function handleStep() {
    stopPlaying();
    const engineMachine = toEngineMachine();
    if (isNondeterministicVariant(machine.variant)) {
      if (!ntmTree) {
        ntmTree = buildComputationTree(engineMachine, input(), 20, 200);
        playConfigs = bfsFlatten(ntmTree);
        ntmStepIndex = 0;
      }
      if (ntmStepIndex < playConfigs.length) {
        const cfg = playConfigs[ntmStepIndex];
        const prev = ntmStepIndex > 0 ? playConfigs[ntmStepIndex - 1] : undefined;
        if (stepPhase === "arrow") {
          setActiveStateId(undefined);
          setActiveTransitionId(transitionBetween(prev, cfg));
          setConfig(cfg);
          stepPhase = "state";
        } else {
          setActiveTransitionId(undefined);
          setActiveStateId(cfg.stateId);
          stepPhase = "arrow";
          ntmStepIndex++;
        }
      }
      return;
    }

    const configured = config();
    if (!configured) {
      const initial = initialConfiguration(engineMachine, input());
      setConfig(initial);
      setActiveStateId(initial.stateId);
      setActiveTransitionId(undefined);
      stepPhase = "arrow";
      return;
    }

    const next = step(engineMachine, configured);
    if (next) {
      setConfig(next);
      setActiveStateId(next.stateId);
      setActiveTransitionId(transitionBetween(configured, next));
    } else {
      setConfig({ ...configured, halted: true });
      setActiveStateId(configured.stateId);
      setActiveTransitionId(undefined);
    }
    stepPhase = "arrow";
  }

  function tick() {
    if (playIndex >= playConfigs.length) {
      stopPlaying();
      setActiveTransitionId(undefined);
      return;
    }
    const interval = 1000 / speed();

    const cur = playConfigs[playIndex];
    setConfig(cur);
    setActiveStateId(cur.stateId);
    setActiveTransitionId(transitionBetween(playConfigs[playIndex - 1], cur));
    playIndex++;
    playHandle = window.setTimeout(tick, interval);
  }

  function handlePlay() {
    // Resume from pause
    if (paused()) {
      setPaused(false);
      setPlaying(true);
      tick();
      return;
    }
    if (playing()) {
      stopPlaying();
      return;
    }

    // In test mode, run all tests silently
    if (testMode()) {
      handleRunAllTests();
      return;
    }

    const engineMachine = toEngineMachine();

    // Nondeterministic mode: build computation tree and animate through BFS order
    if (isNondeterministicVariant(machine.variant)) {
      ntmTree = buildComputationTree(engineMachine, input(), 20, 200);
      const configs = bfsFlatten(ntmTree);
      const accepted = isAccepted(ntmTree);

      // Compute complexity from the flattened configs
      const complexity = computeComplexity(configs);
      setComplexity(complexity);

      if (configs.length <= 1) {
        setConfig(configs[0]);
        setActiveStateId(configs[0].stateId);
        return;
      }

      playConfigs = configs;
      playIndex = 0;
      ntmStepIndex = 0;
      stepPhase = "arrow";
      setPlaying(true);
      tick();
      return;
    }

    const result = run(engineMachine, input());
    setComplexity(result.complexity);
    setComplexity(result.complexity);
    if (result.configurations.length <= 1) {
      setConfig(result.configurations[0]);
      setActiveStateId(result.configurations[0].stateId);
      return;
    }
    playConfigs = result.configurations;
    playIndex = 0;
    stepPhase = "arrow";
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
          }),
        );
      } catch (err) {
        console.error("Failed to stash machine before login:", err);
      }
      window.location.href = `/login?redirect=${encodeURIComponent(
        window.location.pathname + window.location.search,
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
        res = await fetch(`/api/files/${fileId()}`, {
          method: "PUT",
          body: fd,
          credentials: "include",
        });
      } else {
        res = await fetch("/api/files", {
          method: "POST",
          body: fd,
          credentials: "include",
        });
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
        credentials: "include",
      });
      if (res.ok) {
        setFilename(newName.trim());
      }
    } catch (err) {
      console.error("Rename error:", err);
    }
  }

  // Resize handle state
  let dividerEl: HTMLDivElement | undefined;
  let rightPanelEl: HTMLDivElement | undefined;
  const MIN_RIGHT = 250;
  const MAX_RIGHT = 800;

  function handleDividerMouseDown(e: MouseEvent) {
    if (!rightPanelEl) return;
    e.preventDefault();
    const startX = e.clientX;
    const startW = rightPanelEl.getBoundingClientRect().width;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";

    const onMove = (ev: MouseEvent) => {
      const delta = startX - ev.clientX;
      const newW = Math.min(MAX_RIGHT, Math.max(MIN_RIGHT, startW + delta));
      rightPanelEl!.style.width = newW + "px";
      rightPanelEl!.style.flex = "none";
    };
    const onUp = () => {
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
    };
    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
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
        paused={paused()}
        onPause={handlePause}
        speed={speed()}
        onSpeedChange={setSpeed}
        dynamicMode={dynamicMode()}
        onDynamicToggle={() => setDynamicMode((v: boolean) => !v)}
        testMode={testMode()}
        onTestModeToggle={handleTestModeToggle}
        onEditTestCases={handleEditTestCases}
        onViewResults={handleViewResults}
        hasResults={testResults() !== undefined}
        onSave={handleSave}
        saving={saving()}
        saved={saved() && !dirty()}
        filename={filename()}
        fileId={fileId()}
        onRename={handleRename}
        onBack={handleBack}
        onInvite={() => setInviteModalOpen(true)}
        isOwner={isOwner()}
      />
      <div class="flex flex-1 overflow-hidden">
        <div class="overflow-hidden flex-1 p-2 flex flex-col gap-0">
          <div style={{ "flex": "1", "min-height": "0" }}>
            <DiagramView
              currentStateId={activeStateId()}
              activeTransitionId={activeTransitionId()}
              dynamicMode={dynamicMode()}
              resetKey={diagramResetKey()}
              testResults={computeTestLeds()}
              collabSession={collabSession()}
            />
          </div>
          <TapeVisualizer
            config={config()}
            currentState={
              machine.states.find((s) => s.id === config()?.stateId)?.label ??
              config()?.stateId ??
              "q0"
            }
          />
        </div>
        <div
          ref={(el: HTMLDivElement) => (dividerEl = el)}
          style={{
            width: "6px",
            "background-color": "var(--ink)",
            cursor: "col-resize",
            "flex-shrink": 0,
            transition: "background-color 0.15s",
          }}
          onMouseDown={handleDividerMouseDown}
          onMouseEnter={() => {
            if (dividerEl)
              dividerEl.style.backgroundColor = "var(--primary-blue)";
          }}
          onMouseLeave={() => {
            if (dividerEl)
              dividerEl.style.backgroundColor = "var(--ink)";
          }}
        />
        <div
          ref={(el: HTMLDivElement) => (rightPanelEl = el)}
          class="overflow-hidden p-2"
          style={{ width: "40%", "min-width": "250px", "max-width": "800px" }}
        >
          <CodeEditor
            testCases={testCases()}
            onTestCasesChange={handleTestCasesChange}
            onRunTests={handleRunAllTests}
            testResults={markerResults()}
            hasResults={testResults() !== undefined}
            singleInput={input()}
            collabSession={collabReady() ? collabSession() : null}
            ready={collabReady()}
            onSelectConfig={(cfg) => setConfig(cfg)}
            highlightedConfig={config()}
          />
        </div>
      </div>

      {/* Floating test modal window -- draggable */}
      {modalOpen() && (
        <TestModal
          open={modalOpen()}
          mode={modalMode()}
          testCases={testCases()}
          testResults={testResults()}
          onConfirm={handleConfirmTestCases}
          onClose={() => setModalOpen(false)}
          onRunIndividually={handleRunIndividually}
          runningIndividually={runningIndividually()}
          debugging={debugging()}
          debuggingTestCaseId={debuggingTestCaseId()}
          onStartDebug={handleStartDebug}
          onEndDebug={handleEndDebug}
          onPlay={handlePlay}
          onPause={handlePause}
          onStep={handleStep}
          onReset={handleReset}
          playing={playing()}
          paused={paused()}
          speed={speed()}
          onSpeedChange={setSpeed}
          dynamicMode={dynamicMode()}
          onDynamicToggle={() => setDynamicMode((v: boolean) => !v)}
        />
      )}

      {/* Invite collaborators modal */}
      <InviteModal
        open={inviteModalOpen()}
        fileId={fileId() || ""}
        isOwner={isOwner()}
        onClose={() => setInviteModalOpen(false)}
      />
    </div>
  );
}
