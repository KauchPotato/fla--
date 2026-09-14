import { For, createMemo } from "solid-js";

type TapeVisualizerProps = {
  content: string[];
  headIndex: number;
  currentState: string;
};

export const TapeVisualizer = (props: TapeVisualizerProps) => {
  const PADDING_BLANKS = 5;

  const cells = createMemo(() => {
    const raw = props.content && props.content.length > 0 ? props.content : ["_"];
    const paddedRight = [...raw];
    
    // Add trailing blanks
    while (paddedRight.length < Math.max(15, props.headIndex + 5)) {
      paddedRight.push("_");
    }
    
    // Add leading blanks
    const padding = Array(PADDING_BLANKS).fill("_");
    return [...padding, ...paddedRight];
  });

  return (
    <div class="bg-[#1e1e1e] border-2 border-[#333333] rounded-none p-3 shadow-xl text-slate-100 font-mono flex flex-col gap-2 select-none">
      {/* Header: Active State Badge */}
      <div class="flex items-center justify-between px-2 text-xs">
        <div class="flex items-center gap-2">
          <span class="text-slate-400 uppercase tracking-wider font-semibold">State:</span>
          <span class="px-2.5 py-0.5 bg-[#121212] border border-blue-500 text-blue-400 font-bold rounded-none shadow-sm">
            {props.currentState || "q0"}
          </span>
        </div>
      </div>

      {/* Tape Strip */}
      <div class="relative flex items-center justify-center overflow-x-auto py-2 px-2 no-scrollbar bg-[#121212] border border-[#333333] rounded-none">
        <div class="flex gap-2 items-center">
          <For each={cells()}>
            {(symbol, index) => {
              // Offset head check because we added leading blanks
              const isHead = () => index() === props.headIndex + PADDING_BLANKS;
              
              return (
                <div class="flex flex-col items-center">
                  {/* Head Arrow */}
                  <div class={`h-3 w-3 mb-1 transition-all duration-150 ${isHead() ? "opacity-100 scale-110" : "opacity-0"}`}>
                    <div class="w-0 h-0 border-l-[6px] border-l-transparent border-r-[6px] border-r-transparent border-t-[8px] border-t-blue-500" />
                  </div>

                  {/* Tape Cell (Sharp & Dark) */}
                  <div
                    class={`w-12 h-12 flex items-center justify-center font-mono text-xl font-bold rounded-none border-2 transition-all duration-200 ${
                      isHead()
                        ? "bg-blue-600 border-blue-400 text-white shadow-[0_0_15px_rgba(37,99,235,0.6)] scale-105"
                        : "bg-[#1e1e1e] border-[#333333] text-[#e0e0e0]"
                    }`}
                  >
                    {symbol === "_" ? <span class="text-slate-500 opacity-60">⊔</span> : symbol}
                  </div>

                  {/* Cell Index Label (Offset to maintain correct input start index) */}
                  <span class={`text-[10px] mt-1 font-mono ${isHead() ? "text-blue-400 font-bold" : "text-slate-500"}`}>
                    {index() - PADDING_BLANKS}
                  </span>
                </div>
              );
            }}
          </For>
        </div>
      </div>
    </div>
  );
};
