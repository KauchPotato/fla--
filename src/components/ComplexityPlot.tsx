import { createMemo, For, Show } from "solid-js";
import type { ComplexityMetrics } from "../engine/simulator";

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
  const maxTime = createMemo(() => Math.max(...props.data.map((d) => d.complexity.timeComplexity), 1));
  const maxSpace = createMemo(() => Math.max(...props.data.map((d) => d.complexity.spaceComplexity), 1));
  const maxY = createMemo(() => Math.max(maxTime(), maxSpace(), 5));

  const points = createMemo(() => {
    return props.data.map((d, index) => {
      const x = padding + (index / Math.max(props.data.length - 1, 1)) * (width - 2 * padding);
      const timeY = height - padding - (d.complexity.timeComplexity / maxY()) * (height - 2 * padding);
      const spaceY = height - padding - (d.complexity.spaceComplexity / maxY()) * (height - 2 * padding);
      return { ...d, x, timeY, spaceY };
    });
  });

  const timePath = createMemo(() =>
    points().map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.timeY}`).join(" ")
  );

  const spacePath = createMemo(() =>
    points().map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.spaceY}`).join(" ")
  );

  return (
    <div class="bg-[#1e1e1e] border border-[#444] rounded p-3 text-white font-mono text-xs">
      <div class="flex justify-between items-center mb-2">
        <span class="font-bold text-gray-200">Complexity Plot (T(n) & S(n))</span>
        <div class="flex gap-4">
          <span class="text-green-400 font-semibold">● Time T(n)</span>
          <span class="text-blue-400 font-semibold">● Space S(n)</span>
        </div>
      </div>

      <Show when={props.data.length > 0} fallback={<div class="text-gray-500 py-8 text-center">No test cases to plot</div>}>
        <svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} class="overflow-visible">
          {/* Grid lines */}
          <line x1={padding} y1={height - padding} x2={width - padding} y2={height - padding} stroke="#555" stroke-width="1" />
          <line x1={padding} y1={padding} x2={padding} y2={height - padding} stroke="#555" stroke-width="1" />

          {/* Time Line */}
          <path d={timePath()} fill="none" stroke="#4ade80" stroke-width="2" />
          {/* Space Line */}
          <path d={spacePath()} fill="none" stroke="#60a5fa" stroke-width="2" />

          {/* Data Points */}
          <For each={points()}>
            {(p) => (
              <>
                <circle cx={p.x} cy={p.timeY} r="4" fill="#4ade80" />
                <circle cx={p.x} cy={p.spaceY} r="4" fill="#60a5fa" />
                <text x={p.x} y={height - 10} fill="#aaa" font-size="10" text-anchor="middle">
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
