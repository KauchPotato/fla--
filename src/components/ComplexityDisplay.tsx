import { Show } from "solid-js";
import type { ComplexityMetrics } from "../engine/simulator";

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
            "background-color": "var(--frame-bg)",
            border: "2px solid var(--dark-border)",
            padding: "4px 8px",
            "font-family": "var(--font-retro)",
            "font-size": "9px",
            color: "var(--dark-border)",
          }}
        >
          <span>
            T(n):{" "}
            <span style={{ color: "var(--btn-green)", "font-weight": "bold" }}>
              {c().timeComplexity}
            </span>
          </span>
          <span
            style={{
              width: "1px",
              height: "16px",
              "background-color": "var(--dark-border)",
              opacity: 0.3,
            }}
          />
          <span>
            S(n):{" "}
            <span style={{ color: "var(--btn-blue)", "font-weight": "bold" }}>
              {c().spaceComplexity}
            </span>
          </span>
          <Show when={c().haltedByStepLimit}>
            <span
              style={{
                color: "var(--btn-red)",
                "font-weight": "bold",
                border: "1px solid var(--btn-red)",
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
