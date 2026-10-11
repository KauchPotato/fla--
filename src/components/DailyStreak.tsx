import { For, Show, createMemo } from "solid-js";
import "./DailyPanel.css";
import type { DailyHistoryEntry } from "~/engine/dailyTypes";

/**
 * Streak plus a pixel heatmap of the recent calendar. The streak belongs to this
 * browser, which is stated out loud rather than hidden — it is the honest price
 * of not needing an account to play.
 */
export default function DailyStreak(props: {
  current: number;
  best: number;
  history: DailyHistoryEntry[];
}) {
  const cells = createMemo(() => [...props.history].reverse().slice(-105));

  return (
    <div class="pixel-panel" style={{ "margin-top": "18px" }}>
      <h3 class="panel-title">YOUR RUN</h3>
      <div class="flex items-center gap-3 flex-wrap">
        <span class="retro-daily-streak" aria-label={`Current streak: ${props.current} days`}>
          x{props.current}
        </span>
        <span class="retro-daily-status">BEST {props.best}</span>
      </div>

      <Show when={cells().length > 0}>
        <div class="retro-daily-heatmap" role="img" aria-label="One square per scheduled puzzle, newest on the right">
          <For each={cells()}>
            {(entry) => (
              <span
                class={`retro-daily-heat-cell ${
                  entry.solved
                    ? "retro-daily-heat-solved"
                    : entry.answersUsed > 0
                      ? "retro-daily-heat-played"
                      : "retro-daily-heat-missed"
                }`}
                title={`${entry.date} — ${
                  entry.solved ? "cleared" : entry.answersUsed > 0 ? `used ${entry.answersUsed} guesses` : "not played"
                }`}
              />
            )}
          </For>
        </div>
      </Show>

      <p class="retro-daily-hint" style={{ "margin-top": "8px" }}>
        Your streak lives in this browser. Sign-in is only needed to publish a
        puzzle.
      </p>
    </div>
  );
}
