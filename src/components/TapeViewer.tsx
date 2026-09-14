import { For, Show } from "solid-js";
import type { Configuration } from "../engine/types";

interface TapeViewerProps {
  config?: Configuration;
}

export default function TapeViewer(props: TapeViewerProps) {
  return (
    <div class="bg-white border border-[#ddd] rounded p-2 flex flex-col gap-1 min-h-[80px] max-h-[160px] overflow-y-auto">
      <Show
        when={props.config}
        fallback={
          <div class="text-[#adb5bd] text-[13px] text-center py-2">
            Run the machine to see tape contents
          </div>
        }
      >
        <For each={props.config!.tapes}>
          {(tape, i) => (
            <div class="flex items-center gap-2 text-[13px] font-mono">
              <span class="text-[#868e96] w-14 shrink-0">
                Tape {i() + 1}
              </span>
              <div class="flex flex-col">
                <div class="flex">
                  <For each={tape.content.length > 0 ? tape.content : ["_"]}>
                    {(cell, j) => (
                      <span
                        class={`inline-flex items-center justify-center w-6 h-6 border-t border-b border-r first:border-l border-[#ced4da] ${
                          j() === tape.headIndex
                            ? "bg-[#e7f1ff] text-[#007bff] border-[#007bff] font-bold"
                            : "bg-white text-[#333]"
                        }`}
                      >
                        {cell}
                      </span>
                    )}
                  </For>
                </div>
              </div>
            </div>
          )}
        </For>
      </Show>
    </div>
  );
}
