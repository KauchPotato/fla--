import { For, createMemo } from "solid-js";

const retroFont = "'Press Start 2P', monospace";
const darkBorder = "var(--dark-border, #4a3018)";
const panelBg = "var(--panel-bg, #f5e8c9)";
const frameBg = "var(--frame-bg, #e3d3b5)";
const activeRed = "var(--active-red, #c84630)";
const tapeStripBg = "#3b2412";
const tapeCellBg = "#f8ead0";

type TapeVisualizerProps = {
  content: string[];
  headIndex: number;
  currentState: string;
};

export const TapeVisualizer = (props: TapeVisualizerProps) => {
  const cells = createMemo(() => {
    const raw = props.content && props.content.length > 0 ? props.content : ["_"];
    const padded = [...raw];
    while (padded.length < Math.max(15, props.headIndex + 5)) {
      padded.push("_");
    }
    return padded;
  });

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
          {props.currentState || "q0"}
        </span>
      </div>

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
            const isHead = () => index() === props.headIndex;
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
};
