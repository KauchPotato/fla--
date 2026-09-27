import { createSignal, onMount } from "solid-js";

export default function ThemeToggle() {
  const [dark, setDark] = createSignal(false);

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

  return (
    <button
      type="button"
      class="retro-btn-base retro-theme-toggle"
      aria-label="Dark mode"
      aria-pressed={dark()}
      title={dark() ? "Switch to light mode" : "Switch to dark mode"}
      onClick={toggleTheme}
      style={{
        "background-color": dark() ? "var(--primary-blue)" : "var(--surface-light)",
        color: dark() ? "var(--white)" : "var(--text)",
        "text-shadow": "none",
        "font-size": "10px",
        padding: "8px 10px",
        "white-space": "nowrap",
      }}
    >
      {dark() ? "]" : "●"}
    </button>
  );
}
