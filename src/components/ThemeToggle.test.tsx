import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render } from "solid-js/web";
import ThemeToggle from "./ThemeToggle";

describe("ThemeToggle Component", () => {
  let container: HTMLDivElement;
  let dispose: (() => void) | undefined;

  beforeEach(() => {
    delete document.documentElement.dataset.theme;
    localStorage.clear();
    container = document.createElement("div");
    document.body.appendChild(container);
  });

  afterEach(() => {
    dispose?.();
    dispose = undefined;
    container.remove();
    delete document.documentElement.dataset.theme;
    vi.useRealTimers();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  function mountToggle() {
    dispose = render(() => <ThemeToggle />, container);
    const button = container.querySelector("button");
    expect(button).not.toBeNull();
    return button!;
  }

  function expectButtonTheme(button: HTMLButtonElement, theme: "light" | "dark") {
    expect(button.getAttribute("aria-pressed")).toBe(String(theme === "dark"));
    expect(button.getAttribute("aria-label")).toBe(
      theme === "dark" ? "Switch to light mode" : "Switch to dark mode",
    );
    expect(button.title).toBe(
      theme === "dark" ? "Switch to light mode" : "Switch to dark mode",
    );
    expect(button.textContent).toBe(theme === "dark" ? "☀" : "☾");
  }

  it("defaults to unpressed light mode when the root has no theme", () => {
    const button = mountToggle();

    expect(button.type).toBe("button");
    expect(button.getAttribute("aria-label")).toBe("Switch to dark mode");
    expectButtonTheme(button, "light");
    expect(document.documentElement.hasAttribute("data-theme")).toBe(false);
    expect(localStorage.getItem("fla-theme")).toBeNull();
  });

  it("reads dark mode from the root dataset on mount without writing storage", () => {
    document.documentElement.dataset.theme = "dark";
    const setItem = vi.spyOn(Storage.prototype, "setItem");

    const button = mountToggle();

    expectButtonTheme(button, "dark");
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    expect(setItem).not.toHaveBeenCalled();
  });

  it("toggles both directions and keeps the root, storage, and button in sync", () => {
    const button = mountToggle();
    const setItem = vi.spyOn(Storage.prototype, "setItem");

    button.click();

    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    expect(localStorage.getItem("fla-theme")).toBe("dark");
    expect(setItem).toHaveBeenNthCalledWith(1, "fla-theme", "dark");
    expectButtonTheme(button, "dark");

    button.click();

    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
    expect(localStorage.getItem("fla-theme")).toBe("light");
    expect(setItem).toHaveBeenNthCalledWith(2, "fla-theme", "light");
    expect(setItem).toHaveBeenCalledTimes(2);
    expectButtonTheme(button, "light");
  });

  it("shows and dismisses a message after five rapid clicks", () => {
    vi.useFakeTimers();
    const button = mountToggle();

    for (let click = 0; click < 5; click++) button.click();

    expect(container.querySelector('[role="status"]')?.textContent).toBe(
      "No need to show off that you're not epileptic buddy",
    );
    expect(document.documentElement.dataset.theme).toBe("dark");

    vi.advanceTimersByTime(2800);

    expect(container.querySelector('[role="status"]')).toBeNull();
  });

  it.each(["dark", "light"] as const)("preserves the root's %s choice on remount", (theme) => {
    document.documentElement.dataset.theme = theme === "dark" ? "light" : "dark";
    const button = mountToggle();
    button.click();
    expectButtonTheme(button, theme);

    dispose?.();
    dispose = undefined;
    container.replaceChildren();

    const remountedButton = mountToggle();

    expect(remountedButton).not.toBe(button);
    expectButtonTheme(remountedButton, theme);
    expect(document.documentElement.getAttribute("data-theme")).toBe(theme);
    expect(localStorage.getItem("fla-theme")).toBe(theme);
  });

  it("still switches both directions when localStorage.setItem throws", () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("Storage unavailable");
    });
    const button = mountToggle();

    expect(() => button.click()).not.toThrow();

    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    expectButtonTheme(button, "dark");
    expect(setItem).toHaveBeenNthCalledWith(1, "fla-theme", "dark");
    expect(localStorage.getItem("fla-theme")).toBeNull();

    expect(() => button.click()).not.toThrow();

    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
    expectButtonTheme(button, "light");
    expect(setItem).toHaveBeenNthCalledWith(2, "fla-theme", "light");
    expect(setItem).toHaveBeenCalledTimes(2);
    expect(localStorage.getItem("fla-theme")).toBeNull();
  });
});
