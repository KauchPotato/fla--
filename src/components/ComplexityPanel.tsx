import { createMemo, Show, For } from "solid-js";
import { run } from "../engine/simulator";
import { toEngineMachine } from "./Editor";
import { ComplexityPlot, type TestResultData } from "./ComplexityPlot";
import type { TestCase } from "./TestModal";

interface ComplexityPanelProps {
  testCases: TestCase[];
  singleInput: string;
}

export function ComplexityPanel(props: ComplexityPanelProps) {
  const results = createMemo<TestResultData[]>(() => {
    const engineMachine = toEngineMachine();

    // If test cases exist, use them
    if (props.testCases.length > 0) {
      return props.testCases.map((tc) => {
        const res = run(engineMachine, tc.input);
        return {
          input: tc.input,
          n: tc.input.length,
          complexity: res.complexity,
        };
      });
    }

    // Otherwise, use the single input
    const input = props.singleInput;
    if (!input && !engineMachine.states.length) return [];
    const res = run(engineMachine, input || "");
    return [
      {
        input: input || "\u03B5",
        n: input.length,
        complexity: res.complexity,
      },
    ];
  });

  return (
    <div
      class="flex flex-col h-full overflow-hidden"
      style={{ "background-color": "var(--bg)" }}
    >
      <Show
        when={results().length > 0}
      >
        <div class="flex-1 min-h-0 overflow-y-auto flex flex-col gap-3 p-3">
          <ComplexityPlot data={results()} />

          {/* Results table */}
          <div
            style={{
              border: "3px solid var(--ink)",
              "background-color": "var(--frame-bg)",
              overflow: "hidden",
            }}
          >
            <table
              style={{
                width: "100%",
                "border-collapse": "collapse",
                "font-family": "var(--font-retro)",
                "font-size": "10px",
                color: "var(--text)",
              }}
            >
              <thead>
                <tr
                  style={{
                    "background-color": "var(--primary-red)",
                    "border-bottom": "2px solid var(--ink)",
                    color: "white",
                    "text-shadow": "1px 1px 0 var(--black)",
                  }}
                >
                  <th style={{ padding: "8px 10px", "text-align": "left" }}>
                    INPUT
                  </th>
                  <th style={{ padding: "8px 10px", "text-align": "left", "border-left": "2px solid var(--ink)" }}>
                    LENGTH
                  </th>
                  <th style={{ padding: "8px 10px", "text-align": "left", "border-left": "2px solid var(--ink)" }}>
                    TIME T(n)
                  </th>
                  <th style={{ padding: "8px 10px", "text-align": "left", "border-left": "2px solid var(--ink)" }}>
                    SPACE S(n)
                  </th>
                </tr>
              </thead>
              <tbody>
                <For each={results()}>
                  {(r) => (
                    <tr
                      style={{
                        "border-bottom": "1px solid rgba(74,48,24,0.15)",
                        "background-color": "var(--surface-light)",
                      }}
                    >
                      <td
                        style={{ padding: "8px 10px", "font-weight": "bold" }}
                      >
                        {r.input || "\u03B5"}
                      </td>
                      <td style={{ padding: "8px 10px", opacity: 0.7, "border-left": "2px solid var(--ink)" }}>
                        {r.n}
                      </td>
                      <td
                        style={{
                          padding: "8px 10px",
                          color: "var(--text-green)",
                          "font-weight": "bold",
                          "border-left": "2px solid var(--ink)",
                        }}
                      >
                        {r.complexity.timeComplexity} steps
                      </td>
                      <td
                        style={{
                          padding: "8px 10px",
                          color: "var(--text-blue)",
                          "font-weight": "bold",
                          "border-left": "2px solid var(--ink)",
                        }}
                      >
                        {r.complexity.spaceComplexity} cells
                      </td>
                    </tr>
                  )}
                </For>
              </tbody>
            </table>
          </div>
        </div>
      </Show>
    </div>
  );
}
