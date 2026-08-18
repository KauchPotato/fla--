import { createEffect, createSignal } from "solid-js";
import { source, parseError, updateFromSource } from "../store/machineStore";
import TransitionPanel from "./TransitionPanel";


export default function CodeEditor() {
  let debounceHandle: number | undefined;
  let editingLocally = false;
  const [localText, setLocalText] = createSignal(source());
  const [mode, setMode] = createSignal<"code" | "transitions">("code");

  // If the store's source changes because the *diagram* was edited,
  // pick that up here — as long as the user isn't mid-keystroke.
  createEffect(() => {
    const latest = source();
    if (!editingLocally) setLocalText(latest);
  });

  function handleInput(value: string) {
    editingLocally = true;
    setLocalText(value);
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
          class={`flex-1 px-3 py-2 border-none bg-transparent text-[13px] font-semibold cursor-pointer transition-colors relative ${mode() === "code" ? "text-[#007bff] bg-white after:content-[''] after:absolute after:bottom-0 after:left-0 after:right-0 after:h-0.5 after:bg-[#007bff]" : "text-[#868e96] hover:text-[#495057] hover:bg-black/5"}`}
          onClick={() => setMode("code")}
        >
          Code
        </button>
        <button
          class={`flex-1 px-3 py-2 border-none bg-transparent text-[13px] font-semibold cursor-pointer transition-colors relative ${mode() === "transitions" ? "text-[#007bff] bg-white after:content-[''] after:absolute after:bottom-0 after:left-0 after:right-0 after:h-0.5 after:bg-[#007bff]" : "text-[#868e96] hover:text-[#495057] hover:bg-black/5"}`}
          onClick={() => setMode("transitions")}
        >
          Transition Panel
        </button>
      </div>
      <div class="flex-1 overflow-hidden relative">
        <div class="flex flex-col w-full h-[200%] transition-transform duration-[450ms] ease-[cubic-bezier(0.25,0.1,0.25,1)] will-change-transform" style={{ transform: mode() === "transitions" ? "translateY(-50%)" : "translateY(0)" }}>
          <div class="w-full h-1/2 overflow-hidden flex flex-col">
            <textarea
              class="flex-1 p-3 font-mono text-sm leading-relaxed border-none outline-none resize-none bg-[#1e1e1e] text-[#d4d4d4] tab-size-2"
              value={localText()}
              onInput={(e) => handleInput(e.currentTarget.value)}
              placeholder={"Write your TM code here...\nExample:\nsetAlpha(0,1);\nsetBlank(_);\nmakeStates(q0,q1,q2);\nmakeInit(q0);\nmakeAccept(q2);\nmakeTransitions(q0/0->q1/0/R);"}
              spellcheck={false}
            />
            {parseError() && (
              <div class="px-3 py-1.5 bg-[#fff3f3] border-t border-[#ffcdd2] text-[#d32f2f] text-xs">{parseError()}</div>
            )}
          </div>
          <div class="w-full h-1/2 overflow-hidden flex flex-col">
            <TransitionPanel />
          </div>
        </div>
      </div>
    </div>
  );
}
