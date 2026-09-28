import { For, Show, createEffect, createSignal } from "solid-js";
import type { Configuration } from "../engine/types";
import { machine } from "../store/machineStore";
import { isComputationalVariant } from "../engine/tmUtils";
import { validateComputational } from "../engine/computational";

const MIN_HEIGHT = 90;
const MAX_HEIGHT = 400;
const TAPE_ROW_HEIGHT = 108;

type TapeVisualizerProps = {
  config?: Configuration;
  currentState?: string;
};

export const TapeVisualizer = (props: TapeVisualizerProps) => {
  const [height, setHeight] = createSignal(MIN_HEIGHT);
  const [dragging, setDragging] = createSignal(false);
  let startY = 0;
  let startHeight = MIN_HEIGHT;

  function onResizeStart(e: MouseEvent) {
    e.preventDefault();
    setDragging(true);
    startY = e.clientY;
    startHeight = height();
    document.body.style.cursor = "ns-resize";
    document.body.style.userSelect = "none";
    const onMove = (ev: MouseEvent) => {
      const delta = ev.clientY - startY;
      const newH = Math.min(
        MAX_HEIGHT,
        Math.max(MIN_HEIGHT, startHeight - delta),
      );
      setHeight(newH);
    };
    const onUp = () => {
      setDragging(false);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
    };
    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
  }

  const tapes = () => props.config?.tapes ?? [];
  const multiTape = () => tapes().length > 1;
  const computational = () => isComputationalVariant(machine.variant);
  let lastAutoTapeCount = -1;

  createEffect(() => {
    const count = tapes().length;
    if (count === lastAutoTapeCount) return;
    lastAutoTapeCount = count;
    const targetHeight = count === 0
      ? MIN_HEIGHT
      : Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, count * TAPE_ROW_HEIGHT));
    setHeight(targetHeight);
  });

  const validationErrors = () => {
    if (!computational()) return [];
    return validateComputational({
      states: machine.states,
      transitions: machine.transitions,
      tape: [],
      inputAlphabet: machine.inputAlphabet,
      tapeAlphabet: machine.tapeAlphabet,
      variant: machine.variant,
      tapeCount: machine.tapeCount,
    });
  };

  // Tape content at halt is the machine's answer
  const outputString = () => {
    const tape = props.config?.tapes[0];
    if (!tape) return "";
    let start = 0;
    let end = tape.content.length;
    while (start < end && tape.content[start] === "_") start++;
    while (end > start && tape.content[end - 1] === "_") end--;
    if (start === end) return "␣";
    return tape.content.slice(start, end).join("");
  };

  return (
    <div
      style={{
        "background-color": "var(--surface)",
        "border-left": "3px solid var(--ink)",
        "border-bottom": "3px solid var(--ink)",
        "border-top": "6px solid var(--ink)",
        "font-family": "var(--font-retro)",
        "flex-shrink": 0,
        display: "flex",
        "flex-direction": "column",
      }}
    >
      {/* Header: State badge */}
      <div
        style={{
          display: "flex",
          "align-items": "center",
          "justify-content": "space-between",
          padding: "8px 10px",
          "font-size": "14px",
          color: "var(--text)",
          "background-color": "var(--accent-yellow)",
          "border-bottom": "4px solid var(--ink)",
          "box-shadow": "6px 4px 0 var(--shadow)",
          "flex-shrink": 0,
          cursor: "ns-resize",
        }}
        onMouseDown={onResizeStart}
      >
        <span style={{ "font-weight": "bold", "letter-spacing": "0.5px", color: "white" }}>
          TAPE
        </span>
        <div style={{ display: "flex", "align-items": "center", gap: "8px", flex: 1, "margin-left": "16px" }}>
          <div
            style={{
              flex: 1,
              "min-width": "40px",
              height: "4px",
              "border-top": "2px solid rgba(255,255,255,0.4)",
              "border-bottom": "2px solid rgba(255,255,255,0.4)",
            }}
          />
          <span style={{ "font-weight": "bold", "letter-spacing": "0.5px", color: "white", "font-size": "10px" }}>
            STATE:
          </span>
          <span
          style={{
            "background-color": "var(--surface-light)",
            color: "var(--text-red)",
            padding: "3px 8px",
            "font-size": "10px",
            "letter-spacing": "0.5px",
            "font-weight": "bold",
            border: "2px solid var(--ink)",
            "box-shadow": "inset 3px 3px 0 var(--shadow)",
          }}
        >
          {props.currentState || "q0"}
        </span>
        </div>
      </div>

      <Show when={computational() && validationErrors().length > 0}>
        <div
          style={{
            padding: "4px 10px",
            "font-size": "8px",
            "line-height": "1.6",
            color: "var(--text-red)",
            background: "rgba(210,60,42,0.08)",
            "border-top": "1px solid rgba(210,60,42,0.3)",
            "flex-shrink": 0,
          }}
        >
          {validationErrors().map((e) => (
            <div>{"\u26A0"} {e}</div>
          ))}
        </div>
      </Show>


      {/* Tapes container */}
      <div
        style={{
          height: `${height()}px`,
          "overflow-y": "auto",
          "scrollbar-width": "none",
          padding: "4px 10px 8px 10px",
          display: "flex",
          "flex-direction": "column",
          gap: "6px",
        }}
      >
        <style>{`div::-webkit-scrollbar { display: none; }`}</style>
        <Show
          when={tapes().length > 0}
          fallback={
            <div
              style={{
                flex: 1,
                display: "flex",
                "align-items": "center",
                "justify-content": "center",
                "font-size": "10px",
                color: "var(--text)",
                opacity: 0.5,
              }}
            >
              Run the machine to see the tape
            </div>
          }
        >
          <For each={tapes()}>
            {(tape, i) => {
              const cells = () => {
                const raw = tape.content.length > 0 ? tape.content : ["_"];
                const padded = [...raw];
                while (padded.length < Math.max(15, tape.headIndex + 5)) {
                  padded.push("_");
                }
                return padded;
              };
              return (
                <div>
                  {/* Tape label for multi-tape */}
                  <Show when={multiTape()}>
                    <div
                      style={{
                        "font-size": "8px",
                        color: "var(--text)",
                        "margin-bottom": "2px",
                        "letter-spacing": "0.5px",
                      }}
                    >
                      TAPE {i() + 1}
                    </div>
                  </Show>
                  {/* Tape strip */}
                  <div
                    style={{
                      display: "flex",
                      gap: "3px",
                      "overflow-x": "auto",
                      padding: "12px 4px 6px 4px",
                      "background-color": "var(--tape-strip-bg)",
                      border: "2px solid var(--ink)",
                    }}
                  >
                    <For each={cells()}>
                      {(symbol, index) => {
                        const isHead = () => index() === tape.headIndex;
                        return (
                          <div
                            style={{
                              display: "flex",
                              "flex-direction": "column",
                              "align-items": "center",
                            }}
                          >
                            {/* Head pointer arrow */}
                            <div
                              style={{
                                height: "10px",
                                "margin-bottom": "2px",
                                opacity: isHead() ? 1 : 0,
                                color: "var(--tape-head-gold)",
                                "font-size": "14px",
                                "text-shadow": "1px 1px 0 var(--black)",
                                "line-height": "1",
                              }}
                            >
                              {"\u25BC"}
                            </div>

                            {/* Tape cell */}
                            <div
                              style={{
                                "min-width": "38px",
                                height: "40px",
                                display: "flex",
                                "align-items": "center",
                                "justify-content": "center",
                                "font-family": "var(--font-retro)",
                                "font-size": "14px",
                                "font-weight": "bold",
                                border: "2px solid var(--ink)",
                                "background-color": isHead()
                                  ? "var(--primary-red)"
                                  : "var(--surface)",
                                color: isHead()
                                  ? "white"
                                  : "var(--text)",
                                "text-shadow": isHead()
                                  ? "1px 1px 0 var(--black)"
                                  : "none",
                              }}
                            >
                              {symbol === "_" ? (
                                <span style={{ opacity: 0.4 }}>{"\u2423"}</span>
                              ) : (
                                symbol
                              )}
                            </div>

                            {/* Cell index */}
                            <span
                              style={{
                                "font-family": "var(--font-retro)",
                                "font-size": "8px",
                                "margin-top": "1px",
                                color: "white",
                                "font-weight": isHead() ? "bold" : "normal",
                              }}
                            >
                              {index()}
                            </span>
                          </div>
                        );
                      }}
                    </For>
                  </div>
                </div>
              );
            }}
          </For>
        </Show>
      </div>

      {/* Output strip: tape content at halt is the machine's answer */}
      <Show when={computational() && props.config?.halted}>
        <div
          style={{
            padding: "6px 10px",
            "font-size": "9px",
            color: "var(--text-green)",
            background: "rgba(77,154,56,0.12)",
            "border-top": "2px solid var(--accept-green)",
            "flex-shrink": 0,
            "letter-spacing": "0.5px",
            display: "flex",
            "align-items": "center",
            gap: "8px",
          }}
        >
          <span style={{ "font-weight": "bold" }}>OUTPUT:</span>
          <span
            style={{
              color: "var(--btn-green, #4d9a38)",
              "font-weight": "bold",
              "word-break": "break-all",
            }}
          >
            {outputString()}
          </span>
        </div>
      </Show>
    </div>
  );
};
