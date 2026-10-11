import { Title } from "@solidjs/meta";
import { For, Show, createEffect, createSignal, onCleanup, onMount } from "solid-js";
import "~/components/DailyPanel.css";
import ThemeToggle from "~/components/ThemeToggle";
import DailyGuessGrid, { shareText } from "~/components/DailyGuessGrid";
import DailyStreak from "~/components/DailyStreak";
import { ProblemStatement } from "~/components/ProblemPanel";
import {
  busy,
  clearDaily,
  commitAnswer,
  error as dailyError,
  lastAnswer,
  loadToday,
  rollOverIfDue,
  runProbe,
  today,
} from "~/store/dailyStore";
import { fetchDailyHistory } from "~/lib/daily";
import { generateCode } from "~/store/codegen";
import type { MachineData } from "~/store/machineStore";
import type { DailyHistoryEntry, DailyPublicPuzzle } from "~/engine/dailyTypes";
import type { ResultClass } from "~/engine/trace";

const RESULTS: ResultClass[] = ["acc", "rej", "halt", "cut"];

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function countdown(seconds: number): string {
  const s = Math.max(0, seconds);
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
}

/** The revealed machine in the same language the player writes in. */
function machineText(raw: unknown): string {
  if (!raw || typeof raw !== "object") return "";
  const machine = raw as Partial<MachineData>;
  if (!machine.states?.length || !machine.transitions) return "";
  return generateCode(
    machine.states,
    machine.transitions,
    machine.inputAlphabet ?? [],
    machine.blank ?? "_",
    machine.variant ?? "single-tape",
    machine.tapeCount ?? 1,
  );
}

export default function DailyPage() {
  const [history, setHistory] = createSignal<DailyHistoryEntry[]>([]);
  const [secondsLeft, setSecondsLeft] = createSignal(0);
  const [probeInput, setProbeInput] = createSignal("");
  const [tapes, setTapes] = createSignal<string[]>([]);
  const [outcomes, setOutcomes] = createSignal<ResultClass[]>([]);
  const [copied, setCopied] = createSignal(false);
  const [shareFallback, setShareFallback] = createSignal("");
  let ticker: number | undefined;

  const puzzle = () => today()?.puzzle ?? null;
  const solved = () => today()?.solved ?? false;
  const answersLeft = () => today()?.answersLeft ?? 0;
  const probesLeft = () => today()?.probesLeft ?? 0;
  const locked = () => !solved() && answersLeft() === 0;
  const canPlay = () => !!puzzle() && puzzle()!.kind === "blackbox" && !solved() && !locked();

  // The server refuses these too; the button says so before you press it. Probing
  // an input you have been asked to predict hands back the answer, not evidence.
  const reservedInput = () => {
    const typed = probeInput().trim();
    return typed !== "" && (puzzle()?.inputs ?? []).includes(typed);
  };

  onMount(async () => {
    const loaded = await loadToday();
    if (loaded) {
      setSecondsLeft(loaded.secondsUntilRollover);
      const inputs = loaded.puzzle?.inputs ?? [];
      setTapes(inputs.map(() => ""));
      setOutcomes(inputs.map(() => "halt"));
    }
    const fetched = await fetchDailyHistory();
    if (fetched.ok) setHistory(fetched.data.history);

    ticker = window.setInterval(async () => {
      const next = secondsLeft() - 1;
      if (next > 0) {
        setSecondsLeft(next);
        return;
      }
      // The tab has been open past midnight: become tomorrow's player.
      await rollOverIfDue();
      setSecondsLeft(today()?.secondsUntilRollover ?? 0);
    }, 1000);
  });

  onCleanup(() => {
    if (ticker !== undefined) window.clearInterval(ticker);
    clearDaily();
  });

  // Prediction rows follow the loaded puzzle.
  createEffect(() => {
    const inputs = puzzle()?.inputs;
    if (!inputs) return;
    setTapes((current) => (current.length === inputs.length ? current : inputs.map(() => "")));
    setOutcomes((current) => (current.length === inputs.length ? current : inputs.map(() => "halt")));
  });

  async function handleProbe() {
    if (!probeInput() || reservedInput()) return;
    const result = await runProbe(probeInput().trim());
    if (result) setProbeInput("");
  }

  async function handleCommit() {
    const inputs = puzzle()?.inputs ?? [];
    await commitAnswer({
      predictions: inputs.map((input, i) => ({
        tape: tapes()[i] ?? "",
        result: outcomes()[i] ?? "halt",
      })),
    });
  }

  function currentShareText(): string {
    const current = today();
    if (!current?.puzzle) return "";
    const used = Math.max(1, current.puzzle.answerBudget - current.answersLeft);
    return shareText(current.puzzle.date, current.attempts, current.puzzle.answerBudget, current.solved, used);
  }

  async function handleCopy() {
    const text = currentShareText();
    setShareFallback("");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard access can be denied; the text is still worth having.
      setShareFallback(text);
    }
  }

  const reveal = () => lastAnswer()?.reveal ?? null;

  return (
    <div class="retro-daily-page">
      <Title>Daily puzzle · FLA--</Title>

      <header class="retro-navbar flex items-center justify-between px-4 flex-wrap">
        <div class="flex items-center gap-3">
          <a href="/" class="retro-brand retro-brand-button flex items-center justify-center" aria-label="FLA-- home">
            FLA--
          </a>
          <nav class="flex items-center gap-2" aria-label="Sections">
            <a href="/" class="retro-btn-base retro-btn-auth retro-btn-signout flex items-center">HOME</a>
            <a href="/problems" class="retro-btn-base retro-btn-auth retro-btn-signin flex items-center">PROBLEMS</a>
          </nav>
        </div>
        <ThemeToggle />
      </header>

      <div class="retro-daily-main">
        <div class="retro-window">
          <h1>TODAY&apos;S PUZZLE</h1>
          <hr class="retro-separator" />

          <Show
            when={puzzle() || !dailyError()}
            fallback={
              <div class="pixel-panel" style={{ "background-color": "var(--surface-light)" }}>
                <p class="retro-text retro-welcome-title mb-3">COULD NOT LOAD TODAY&apos;S PUZZLE</p>
                <p class="retro-daily-hint">{dailyError()}</p>
                <p class="retro-daily-hint" style={{ "margin-top": "8px" }}>
                  If the daily tables are not in the database yet, apply
                  <span class="retro-problem-code">sql/daily.sql</span> and reload.
                </p>
              </div>
            }
          >
            <Show
              when={puzzle()}
              fallback={
                <div
                  class="pixel-panel retro-welcome-panel text-center py-12"
                  style={{ "background-color": "var(--surface-light)" }}
                >
                  <p class="retro-text retro-welcome-title mb-3">NO PUZZLE SCHEDULED</p>
                  <p class="retro-welcome-text mb-8">
                    Nothing is set for today. The problem set is still open.
                  </p>
                  <a href="/problems" class="retro-btn-base retro-btn-welcome flex items-center justify-center">
                    BROWSE PROBLEMS
                  </a>
                </div>
              }
            >
            {(puzzle) => (
              <>
                <div class="retro-daily-strip">
                  <span class="retro-daily-chip">{puzzle().date}</span>
                  <span class={`retro-daily-chip${puzzle().kind === "build" ? " retro-daily-chip-build" : ""}`}>
                    {puzzle().kind === "build" ? "BUILD" : "BLACK BOX"}
                  </span>
                  <Show when={solved()}>
                    <span class="retro-daily-streak">CLEARED ✓</span>
                  </Show>
                  <span class="retro-daily-countdown" aria-label="Time until the next puzzle">
                    NEXT IN <span>{countdown(secondsLeft())}</span>
                  </span>
                </div>

                <Show
                  when={puzzle().kind === "build"}
                  fallback={<BlackBoxPuzzle />}
                >
                  {/* A build daily is solved in the real editor, so this page links
                      to it rather than rebuilding it: a catalog problem opens at
                      its own page, a generated puzzle at /daily/build. Either way
                      the editor knows the date's puzzle is today's attempt. */}
                  <BuildLauncher
                    puzzle={puzzle()}
                    answersLeft={answersLeft()}
                    solved={solved()}
                  />
                </Show>
              </>
            )}
          </Show>
          </Show>

          <DailyStreak
            current={today()?.streak.current ?? 0}
            best={today()?.streak.best ?? 0}
            history={history()}
          />
        </div>
      </div>
    </div>
  );

  function BuildLauncher(props: {
    puzzle: DailyPublicPuzzle;
    answersLeft: number;
    solved: boolean;
  }) {
    // A catalog day is its problem page; a generated day has no problem row, so
    // the editor opens it straight from today's daily view.
    const href = () =>
      props.puzzle.problemSlug ? `/problems/${props.puzzle.problemSlug}` : "/daily/build";

    return (
      <>
        <ProblemStatement text={props.puzzle.statement} />
        <div class="retro-daily-actions">
          <a
            href={href()}
            class="pixel-btn btn-start flex items-center"
            aria-label="Open today's puzzle in the editor"
          >
            {props.solved ? "REOPEN IN EDITOR" : `OPEN EDITOR (${props.answersLeft} LEFT)`}
          </a>
          <a href="/problems" class="pixel-btn btn-reset flex items-center">
            ALL PROBLEMS
          </a>
        </div>
        <Show when={props.answersLeft === 0 && !props.solved}>
          <p class="retro-daily-hint" style={{ "margin-top": "10px" }}>
            Out of graded submissions — the editor still opens, and the machine
            still runs; only SUBMIT is closed until tomorrow.
          </p>
        </Show>
      </>
    );
  }

  function BlackBoxPuzzle() {
    return (
      <>
        <ProblemStatement text={puzzle()?.statement ?? ""} />

        <DailyGuessGrid
          attempts={today()?.attempts ?? []}
          slotInputs={puzzle()?.inputs ?? []}
          answersLeft={answersLeft()}
          solved={solved()}
        >
          {/* The row you are writing, inside the board so each box sits under the
              prediction it answers. As a separate form below it, nothing said
              which tape box belonged to which input. */}
          <Show when={canPlay()}>
            <div class="retro-daily-row retro-daily-compose">
              <span class="retro-daily-row-label">PREDICT</span>
              <For each={puzzle()?.inputs ?? []}>
                {(input, index) => (
                  <div class="retro-daily-slot">
                    <label class="retro-daily-slot-input" for={`daily-tape-${index()}`}>
                      {input || "(empty)"}
                    </label>
                    <input
                      id={`daily-tape-${index()}`}
                      class="retro-input"
                      placeholder="tape when it halts"
                      aria-label={`predicted tape for ${input || "the empty input"}`}
                      value={tapes()[index()] ?? ""}
                      onInput={(e) => {
                        const next = [...tapes()];
                        next[index()] = e.currentTarget.value;
                        setTapes(next);
                      }}
                    />
                    <select
                      aria-label={`predicted outcome for ${input || "the empty input"}`}
                      value={outcomes()[index()] ?? "halt"}
                      onChange={(e) => {
                        const next = [...outcomes()];
                        next[index()] = e.currentTarget.value as ResultClass;
                        setOutcomes(next);
                      }}
                    >
                      <For each={RESULTS}>{(option) => <option value={option}>{option}</option>}</For>
                    </select>
                  </div>
                )}
              </For>
              <span aria-hidden="true" />
            </div>
          </Show>
        </DailyGuessGrid>

        <Show when={canPlay()}>
          <div class="retro-daily-form">
            <div class="flex items-center gap-2 flex-wrap">
              <label for="daily-probe" class="retro-daily-status">
                PROBE ({probesLeft()} LEFT)
              </label>
              <input
                id="daily-probe"
                class="retro-input"
                style={{ flex: 1, "min-width": "10rem" }}
                placeholder="input to feed the machine"
                value={probeInput()}
                disabled={busy() || probesLeft() === 0}
                onInput={(e) => setProbeInput(e.currentTarget.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void handleProbe();
                }}
              />
              <button
                type="button"
                class="pixel-btn btn-step"
                onClick={handleProbe}
                disabled={busy() || !probeInput() || probesLeft() === 0 || reservedInput()}
                aria-label={
                  reservedInput()
                    ? "This input is one of today's predictions, so probing it is not allowed"
                    : "Run one probe through the hidden machine"
                }
              >
                RUN IT
              </button>
            </div>

            <Show when={reservedInput()}>
              <p class="retro-daily-hint">
                That input is one of the predictions above, so it cannot be probed —
                it would hand you the answer instead of evidence. Try a string near it.
              </p>
            </Show>
          </div>
        </Show>

        <div class="retro-daily-actions">
          <Show when={canPlay()}>
            <button
              type="button"
              class="pixel-btn btn-start"
              onClick={handleCommit}
              disabled={busy()}
              aria-label="Commit your predictions"
            >
              {busy() ? "…" : `COMMIT (${answersLeft()} LEFT)`}
            </button>
          </Show>
          <button type="button" class="pixel-btn btn-reset" onClick={handleCopy} aria-label="Copy a shareable result">
            {copied() ? "COPIED!" : "COPY RESULT"}
          </button>
          <a href="/problems" class="pixel-btn btn-reset flex items-center">PRACTISE</a>
        </div>

        <Show when={shareFallback()}>
          <pre class="retro-daily-reveal">{shareFallback()}</pre>
        </Show>

        <Show when={dailyError()}>
          {(message) => (
            <div class="retro-problem-error" role="alert" style={{ "margin-top": "10px" }}>
              {message()}
            </div>
          )}
        </Show>

        <Show when={locked()}>
          <div class="retro-daily-lock">
            <p class="retro-daily-lock-title">OUT OF GUESSES</p>
            <p class="retro-daily-hint">
              The next puzzle drops in {countdown(secondsLeft())}. Until then the
              problem set has plenty more machines to build.
            </p>
            <Show when={reveal()}>
              {(answer) => (
                <div class="retro-daily-reveal" style={{ "text-align": "left" }}>
                  <h3>THE MACHINE</h3>
                  <pre>{machineText(answer().machine)}</pre>
                  <Show when={answer().slots.length > 0}>
                    <h3 style={{ "margin-top": "10px" }}>WHAT IT DID</h3>
                    <For each={answer().slots}>
                      {(slot) => (
                        <p class="retro-daily-hint">
                          {slot.input || "(empty)"} → {slot.expectedTape || "(blank)"} ({slot.expected})
                        </p>
                      )}
                    </For>
                  </Show>
                </div>
              )}
            </Show>
          </div>
        </Show>
      </>
    );
  }
}
