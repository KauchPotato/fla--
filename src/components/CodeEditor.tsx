import { createEffect, createSignal } from "solid-js";
import { source, updateFromSource } from "../store/machineStore";
import { Parser } from "./tmParser";
import TransitionPanel from "./TransitionPanel";
import TestPanel from "./TestPanel";

type CodeEditorProps = {
  onPlayTest: (input: string, cutoff: number) => void;
};

export default function CodeEditor(props: CodeEditorProps) {
  let debounceHandle: number | undefined;
  let editingLocally = false;
  const [mode, setMode] = createSignal<"code" | "transitions" | "tests">("code");

  createEffect(() => {
    source();

    if (!editingLocally) {
      // Parser receives the current source through its `value` prop.
    }
  });

  function handleInput(value: string) {
    editingLocally = true;

    window.clearTimeout(debounceHandle);

    debounceHandle = window.setTimeout(() => {
      updateFromSource(value);
      editingLocally = false;
    }, 200);
  }

  return (
    <div class="flex flex-col h-full border border-[#ddd] rounded overflow-hidden">
      <div class="flex bg-[#f1f3f5] border-b border-[#ddd]">
        <button
          class={`flex-1 px-3 py-2 border-none bg-transparent text-[13px] font-semibold cursor-pointer transition-colors relative ${
            mode() === "code"
              ? "text-[#007bff] bg-white after:content-[''] after:absolute after:bottom-0 after:left-0 after:right-0 after:h-0.5 after:bg-[#007bff]"
              : "text-[#868e96] hover:text-[#495057] hover:bg-black/5"
          }`}
          onClick={() => setMode("code")}
        >
          Code
        </button>

        <button
          class={`flex-1 px-3 py-2 border-none bg-transparent text-[13px] font-semibold cursor-pointer transition-colors relative ${
            mode() === "transitions"
              ? "text-[#007bff] bg-white after:content-[''] after:absolute after:bottom-0 after:left-0 after:right-0 after:h-0.5 after:bg-[#007bff]"
              : "text-[#868e96] hover:text-[#495057] hover:bg-black/5"
          }`}
          onClick={() => setMode("transitions")}
        >
          Transition Panel
        </button>

        <button
          class={`flex-1 px-3 py-2 border-none bg-transparent text-[13px] font-semibold cursor-pointer transition-colors relative ${
            mode() === "tests"
              ? "text-[#007bff] bg-white after:content-[''] after:absolute after:bottom-0 after:left-0 after:right-0 after:h-0.5 after:bg-[#007bff]"
              : "text-[#868e96] hover:text-[#495057] hover:bg-black/5"
          }`}
          onClick={() => setMode("tests")}
        >
          Tests
        </button>
      </div>

      <div class="flex-1 overflow-hidden relative">
        <div
          class="flex flex-col w-full h-[300%] transition-transform duration-[450ms] ease-[cubic-bezier(0.25,0.1,0.25,1)] will-change-transform"
          style={{
            transform:
              mode() === "transitions"
                ? "translateY(-33.333%)"
                : mode() === "tests"
                ? "translateY(-66.666%)"
                : "translateY(0)",
          }}
        >
          <div class="w-full h-1/3 overflow-hidden flex flex-col">
            <Parser value={source()} onChange={handleInput} />
          </div>

          <div class="w-full h-1/3 overflow-hidden flex flex-col">
            <TransitionPanel />
          </div>

          <div class="w-full h-1/3 overflow-hidden flex flex-col">
            <TestPanel onPlayTest={props.onPlayTest} />
          </div>
        </div>
      </div>
    </div>
  );
}
