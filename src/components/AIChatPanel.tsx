import { createSignal, For, Show, onCleanup } from "solid-js";
import { source, updateFromSource, smartModel, setSmartModel } from "../store/machineStore";
import { lex } from "../engine/compiler/lexer";

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

interface AIChatPanelProps {
  active: boolean;
}

function extractCodeBlocks(text: string): { type: "text" | "code"; content: string }[] {
  const parts: { type: "text" | "code"; content: string }[] = [];
  const regex = /```[\w]*\n?([\s\S]*?)```/g;
  let lastIndex = 0;
  let match;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push({ type: "text", content: text.slice(lastIndex, match.index) });
    }
    parts.push({ type: "code", content: match[1].trim() });
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) {
    parts.push({ type: "text", content: text.slice(lastIndex) });
  }

  return parts;
}

function highlightCode(code: string): { text: string; color: string }[] {
  const { tokens } = lex(code);
  const result: { text: string; color: string }[] = [];
  let lastEnd = 0;

  const colorMap: Record<string, string> = {
    FunctionName: "var(--code-function)",
    Word: "var(--code-word)",
    Comment: "var(--code-comment)",
    BlockComment: "var(--code-block-comment)",
    CommentDelimiter: "var(--code-comment)",
    Arrow: "var(--code-arrow)",
    LeftParen: "var(--code-punctuation)",
    RightParen: "var(--code-punctuation)",
    LeftBrace: "var(--code-bracket)",
    RightBrace: "var(--code-bracket)",
    Comma: "var(--code-punctuation)",
    Semicolon: "var(--code-punctuation)",
    Slash: "var(--code-punctuation)",
  };

  for (const token of tokens) {
    if (token.from > lastEnd) {
      result.push({ text: code.slice(lastEnd, token.from), color: "var(--code-word)" });
    }
    result.push({
      text: token.text,
      color: colorMap[token.kind] || "var(--code-word)",
    });
    lastEnd = token.to;
  }

  if (lastEnd < code.length) {
    result.push({ text: code.slice(lastEnd), color: "var(--code-word)" });
  }

  return result;
}

export default function AIChatPanel(props: AIChatPanelProps) {
  const [messages, setMessages] = createSignal<ChatMessage[]>([]);
  const [input, setInput] = createSignal("");
  const [loading, setLoading] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  const [bottomPanelHeight, setBottomPanelHeight] = createSignal(30);
  let scrollRef: HTMLDivElement | undefined;
  let containerRef: HTMLDivElement | undefined;
  let isDragging = false;

  function handleDragStart(e: MouseEvent) {
    isDragging = true;
    e.preventDefault();
    document.addEventListener("mousemove", handleDragMove);
    document.addEventListener("mouseup", handleDragEnd);
    document.body.style.cursor = "row-resize";
    document.body.style.userSelect = "none";
  }

  function handleDragMove(e: MouseEvent) {
    if (!isDragging || !containerRef) return;
    const containerRect = containerRef.getBoundingClientRect();
    const containerHeight = containerRect.height;
    const mouseY = e.clientY - containerRect.top;
    const newHeightPercent = ((containerHeight - mouseY) / containerHeight) * 100;
    const clampedHeight = Math.max(15, Math.min(50, newHeightPercent));
    setBottomPanelHeight(clampedHeight);
  }

  function handleDragEnd() {
    isDragging = false;
    document.removeEventListener("mousemove", handleDragMove);
    document.removeEventListener("mouseup", handleDragEnd);
    document.body.style.cursor = "";
    document.body.style.userSelect = "none";
  }

  function scrollToBottom() {
    if (scrollRef) {
      requestAnimationFrame(() => {
        if (scrollRef) scrollRef.scrollTop = scrollRef.scrollHeight;
      });
    }
  }

  async function handleSend() {
    const text = input().trim();
    if (!text || loading()) return;

    const userMsg: ChatMessage = { role: "user", content: text };
    const newMessages = [...messages(), userMsg];
    setMessages(newMessages);
    setInput("");
    setLoading(true);
    setError(null);
    scrollToBottom();

    try {
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: newMessages,
          editorContent: source(),
          smartModel: smartModel(),
        }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        const detail = data.details ? `: ${data.details}` : "";
        throw new Error((data.error || `Request failed (${res.status})`) + detail);
      }

      const data = await res.json();
      const assistantMsg: ChatMessage = { role: "assistant", content: data.content };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unknown error");
    } finally {
      setLoading(false);
      scrollToBottom();
    }
  }

  function handleKeyDown(e: KeyboardEvent) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }

  function handleApplyCode(code: string) {
    updateFromSource(code, true);
  }

  async function sendDirectMessage(text: string) {
    if (loading()) return;

    const userMsg: ChatMessage = { role: "user", content: text };
    const newMessages = [...messages(), userMsg];
    setMessages(newMessages);
    setLoading(true);
    setError(null);
    scrollToBottom();

    try {
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: newMessages,
          editorContent: source(),
          smartModel: smartModel(),
        }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        const detail = data.details ? `: ${data.details}` : "";
        throw new Error((data.error || `Request failed (${res.status})`) + detail);
      }

      const data = await res.json();
      const assistantMsg: ChatMessage = { role: "assistant", content: data.content };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unknown error");
    } finally {
      setLoading(false);
      scrollToBottom();
    }
  }

  function handleExplain() {
    sendDirectMessage("explain this tm");
  }

  function handleFix() {
    sendDirectMessage("fix this tm");
  }

  function handleClear() {
    setMessages([]);
    setInput("");
    setError(null);
  }

  return (
    <div
      ref={containerRef}
      class="flex flex-col h-full overflow-hidden"
      style={{ "background-color": "var(--surface)" }}
    >
      <div
        ref={scrollRef}
        class="overflow-auto"
        style={{ 
          flex: 1,
          "min-height": 0,
          padding: "8px", 
          "background-color": "var(--bg)" 
        }}
      >
        <Show when={messages().length === 0 && !loading()}>
          <div
            style={{
              "font-family": "var(--font-retro)",
              "font-size": "13px",
              color: "var(--text)",
              "text-align": "center",
              padding: "24px 12px",
              "line-height": "1.8",
            }}
          >
            Ask me to build, explain, or fix a Turing machine.
            <br />
            <span style={{ "font-size": "11px", color: "var(--text-muted)" }}>
              e.g. "build a TM that accepts a^n b^n"
            </span>
          </div>
        </Show>

        <For each={messages()}>
          {(msg) => {
            const isUser = msg.role === "user";
            const parts = () => extractCodeBlocks(msg.content);

            return (
              <div
                style={{
                  "margin-bottom": "12px",
                  display: "flex",
                  "flex-direction": "column",
                  "align-items": isUser ? "flex-end" : "flex-start",
                }}
              >
                <div
                  style={{
                    "font-family": "var(--font-retro)",
                    "font-size": "9px",
                    "font-weight": "bold",
                    color: "var(--text-muted)",
                    "margin-bottom": "4px",
                    "text-transform": "uppercase",
                  }}
                >
                  {isUser ? "You" : "AI"}
                </div>
                <div
                  style={{
                    "max-width": "100%",
                    padding: "8px",
                    border: "2px solid var(--ink)",
                    "background-color": isUser ? "var(--primary-blue)" : "var(--surface-light)",
                    color: isUser ? "white" : "var(--text)",
                    "font-family": '"Lucida Console", Monaco, monospace',
                    "font-size": "11px",
                    "line-height": "1.5",
                    "white-space": "pre-wrap",
                    "word-break": "break-word",
                  }}
                >
                  <For each={parts()}>
                    {(part) =>
                      part.type === "code" ? (
                        <div>
                          <pre
                            style={{
                              "background-color": "var(--bg)",
                              border: "2px solid var(--ink)",
                              padding: "8px",
                              margin: "4px 0",
                              "font-family": '"Lucida Console", Monaco, monospace',
                              "font-size": "11px",
                              "white-space": "pre-wrap",
                              "word-break": "break-word",
                              color: "var(--text)",
                            }}
                          >
                            <For each={highlightCode(part.content)}>
                              {(token) => (
                                <span style={{ color: token.color }}>{token.text}</span>
                              )}
                            </For>
                          </pre>
                          <Show when={!isUser}>
                            <button
                              onClick={() => handleApplyCode(part.content)}
                              style={{
                                "font-family": "var(--font-retro)",
                                "font-size": "9px",
                                padding: "3px 10px",
                                border: "2px solid var(--ink)",
                                "background-color": "var(--primary-green)",
                                cursor: "pointer",
                                color: "white",
                                "font-weight": "bold",
                                "margin-top": "4px",
                                "box-shadow": "4px 3px 0 var(--shadow)",
                              }}
                            >
                              APPLY TO EDITOR
                            </button>
                          </Show>
                        </div>
                      ) : (
                        <span>{part.content}</span>
                      )
                    }
                  </For>
                </div>
              </div>
            );
          }}
        </For>

        <Show when={loading()}>
          <div
            style={{
              "font-family": "var(--font-retro)",
              "font-size": "10px",
              color: "var(--text-muted)",
              padding: "8px",
              "font-style": "italic",
            }}
          >
            Thinking...
          </div>
        </Show>

        <Show when={error()}>
          <div
            style={{
              "font-family": '"Lucida Console", Monaco, monospace',
              "font-size": "11px",
              color: "var(--text-red)",
              padding: "8px",
              border: "2px solid var(--danger-red)",
              "background-color": "var(--surface-light)",
              "margin-top": "8px",
            }}
          >
            Error: {error()}
          </div>
        </Show>
      </div>

      <div
        onMouseDown={handleDragStart}
        style={{
          height: "6px",
          "background-color": "var(--ink)",
          cursor: "row-resize",
          "border-top": "2px solid var(--ink)",
          "border-bottom": "2px solid var(--ink)",
        }}
      />

      <div
        style={{
          height: `${bottomPanelHeight()}%`,
          "flex-shrink": 0,
          padding: "8px",
          "background-color": "var(--surface)",
          display: "flex",
          "flex-direction": "column",
          gap: "6px",
        }}
      >
        <div style={{ display: "flex", gap: "6px", "flex-shrink": 0 }}>
          <select
            title="Select AI model speed"
            value={smartModel() ? "smart" : "fast"}
            onChange={(e) => setSmartModel(e.currentTarget.value === "smart")}
            style={{
              "font-family": "var(--font-retro)",
              "font-size": "9px",
              padding: "8px 12px",
              border: "3px solid var(--ink)",
              "background-color": "var(--surface-light)",
              cursor: "pointer",
              color: "var(--text)",
              "font-weight": "bold",
              "box-shadow": "4px 3px 0 var(--shadow)",
            }}
          >
            <option value="fast">FAST</option>
            <option value="smart">SMART</option>
          </select>
          <button
            title="Ask AI to explain your Turing machine"
            onClick={handleExplain}
            disabled={loading()}
            style={{
              flex: "1",
              "font-family": "var(--font-retro)",
              "font-size": "9px",
              padding: "8px 12px",
              border: "3px solid var(--ink)",
              "background-color": loading() ? "#808080" : "var(--accent-yellow)",
              cursor: loading() ? "default" : "pointer",
              color: loading() ? "var(--text-muted)" : "white",
              "font-weight": "bold",
              "box-shadow": loading() ? "none" : "4px 3px 0 var(--shadow)",
            }}
          >
            EXPLAIN
          </button>
          <button
            title="Ask AI to fix your Turing machine"
            onClick={handleFix}
            disabled={loading()}
            style={{
              flex: "1",
              "font-family": "var(--font-retro)",
              "font-size": "9px",
              padding: "8px 12px",
              border: "3px solid var(--ink)",
              "background-color": loading() ? "#808080" : "var(--primary-green)",
              cursor: loading() ? "default" : "pointer",
              color: loading() ? "var(--text-muted)" : "var(--white)",
              "font-weight": "bold",
              "box-shadow": loading() ? "none" : "4px 3px 0 var(--shadow)",
            }}
          >
            FIX
          </button>
        </div>
        <div style={{ display: "flex", gap: "6px", flex: 1, "min-height": 0 }}>
          <textarea
            value={input()}
            onInput={(e) => setInput(e.currentTarget.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask to build, explain, or fix a TM..."
            style={{
              flex: "1",
              resize: "none",
              "font-family": '"Lucida Console", Monaco, monospace',
              "font-size": "11px",
              padding: "6px 8px",
              border: "2px solid var(--ink)",
              "background-color": "var(--surface-light)",
              color: "var(--text)",
              outline: "none",
              "min-height": "120px",
            }}
          />
          <div style={{ display: "flex", "flex-direction": "column", gap: "6px" }}>
            <button
              title="Send your message"
              onClick={handleSend}
              disabled={loading() || !input().trim()}
              style={{
                flex: 1,
                "font-family": "var(--font-retro)",
                "font-size": "10px",
                padding: "6px 14px",
                border: "3px solid var(--ink)",
                "background-color": loading() || !input().trim() ? "#808080" : "var(--primary-blue)",
                cursor: loading() || !input().trim() ? "default" : "pointer",
                color: loading() || !input().trim() ? "var(--text-muted)" : "white",
                "font-weight": "bold",
                "box-shadow": loading() || !input().trim() ? "none" : "4px 3px 0 var(--shadow)",
              }}
            >
              SEND
            </button>
            <button
              title="Clear chat history"
              onClick={handleClear}
              disabled={loading() || messages().length === 0}
              style={{
                flex: 1,
                "font-family": "var(--font-retro)",
                "font-size": "10px",
                padding: "6px 14px",
                border: "3px solid var(--ink)",
                "background-color": loading() || messages().length === 0 ? "#808080" : "var(--danger-red)",
                cursor: loading() || messages().length === 0 ? "default" : "pointer",
                color: loading() || messages().length === 0 ? "var(--text-muted)" : "white",
                "font-weight": "bold",
                "box-shadow": loading() || messages().length === 0 ? "none" : "4px 3px 0 var(--shadow)",
              }}
            >
              🗑
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
