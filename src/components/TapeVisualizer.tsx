import { For, Show, createSignal } from "solid-js";
import type { Configuration } from "../engine/types";
import { machine } from "../store/machineStore";

const MIN_HEIGHT = 90;
const MAX_HEIGHT = 400;

type TapeVisualizerProps = {
  config?: Configuration;
  currentState?: string;
};

export const TapeVisualizer = (props: TapeVisualizerProps) => {
  const [height, setHeight] = createSignal(MIN_HEIGHT);
  let startY = 0;
  let startHeight = MIN_HEIGHT;

  function onResizeStart(e: MouseEvent) {
    e.preventDefault();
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

  return (
    <div
      style={{
        "background-color": "var(--frame-bg)",
        border: "3px solid var(--dark-border)",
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
          "font-size": "10px",
          color: "var(--dark-border)",
          "flex-shrink": 0,
        }}
      >
        <span style={{ "font-weight": "bold", "letter-spacing": "0.5px" }}>
          TAPE
        </span>
        <span
          style={{
            "background-color": "var(--dark-border)",
            color: "var(--panel-bg)",
            padding: "3px 8px",
            "font-size": "10px",
            "letter-spacing": "0.5px",
          }}
        >
          {props.currentState || "q0"}
        </span>
      </div>

      {/* Resize handle (top edge) */}
      <div
        style={{
          height: "6px",
          "background-color": "var(--dark-border)",
          cursor: "ns-resize",
          "flex-shrink": 0,
          opacity: 0.5,
        }}
        onMouseDown={onResizeStart}
      />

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
                color: "var(--dark-border)",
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
                        color: "var(--dark-border)",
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
                      border: "2px solid var(--dark-border)",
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
                                "text-shadow": "1px 1px 0 #000",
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
                                border: "2px solid var(--dark-border)",
                                "background-color": isHead()
                                  ? "var(--active-red)"
                                  : "var(--tape-cell-bg)",
                                color: isHead()
                                  ? "white"
                                  : "var(--dark-border)",
                                "text-shadow": isHead()
                                  ? "1px 1px 0 #000"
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
                                color: isHead()
                                  ? "var(--tape-head-gold)"
                                  : "rgba(248,234,208,0.4)",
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
    </div>
  );
};
