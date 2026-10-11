import { describe, it, expect, afterEach, beforeEach } from "vitest";
import { For } from "solid-js";
import { render } from "solid-js/web";
import DailyGuessGrid, { shareText } from "./DailyGuessGrid";
import DailyTiles from "./DailyTiles";
import type { DailyAttemptRow } from "~/engine/dailyTypes";

const probeRow: DailyAttemptRow = {
  id: "a1",
  kind: "probe",
  createdAt: "2026-10-11T10:00:00Z",
  payload: { input: "1001" },
  accepted: false,
  tape: "1010",
  result: "halt",
  steps: 7,
  cutoff: false,
};

const answerRow: DailyAttemptRow = {
  id: "a2",
  kind: "answer",
  createdAt: "2026-10-11T10:01:00Z",
  payload: { predictions: [{ tape: "1101", result: "halt" }] },
  accepted: false,
  slots: [
    { input: "1011", cellTiles: ["exact", "exact", "exact", "wrong"], resultTile: "exact", matched: false, steps: 8 },
  ],
};

let container: HTMLDivElement;
let dispose: (() => void) | undefined;

function mount(node: () => unknown) {
  dispose = render(node as any, container);
}

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
});

afterEach(() => {
  dispose?.();
  dispose = undefined;
  container.remove();
});

const text = () => container.textContent ?? "";
const classes = () => [...container.querySelectorAll(".retro-daily-cell")].map((el) => el.className);

describe("DailyGuessGrid", () => {
  it("shows a probe as input → tape with its outcome", () => {
    mount(() => (
      <DailyGuessGrid attempts={[probeRow]} slotInputs={["1011"]} answersLeft={3} solved={false} />
    ));
    expect(text()).toContain("PROBE");
    expect(text()).toContain("1001 → 1010");
    expect(text()).toContain("halt");
  });

  it("shows the player's own guess, coloured by the tiles they earned", () => {
    mount(() => (
      <DailyGuessGrid attempts={[answerRow]} slotInputs={["1011"]} answersLeft={2} solved={false} />
    ));
    expect(text()).toContain("GUESS 1");
    expect(text()).toContain("1101");
    const cells = [...container.querySelectorAll(".retro-daily-cell")];
    // 3 of 4 tape cells + the outcome cell are right; the last cell is wrong.
    expect(cells.filter((c) => c.className.includes("exact"))).toHaveLength(4);
    expect(cells.filter((c) => c.className.includes("wrong"))).toHaveLength(1);
  });

  it("sizes one shared column per prediction so the rows line up", () => {
    const twoSlots: DailyAttemptRow = {
      id: "a4",
      kind: "answer",
      createdAt: "2026-10-11T10:03:00Z",
      payload: { predictions: [{ tape: "1100", result: "halt" }, { tape: "11", result: "halt" }] },
      accepted: false,
      slots: [
        { input: "1011", cellTiles: ["exact", "exact", "exact", "exact"], resultTile: "exact", matched: true, steps: 8 },
        { input: "111", cellTiles: ["wrong", "wrong"], resultTile: "exact", matched: false, steps: 9 },
      ],
    };
    mount(() => (
      <DailyGuessGrid attempts={[twoSlots]} slotInputs={["1011", "111"]} answersLeft={1} solved={false} />
    ));
    const grid = container.querySelector<HTMLElement>(".retro-daily-grid")!;
    const columns = grid.style
      .getPropertyValue("--daily-cols")
      .split(" ")
      .filter(Boolean);
    // label | widest group for slot 1 | widest for slot 2 | score. Every row uses
    // the same template, so a separator never jumps between guesses — and a column
    // is never narrower than the tape box that sits under it.
    expect(columns).toEqual(["5rem", "190px", "158px", "3.5rem"]);
  });

  it("renders the row being written inside the board, in its own columns", () => {
    mount(() => (
      <DailyGuessGrid attempts={[]} slotInputs={["1011", "111"]} answersLeft={2} solved={false}>
        <div class="retro-daily-row retro-daily-compose">
          <span class="retro-daily-row-label">PREDICT</span>
          <For each={["1011", "111"]}>
            {(input) => (
              <div class="retro-daily-slot">
                <label class="retro-daily-slot-input" for={`t-${input}`}>{input}</label>
                <input id={`t-${input}`} />
              </div>
            )}
          </For>
          <span />
        </div>
      </DailyGuessGrid>
    ));
    const grid = container.querySelector(".retro-daily-grid")!;
    const compose = container.querySelector(".retro-daily-compose")!;
    // Inside the grid, so it inherits --daily-cols and lines up with the groups.
    expect(grid.contains(compose)).toBe(true);
    expect(compose.querySelectorAll(".retro-daily-slot")).toHaveLength(2);
    expect(text()).toContain("PREDICT");
  });

  it("labels each prediction and scores the row", () => {
    const twoSlots: DailyAttemptRow = {
      id: "a3",
      kind: "answer",
      createdAt: "2026-10-11T10:02:00Z",
      payload: { predictions: [{ tape: "1100", result: "halt" }, { tape: "11", result: "rej" }] },
      accepted: false,
      slots: [
        { input: "1011", cellTiles: ["exact", "exact", "exact", "exact"], resultTile: "exact", matched: true, steps: 8 },
        { input: "111", cellTiles: ["exact", "wrong"], resultTile: "wrong", matched: false, steps: 9 },
      ],
    };
    mount(() => (
      <DailyGuessGrid attempts={[twoSlots]} slotInputs={["1011", "111"]} answersLeft={1} solved={false} />
    ));
    // Each group carries the input it answers, so the runs of cells cannot be
    // mistaken for one long tape. (The open-guess placeholder row repeats the
    // same labels, so look inside the played row.)
    const guessRow = [...container.querySelectorAll(".retro-daily-row")].find((row) =>
      row.textContent?.includes("GUESS"));
    const labels = [...guessRow!.querySelectorAll(".retro-daily-slot-input")].map((el) => el.textContent);
    expect(labels).toEqual(["1011", "111"]);
    const score = guessRow!.querySelector(".retro-daily-score");
    expect(score?.textContent).toBe("1/2");
    expect(score?.getAttribute("aria-label")).toBe("1 of 2 predictions correct");
  });

  it("names the empty input rather than leaving a blank label", () => {
    mount(() => (
      <DailyGuessGrid attempts={[]} slotInputs={["1011", ""]} answersLeft={1} solved={false} />
    ));
    expect([...container.querySelectorAll(".retro-daily-slot-input")].map((el) => el.textContent))
      .toEqual(["1011", "(empty)"]);
  });

  it("leaves placeholders for guesses still available", () => {
    mount(() => (
      <DailyGuessGrid attempts={[answerRow]} slotInputs={["1011", "111"]} answersLeft={2} solved={false} />
    ));
    // Two guesses left × two slots to predict.
    expect(container.querySelectorAll(".retro-daily-cell-empty")).toHaveLength(4);
    expect(container.querySelectorAll(".retro-daily-row")).toHaveLength(3); // 1 played + 2 open
  });

  it("hides the placeholders once cleared", () => {
    mount(() => (
      <DailyGuessGrid attempts={[answerRow]} slotInputs={["1011"]} answersLeft={0} solved />
    ));
    expect(container.querySelectorAll(".retro-daily-cell-empty")).toHaveLength(0);
  });

  it("never reveals the answer's length through an empty row", () => {
    mount(() => (
      <DailyGuessGrid attempts={[]} slotInputs={["1011", "111"]} answersLeft={3} solved={false} />
    ));
    const empties = [...container.querySelectorAll(".retro-daily-cell-empty")];
    // One placeholder per slot input (which the player already knows), and each
    // says "?" — no cells for the unknown tape.
    expect(empties.every((el) => el.textContent === "?")).toBe(true);
    expect(classes().filter((c) => c.includes("exact") || c.includes("wrong"))).toHaveLength(0);
  });
});

describe("DailyTiles", () => {
  it("renders one cell per predicted symbol plus the outcome cell", () => {
    mount(() => (
      <DailyTiles tape="1101" cellTiles={["exact", "exact", "exact", "wrong"]} resultTile="wrong" resultLabel="halt" />
    ));
    expect(container.querySelectorAll(".retro-daily-cell")).toHaveLength(5); // 4 cells + outcome
    expect(text()).toContain("HALT");
  });

  it("shows a blank tape as one space cell rather than nothing", () => {
    mount(() => (
      <DailyTiles tape="" cellTiles={["wrong"]} resultTile="exact" resultLabel="acc" />
    ));
    expect(text()).toContain("␣");
    expect(text()).toContain("ACC");
  });

  it("renders a probe neutrally, with no right/wrong colouring", () => {
    mount(() => (
      <DailyTiles tape="1010" cellTiles={["exact", "exact", "exact", "exact"]} resultTile="exact" resultLabel="halt" neutral />
    ));
    expect(classes().every((c) => !c.includes("exact") && !c.includes("wrong"))).toBe(true);
  });
});

describe("shareText", () => {
  it("formats a solved run with the guess count", () => {
    const out = shareText("2026-10-11", [answerRow], 3, true, 2);
    expect(out.split("\n")[0]).toBe("DAILY 2026-10-11 · 2/3 ✅");
    expect(out).toContain("🟩🟩🟩⬛🟨");
  });

  it("formats an unsolved run with the best score, not a win", () => {
    const out = shareText("2026-10-11", [answerRow], 3, false, 1);
    expect(out.split("\n")[0]).toBe("DAILY 2026-10-11 · 0/1 predictions ❌");
  });

  it("contains no inputs or tapes", () => {
    const out = shareText("2026-10-11", [probeRow, answerRow], 3, false, 1);
    expect(out).not.toContain("1011");
    expect(out).not.toContain("1001");
    expect(out).not.toContain("1101");
    expect(out).not.toContain("PROBE");
  });
});
