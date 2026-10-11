import { For, Show, createMemo } from "solid-js";
import "./ProblemPanel.css";
import ProblemTestCaseList from "./ProblemTestCaseList";
import { REASON_LABELS, type CaseVerdict } from "../engine/grader";
import {
  problem,
  problemRole,
  problemCases,
  verdict,
  submitting,
  solved,
  attempts,
} from "../store/problemStore";

type Inline = string | { kind: "code" | "strong" | "em"; text: string };
type Block =
  | { kind: "h2" | "h3" | "p"; text: string }
  | { kind: "ul"; items: string[] };

const INLINE_RE = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*)/g;

/** Markdown subset: ## / ### headings, - lists, `code`, **bold**, *em*. */
export function parseStatement(text: string): Block[] {
  const blocks: Block[] = [];
  let paragraph: string[] = [];

  const flushParagraph = () => {
    if (paragraph.length === 0) return;
    blocks.push({ kind: "p", text: paragraph.join(" ") });
    paragraph = [];
  };
  const pushList = (item: string) => {
    const last = blocks[blocks.length - 1];
    if (last?.kind === "ul") last.items.push(item);
    else blocks.push({ kind: "ul", items: [item] });
  };

  for (const rawLine of text.replace(/\r\n/g, "\n").split("\n")) {
    const line = rawLine.trim();
    if (line === "") { flushParagraph(); continue; }
    if (line.startsWith("### ")) { flushParagraph(); blocks.push({ kind: "h3", text: line.slice(4) }); continue; }
    if (line.startsWith("## ")) { flushParagraph(); blocks.push({ kind: "h2", text: line.slice(3) }); continue; }
    if (line.startsWith("- ")) { flushParagraph(); pushList(line.slice(2)); continue; }
    paragraph.push(line);
  }
  flushParagraph();
  return blocks;
}

/** Returns plain strings and tagged runs — never raw HTML, so no injection path. */
export function parseInline(text: string): Inline[] {
  return text
    .split(INLINE_RE)
    .filter((part) => part !== "")
    .map((part) => {
      if (part.startsWith("`") && part.endsWith("`")) return { kind: "code", text: part.slice(1, -1) };
      if (part.startsWith("**")) return { kind: "strong", text: part.slice(2, -2) };
      if (part.startsWith("*")) return { kind: "em", text: part.slice(1, -1) };
      return part;
    });
}

function InlineText(props: { parts: Inline[] }) {
  return (
    <For each={props.parts}>
      {(part) =>
        typeof part === "string" ? (
          part
        ) : part.kind === "code" ? (
          <code class="retro-problem-code">{part.text}</code>
        ) : part.kind === "strong" ? (
          <strong>{part.text}</strong>
        ) : (
          <em>{part.text}</em>
        )
      }
    </For>
  );
}

/** The markdown-subset renderer, shared with the daily puzzle page. */
export function ProblemStatement(props: { text: string }) {
  const blocks = createMemo(() => parseStatement(props.text));
  return (
    <div class="retro-problem-statement">
      <For each={blocks()}>
        {(block) =>
          block.kind === "ul" ? (
            <ul>
              <For each={block.items}>
                {(item) => <li><InlineText parts={parseInline(item)} /></li>}
              </For>
            </ul>
          ) : block.kind === "p" ? (
            <p><InlineText parts={parseInline(block.text)} /></p>
          ) : block.kind === "h2" ? (
            <h2><InlineText parts={parseInline(block.text)} /></h2>
          ) : (
            <h3><InlineText parts={parseInline(block.text)} /></h3>
          )
        }
      </For>
    </div>
  );
}

function scoreBar(passed: number, total: number): string {
  if (total === 0) return "";
  const cells = Math.min(total, 12);
  const filled = Math.round((passed / total) * cells);
  return "▮".repeat(filled) + "▯".repeat(cells - filled);
}

function CaseRow(props: { verdict: CaseVerdict }) {
  const detail = () => props.verdict.detail;
  return (
    <div
      class={`retro-verdict-case ${props.verdict.passed ? "retro-verdict-pass" : "retro-verdict-fail"}`}
    >
      <div style={{ display: "flex", "justify-content": "space-between", gap: "6px", width: "100%" }}>
        <span class="retro-verdict-name">{props.verdict.name}</span>
        <span class="retro-verdict-reason" title={`${props.verdict.steps} steps`}>
          {REASON_LABELS[props.verdict.reason]}
        </span>
      </div>
      <Show when={detail()}>
        {(d) => (
          <div class="retro-verdict-detail">
            <span>IN {d().input || "(empty)"} · GOT {d().actualOutput || "(blank)"} ({d().actual})</span>
            <br />
            <span>WANT {d().expectedOutput || "(any)"} ({d().expected})</span>
          </div>
        )}
      </Show>
    </div>
  );
}

export interface ProblemPanelProps {
  onCollapse: () => void;
  onSubmit: () => void;
  onSave: () => void;
  saving: boolean;
  saved: boolean;
  /** Set when this problem is today's daily puzzle: submissions are budgeted. */
  daily?: { answersLeft: number; locked: boolean; solved: boolean } | null;
}

export default function ProblemPanel(props: ProblemPanelProps) {
  const current = () => problem();
  const visibleCases = () => problemCases();

  return (
    <div class="retro-problem-panel">
      <h3 class="panel-title" style={{ margin: "8px 8px 0", "align-self": "flex-start" }}>
        QUEST
      </h3>

      <div class="retro-problem-body">
        <div class="retro-problem-heading">
          <span class="retro-problem-title">{current()?.title}</span>
          <button
            type="button"
            class="retro-problem-collapse"
            onClick={props.onCollapse}
            aria-label="Hide the question panel"
            title="Hide question"
          >
            «
          </button>
        </div>

        <div class="retro-problem-meta">
          <span class={`retro-problem-chip retro-problem-chip-${current()?.difficulty ?? "medium"}`}>
            {(current()?.difficulty ?? "medium").toUpperCase()}
          </span>
          <Show when={solved() || props.daily?.solved}>
            <span class="retro-problem-cleared" aria-label="You have solved this problem">
              CLEARED ✓
            </span>
          </Show>
          <Show when={attempts() > 0}>
            <span class="retro-problem-attempts">{attempts()} TRIES</span>
          </Show>
        </div>

        <ProblemStatement text={current()?.statement ?? ""} />

        <div class="retro-problem-section">
          <h4 class="retro-problem-section-title">EXAMPLES</h4>
          <ProblemTestCaseList cases={visibleCases()} />
          <Show when={(current()?.privateCaseCount ?? 0) > 0}>
            <p class="retro-problem-hidden-note">
              {current()?.privateCaseCount} HIDDEN CASE
              {(current()?.privateCaseCount ?? 0) === 1 ? "" : "S"} ALSO RUN ON SUBMIT
            </p>
          </Show>
          <Show when={problemRole() === "author"}>
            <p class="retro-problem-hidden-note">
              YOU PUBLISHED THIS PROBLEM — PRIVATE CASES ARE ONLY VISIBLE TO YOU.
            </p>
          </Show>
        </div>

        <Show when={verdict()}>
          {(v) => (
            <div class="retro-problem-section">
              <h4 class="retro-problem-section-title">RESULT</h4>
              <div
                class={`retro-verdict-banner ${v().accepted ? "retro-verdict-accepted" : "retro-verdict-failed"}`}
                role="status"
                aria-label={
                  v().accepted
                    ? `Accepted, all ${v().total} test cases passed`
                    : `Not accepted, ${v().passed} of ${v().total} test cases passed`
                }
              >
                {v().accepted ? "STAGE CLEARED" : "GAME OVER"} — {v().passed}/{v().total}
                <span class="retro-verdict-scorebar" aria-hidden="true">
                  {scoreBar(v().passed, v().total)}
                </span>
              </div>

              <For each={v().notes}>
                {(note) => <div class="retro-verdict-note">{note}</div>}
              </For>

              <For each={v().cases}>
                {(caseVerdict) => <CaseRow verdict={caseVerdict} />}
              </For>

              <Show when={!v().recorded}>
                <p class="retro-verdict-unrecorded" aria-label="Sign in to record your progress">
                  NOT RECORDED — INSERT COIN (SIGN IN) TO SAVE PROGRESS
                </p>
              </Show>
            </div>
          )}
        </Show>
      </div>

      <div class="retro-problem-actions">
        <button
          type="button"
          class="pixel-btn btn-start retro-problem-submit"
          onClick={props.onSubmit}
          disabled={submitting() || !!props.daily?.locked}
          aria-label={props.daily ? "Submit your machine for today's graded attempt" : "Submit your machine for grading"}
        >
          {submitting()
            ? "…"
            : props.daily?.locked
              ? "NO GUESSES LEFT"
              : props.daily
                ? `SUBMIT (${props.daily.answersLeft} LEFT)`
                : "SUBMIT"}
        </button>
        <Show when={props.daily?.locked}>
          <p class="retro-problem-hidden-note" style={{ margin: 0 }}>
            OUT OF GUESSES — BACK TOMORROW. RUN AS MANY TESTS AS YOU LIKE,
            THOSE ARE FREE.
          </p>
        </Show>
        <button
          type="button"
          class="pixel-btn btn-reset retro-problem-save"
          onClick={props.onSave}
          disabled={props.saving}
          aria-label="Save this machine as a document"
        >
          {props.saving ? "…" : props.saved ? "SAVED" : "SAVE"}
        </button>
      </div>
    </div>
  );
}
