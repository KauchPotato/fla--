import { For, Show, createMemo } from "solid-js";
import "./DailyPanel.css";
import DailyTiles from "./DailyTiles";
import type { DailyAttemptRow } from "~/engine/dailyTypes";

/**
 * The rows you have already played, redrawn from the server's log every time the
 * page loads — so a reload, a second tab or coming back at lunch all show the
 * same board. Remaining guesses appear as dashed placeholders; deliberately no
 * cells, because the number of cells would leak the length of the answer.
 */
export default function DailyGuessGrid(props: {
  attempts: DailyAttemptRow[];
  slotInputs: string[];
  answersLeft: number;
  solved: boolean;
}) {
  const answerRows = createMemo(() => props.attempts.filter((a) => a.kind === "answer"));

  return (
    <div class="retro-daily-grid" aria-label="Your guesses so far">
      <For each={props.attempts}>
        {(attempt) =>
          attempt.kind === "probe" ? (
            <div class="retro-daily-row">
              <span class="retro-daily-row-label">PROBE</span>
              <span class="retro-daily-probe-tape">
                {(attempt.payload as { input?: string })?.input ?? ""} → {attempt.tape ?? ""}
              </span>
              <span class="retro-daily-cell retro-daily-cell-result">
                {attempt.result ?? "?"}
              </span>
            </div>
          ) : (
            <div class="retro-daily-row">
              <span class="retro-daily-row-label">
                GUESS {answerRows().indexOf(attempt) + 1}
              </span>
              <For each={attempt.slots ?? []}>
                {(slot) => (
                  <DailyTiles
                    tape={slotTape(attempt, slot.input)}
                    cellTiles={slot.cellTiles}
                    resultTile={slot.resultTile}
                    resultLabel={slotResult(attempt, slot.input)}
                  />
                )}
              </For>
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
                  <span class="retro-daily-cell retro-daily-cell-empty" title={`input ${input || "(empty)"}`}>
                    ?
                  </span>
                )}
              </For>
            </div>
          )}
        </For>
      </Show>
    </div>
  );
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
 * The shareable block: one tile per cell per guess, no inputs, no tapes, so it
 * teases without spoiling. Copy-paste straight into a chat.
 */
export function shareText(
  date: string,
  attempts: DailyAttemptRow[],
  answerBudget: number,
  solved: boolean,
  usedAnswers: number,
): string {
  const header = solved
    ? `DAILY ${date} · ${usedAnswers}/${answerBudget} ✅`
    : `DAILY ${date} · X/${answerBudget} ❌`;
  const rows = attempts
    .filter((attempt) => attempt.kind === "answer")
    .map((attempt) =>
      (attempt.slots ?? [])
        .map((slot) =>
          slot.cellTiles.map((tile) => (tile === "exact" ? "🟩" : "⬛")).join("") +
          (slot.resultTile === "exact" ? "🟨" : "⬛"),
        )
        .join(" "),
    );
  return [header, ...rows].join("\n");
}
