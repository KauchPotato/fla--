import { createSignal, For, Show, onMount, onCleanup } from "solid-js";
import {
  source,
  updateFromSource,
  smartModel,
  setSmartModel,
} from "../store/machineStore";
import { lex } from "../engine/compiler/lexer";
import { marked } from "marked";

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

interface AIChatPanelProps {
  active: boolean;
}

function extractCodeBlocks(
  text: string,
): { type: "text" | "code"; content: string }[] {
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

function isValidTMCode(code: string): boolean {
  const lower = code.toLowerCase();
  return (
    lower.includes("setvariant") &&
    lower.includes("setalpha") &&
    lower.includes("makestates") &&
    lower.includes("makeinit")
  );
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
      result.push({
        text: code.slice(lastEnd, token.from),
        color: "var(--code-word)",
      });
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
  const [rateLimited, setRateLimited] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  const [bottomPanelHeight, setBottomPanelHeight] = createSignal(30);
  const [groqKey, setGroqKey] = createSignal(
    typeof localStorage !== "undefined"
      ? (localStorage.getItem("groq-api-key") ?? "")
      : "",
  );
  const [showKeyModal, setShowKeyModal] = createSignal(false);
  const [draftKey, setDraftKey] = createSignal("");
  const [testingKey, setTestingKey] = createSignal(false);
  const [keyError, setKeyError] = createSignal<string | null>(null);
  let scrollRef: HTMLDivElement | undefined;
  let containerRef: HTMLDivElement | undefined;
  let isDragging = false;

  onMount(() => {
    const handler = () => {
      setDraftKey(groqKey());
      setKeyError(null);
      setShowKeyModal(true);
    };
    window.addEventListener("open-groq-key-modal", handler);
    onCleanup(() => window.removeEventListener("open-groq-key-modal", handler));
  });

  function saveKey(value: string) {
    setGroqKey(value);
    if (typeof localStorage !== "undefined") {
      if (value) {
        localStorage.setItem("groq-api-key", value);
      } else {
        localStorage.removeItem("groq-api-key");
      }
    }
  }

  async function handleKeyDone() {
    const key = draftKey().trim();
    if (!key || testingKey()) return;

    setTestingKey(true);
    setKeyError(null);

    try {
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-groq-key": key },
        body: JSON.stringify({
          messages: [{ role: "user", content: "hi" }],
          editorContent: "",
          smartModel: false,
        }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || `Validation failed (${res.status})`);
      }

      saveKey(key);
      setShowKeyModal(false);
      setDraftKey("");
    } catch (err) {
      setKeyError(err instanceof Error ? err.message : "Invalid key");
    } finally {
      setTestingKey(false);
    }
  }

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
    const newHeightPercent =
      ((containerHeight - mouseY) / containerHeight) * 100;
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
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (groqKey()) headers["x-groq-key"] = groqKey();

      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers,
        body: JSON.stringify({
          messages: newMessages,
          editorContent: source(),
          smartModel: smartModel(),
        }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        const detail = data.details ? `: ${data.details}` : "";
        throw new Error(
          (data.error || `Request failed (${res.status})`) + detail,
        );
      }

      const data = await res.json();
      const assistantMsg: ChatMessage = {
        role: "assistant",
        content: data.content,
      };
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
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (groqKey()) headers["x-groq-key"] = groqKey();

      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers,
        body: JSON.stringify({
          messages: newMessages,
          editorContent: source(),
          smartModel: smartModel(),
        }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        const detail = data.details ? `: ${data.details}` : "";
        throw new Error(
          (data.error || `Request failed (${res.status})`) + detail,
        );
      }

      const data = await res.json();
      const assistantMsg: ChatMessage = {
        role: "assistant",
        content: data.content,
      };
      setMessages((prev) => [...prev, assistantMsg]);
      setRateLimited(data.rateLimited || false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unknown error");
    } finally {
      setLoading(false);
      scrollToBottom();
    }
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
      style={{ "background-color": "var(--surface)", position: "relative" }}
    >
      <div
        ref={scrollRef}
        class="overflow-auto"
        style={{
          flex: 1,
          "min-height": 0,
          padding: "8px",
          "background-color": "var(--bg)",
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
            <br />
            <span
              style={{
                "font-size": "10px",
                color: groqKey() ? "var(--text-muted)" : "var(--text-muted)",
              }}
            >
              {groqKey() ? (
                <>
                  You are using your own Groq API key. Click{" "}
                  <span
                    style={{
                      color: "white",
                      "font-weight": "bold",
                    }}
                  >
                    MANAGE KEY
                  </span>{" "}
                  to update or remove it.
                </>
              ) : (
                <>
                  You can provide your own Groq API key via the{" "}
                  <span
                    style={{
                      color: "white",
                      "font-weight": "bold",
                    }}
                  >
                    ADD KEY
                  </span>{" "}
                  button below.
                </>
              )}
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
                    color: "white",
                    "background-color": "var(--danger-red)",
                    border: "2px solid var(--ink)",
                    padding: "2px 8px",
                    "margin-bottom": "4px",
                    "text-transform": "uppercase",
                  }}
                >
                  {isUser ? "You" : "FL-AI"}
                </div>
                <div
                  class="markdown-content"
                  style={{
                    "max-width": "100%",
                    padding: "8px",
                    border: "2px solid var(--ink)",
                    "background-color": isUser
                      ? "var(--primary-blue)"
                      : "var(--surface-light)",
                    color: isUser ? "white" : "var(--text)",
                    "font-family": '"Lucida Console", Monaco, monospace',
                    "font-size": "13px",
                    "line-height": "1.5",
                    "word-break": "break-word",
                    "user-select": "text",
                    cursor: "text",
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
                              "font-family":
                                '"Lucida Console", Monaco, monospace',
                              "font-size": "13px",
                              "white-space": "pre-wrap",
                              "word-break": "break-word",
                              color: "var(--text)",
                            }}
                          >
                            <For each={highlightCode(part.content)}>
                              {(token) => (
                                <span style={{ color: token.color }}>
                                  {token.text}
                                </span>
                              )}
                            </For>
                          </pre>
                          <Show when={!isUser && isValidTMCode(part.content)}>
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
                        <div innerHTML={marked.parse(part.content) as string} />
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
            <Show when={rateLimited()} fallback="Thinking...">
              <span>Rate limited, waiting</span>
              <span class="loading-dots">...</span>
            </Show>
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
        <Show when={showKeyModal()}>
          <div
            style={{
              position: "absolute",
              top: "0",
              left: "0",
              right: "0",
              bottom: "0",
              "background-color": "rgba(0,0,0,0.6)",
              "z-index": "3000",
              display: "flex",
              "align-items": "center",
              "justify-content": "center",
              padding: "16px",
            }}
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowKeyModal(false);
            }}
          >
            <div
              style={{
                "background-color": "var(--surface)",
                border: "4px solid var(--ink)",
                "box-shadow": "12px 12px 0 var(--shadow)",
                "max-width": "400px",
                width: "90%",
                display: "flex",
                "flex-direction": "column",
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  "font-family": "var(--font-retro)",
                  "font-size": "10px",
                  "font-weight": "bold",
                  color: "var(--white)",
                  "background-color": "var(--primary-red)",
                  border: "none",
                  "border-bottom": "4px solid var(--ink)",
                  "box-shadow": "0 10px 0 var(--shadow)",
                  padding: "12px 16px",
                  display: "flex",
                  "align-items": "center",
                  "justify-content": "space-between",
                  position: "relative",
                  "z-index": "1",
                }}
              >
                <div style={{ "padding-left": "16px" }}>
                  <p
                    style={{
                      "font-family": "var(--font-retro)",
                      "font-size": "8px",
                      opacity: 0.8,
                      margin: "8px 0",
                    }}
                  >
                    SETTINGS
                  </p>
                  <h2
                    style={{
                      "font-family": "var(--font-retro)",
                      "font-size": "12px",
                      "line-height": "1.7",
                      "margin-top": "8px",
                    }}
                  >
                    GROQ API KEY
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowKeyModal(false);
                    setDraftKey("");
                    setKeyError(null);
                  }}
                  aria-label="Close"
                  style={{
                    width: "36px",
                    height: "36px",
                    flex: "none",
                    border: "3px solid var(--ink)",
                    "background-color": "var(--surface-light)",
                    color: "var(--text)",
                    "font-size": "22px",
                    cursor: "pointer",
                    display: "flex",
                    "align-items": "center",
                    "justify-content": "center",
                    padding: "0",
                  }}
                >
                  ×
                </button>
              </div>
              <div
                style={{
                  padding: "16px",
                  display: "flex",
                  "flex-direction": "column",
                  gap: "10px",
                }}
              >
                <Show
                  when={!groqKey()}
                  fallback={
                    <p
                      style={{
                        "font-family": '"Lucida Console", Monaco, monospace',
                        "font-size": "13px",
                        color: "var(--text)",
                        "line-height": "1.65",
                        margin: "0",
                      }}
                    >
                      <strong style={{ color: "var(--primary-green)" }}>
                        You are using your own Groq API key on the free tier.
                      </strong>{" "}
                      Your AI requests are being sent directly to Groq. You can
                      update or remove your key below. Need help? Check the{" "}
                      <a
                        href="#"
                        onClick={(e) => {
                          e.preventDefault();
                          window.dispatchEvent(new CustomEvent("open-help-ai"));
                        }}
                        style={{
                          color: "var(--primary-blue)",
                          "text-decoration": "underline",
                        }}
                      >
                        AI help section
                      </a>
                      .
                    </p>
                  }
                >
                  <p
                    style={{
                      "font-family": '"Lucida Console", Monaco, monospace',
                      "font-size": "13px",
                      color: "var(--text)",
                      "line-height": "1.65",
                      margin: "0",
                    }}
                  >
                    <strong style={{ color: "var(--primary-red)" }}>
                      No API key set.
                    </strong>{" "}
                    Click ADD KEY below to set your Groq API key. Need help? Check the{" "}
                    <a
                      href="#"
                      onClick={(e) => {
                        e.preventDefault();
                        window.dispatchEvent(new CustomEvent("open-help-ai"));
                      }}
                      style={{
                        color: "var(--primary-blue)",
                        "text-decoration": "underline",
                      }}
                    >
                      AI help section
                    </a>
                    .
                  </p>
                </Show>
                <input
                  type="password"
                  placeholder="PASTE YOUR KEY HERE"
                  value={draftKey()}
                  onInput={(e) => {
                    setDraftKey(e.currentTarget.value);
                    setKeyError(null);
                  }}
                  style={{
                    "font-family": '"Lucida Console", Monaco, monospace',
                    "font-size": "11px",
                    padding: "8px",
                    border: `2px solid ${keyError() ? "var(--danger-red)" : "var(--ink)"}`,
                    "background-color": "var(--surface-light)",
                    color: "var(--text)",
                    outline: "none",
                  }}
                />
                <Show when={keyError()}>
                  <div
                    style={{
                      "font-family": '"Lucida Console", Monaco, monospace',
                      "font-size": "10px",
                      color: "var(--text-red)",
                      padding: "6px 8px",
                      border: "2px solid var(--danger-red)",
                      "background-color": "var(--surface-light)",
                      "line-height": "1.4",
                    }}
                  >
                    {keyError()}
                  </div>
                </Show>
                <div
                  style={{
                    display: "flex",
                    gap: "6px",
                    "justify-content": "flex-end",
                  }}
                >
                  <Show when={groqKey()}>
                    <button
                      onClick={() => {
                        saveKey("");
                        setShowKeyModal(false);
                        setDraftKey("");
                      }}
                      style={{
                        "font-family": "var(--font-retro)",
                        "font-size": "9px",
                        padding: "6px 12px",
                        border: "3px solid var(--ink)",
                        "background-color": "var(--danger-red)",
                        cursor: "pointer",
                        color: "white",
                        "font-weight": "bold",
                        "box-shadow": "4px 3px 0 var(--shadow)",
                      }}
                    >
                      REMOVE
                    </button>
                  </Show>
                  <button
                    onClick={handleKeyDone}
                    disabled={!draftKey().trim() || testingKey()}
                    style={{
                      "font-family": "var(--font-retro)",
                      "font-size": "9px",
                      padding: "6px 12px",
                      border: "3px solid var(--ink)",
                      "background-color":
                        !draftKey().trim() || testingKey()
                          ? "#808080"
                          : "var(--primary-green)",
                      cursor:
                        !draftKey().trim() || testingKey()
                          ? "default"
                          : "pointer",
                      color:
                        !draftKey().trim() || testingKey()
                          ? "var(--text-muted)"
                          : "white",
                      "font-weight": "bold",
                      "box-shadow":
                        !draftKey().trim() || testingKey()
                          ? "none"
                          : "4px 3px 0 var(--shadow)",
                    }}
                  >
                    {testingKey() ? "TESTING..." : "DONE"}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </Show>
        <div style={{ display: "flex", gap: "6px", "flex-shrink": 0 }}>
          <button
            title={groqKey() ? "Change Groq API key" : "Set Groq API key"}
            onClick={() => {
              setDraftKey(groqKey());
              setKeyError(null);
              setShowKeyModal(true);
            }}
            style={{
              flex: 1,
              "font-family": "var(--font-retro)",
              "font-size": "9px",
              padding: "8px 10px",
              border: "3px solid var(--ink)",
              "background-color": groqKey()
                ? "var(--primary-green)"
                : "var(--primary-red)",
              cursor: "pointer",
              color: "white",
              "font-weight": "bold",
              "box-shadow": "4px 3px 0 var(--shadow)",
            }}
          >
            {groqKey() ? "MANAGE KEY" : "ADD KEY"}
          </button>
          <select
            title="Select AI model speed"
            value={smartModel() ? "smart" : "fast"}
            onChange={(e) => setSmartModel(e.currentTarget.value === "smart")}
            style={{
              flex: 1,
              "font-family": "var(--font-retro)",
              "font-size": "9px",
              padding: "8px 12px",
              border: "3px solid var(--ink)",
              "background-color": "var(--surface-light)",
              cursor: "pointer",
              color: "var(--text)",
              "font-weight": "bold",
              "box-shadow": "4px 3px 0 var(--shadow)",
              "text-align": "center",
            }}
          >
            <option value="fast">GPT-20B</option>
            <option value="smart">QWEN-27B</option>
          </select>
          <button
            title="Clear chat history"
            onClick={handleClear}
            disabled={loading() || messages().length === 0}
            style={{
              flex: 1,
              "font-family": "var(--font-retro)",
              "font-size": "9px",
              padding: "8px 10px",
              border: "3px solid var(--ink)",
              "background-color":
                loading() || messages().length === 0
                  ? "#808080"
                  : "var(--danger-red)",
              cursor:
                loading() || messages().length === 0 ? "default" : "pointer",
              color:
                loading() || messages().length === 0
                  ? "var(--text-muted)"
                  : "white",
              "font-weight": "bold",
              "box-shadow":
                loading() || messages().length === 0
                  ? "none"
                  : "4px 3px 0 var(--shadow)",
            }}
          >
            CLEAR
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
          <div
            style={{ display: "flex", "flex-direction": "column", gap: "6px" }}
          >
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
                "background-color":
                  loading() || !input().trim()
                    ? "#808080"
                    : "var(--primary-blue)",
                cursor: loading() || !input().trim() ? "default" : "pointer",
                color:
                  loading() || !input().trim() ? "var(--text-muted)" : "white",
                "font-weight": "bold",
                "box-shadow":
                  loading() || !input().trim()
                    ? "none"
                    : "4px 3px 0 var(--shadow)",
              }}
            >
              SEND
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
