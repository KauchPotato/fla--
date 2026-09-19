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
      style={{ "background-color": "var(--editor-panel-bg)" }}
    >
      {/* Title bar */}
      <div
        style={{
          "background-color": "var(--dark-border)",
          color: "#f5e8c9",
          padding: "8px 12px",
          "font-family": "var(--font-retro)",
          "font-size": "12px",
          "letter-spacing": "1px",
          display: "flex",
          "justify-content": "space-between",
          "align-items": "center",
          "flex-shrink": 0,
          "text-shadow": "1px 1px 0 #000",
        }}
      >
        <span>COMPLEXITY</span>
        <span style={{ "font-size": "9px", opacity: 0.7 }}>
          T(n) &amp; S(n) analysis
        </span>
      </div>

      <Show
        when={results().length > 0}
        fallback={
          <div
            style={{
              flex: 1,
              display: "flex",
              "align-items": "center",
              "justify-content": "center",
              "font-family": "var(--font-retro)",
              "font-size": "10px",
              color: "white",
              opacity: 0.5,
              padding: "16px",
              "text-align": "center",
              "line-height": 1.8,
            }}
          >
            Define test cases in the TESTS tab to see complexity analysis.
          </div>
        }
      >
        <div class="flex-1 min-h-0 overflow-y-auto flex flex-col gap-3 p-3">
          <ComplexityPlot data={results()} />

          {/* Results table */}
          <div
            style={{
              border: "3px solid var(--dark-border)",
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
                color: "var(--dark-border)",
              }}
            >
              <thead>
                <tr
                  style={{
                    "background-color": "var(--panel-bg)",
                    "border-bottom": "2px solid var(--dark-border)",
                  }}
                >
                  <th style={{ padding: "8px 10px", "text-align": "left" }}>
                    INPUT
                  </th>
                  <th style={{ padding: "8px 10px", "text-align": "left" }}>
                    LENGTH
                  </th>
                  <th style={{ padding: "8px 10px", "text-align": "left" }}>
                    TIME T(n)
                  </th>
                  <th style={{ padding: "8px 10px", "text-align": "left" }}>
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
                      }}
                    >
                      <td
                        style={{ padding: "8px 10px", "font-weight": "bold" }}
                      >
                        {r.input || "\u03B5"}
                      </td>
                      <td style={{ padding: "8px 10px", opacity: 0.7 }}>
                        {r.n}
                      </td>
                      <td
                        style={{
                          padding: "8px 10px",
                          color: "var(--btn-green)",
                          "font-weight": "bold",
                        }}
                      >
                        {r.complexity.timeComplexity} steps
                      </td>
                      <td
                        style={{
                          padding: "8px 10px",
                          color: "var(--btn-blue)",
                          "font-weight": "bold",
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
