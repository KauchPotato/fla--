import { createSignal, onMount, Show } from "solid-js";
import type { Component } from "solid-js";
import { authClient } from "~/lib/auth-client";
import ThemeToggle from "~/components/ThemeToggle";

function getRedirectTarget(): string {
  const raw = new URLSearchParams(window.location.search).get("redirect") || "/";
  // Reject protocol-relative URLs and self-redirects to avoid open redirects and reload loops
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/login")) {
    return "/";
  }
  return raw;
}

const LoginPage: Component = () => {
  const [error, setError] = createSignal("");
  const [processing, setProcessing] = createSignal(false);

  onMount(async () => {
    const { data } = await authClient.getSession();
    if (data?.user) {
      window.location.href = getRedirectTarget();
    }
  });

  async function handleGitHub() {
    setProcessing(true);
    setError("");
    try {
      await authClient.signIn.social({
        provider: "github",
        callbackURL: getRedirectTarget(),
      });
    } catch (err: any) {
      setError(err.message || "Failed to authenticate with GitHub");
      setProcessing(false);
    }
  }

  async function handleGoogle() {
    setProcessing(true);
    setError("");
    try {
      await authClient.signIn.social({
        provider: "google",
        callbackURL: getRedirectTarget(),
      });
    } catch (err: any) {
      setError(err.message || "Failed to authenticate with Google");
      setProcessing(false);
    }
  }

  return (
    <div
      class="min-h-screen flex items-center justify-center"
      style={{ "background-color": "var(--frame-bg)", padding: "2rem" }}
    >
      <div
        class="retro-window"
        style={{
          "border-left": "12px solid var(--ink)",
          "border-right": "12px solid var(--ink)",
          "border-top": "12px solid var(--ink)",
          "border-bottom": "12px solid var(--ink)",
          "max-width": "28rem",
          width: "100%",
        }}
      >
        <div class="flex justify-end mb-4">
          <ThemeToggle />
        </div>
        <h1>FLA-- TM Editor</h1>
        <hr class="retro-separator" />

        <div class="text-center mb-6">
          <p
            class="retro-text"
            style={{ "font-size": "14px", "margin-bottom": "1.5rem" }}
          >
            Sign in to continue
          </p>
        </div>

        <Show when={error()}>
          <div
            class="retro-bordered"
            style={{
              "background-color": "var(--accent-yellow)",
              color: "var(--text)",
              padding: "0.75rem",
              "margin-bottom": "1rem",
              "font-family": "var(--font-retro)",
              "font-size": "10px",
              "text-align": "center",
            }}
          >
            {error()}
          </div>
        </Show>

        <Show
          when={processing()}
          fallback={
            <div class="flex flex-col gap-4">
              <button
                class="retro-btn-base w-full"
                style={{
                  "background-color": "var(--surface-light)",
                  color: "var(--text)",
                  "text-shadow": "none",
                  padding: "1rem",
                  "font-size": "12px",
                  display: "flex",
                  "align-items": "center",
                  "justify-content": "center",
                  gap: "12px",
                }}
                onClick={handleGitHub}
              >
                <svg
                  style={{ width: "20px", height: "20px" }}
                  viewBox="0 0 24 24"
                  fill="currentColor"
                >
                  <path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0024 12c0-6.63-5.37-12-12-12z" />
                </svg>
                Continue with GitHub
              </button>

              <button
                class="retro-btn-base w-full"
                style={{
                  "background-color": "var(--surface-light)",
                  color: "var(--text)",
                  "text-shadow": "none",
                  padding: "1rem",
                  "font-size": "12px",
                  display: "flex",
                  "align-items": "center",
                  "justify-content": "center",
                  gap: "12px",
                }}
                onClick={handleGoogle}
              >
                <svg style={{ width: "20px", height: "20px" }} viewBox="0 0 24 24">
                  <path
                    fill="#4285F4"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 01-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                  />
                </svg>
                Continue with Google
              </button>

              <a
                href="/"
                class="retro-btn-base w-full"
                style={{
                  "background-color": "var(--primary-blue)",
                  color: "var(--light-text)",
                  "text-shadow": "none",
                  padding: "1rem",
                  "font-size": "12px",
                  display: "flex",
                  "align-items": "center",
                  "justify-content": "center",
                  "text-decoration": "none",
                }}
              >
                Back to Home
              </a>
            </div>
          }
        >
          <div
            class="text-center"
            style={{
              "font-family": "var(--font-retro)",
              "font-size": "10px",
              color: "var(--text)",
              padding: "2rem",
            }}
          >
            Authenticating...
          </div>
        </Show>
      </div>
    </div>
  );
};

export default LoginPage;
