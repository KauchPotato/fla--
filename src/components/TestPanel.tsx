import { createMemo, createSignal, For, Show } from "solid-js";
import { machine } from "../store/machineStore";
import { Parser } from "./tmParser";
import testParser from "../engine/testParser";
import { runTests } from "../engine/marker";
import type { TestResult } from "../engine/marker";
import type { TuringMachine } from "../engine/types";

type TestPanelProps = {
  onPlayTest: (input: string, cutoff: number) => void;
};

export default function TestPanel(props: TestPanelProps) {
  const [testSource, setTestSource] = createSignal("");
  const [output, setOutput] = createSignal<TestResult[]>([]);

  const tests = createMemo(() => testParser(testSource()));

  const passedCount = createMemo(() => output().filter((r) => r.passed).length);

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
    setOutput(results);
  }

  return (
    <section class="flex flex-col h-full bg-white">
      <div class="min-h-0 flex-[2] overflow-hidden flex flex-col">
        <Parser value={testSource()} onChange={setTestSource} />
      </div>

      <div class="flex items-center gap-2 px-3 py-2 bg-[#f1f3f5] border-b border-[#ddd]">
        <button
          type="button"
          class="px-3 py-1.5 bg-[#007bff] text-white border border-[#007bff] rounded cursor-pointer text-[13px] hover:bg-[#0069d9] transition-colors"
          onClick={handleRunTests}
        >
          Run Tests
        </button>
        <output class="text-xs text-[#868e96]">
          {tests().length} test{tests().length !== 1 ? "s" : ""}
          <Show when={output().length > 0}>
            {" — "}
            <span
              class={
                passedCount() === output().length
                  ? "text-[#28a745]"
                  : "text-[#dc3545]"
              }
            >
              {passedCount()}/{output().length} passed
            </span>
          </Show>
        </output>
      </div>

      <div
        class="flex-1 min-h-0 overflow-y-auto p-2 space-y-2"
        aria-label="Test results"
      >
        <Show
          when={output().length > 0}
          fallback={
            <p class="text-center text-[#868e96] text-sm py-8 m-0">
              No results yet. Enter tests and click Run Tests.
            </p>
          }
        >
          <ol class="list-none m-0 p-0 space-y-2">
            <For each={output()}>
              {(result, i) => (
                <li>
                  <article
                    class={`border rounded p-3 flex gap-3 ${
                      result.passed
                        ? "border-[#28a745] bg-[#d4edda]"
                        : "border-[#dc3545] bg-[#f8d7da]"
                    }`}
                  >
                    <div class="flex-1 min-w-0">
                      <header class="flex items-center gap-2">
                        <h3
                          class={`text-sm font-semibold m-0 ${
                            result.passed ? "text-[#155724]" : "text-[#721c24]"
                          }`}
                        >
                          {result.passed ? "✓" : "✗"}{" "}
                          {result.title || result.testId}
                        </h3>
                        <span class="text-xs px-1.5 py-0.5 rounded bg-black/10 text-[#495057]">
                          {result.reason}
                        </span>
                      </header>

                      <dl class="text-xs mt-2 flex flex-wrap gap-x-4 gap-y-1">
                        <div class="flex items-baseline gap-1">
                          <dt class="text-[#6c757d]">Expected:</dt>
                          <dd class="m-0">
                            {result.expectedTape.join("") || "(empty)"}
                            <span class="ml-1 text-[#868e96]">
                              ({result.expectedResult})
                            </span>
                          </dd>
                        </div>
                        <div class="flex items-baseline gap-1">
                          <dt class="text-[#6c757d]">Actual:</dt>
                          <dd class="m-0">
                            {result.actualTape.join("") || "(empty)"}
                            <span class="ml-1 text-[#868e96]">
                              ({result.actualResult})
                            </span>
                          </dd>
                        </div>
                        <div class="flex items-baseline gap-1">
                          <dt class="text-[#6c757d]">Final state:</dt>
                          <dd class="m-0">
                            {result.finalStateName || "(none)"}
                          </dd>
                        </div>
                      </dl>
                    </div>
                    <button
                      type="button"
                      class="self-stretch shrink-0 px-3 text-xs rounded border border-[#6c757d] text-[#495057] bg-white cursor-pointer hover:bg-[#f1f3f5] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                      title="view run in simulator"
                      aria-label={`Play back ${result.title || result.testId}`}
                      disabled={!tests()[i()]}
                      onClick={() => {
                        const test = tests()[i()];
                        if (test) props.onPlayTest(test.input, test.cutoff);
                      }}
                    >
                      ▶ Play
                    </button>
                  </article>
                </li>
              )}
            </For>
          </ol>
        </Show>
      </div>
    </section>
  );
}
