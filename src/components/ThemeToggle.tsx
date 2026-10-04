import { createSignal, onCleanup, onMount, Show } from "solid-js";

export default function ThemeToggle() {
  const [dark, setDark] = createSignal(false);
  const [showMessage, setShowMessage] = createSignal(false);
  let clickCount = 0;
  let lastClickAt: number | undefined;
  let hideMessageTimer: number | undefined;

  onMount(() => {
    setDark(document.documentElement.dataset.theme === "dark");
  });

  function toggleTheme() {
    const nextDark = !dark();
    const theme = nextDark ? "dark" : "light";
    document.documentElement.dataset.theme = theme;
    setDark(nextDark);
    try {
      localStorage.setItem("fla-theme", theme);
    } catch {
      // Keep switching usable when browser storage is unavailable.
    }
  }

  function handleClick() {
    const now = Date.now();
    clickCount = lastClickAt !== undefined && now - lastClickAt <= 1200
      ? clickCount + 1
      : 1;
    lastClickAt = now;

    toggleTheme();

    if (clickCount < 5) return;

    clickCount = 0;
    setShowMessage(true);
    window.clearTimeout(hideMessageTimer);
    hideMessageTimer = window.setTimeout(() => setShowMessage(false), 2800);
  }

  onCleanup(() => {
    if (hideMessageTimer !== undefined) {
      window.clearTimeout(hideMessageTimer);
    }
  });

  return (
    <div class="retro-theme-toggle-wrap">
      <button
        type="button"
        class="retro-btn-base retro-theme-toggle"
        aria-label={dark() ? "Switch to light mode" : "Switch to dark mode"}
        aria-pressed={dark()}
        title={dark() ? "Switch to light mode" : "Switch to dark mode"}
        onClick={handleClick}
        style={{
          "background-color": dark() ? "var(--primary-blue)" : "var(--surface-light)",
          color: dark() ? "var(--white)" : "var(--text)",
          "text-shadow": "none",
          display: "flex",
          "align-items": "center",
          "justify-content": "center",
          width: "36px",
          height: "36px",
          padding: "0",
          "font-size": "18px",
          "line-height": "1",
        }}
      >
        <span aria-hidden="true">{dark() ? "☀" : "☾"}</span>
      </button>
      <Show when={showMessage()}>
        <div class="retro-theme-surprise" role="status">
          No need to show off that you're not epileptic buddy
        </div>
      </Show>
    </div>
  );
}
