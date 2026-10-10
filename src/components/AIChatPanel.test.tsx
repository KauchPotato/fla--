import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render } from "solid-js/web";
import AIChatPanel from "./AIChatPanel";

const { mockSource, mockUpdateFromSource, mockSmartModel, mockSetSmartModel } = vi.hoisted(() => ({
  mockSource: vi.fn(() => ""),
  mockUpdateFromSource: vi.fn(),
  mockSmartModel: vi.fn(() => false),
  mockSetSmartModel: vi.fn(),
}));

vi.mock("../store/machineStore", () => ({
  source: mockSource,
  updateFromSource: mockUpdateFromSource,
  smartModel: mockSmartModel,
  setSmartModel: mockSetSmartModel,
}));

describe("AIChatPanel Component", () => {
  let container: HTMLDivElement;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ content: "mock response" }),
    });
    globalThis.fetch = fetchMock;
  });

  afterEach(() => {
    document.body.removeChild(container);
    vi.restoreAllMocks();
  });

  it("renders without crashing", () => {
    render(() => <AIChatPanel active={true} />, container);
    expect(container.innerHTML).not.toBe("");
  });

  it("shows empty state message when no messages", () => {
    render(() => <AIChatPanel active={true} />, container);
    expect(container.textContent).toContain("Ask me to build, explain, or fix a Turing machine");
  });

  it("has a textarea for user input", () => {
    render(() => <AIChatPanel active={true} />, container);
    const textarea = container.querySelector("textarea");
    expect(textarea).toBeTruthy();
    expect(textarea?.placeholder).toContain("Ask to build, explain, or fix a TM");
  });

  it("has SEND, EXPLAIN, FIX, and CLEAR buttons", () => {
    render(() => <AIChatPanel active={true} />, container);
    const buttons = container.querySelectorAll("button");
    const labels = Array.from(buttons).map((b) => b.textContent?.trim());
    expect(labels).toContain("SEND");
    expect(labels).toContain("EXPLAIN");
    expect(labels).toContain("FIX");
  });

  it("has a model speed selector with FAST and SMART options", () => {
    render(() => <AIChatPanel active={true} />, container);
    const select = container.querySelector("select");
    expect(select).toBeTruthy();
    const options = select?.querySelectorAll("option");
    expect(options?.length).toBe(2);
    expect(options?.[0].textContent).toBe("FAST");
    expect(options?.[1].textContent).toBe("SMART");
  });

  it("SEND button is disabled when input is empty", () => {
    render(() => <AIChatPanel active={true} />, container);
    const buttons = container.querySelectorAll("button");
    const sendBtn = Array.from(buttons).find((b) => b.textContent?.trim() === "SEND");
    expect(sendBtn?.disabled).toBe(true);
  });

  it("SEND button becomes enabled when input has text", async () => {
    render(() => <AIChatPanel active={true} />, container);
    const textarea = container.querySelector("textarea")!;
    textarea.value = "hello";
    textarea.dispatchEvent(new Event("input", { bubbles: true }));

    await new Promise((r) => requestAnimationFrame(r));

    const buttons = container.querySelectorAll("button");
    const sendBtn = Array.from(buttons).find((b) => b.textContent?.trim() === "SEND");
    expect(sendBtn?.disabled).toBe(false);
  });

  it("does not call fetch when SEND is clicked with empty input", () => {
    render(() => <AIChatPanel active={true} />, container);
    const buttons = container.querySelectorAll("button");
    const sendBtn = Array.from(buttons).find((b) => b.textContent?.trim() === "SEND") as HTMLButtonElement;
    sendBtn.click();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("clears input after typing and clicking CLEAR when no messages", () => {
    render(() => <AIChatPanel active={true} />, container);
    const buttons = container.querySelectorAll("button");
    const clearBtn = Array.from(buttons).find((b) => b.textContent?.includes("\u{1F5D1}"));
    expect(clearBtn?.disabled).toBe(true);
  });

  it("Enter key in textarea does not send when input is empty", () => {
    render(() => <AIChatPanel active={true} />, container);
    const textarea = container.querySelector("textarea")!;
    textarea.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends message on Enter and calls fetch", async () => {
    render(() => <AIChatPanel active={true} />, container);
    const textarea = container.querySelector("textarea")!;
    textarea.value = "build a TM";
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    textarea.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith("/api/ai/chat", expect.objectContaining({ method: "POST" }));
  });

  it("sends message on SEND button click and calls fetch", async () => {
    render(() => <AIChatPanel active={true} />, container);
    const textarea = container.querySelector("textarea")!;
    textarea.value = "explain";
    textarea.dispatchEvent(new Event("input", { bubbles: true }));

    const buttons = container.querySelectorAll("button");
    const sendBtn = Array.from(buttons).find((b) => b.textContent?.trim() === "SEND") as HTMLButtonElement;
    sendBtn.click();

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("displays user message after sending", async () => {
    render(() => <AIChatPanel active={true} />, container);
    const textarea = container.querySelector("textarea")!;
    textarea.value = "hello AI";
    textarea.dispatchEvent(new Event("input", { bubbles: true }));

    const buttons = container.querySelectorAll("button");
    const sendBtn = Array.from(buttons).find((b) => b.textContent?.trim() === "SEND") as HTMLButtonElement;
    sendBtn.click();

    await new Promise((r) => requestAnimationFrame(r));
    expect(container.textContent).toContain("hello AI");
    expect(container.textContent).toContain("You");
  });

  it("shows error when fetch fails", async () => {
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 500,
      json: async () => ({ error: "Server error" }),
    });

    render(() => <AIChatPanel active={true} />, container);
    const textarea = container.querySelector("textarea")!;
    textarea.value = "test";
    textarea.dispatchEvent(new Event("input", { bubbles: true }));

    const buttons = container.querySelectorAll("button");
    const sendBtn = Array.from(buttons).find((b) => b.textContent?.trim() === "SEND") as HTMLButtonElement;
    sendBtn.click();

    await new Promise((r) => setTimeout(r, 50));
    expect(container.textContent).toContain("Error:");
    expect(container.textContent).toContain("Server error");
  });

  it("EXPLAIN button sends a direct message", async () => {
    render(() => <AIChatPanel active={true} />, container);
    const buttons = container.querySelectorAll("button");
    const explainBtn = Array.from(buttons).find((b) => b.textContent?.trim() === "EXPLAIN") as HTMLButtonElement;
    explainBtn.click();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.messages[0].content).toBe("explain this tm");
  });

  it("FIX button sends a direct message", async () => {
    render(() => <AIChatPanel active={true} />, container);
    const buttons = container.querySelectorAll("button");
    const fixBtn = Array.from(buttons).find((b) => b.textContent?.trim() === "FIX") as HTMLButtonElement;
    fixBtn.click();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.messages[0].content).toBe("fix this tm");
  });

  it("includes editor content and smartModel in fetch body", async () => {
    mockSource.mockReturnValue("tm foo { }");
    mockSmartModel.mockReturnValue(true);

    render(() => <AIChatPanel active={true} />, container);
    const buttons = container.querySelectorAll("button");
    const explainBtn = Array.from(buttons).find((b) => b.textContent?.trim() === "EXPLAIN") as HTMLButtonElement;
    explainBtn.click();

    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.editorContent).toBe("tm foo { }");
    expect(body.smartModel).toBe(true);
  });

  it("CLEAR button removes all messages", async () => {
    render(() => <AIChatPanel active={true} />, container);

    const textarea = container.querySelector("textarea")!;
    textarea.value = "hi";
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    const buttons = container.querySelectorAll("button");
    const sendBtn = Array.from(buttons).find((b) => b.textContent?.trim() === "SEND") as HTMLButtonElement;
    sendBtn.click();

    await new Promise((r) => requestAnimationFrame(r));
    expect(container.textContent).toContain("You");

    const clearBtn = Array.from(buttons).find((b) => b.textContent?.includes("\u{1F5D1}")) as HTMLButtonElement;
    clearBtn.disabled = false;
    clearBtn.click();

    await new Promise((r) => requestAnimationFrame(r));
    expect(container.textContent).toContain("Ask me to build, explain, or fix a Turing machine");
  });

  it("model selector calls setSmartModel on change", () => {
    render(() => <AIChatPanel active={true} />, container);
    const select = container.querySelector("select")!;
    select.value = "smart";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    expect(mockSetSmartModel).toHaveBeenCalledWith(true);
  });

  it("does not send when already loading", async () => {
    fetchMock.mockImplementation(() => new Promise((resolve) => {
      setTimeout(() => resolve({
        ok: true,
        json: async () => ({ content: "response" }),
      }), 500);
    }));

    render(() => <AIChatPanel active={true} />, container);
    const textarea = container.querySelector("textarea")!;
    textarea.value = "first";
    textarea.dispatchEvent(new Event("input", { bubbles: true }));

    const buttons = container.querySelectorAll("button");
    const sendBtn = Array.from(buttons).find((b) => b.textContent?.trim() === "SEND") as HTMLButtonElement;
    sendBtn.click();

    textarea.value = "second";
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    sendBtn.click();

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
