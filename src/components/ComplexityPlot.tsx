import { createMemo, For, Show } from "solid-js";
import type { ComplexityMetrics } from "../engine/simulator";

const retroFont = "'Press Start 2P', monospace";
const darkBorder = "var(--dark-border, #4a3018)";
const panelBg = "var(--panel-bg, #f5e8c9)";
const frameBg = "var(--frame-bg, #e3d3b5)";
const btnGreen = "var(--btn-green, #4d9a38)";
const btnBlue = "var(--btn-blue, #376ec0)";

export interface TestResultData {
  input: string;
  n: number;
  complexity: ComplexityMetrics;
}

interface Props {
  data: TestResultData[];
}

export function ComplexityPlot(props: Props) {
  const width = 450;
  const height = 220;
  const padding = 35;

  const maxN = createMemo(() => Math.max(...props.data.map((d) => d.n), 1));
  const maxTime = createMemo(() =>
    Math.max(...props.data.map((d) => d.complexity.timeComplexity), 1),
  );
  const maxSpace = createMemo(() =>
    Math.max(...props.data.map((d) => d.complexity.spaceComplexity), 1),
  );
  const maxY = createMemo(() => Math.max(maxTime(), maxSpace(), 5));

  const points = createMemo(() => {
    return props.data.map((d, index) => {
      const x =
        padding +
        (index / Math.max(props.data.length - 1, 1)) * (width - 2 * padding);
      const timeY =
        height -
        padding -
        (d.complexity.timeComplexity / maxY()) * (height - 2 * padding);
      const spaceY =
        height -
        padding -
        (d.complexity.spaceComplexity / maxY()) * (height - 2 * padding);
      return { ...d, x, timeY, spaceY };
    });
  });

  const timePath = createMemo(() =>
    points()
      .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.timeY}`)
      .join(" "),
  );

  const spacePath = createMemo(() =>
    points()
      .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.spaceY}`)
      .join(" "),
  );

  return (
    <div
      style={{
        border: `3px solid ${darkBorder}`,
        "background-color": "white",
        padding: "10px",
      }}
    >
      {/* Header */}
      <div
        style={{
          display: "flex",
          "justify-content": "space-between",
          "align-items": "center",
          "margin-bottom": "8px",
          "font-family": retroFont,
          "font-size": "10px",
          color: darkBorder,
        }}
      >
        <span style={{ "font-weight": "bold" }}>COMPLEXITY PLOT</span>
        <div style={{ display: "flex", gap: "12px" }}>
          <span style={{ color: btnGreen, "font-weight": "bold" }}>
            {"\u25CF"} TIME T(n)
          </span>
          <span style={{ color: btnBlue, "font-weight": "bold" }}>
            {"\u25CF"} SPACE S(n)
          </span>
        </div>
      </div>

      <Show
        when={props.data.length > 0}
        fallback={
          <div
            style={{
              "font-family": retroFont,
              "font-size": "10px",
              color: darkBorder,
              opacity: 0.5,
              padding: "24px",
              "text-align": "center",
            }}
          >
            No test cases to plot
          </div>
        }
      >
        <svg
          width="100%"
          height={height}
          viewBox={`0 0 ${width} ${height}`}
          style={{ overflow: "visible" }}
        >
          {/* Grid background */}
          <rect
            x={padding}
            y={padding}
            width={width - 2 * padding}
            height={height - 2 * padding}
            fill={frameBg}
            opacity={0.3}
          />

          {/* Axes */}
          <line
            x1={padding}
            y1={height - padding}
            x2={width - padding}
            y2={height - padding}
            stroke={darkBorder}
            stroke-width="2"
          />
          <line
            x1={padding}
            y1={padding}
            x2={padding}
            y2={height - padding}
            stroke={darkBorder}
            stroke-width="2"
          />

          {/* Time Line */}
          <path
            d={timePath()}
            fill="none"
            stroke={btnGreen}
            stroke-width="2.5"
          />
          {/* Space Line */}
          <path
            d={spacePath()}
            fill="none"
            stroke={btnBlue}
            stroke-width="2.5"
          />

          {/* Data Points */}
          <For each={points()}>
            {(p) => (
              <>
                <circle
                  cx={p.x}
                  cy={p.timeY}
                  r="5"
                  fill={btnGreen}
                  stroke={darkBorder}
                  stroke-width="1"
                />
                <circle
                  cx={p.x}
                  cy={p.spaceY}
                  r="5"
                  fill={btnBlue}
                  stroke={darkBorder}
                  stroke-width="1"
                />
                <text
                  x={p.x}
                  y={height - 10}
                  fill={darkBorder}
                  font-size="11"
                  font-family={retroFont}
                  text-anchor="middle"
                >
                  n={p.n}
                </text>
              </>
            )}
          </For>
        </svg>
      </Show>
    </div>
  );
}
