import { Title } from "@solidjs/meta";
import { For, Show, createSignal, onMount } from "solid-js";
import "~/components/ProblemPanel.css";
import "~/components/DailyPanel.css";
import ThemeToggle from "~/components/ThemeToggle";
import {
  listScheduled,
  previewDraft,
  removeScheduled,
  scheduleDraft,
  type PreviewResult,
  type ScheduledPuzzle,
} from "~/lib/adminApi";
import { fetchProblemList } from "~/lib/problems";
import type { DailyKind, RevealPolicy } from "~/engine/dailyTypes";

function isoOf(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + days));
  return isoOf(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

function scheduledDates(rows: ScheduledPuzzle[]): Set<string> {
  return new Set(rows.map((row) => row.date));
}

/** The next `count` days with nothing on them, oldest first. */
function emptyDays(today: string, rows: ScheduledPuzzle[], count: number): string[] {
  const taken = scheduledDates(rows);
  const out: string[] = [];
  for (let i = 0; out.length < count && i < 120; i++) {
    const date = addDays(today, i);
    if (!taken.has(date)) out.push(date);
  }
  return out;
}

function lines(value: string): string[] {
  return value
    .split("\n")
    .map((line) => line.trimEnd())
    .filter((line) => line !== "");
}

export default function AdminDailyPage() {
  const [gate, setGate] = createSignal<"loading" | "ready" | "signed-out" | "forbidden">("loading");
  const [rows, setRows] = createSignal<ScheduledPuzzle[]>([]);
  const [today, setToday] = createSignal("");
  const [date, setDate] = createSignal("");
  const [kind, setKind] = createSignal<DailyKind>("blackbox");
  const [statement, setStatement] = createSignal("");
  const [probeBudget, setProbeBudget] = createSignal(6);
  const [answerBudget, setAnswerBudget] = createSignal(3);
  const [revealPolicy, setRevealPolicy] = createSignal<RevealPolicy>("lockout");
  const [problemSlug, setProblemSlug] = createSignal("");
  const [machineSource, setMachineSource] = createSignal("");
  const [inputs, setInputs] = createSignal("");
  const [privateInputs, setPrivateInputs] = createSignal("");
  const [hiddenRefs, setHiddenRefs] = createSignal<string[]>([]);
  const [preview, setPreview] = createSignal<PreviewResult | null>(null);
  const [message, setMessage] = createSignal("");
  const [busy, setBusy] = createSignal(false);

  onMount(refresh);

  async function refresh() {
    const out = await listScheduled();
    if (!out.ok) {
      setGate(out.status === 401 ? "signed-out" : out.status === 403 ? "forbidden" : "ready");
      setMessage(out.error);
      return;
    }
    setRows(out.data.rows);
    setToday(out.data.today);
    if (!date()) setDate(nextOpenDay(out.data.today, out.data.rows));
    setGate("ready");
  }

  function nextOpenDay(now: string, list: ScheduledPuzzle[]): string {
    return emptyDays(now, list, 1)[0] ?? addDays(now, 1);
  }

  function draft() {
    return {
      date: date(),
      kind: kind(),
      statement: statement(),
      probeBudget: kind() === "blackbox" ? probeBudget() : 0,
      answerBudget: answerBudget(),
      revealPolicy: revealPolicy(),
      problemSlug: problemSlug().trim() || undefined,
      machineSource: machineSource() || undefined,
      inputs: lines(inputs()),
      privateInputs: lines(privateInputs()),
      hiddenRefs: hiddenRefs(),
    };
  }

  async function handlePreview() {
    setBusy(true);
    const out = await previewDraft(draft());
    setBusy(false);
    if (!out.ok) {
      setMessage(out.error);
      setPreview(null);
      return;
    }
    setMessage("");
    setPreview(out.data);
    // Keep only the blanks that still exist after the machine changed.
    const stillThere = new Set(out.data.transitions.map((t) => t.id));
    setHiddenRefs((current) => current.filter((id) => stillThere.has(id)));
  }

  async function handlePublish() {
    setBusy(true);
    const out = await scheduleDraft(draft());
    setBusy(false);
    if (!out.ok) {
      setMessage(out.error);
      return;
    }
    setMessage(
      out.data.warnings?.length
        ? `Scheduled ${out.data.date} with ${out.data.warnings.length} warning(s).`
        : `Scheduled ${out.data.date}.`,
    );
    await refresh();
  }

  async function handleFillWeek() {
    const slugs = (await fetchProblemList()).map((problem) => problem.slug);
    if (slugs.length === 0) {
      setMessage("Nothing in the problem catalog to schedule.");
      return;
    }
    const days = emptyDays(today(), rows(), 7);
    setBusy(true);
    const failures: string[] = [];
    for (const [index, day] of days.entries()) {
      const out = await scheduleDraft({
        date: day,
        kind: "build",
        statement: "",
        probeBudget: 0,
        answerBudget: 3,
        revealPolicy: "lockout",
        problemSlug: slugs[index % slugs.length],
      });
      if (!out.ok) failures.push(`${day}: ${out.error}`);
    }
    setBusy(false);
    setMessage(
      failures.length
        ? `Filled ${days.length - failures.length} of ${days.length}. ${failures.join(" ")}`
        : `Filled the next ${days.length} days by cycling the problem catalog.`,
    );
    await refresh();
  }

  async function handleDelete(id: string, when: string) {
    const out = await removeScheduled(id);
    setMessage(out.ok ? `Removed ${when}.` : out.error ?? "Could not remove it.");
    if (out.ok) await refresh();
  }

  function toggleHidden(id: string) {
    setHiddenRefs((current) =>
      current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id],
    );
  }

  return (
    <div class="retro-daily-page">
      <Title>Schedule the daily · FLA--</Title>

      <header class="retro-navbar flex items-center justify-between px-4 flex-wrap">
        <div class="flex items-center gap-3">
          <a href="/" class="retro-brand retro-brand-button flex items-center justify-center" aria-label="FLA-- home">
            FLA--
          </a>
          <nav class="flex items-center gap-2" aria-label="Sections">
            <a href="/" class="retro-btn-base retro-btn-auth retro-btn-signout flex items-center">HOME</a>
            <a href="/daily" class="retro-btn-base retro-btn-auth retro-btn-signin flex items-center">DAILY</a>
            <a href="/problems" class="retro-btn-base retro-btn-auth retro-btn-signin flex items-center">PROBLEMS</a>
          </nav>
        </div>
        <ThemeToggle />
      </header>

      <div class="retro-daily-main">
        <div class="retro-window">
          <h1>SCHEDULE THE DAILY</h1>
          <hr class="retro-separator" />

          <Show when={gate() === "signed-out" || gate() === "forbidden"}>
            <div
              class="pixel-panel retro-welcome-panel text-center py-12"
              style={{ "background-color": "var(--surface-light)" }}
            >
              <div class="text-5xl mb-6">🔒</div>
              <p class="retro-text retro-welcome-title mb-3">ONLY ADMINS SCHEDULE THE DAILY</p>
              <p class="retro-welcome-text mb-8">
                {gate() === "signed-out"
                  ? "Sign in with an account that has the admin role."
                  : "This account cannot schedule puzzles. Ask an admin to set your role."}
              </p>
              <Show when={gate() === "signed-out"}>
                <a
                  href="/login?redirect=/admin/daily"
                  class="retro-btn-base retro-btn-welcome flex items-center justify-center"
                >
                  SIGN IN
                </a>
              </Show>
            </div>
          </Show>

          <Show when={gate() === "ready"}>
            <div class="flex items-center gap-2 flex-wrap" style={{ "margin-bottom": "14px" }}>
              <button type="button" class="pixel-btn btn-step" onClick={handleFillWeek} disabled={busy()}>
                FILL NEXT 7 DAYS
              </button>
              <span class="retro-daily-status">TODAY {today() || "…"}</span>
            </div>

            <Show when={message()}>
              <div class="retro-problem-error" role="status" style={{ "margin-bottom": "12px" }}>
                {message()}
              </div>
            </Show>

            <div class="pixel-panel retro-problem-form">
              <h3 class="panel-title">NEW DATE</h3>

              <div class="flex gap-3 flex-wrap">
                <div style={{ flex: 1, "min-width": "150px" }}>
                  <label for="daily-date">DATE</label>
                  <input id="daily-date" type="date" value={date()} onInput={(e) => setDate(e.currentTarget.value)} />
                </div>
                <div style={{ flex: 1, "min-width": "150px" }}>
                  <label for="daily-kind">KIND</label>
                  <select id="daily-kind" value={kind()} onChange={(e) => setKind(e.currentTarget.value as DailyKind)}>
                    <option value="blackbox">blackbox — hidden machine</option>
                    <option value="build">build — write the machine</option>
                  </select>
                </div>
                <div style={{ flex: 1, "min-width": "110px" }}>
                  <label for="daily-probes">PROBES</label>
                  <input
                    id="daily-probes"
                    type="number"
                    min="0"
                    max="20"
                    disabled={kind() !== "blackbox"}
                    value={kind() === "blackbox" ? probeBudget() : 0}
                    onInput={(e) => setProbeBudget(Number(e.currentTarget.value))}
                  />
                </div>
                <div style={{ flex: 1, "min-width": "110px" }}>
                  <label for="daily-answers">ANSWERS</label>
                  <input
                    id="daily-answers"
                    type="number"
                    min="1"
                    max="10"
                    value={answerBudget()}
                    onInput={(e) => setAnswerBudget(Number(e.currentTarget.value))}
                  />
                </div>
                <div style={{ flex: 1, "min-width": "150px" }}>
                  <label for="daily-reveal">REVEAL</label>
                  <select
                    id="daily-reveal"
                    value={revealPolicy()}
                    onChange={(e) => setRevealPolicy(e.currentTarget.value as RevealPolicy)}
                  >
                    <option value="lockout">on lockout</option>
                    <option value="archive_only">in archive only</option>
                    <option value="never">never</option>
                  </select>
                </div>
              </div>

              <div>
                <label for="daily-statement">QUESTION (shown above the board)</label>
                <textarea
                  id="daily-statement"
                  value={statement()}
                  onInput={(e) => setStatement(e.currentTarget.value)}
                  placeholder={
                    kind() === "blackbox"
                      ? "## Black Box\n\nWhat does this machine do?\n\n" +
                        "Say that a probe will not run the listed inputs — probing the question " +
                        "would hand over the answer instead of evidence."
                      : "## Fill The Table\n\nWhat the machine does, and what the wiped cells must do."
                  }
                />
              </div>

              <Show
                when={kind() === "blackbox" || !problemSlug()}
                fallback={
                  <p class="retro-daily-hint">
                    Graded against{" "}
                    <span class="retro-problem-code">{problemSlug()}</span> and its hidden cases.
                    Leave the problem&rsquo;s own statement here if you want it unchanged.
                  </p>
                }
              >
                <div>
                  <label for="daily-machine">REFERENCE MACHINE (DSL)</label>
                  <textarea
                    id="daily-machine"
                    value={machineSource()}
                    onInput={(e) => setMachineSource(e.currentTarget.value)}
                    placeholder={"setVariant(single-tape);\nmakeStates(q0,q1);\n..."}
                  />
                </div>

                <div class="flex gap-3 flex-wrap">
                  <div style={{ flex: 1, "min-width": "220px" }}>
                    <label for="daily-inputs">
                      {kind() === "blackbox" ? "INPUTS TO PREDICT (one per line)" : "SHOWN OBSERVATIONS (one per line)"}
                    </label>
                    <textarea id="daily-inputs" value={inputs()} onInput={(e) => setInputs(e.currentTarget.value)} />
                  </div>
                  <Show when={kind() === "build"}>
                    <div style={{ flex: 1, "min-width": "220px" }}>
                      <label for="daily-private-inputs">HIDDEN OBSERVATIONS (one per line)</label>
                      <textarea
                        id="daily-private-inputs"
                        value={privateInputs()}
                        onInput={(e) => setPrivateInputs(e.currentTarget.value)}
                      />
                    </div>
                  </Show>
                </div>
              </Show>

              <Show when={kind() === "build"}>
                <div>
                  <label for="daily-slug">…OR A PROBLEM FROM THE CATALOG (slug)</label>
                  <input
                    id="daily-slug"
                    value={problemSlug()}
                    onInput={(e) => setProblemSlug(e.currentTarget.value)}
                    placeholder="even-ones"
                  />
                </div>
              </Show>

              <div class="retro-daily-actions">
                <button type="button" class="pixel-btn btn-reset" onClick={handlePreview} disabled={busy()}>
                  {busy() ? "…" : "CHECK"}
                </button>
                <button type="button" class="pixel-btn btn-start" onClick={handlePublish} disabled={busy()}>
                  PUBLISH
                </button>
              </div>
            </div>

            <Show when={preview()}>
              {(out) => (
                <div class="pixel-panel" style={{ "margin-top": "14px" }}>
                  <h3 class="panel-title">CHECK RESULTS</h3>
                  <For each={out().errors}>
                    {(error) => <div class="retro-problem-error">{error}</div>}
                  </For>
                  <For each={out().warnings}>
                    {(warning) => <div class="retro-verdict-note">{warning}</div>}
                  </For>
                  <Show when={out().errors.length === 0 && out().warnings.length === 0}>
                    <p class="retro-daily-hint">Nothing to complain about.</p>
                  </Show>
                  <p class="retro-daily-hint" style={{ "margin-top": "8px" }}>
                    {out().summary.slots} prediction slots · {out().summary.publicCases} shown cases ·{" "}
                    {out().summary.cases - out().summary.publicCases} hidden ·{" "}
                    {out().summary.starterLines} starter lines
                  </p>

                  <Show when={kind() === "build" && out().transitions.length > 0}>
                    <h3 class="retro-daily-status" style={{ "margin-top": "12px" }}>
                      TRANSITIONS TO LEAVE BLANK
                    </h3>
                    <For each={out().transitions}>
                      {(transition) => (
                        <label class="flex items-center gap-2" style={{ "margin-top": "4px" }}>
                          <input
                            type="checkbox"
                            checked={transition.hidden}
                            onChange={() => toggleHidden(transition.id)}
                          />
                          <span class="retro-problem-code">{transition.text}</span>
                          <Show when={!transition.reached}>
                            <span class="retro-daily-status" style={{ color: "var(--text-red)" }}>
                              never reached
                            </span>
                          </Show>
                        </label>
                      )}
                    </For>
                  </Show>
                </div>
              )}
            </Show>

            <div class="pixel-panel" style={{ "margin-top": "14px" }}>
              <h3 class="panel-title">CALENDAR</h3>
              <Show
                when={rows().length > 0}
                fallback={<p class="retro-daily-hint">Nothing scheduled yet.</p>}
              >
                <For each={rows()}>
                  {(row) => (
                    <div class="retro-problem-case">
                      <div class="retro-problem-case-row">
                        <span>
                          <strong>{row.date}</strong> · {row.kind}
                          {row.problem_slug ? ` · ${row.problem_slug}` : ""}
                          {row.date === today() ? " · TODAY" : ""}
                        </span>
                        <button
                          type="button"
                          class="pixel-btn btn-stop"
                          style={{ padding: "4px 8px" }}
                          onClick={() => handleDelete(row.id, row.date)}
                        >
                          REMOVE
                        </button>
                      </div>
                      <div class="retro-problem-case-row">
                        <span class="retro-problem-case-label">BUDGET</span>
                        <span>
                          {row.kind === "blackbox" ? `${row.probe_budget} probes / ` : ""}
                          {row.answer_budget} answers · {row.reveal_policy}
                        </span>
                      </div>
                      <div class="retro-problem-case-row">
                        <span class="retro-problem-case-label">PLAYED</span>
                        <span>
                          {Number(row.played_by)} browsers · {Number(row.solved_by)} cleared
                        </span>
                      </div>
                    </div>
                  )}
                </For>
              </Show>
            </div>
          </Show>
        </div>
      </div>
    </div>
  );
}
