import { For, Show } from "solid-js";
import "./DailyPanel.css";
import type { Tile } from "~/engine/trace";

const LABELS: Record<string, string> = { acc: "ACC", rej: "REJ", halt: "HALT", cut: "CUT" };

/**
 * One predicted tape as a row of tape cells, plus the outcome cell. `neutral`
 * renders a probe's real tape — truth, not a score — so it gets no colours.
 */
export default function DailyTiles(props: {
  tape: string;
  cellTiles: Tile[];
  resultTile: Tile;
  resultLabel: string;
  neutral?: boolean;
}) {
  const cells = () => props.tape.split("");
  return (
    <div class="retro-daily-group">
      <For each={cells()}>
        {(symbol, index) => {
          const tile = () => props.cellTiles[index()] ?? "wrong";
          return (
            <span
              class={`retro-daily-cell${props.neutral ? "" : tile() === "exact" ? " retro-daily-cell-exact" : " retro-daily-cell-wrong"}`}
            >
              {symbol === "" ? "␣" : symbol}
            </span>
          );
        }}
      </For>
      <Show when={cells().length === 0}>
        <span
          class={`retro-daily-cell${props.neutral ? "" : props.cellTiles[0] === "exact" ? " retro-daily-cell-exact" : " retro-daily-cell-wrong"}`}
        >
          ␣
        </span>
      </Show>
      <span
        class={`retro-daily-cell retro-daily-cell-result${props.neutral ? "" : props.resultTile === "exact" ? " retro-daily-cell-exact" : " retro-daily-cell-wrong"}`}
        title={props.neutral ? "outcome" : `outcome ${LABELS[props.resultLabel] ?? props.resultLabel}`}
      >
        {LABELS[props.resultLabel] ?? props.resultLabel ?? "?"}
      </span>
    </div>
  );
}
