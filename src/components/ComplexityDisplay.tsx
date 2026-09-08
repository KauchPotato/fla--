import { Show } from "solid-js";
import type { ComplexityMetrics } from "../engine/simulator";

interface Props {
  complexity?: ComplexityMetrics | null;
}

export function ComplexityDisplay(props: Props) {
  return (
    <Show when={props.complexity}>
      {(c) => (
        <div class="flex gap-3 items-center bg-[#1e1e1e] border border-[#444] text-white px-3 py-1 rounded font-mono text-xs">
          <div>
            <span class="text-gray-400">Time T(n):</span>{" "}
            <span class="text-green-400 font-bold">{c().timeComplexity} steps</span>
          </div>
          <div class="border-l border-gray-600 h-3" />
          <div>
            <span class="text-gray-400">Space S(n):</span>{" "}
            <span class="text-blue-400 font-bold">{c().spaceComplexity} cells</span>
          </div>
          <Show when={c().haltedByStepLimit}>
            <span class="text-red-400 bg-red-950 px-1 py-0.5 rounded text-[10px] border border-red-800">
              Step Limit
            </span>
          </Show>
        </div>
      )}
    </Show>
  );
}
