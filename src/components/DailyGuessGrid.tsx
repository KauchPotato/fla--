import { For, Show, createMemo, type JSX } from "solid-js";
import "./DailyPanel.css";
import DailyTiles from "./DailyTiles";
import type { DailyAttemptRow } from "~/engine/dailyTypes";

/**
 * The rows you have already played, redrawn from the server's log every time the
 * page loads — so a reload, a second tab or coming back at lunch all show the
 * same board. Remaining guesses appear as dashed placeholders; deliberately no
 * cells, because the number of cells would leak the length of the answer.
 *
 * Each guess is a row of *labelled* groups, one per prediction, because a guess
 * here is not one word but several: without the input above each group a row of
 * cells reads as one long answer with junk after it.
 */
export default function DailyGuessGrid(props: {
  attempts: DailyAttemptRow[];
  slotInputs: string[];
  answersLeft: number;
  solved: boolean;
  /** Rendered as the board's last row, inside the shared column template. */
  children?: JSX.Element;
}) {
  const answerRows = createMemo(() => props.attempts.filter((a) => a.kind === "answer"));

  /**
   * One column per prediction, sized to the widest group any row shows for it,
   * so the separators, the inputs above them and the boxes below them line up
   * down the board. Without a shared template each row centres itself and the
   * same question sits at a different x in every guess.
   */
  const columns = createMemo(() => {
    const widest = props.slotInputs.map((_input, index) => {
      let cells = 1;
      for (const row of answerRows()) {
        const slot = row.slots?.[index];
        if (!slot) continue;
        cells = Math.max(cells, slotTape(row, slot.input).length || 1);
      }
      // 30px per cell + 6px gaps, the 46px outcome cell, and never narrower than
      // the tape box that sits under the column.
      return `${Math.max(cells * 36 + 46, 158)}px`;
    });
    return ["5rem", ...widest, "3.5rem"].join(" ");
  });

  return (
    <div class="retro-daily-grid" style={{ "--daily-cols": columns() }} aria-label="Your guesses so far">
      <For each={props.attempts}>
        {(attempt) =>
          attempt.kind === "probe" ? (
            <div class="retro-daily-row">
              <span class="retro-daily-row-label">PROBE</span>
              <div class="retro-daily-probe-body">
                <span class="retro-daily-probe-tape">
                  {(attempt.payload as { input?: string })?.input ?? ""} → {attempt.tape ?? ""}
                </span>
                <span class="retro-daily-cell retro-daily-cell-result">
                  {attempt.result ?? "?"}
                </span>
              </div>
            </div>
          ) : (
            <div class="retro-daily-row">
              <span class="retro-daily-row-label">
                GUESS {answerRows().indexOf(attempt) + 1}
              </span>
              <For each={attempt.slots ?? []}>
                {(slot) => (
                  <div class="retro-daily-slot">
                    <span class="retro-daily-slot-input">{slot.input || "(empty)"}</span>
                    <DailyTiles
                      tape={slotTape(attempt, slot.input)}
                      cellTiles={slot.cellTiles}
                      resultTile={slot.resultTile}
                      resultLabel={slotResult(attempt, slot.input)}
                    />
                  </div>
                )}
              </For>
              <span
                class="retro-daily-score"
                aria-label={`${matchedCount(attempt)} of ${(attempt.slots ?? []).length} predictions correct`}
              >
                {matchedCount(attempt)}/{(attempt.slots ?? []).length}
              </span>
            </div>
          )
        }
      </For>

      <Show when={!props.solved}>
        <For each={Array.from({ length: Math.max(0, props.answersLeft) })}>
          {() => (
            <div class="retro-daily-row">
              <span class="retro-daily-row-label" aria-hidden="true" />
              <For each={props.slotInputs}>
                {(input) => (
                  <div class="retro-daily-slot">
                    <span class="retro-daily-slot-input">{input || "(empty)"}</span>
                    <span
                      class="retro-daily-cell retro-daily-cell-empty"
                      title={`no prediction yet for ${input || "(the empty input)"}`}
                    >
                      ?
                    </span>
                  </div>
                )}
              </For>
            </div>
          )}
        </For>
      </Show>

      {/* The row you are writing now, rendered by the page. It lives *inside* the
          grid so it inherits --daily-cols and each box sits under the prediction
          it belongs to; a separate form below the board could not line up. */}
      {props.children}
    </div>
  );
}

function matchedCount(attempt: DailyAttemptRow): number {
  return (attempt.slots ?? []).filter((slot) => slot.matched).length;
}

/** The player's own guess for this slot, echoed back — never the answer. */
function slotTape(attempt: DailyAttemptRow, input: string): string {
  const predictions = (attempt.payload as { predictions?: { tape: string; result: string; input?: string }[] })
    ?.predictions;
  if (!predictions) return "";
  const index = (attempt.slots ?? []).findIndex((slot) => slot.input === input);
  return predictions[index]?.tape ?? "";
}

function slotResult(attempt: DailyAttemptRow, input: string): string {
  const predictions = (attempt.payload as { predictions?: { tape: string; result: string }[] })
    ?.predictions;
  if (!predictions) return "";
  const index = (attempt.slots ?? []).findIndex((slot) => slot.input === input);
  return predictions[index]?.result ?? "";
}

/**
 * The shareable block: one row per guess, one group of tiles per prediction, no
 * inputs and no tapes — so it teases without spoiling. A guess is several
 * predictions, which is why the header carries a score: without it a row of
 * mostly green tiles reads like a win.
 */
export function shareText(
  date: string,
  attempts: DailyAttemptRow[],
  answerBudget: number,
  solved: boolean,
  usedAnswers: number,
): string {
  const rows = attempts
    .filter((attempt) => attempt.kind === "answer")
    .map((attempt) => ({
      tiles: (attempt.slots ?? [])
        .map((slot) =>
          slot.cellTiles.map((tile) => (tile === "exact" ? "🟩" : "⬛")).join("") +
            (slot.resultTile === "exact" ? "🟨" : "⬛"),
        )
        .join(" "),
      matched: matchedCount(attempt),
      total: (attempt.slots ?? []).length,
    }));
  const best = rows.reduce((max, row) => Math.max(max, row.matched), 0);
  const total = rows[rows.length - 1]?.total ?? 0;
  const header = solved
    ? `DAILY ${date} · ${usedAnswers}/${answerBudget} ✅`
    : `DAILY ${date} · ${best}/${total} predictions ❌`;
  return [header, ...rows.map((row) => row.tiles)].join("\n");
}
