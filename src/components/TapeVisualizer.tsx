import { For, Show, createMemo, createSignal } from "solid-js";
import type { Configuration } from "../engine/types";

const retroFont = "'Press Start 2P', monospace";
const darkBorder = "var(--dark-border, #4a3018)";
const panelBg = "var(--panel-bg, #f5e8c9)";
const frameBg = "var(--frame-bg, #e3d3b5)";
const activeRed = "var(--active-red, #c84630)";
const tapeStripBg = "#3b2412";
const tapeCellBg = "#f8ead0";

const MIN_HEIGHT = 90;  // ~1 tape
const MAX_HEIGHT = 400; // ~4 tapes

type TapeVisualizerProps = {
  config?: Configuration;
  currentState?: string;
};

export const TapeVisualizer = (props: TapeVisualizerProps) => {
  const [height, setHeight] = createSignal(MIN_HEIGHT);
  let scrollRef: HTMLDivElement | undefined;
  let resizing = false;
  let startY = 0;
  let startHeight = 0;

  const tapes = createMemo(() => {
    if (!props.config) return [];
    return props.config.tapes;
  });

  const stateLabel = createMemo(() => {
    return props.currentState || props.config?.stateId || "q0";
  });

  function onResizeStart(e: MouseEvent) {
    e.preventDefault();
    resizing = true;
    startY = e.clientY;
    startHeight = height();
    document.body.style.cursor = "ns-resize";
    document.body.style.userSelect = "none";

    const onMove = (ev: MouseEvent) => {
      if (!resizing) return;
      const delta = ev.clientY - startY;
      const newH = Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, startHeight - delta));
      setHeight(newH);
    };

    const onUp = () => {
      resizing = false;
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
    };

    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
  }

  return (
    <div
      style={{
        "background-color": frameBg,
        border: `3px solid ${darkBorder}`,
        padding: "8px 10px",
        "font-family": retroFont,
        "flex-shrink": 0,
      }}
    >
      {/* Header: State badge */}
      <div
        style={{
          display: "flex",
          "align-items": "center",
          "justify-content": "space-between",
          "margin-bottom": "6px",
          "font-size": "10px",
          color: darkBorder,
        }}
      >
        <span style={{ "font-weight": "bold", "letter-spacing": "0.5px" }}>TAPE</span>
        <span
          style={{
            "background-color": darkBorder,
            color: panelBg,
            padding: "3px 8px",
            "font-size": "10px",
            "letter-spacing": "0.5px",
          }}
        >
          {stateLabel()}
        </span>
      </div>

      {/* Resize handle - top edge */}
      <Show when={tapes().length > 0}>
        <div
          onMouseDown={onResizeStart}
          style={{
            height: "6px",
            "margin-bottom": "4px",
            "background-color": darkBorder,
            cursor: "ns-resize",
            "border-radius": "2px",
            opacity: 0.6,
            transition: "opacity 0.15s",
          }}
          onMouseEnter={(e) => { e.currentTarget.style.opacity = "1"; }}
          onMouseLeave={(e) => { e.currentTarget.style.opacity = "0.6"; }}
        />
      </Show>

      <Show
        when={tapes().length > 0}
        fallback={
          <div
            style={{
              "text-align": "center",
              padding: "12px",
              "font-size": "9px",
              color: darkBorder,
              opacity: 0.5,
            }}
          >
            Run the machine to see tape contents
          </div>
        }
      >
        <div
          ref={scrollRef}
          style={{
            display: "flex",
            "flex-direction": "column",
            gap: "8px",
            height: `${height()}px`,
            "overflow-y": "auto",
            "scrollbar-width": "none",
            "-ms-overflow-style": "none",
          }}
        >
          <style>{`div::-webkit-scrollbar { display: none; }`}</style>
          <For each={tapes()}>
            {(tape, tapeIndex) => {
              const cells = createMemo(() => {
                const raw = tape.content && tape.content.length > 0 ? tape.content : ["_"];
                const padded = [...raw];
                while (padded.length < Math.max(15, tape.headIndex + 5)) {
                  padded.push("_");
                }
                return padded;
              });

              return (
                <div>
                  {/* Tape label for multi-tape */}
                  <Show when={tapes().length > 1}>
                    <div
                      style={{
                        "font-size": "8px",
                        color: darkBorder,
                        "margin-bottom": "3px",
                        "font-weight": "bold",
                      }}
                    >
                      TAPE {tapeIndex() + 1}
                    </div>
                  </Show>

                  {/* Tape strip */}
                  <div
                    style={{
                      display: "flex",
                      gap: "3px",
                      "overflow-x": "auto",
                      padding: "16px 6px 8px 6px",
                      "background-color": tapeStripBg,
                      border: `3px solid ${darkBorder}`,
                    }}
                  >
                    <For each={cells()}>
                      {(symbol, index) => {
                        const isHead = () => index() === tape.headIndex;
                        return (
                          <div style={{ display: "flex", "flex-direction": "column", "align-items": "center" }}>
                            {/* Head pointer arrow */}
                            <div
                              style={{
                                height: "10px",
                                "margin-bottom": "2px",
                                opacity: isHead() ? 1 : 0,
                                color: "#ffd700",
                                "font-size": "16px",
                                "text-shadow": "1px 1px 0 #000",
                                "line-height": "1",
                              }}
                            >
                              {"\u25BC"}
                            </div>

                            {/* Tape cell */}
                            <div
                              style={{
                                "min-width": "44px",
                                height: "46px",
                                display: "flex",
                                "align-items": "center",
                                "justify-content": "center",
                                "font-family": retroFont,
                                "font-size": "16px",
                                "font-weight": "bold",
                                border: `3px solid ${darkBorder}`,
                                "background-color": isHead() ? activeRed : tapeCellBg,
                                color: isHead() ? "white" : darkBorder,
                                "text-shadow": isHead() ? "1px 1px 0 #000" : "none",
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
                                "font-family": retroFont,
                                "font-size": "9px",
                                "margin-top": "2px",
                                color: isHead() ? "#ffd700" : "rgba(248,234,208,0.4)",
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
        </div>
      </Show>
    </div>
  );
};
