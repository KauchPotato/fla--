import { createSignal, createMemo, For } from "solid-js";
import { run } from "../engine/simulator";
import { ComplexityPlot, type TestResultData } from "./ComplexityPlot";

interface ComplexityPanelProps {
  toEngineMachine?: () => any;
}

export function ComplexityPanel(props: ComplexityPanelProps) {
  const [testInputs, setTestInputs] = createSignal("1\n11\n111\n1111\n11111");

  const results = createMemo<TestResultData[]>(() => {
    const lines = testInputs()
      .split("\n")
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    const engineMachine = typeof props.toEngineMachine === "function" ? props.toEngineMachine() : null;

    return lines.map((input) => {
      const res = engineMachine ? run(engineMachine as any, input) : null;
      return {
        input,
        n: input.length,
        complexity: res?.complexity ?? {
          timeComplexity: 0,
          spaceComplexity: 0,
          spacePerTape: [],
          haltedByStepLimit: false,
        },
      };
    });
  });

  return (
    <div class="flex flex-col h-full gap-3 p-3 bg-[#252526] text-white font-mono text-xs overflow-y-auto">
      <div>
        <label class="block mb-1 text-gray-300 font-bold">
          Test Case Inputs (one per line):
        </label>
        <textarea
          class="w-full h-24 p-2 bg-[#1e1e1e] border border-[#444] rounded text-white font-mono text-xs focus:outline-none focus:border-blue-500"
          value={testInputs()}
          onInput={(e) => setTestInputs(e.currentTarget.value)}
          placeholder="Enter input strings..."
        />
      </div>

      <ComplexityPlot data={results()} />

      <div class="mt-2 border border-[#444] rounded bg-[#1e1e1e] overflow-hidden">
        <table class="w-full text-left border-collapse text-xs">
          <thead>
            <tr class="bg-[#2d2d2d] border-b border-[#444] text-gray-400">
              <th class="p-2">Input</th>
              <th class="p-2">Length (n)</th>
              <th class="p-2">Time T(n)</th>
              <th class="p-2">Space S(n)</th>
            </tr>
          </thead>
          <tbody>
            <For each={results()}>
              {(r) => (
                <tr class="border-b border-[#333] hover:bg-[#2a2a2a]">
                  <td class="p-2 font-bold text-gray-200">{r.input || "ε"}</td>
                  <td class="p-2 text-gray-400">{r.n}</td>
                  <td class="p-2 text-green-400">{r.complexity.timeComplexity} steps</td>
                  <td class="p-2 text-blue-400">{r.complexity.spaceComplexity} cells</td>
                </tr>
              )}
            </For>
          </tbody>
        </table>
      </div>
    </div>
  );
}