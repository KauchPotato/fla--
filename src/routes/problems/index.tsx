import { Title } from "@solidjs/meta";
import { For, Show, createSignal, onMount } from "solid-js";
import "~/components/ProblemPanel.css";
import ThemeToggle from "~/components/ThemeToggle";
import { authClient } from "~/lib/auth-client";
import { fetchProblemList } from "~/lib/problems";
import type { ProblemListItem } from "~/engine/problemTypes";

export default function ProblemsPage() {
  const session = authClient.useSession();
  const [problems, setProblems] = createSignal<ProblemListItem[]>([]);
  const [loading, setLoading] = createSignal(true);
  const isLoggedIn = () => !!session().data?.user;

  // Client-side only: relative fetch URLs are not resolvable during SSR, and
  // the solved badges depend on the caller's cookie anyway.
  onMount(async () => {
    setProblems(await fetchProblemList());
    setLoading(false);
  });

  return (
    // base.css clips the body, so long pages scroll inside their own container.
    <div
      class="min-h-screen"
      style={{ "background-color": "var(--bg)", height: "100vh", "overflow-y": "auto" }}
    >
      <Title>Problems · FLA--</Title>

      <header class="retro-navbar flex items-center justify-between px-4 flex-wrap">
        <div class="flex items-center gap-3">
          <a href="/" class="retro-brand retro-brand-button flex items-center justify-center" aria-label="FLA-- home">
            FLA--
          </a>
          <nav class="flex items-center gap-2" aria-label="Sections">
            <a href="/" class="retro-btn-base retro-btn-auth retro-btn-signout flex items-center">HOME</a>
            <a href="/daily" class="retro-btn-base retro-btn-auth retro-btn-signout flex items-center">DAILY</a>
            <a href="/create-problem" class="retro-btn-base retro-btn-auth retro-btn-signin flex items-center">
              CREATE PROBLEM
            </a>
          </nav>
        </div>
        <div class="flex items-center gap-3">
          <ThemeToggle />
          <Show
            when={isLoggedIn()}
            fallback={
              <a
                href="/login?redirect=/problems"
                class="retro-btn-base retro-btn-auth retro-btn-signin flex items-center"
              >
                SIGN IN
              </a>
            }
          >
            <button class="retro-btn-base retro-btn-auth retro-btn-signout" onClick={() => authClient.signOut()}>
              SIGN OUT
            </button>
          </Show>
        </div>
      </header>

      <div
        class="home-content"
        style={{ "max-width": "72rem", margin: "0 auto", padding: "0 1.5rem 2rem" }}
      >
        <div class="retro-window">
          <h1>PROBLEM SET</h1>
          <hr class="retro-separator" />

          <Show when={!isLoggedIn()}>
            <p class="retro-welcome-text" style={{ "margin-bottom": "16px" }}>
              You can solve without an account — signing in records which problems
              you have cleared.
            </p>
          </Show>

          <div class="pixel-panel">
            <Show
              when={!loading()}
              fallback={
                <div class="text-center py-12">
                  <div class="text-3xl mb-4">⏳</div>
                  <span class="retro-text retro-status-text">LOADING...</span>
                </div>
              }
            >
              <Show
                when={problems().length > 0}
                fallback={
                  <div class="text-center py-12">
                    <p class="retro-text retro-status-text mb-2">NO PROBLEMS YET</p>
                    <p class="retro-search-empty">
                      Run <code>psql "$DATABASE_URL" -f sql/problems.sql</code> to load
                      the built-in set.
                    </p>
                  </div>
                }
              >
                <div class="retro-problem-grid">
                  <For each={problems()}>
                    {(entry) => (
                      <a href={`/problems/${entry.slug}`} class="retro-problem-card">
                        <div class="flex items-center justify-between gap-2">
                          <span
                            class={`retro-problem-chip retro-problem-chip-${entry.difficulty}`}
                          >
                            {entry.difficulty.toUpperCase()}
                          </span>
                          <Show when={entry.solved}>
                            <span class="retro-problem-cleared">CLEARED ✓</span>
                          </Show>
                        </div>
                        <p class="retro-problem-card-title" style={{ "margin-top": "10px" }}>
                          {entry.title}
                        </p>
                        <p class="retro-problem-card-meta">
                          {entry.attempts > 0 ? `${entry.attempts} TRIES` : "UNTRIED"}
                          {entry.isBuiltin ? "" : " · COMMUNITY"}
                        </p>
                      </a>
                    )}
                  </For>
                </div>
              </Show>
            </Show>
          </div>
        </div>
      </div>
    </div>
  );
}
