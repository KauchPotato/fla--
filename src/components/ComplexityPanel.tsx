import { createMemo, Show, For } from "solid-js";
import { run } from "../engine/simulator";
import { toEngineMachine } from "./Editor";
import { ComplexityPlot, type TestResultData } from "./ComplexityPlot";
import type { TestCase } from "./TestModal";

const retroFont = "'Press Start 2P', monospace";
const darkBorder = "var(--dark-border, #4a3018)";
const panelBg = "var(--panel-bg, #f5e8c9)";
const frameBg = "var(--frame-bg, #e3d3b5)";
const btnGreen = "var(--btn-green, #4d9a38)";
const btnBlue = "var(--btn-blue, #376ec0)";
const editorBg = "#9e7969";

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
      style={{ "background-color": editorBg }}
    >
      {/* Title bar */}
      <div
        style={{
          "background-color": darkBorder,
          color: "#f5e8c9",
          padding: "8px 12px",
          "font-family": retroFont,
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
              "font-family": retroFont,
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
              border: `3px solid ${darkBorder}`,
              "background-color": frameBg,
              overflow: "hidden",
            }}
          >
            <table
              style={{
                width: "100%",
                "border-collapse": "collapse",
                "font-family": retroFont,
                "font-size": "10px",
                color: darkBorder,
              }}
            >
              <thead>
                <tr
                  style={{
                    "background-color": panelBg,
                    "border-bottom": `2px solid ${darkBorder}`,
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
                        "border-bottom": `1px solid rgba(74,48,24,0.15)`,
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
                          color: btnGreen,
                          "font-weight": "bold",
                        }}
                      >
                        {r.complexity.timeComplexity} steps
                      </td>
                      <td
                        style={{
                          padding: "8px 10px",
                          color: btnBlue,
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
