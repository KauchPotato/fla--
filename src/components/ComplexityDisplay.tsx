import { Show } from "solid-js";
import type { ComplexityMetrics } from "../engine/simulator";

const retroFont = "'Press Start 2P', monospace";
const darkBorder = "var(--dark-border, #4a3018)";
const frameBg = "var(--frame-bg, #e3d3b5)";
const btnGreen = "var(--btn-green, #4d9a38)";
const btnBlue = "var(--btn-blue, #376ec0)";

interface Props {
  complexity?: ComplexityMetrics | null;
}

export function ComplexityDisplay(props: Props) {
  return (
    <Show when={props.complexity}>
      {(c) => (
        <div
          style={{
            display: "flex",
            gap: "8px",
            "align-items": "center",
            "background-color": frameBg,
            border: `2px solid ${darkBorder}`,
            padding: "4px 8px",
            "font-family": retroFont,
            "font-size": "9px",
            color: darkBorder,
          }}
        >
          <span>
            T(n):{" "}
            <span style={{ color: btnGreen, "font-weight": "bold" }}>
              {c().timeComplexity}
            </span>
          </span>
          <span
            style={{
              width: "1px",
              height: "16px",
              "background-color": darkBorder,
              opacity: 0.3,
            }}
          />
          <span>
            S(n):{" "}
            <span style={{ color: btnBlue, "font-weight": "bold" }}>
              {c().spaceComplexity}
            </span>
          </span>
          <Show when={c().haltedByStepLimit}>
            <span
              style={{
                color: "var(--btn-red, #d23c2a)",
                "font-weight": "bold",
                border: "1px solid var(--btn-red, #d23c2a)",
                padding: "1px 4px",
                "font-size": "8px",
              }}
            >
              LIMIT
            </span>
          </Show>
        </div>
      )}
    </Show>
  );
}
