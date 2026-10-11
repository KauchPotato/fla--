import { For, Show } from "solid-js";
import type { ProblemCase } from "../engine/problemTypes";

/**
 * Read-only case list. Used for the panel's examples and, in problem mode, for
 * the TESTS tab in place of the editable TestPanel — a locked CodeMirror inside
 * a live Yjs document would need two-way sync we have no use for.
 */
export default function ProblemTestCaseList(props: { cases: ProblemCase[] }) {
  return (
    <div>
      <For each={props.cases}>
        {(testCase) => (
          <div class="retro-problem-case">
            <div class="retro-problem-case-name">
              {testCase.name}
              <Show when={testCase.visibility === "private"}>
                {" · "}
                <span class="retro-problem-code">PRIVATE</span>
              </Show>
            </div>
            <div class="retro-problem-case-row">
              <span class="retro-problem-case-label">INPUT</span>
              <span>{testCase.input || "(empty)"}</span>
            </div>
            <div class="retro-problem-case-row">
              <span class="retro-problem-case-label">EXPECTED TAPE</span>
              <span>{testCase.expectedOutput || "(any)"}</span>
            </div>
            <div class="retro-problem-case-row">
              <span class="retro-problem-case-label">RESULT</span>
              <span>{testCase.expected.toUpperCase()}</span>
            </div>
          </div>
        )}
      </For>
    </div>
  );
}
