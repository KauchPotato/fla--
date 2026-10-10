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
      json: async () => ({ content: "mock response", rateLimited: false }),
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

  it("has SEND and CLEAR buttons", () => {
    render(() => <AIChatPanel active={true} />, container);
    const buttons = container.querySelectorAll("button");
    const labels = Array.from(buttons).map((b) => b.textContent?.trim());
    expect(labels).toContain("SEND");
    expect(labels).toContain("CLEAR");
  });

  it("has a model selector with GPT-20B and QWEN-27B options", () => {
    render(() => <AIChatPanel active={true} />, container);
    const select = container.querySelector("select");
    expect(select).toBeTruthy();
    const options = select?.querySelectorAll("option");
    expect(options?.length).toBe(2);
    expect(options?.[0].textContent).toBe("GPT-20B");
    expect(options?.[1].textContent).toBe("QWEN-27B");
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

  it("CLEAR button is disabled when no messages", () => {
    render(() => <AIChatPanel active={true} />, container);
    const buttons = container.querySelectorAll("button");
    const clearBtn = Array.from(buttons).find((b) => b.textContent?.trim() === "CLEAR");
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

  it("includes editor content and smartModel in fetch body", async () => {
    mockSource.mockReturnValue("tm foo { }");
    mockSmartModel.mockReturnValue(true);

    render(() => <AIChatPanel active={true} />, container);
    const textarea = container.querySelector("textarea")!;
    textarea.value = "explain this tm";
    textarea.dispatchEvent(new Event("input", { bubbles: true }));

    const buttons = container.querySelectorAll("button");
    const sendBtn = Array.from(buttons).find((b) => b.textContent?.trim() === "SEND") as HTMLButtonElement;
    sendBtn.click();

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

    const clearBtn = Array.from(buttons).find((b) => b.textContent?.trim() === "CLEAR") as HTMLButtonElement;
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

  it("opens key modal when key button is clicked", () => {
    render(() => <AIChatPanel active={true} />, container);
    const buttons = container.querySelectorAll("button");
    const keyBtn = Array.from(buttons).find((b) => b.title?.includes("Groq API key")) as HTMLButtonElement;
    expect(keyBtn).toBeTruthy();
    keyBtn.click();

    expect(container.textContent).toContain("GROQ API KEY");
    expect(container.querySelector('input[type="password"]')).toBeTruthy();
  });

  it("closes key modal when X button is clicked", async () => {
    render(() => <AIChatPanel active={true} />, container);
    const buttons = container.querySelectorAll("button");
    const keyBtn = Array.from(buttons).find((b) => b.title?.includes("Groq API key")) as HTMLButtonElement;
    keyBtn.click();

    expect(container.textContent).toContain("GROQ API KEY");

    const closeBtn = container.querySelector('[aria-label="Close"]') as HTMLButtonElement;
    closeBtn.click();

    await new Promise((r) => requestAnimationFrame(r));
    expect(container.textContent).not.toContain("GROQ API KEY");
  });

  it("closes key modal when backdrop is clicked", async () => {
    render(() => <AIChatPanel active={true} />, container);
    const buttons = container.querySelectorAll("button");
    const keyBtn = Array.from(buttons).find((b) => b.title?.includes("Groq API key")) as HTMLButtonElement;
    keyBtn.click();

    expect(container.textContent).toContain("GROQ API KEY");

    const modalContent = container.querySelector('[aria-label="Close"]')?.parentElement?.parentElement;
    const backdrop = modalContent?.parentElement;
    expect(backdrop).toBeTruthy();
    backdrop!.dispatchEvent(new MouseEvent("click", { bubbles: true }));

    await new Promise((r) => requestAnimationFrame(r));
    expect(container.textContent).not.toContain("GROQ API KEY");
  });

  it("DONE button is disabled when key input is blank", () => {
    render(() => <AIChatPanel active={true} />, container);
    const buttons = container.querySelectorAll("button");
    const keyBtn = Array.from(buttons).find((b) => b.title?.includes("Groq API key")) as HTMLButtonElement;
    keyBtn.click();

    const doneBtn = Array.from(container.querySelectorAll("button")).find((b) => b.textContent?.trim() === "DONE");
    expect(doneBtn?.disabled).toBe(true);
  });

  it("DONE button is enabled when key input has text", () => {
    render(() => <AIChatPanel active={true} />, container);
    const buttons = container.querySelectorAll("button");
    const keyBtn = Array.from(buttons).find((b) => b.title?.includes("Groq API key")) as HTMLButtonElement;
    keyBtn.click();

    const input = container.querySelector('input[type="password"]') as HTMLInputElement;
    input.value = "gsk_test123";
    input.dispatchEvent(new Event("input", { bubbles: true }));

    const doneBtn = Array.from(container.querySelectorAll("button")).find((b) => b.textContent?.trim() === "DONE");
    expect(doneBtn?.disabled).toBe(false);
  });

  it("validates key and closes modal on success", async () => {
    render(() => <AIChatPanel active={true} />, container);
    const buttons = container.querySelectorAll("button");
    const keyBtn = Array.from(buttons).find((b) => b.title?.includes("Groq API key")) as HTMLButtonElement;
    keyBtn.click();

    const input = container.querySelector('input[type="password"]') as HTMLInputElement;
    input.value = "gsk_validkey";
    input.dispatchEvent(new Event("input", { bubbles: true }));

    const doneBtn = Array.from(container.querySelectorAll("button")).find((b) => b.textContent?.trim() === "DONE") as HTMLButtonElement;
    doneBtn.click();

    await new Promise((r) => setTimeout(r, 50));

    expect(fetchMock).toHaveBeenCalledWith("/api/ai/chat", expect.objectContaining({
      headers: expect.objectContaining({ "x-groq-key": "gsk_validkey" }),
    }));
    expect(container.textContent).not.toContain("GROQ API KEY");
  });

  it("shows error when key validation fails", async () => {
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 401,
      json: async () => ({ error: "Invalid API key" }),
    });

    render(() => <AIChatPanel active={true} />, container);
    const buttons = container.querySelectorAll("button");
    const keyBtn = Array.from(buttons).find((b) => b.title?.includes("Groq API key")) as HTMLButtonElement;
    keyBtn.click();

    const input = container.querySelector('input[type="password"]') as HTMLInputElement;
    input.value = "gsk_invalid";
    input.dispatchEvent(new Event("input", { bubbles: true }));

    const doneBtn = Array.from(container.querySelectorAll("button")).find((b) => b.textContent?.trim() === "DONE") as HTMLButtonElement;
    doneBtn.click();

    await new Promise((r) => setTimeout(r, 50));

    expect(container.textContent).toContain("Invalid API key");
    expect(container.textContent).toContain("GROQ API KEY");
  });

  it("REMOVE button removes the saved key", async () => {
    localStorage.setItem("groq-api-key", "gsk_existingkey");

    render(() => <AIChatPanel active={true} />, container);
    const buttons = container.querySelectorAll("button");
    const keyBtn = Array.from(buttons).find((b) => b.title?.includes("Groq API key")) as HTMLButtonElement;
    keyBtn.click();

    const removeBtn = Array.from(container.querySelectorAll("button")).find((b) => b.textContent?.trim() === "REMOVE");
    expect(removeBtn).toBeTruthy();
    (removeBtn as HTMLButtonElement).click();

    await new Promise((r) => requestAnimationFrame(r));
    expect(container.textContent).not.toContain("GROQ API KEY");
    expect(localStorage.getItem("groq-api-key")).toBeNull();

    localStorage.removeItem("groq-api-key");
  });

  it("link to help section dispatches open-help-ai event", () => {
    localStorage.setItem("groq-api-key", "gsk_testkey123");
    render(() => <AIChatPanel active={true} />, container);
    const buttons = container.querySelectorAll("button");
    const keyBtn = Array.from(buttons).find((b) => b.title?.includes("Groq API key")) as HTMLButtonElement;
    keyBtn.click();

    const helpLink = Array.from(container.querySelectorAll("a")).find((a) => a.textContent?.includes("AI help section"));
    expect(helpLink).toBeTruthy();

    let eventFired = false;
    window.addEventListener("open-help-ai", () => { eventFired = true; }, { once: true });
    helpLink?.click();

    expect(eventFired).toBe(true);
    localStorage.removeItem("groq-api-key");
  });

  it("ADD KEY button is red when no key is set", () => {
    render(() => <AIChatPanel active={true} />, container);
    const buttons = container.querySelectorAll("button");
    const keyBtn = Array.from(buttons).find((b) => b.textContent?.trim() === "ADD KEY") as HTMLButtonElement;
    expect(keyBtn).toBeTruthy();
    expect(keyBtn.style.backgroundColor).toBe("var(--primary-red)");
  });

  it("MANAGE KEY button is green when a key is set", () => {
    localStorage.setItem("groq-api-key", "gsk_testkey123");
    render(() => <AIChatPanel active={true} />, container);
    const buttons = container.querySelectorAll("button");
    const keyBtn = Array.from(buttons).find((b) => b.textContent?.trim() === "MANAGE KEY") as HTMLButtonElement;
    expect(keyBtn).toBeTruthy();
    expect(keyBtn.style.backgroundColor).toBe("var(--primary-green)");
    localStorage.removeItem("groq-api-key");
  });

  it("shows no key message when no key is set", () => {
    render(() => <AIChatPanel active={true} />, container);
    const buttons = container.querySelectorAll("button");
    const keyBtn = Array.from(buttons).find((b) => b.title?.includes("Groq API key")) as HTMLButtonElement;
    keyBtn.click();

    expect(container.textContent).toContain("No API key set");
    const helpLink = Array.from(container.querySelectorAll("a")).find((a) => a.textContent?.includes("AI help section"));
    expect(helpLink).toBeTruthy();
  });

  it("shows active key flavor text when a key is set", () => {
    localStorage.setItem("groq-api-key", "gsk_testkey123");
    render(() => <AIChatPanel active={true} />, container);
    const buttons = container.querySelectorAll("button");
    const keyBtn = Array.from(buttons).find((b) => b.title?.includes("Groq API key")) as HTMLButtonElement;
    keyBtn.click();

    expect(container.textContent).toContain("You are using your own Groq API key");
    localStorage.removeItem("groq-api-key");
  });
});
