import { createMemo, createSignal } from "solid-js";
import { machine } from "../store/machineStore";
import { Parser } from "./tmParser";
import testParser from "../engine/testParser";
import { runTests } from "../engine/marker";
import type { TuringMachine } from "../engine/types";

export default function TestPanel() {
  const [testSource, setTestSource] = createSignal("");
  const [output, setOutput] = createSignal("");

  const tests = createMemo(() => testParser(testSource()));

  function getEngineMachine(): TuringMachine {
    return {
      states: machine.states.map((s) => ({ ...s })),
      transitions: machine.transitions.map((t) => ({ ...t })),
      tape: [],
      inputAlphabet: [...machine.inputAlphabet],
      tapeAlphabet: [...machine.tapeAlphabet],
      variant: machine.variant,
      tapeCount: machine.tapeCount,
    };
  }

  function handleRunTests() {
    const results = runTests(getEngineMachine(), tests());
    setOutput(JSON.stringify(results, null, 2));
  }

  return (
    <div class="flex flex-col h-full bg-white">
      <div class="min-h-0 flex-[2] overflow-hidden flex flex-col">
        <Parser value={testSource()} onChange={setTestSource} />
      </div>

      <div class="flex items-center gap-2 px-3 py-2 bg-[#f1f3f5] border-b border-[#ddd]">
        <button
          class="px-3 py-1.5 bg-[#007bff] text-white border border-[#007bff] rounded cursor-pointer text-[13px] hover:bg-[#0069d9] transition-colors"
          onClick={handleRunTests}
        >
          Run Tests
        </button>
        <span class="text-xs text-[#868e96]">
          {tests().length} test{tests().length !== 1 ? "s" : ""}
        </span>
      </div>

      <div class="flex-1 min-h-0 overflow-y-auto p-2">
        <pre class="text-xs font-mono whitespace-pre-wrap break-words text-[#212529]">
          {output() || "No results yet. Enter tests and click Run Tests."}
        </pre>
      </div>
    </div>
  );
}
