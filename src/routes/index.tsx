import { createResource, createSignal, For, onCleanup, Show } from "solid-js";
import { authClient } from "~/lib/auth-client";
import MachineThumbnail from "~/components/MachineThumbnail";
import ThemeToggle from "~/components/ThemeToggle";
import { examples } from "~/lib/examples";

type FileRow = {
  id: string;
  filename: string;
  created_at: string;
  updated_at: string;
  version_number: number;
  mime_type: string;
  size_bytes: number;
};

function formatRelativeTime(iso: string) {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  if (days < 30) return `${Math.floor(days / 7)}w ago`;
  return new Date(iso).toLocaleDateString();
}

async function fetchFiles(loggedIn: boolean): Promise<FileRow[]> {
  if (!loggedIn) return [];
  const res = await fetch("/api/files");
  if (!res.ok) return [];
  return res.json();
}

async function fetchSharedFiles(loggedIn: boolean): Promise<FileRow[]> {
  if (!loggedIn) return [];
  const res = await fetch("/api/files/shared");
  if (!res.ok) return [];
  return res.json();
}

export default function Home() {
  const session = authClient.useSession();
  const [showBrandMessage, setShowBrandMessage] = createSignal(false);
  let brandClickCount = 0;
  let lastBrandClickAt = 0;
  let hideBrandMessageTimer: number | undefined;

  function handleBrandClick() {
    const now = Date.now();
    brandClickCount = now - lastBrandClickAt <= 1200 ? brandClickCount + 1 : 1;
    lastBrandClickAt = now;

    if (brandClickCount < 5) return;

    brandClickCount = 0;
    setShowBrandMessage(true);
    window.clearTimeout(hideBrandMessageTimer);
    hideBrandMessageTimer = window.setTimeout(() => {
      setShowBrandMessage(false);
    }, 2800);
  }

  onCleanup(() => {
    if (hideBrandMessageTimer !== undefined) {
      window.clearTimeout(hideBrandMessageTimer);
    }
  });

  const [files, { refetch }] = createResource(
    () => session().data?.user?.id ?? null,
    (userId) => fetchFiles(!!userId)
  );
  const [sharedFiles] = createResource(
    () => session().data?.user?.id ?? null,
    (userId) => fetchSharedFiles(!!userId)
  );

  const isLoggedIn = () => !!session().data?.user;
  const userInitial = () =>
    session().data?.user?.name?.[0]?.toUpperCase() ||
    session().data?.user?.email?.[0]?.toUpperCase() || "U";

  async function handleNewDocument() {
    window.location.href = "/editor/blank";
  }

  return (
    <div class="min-h-screen" style={{ "background-color": "var(--bg-color)" }}>
      {/* Top Navigation Bar */}
      <header
        class="retro-navbar flex items-center justify-between px-4 flex-wrap"
      >
        {/* Left: Logo + Search */}
        <div class="flex items-center gap-3">
          <div class="retro-brand-wrap">
            <button
              type="button"
              class="retro-brand retro-brand-button flex items-center justify-center"
              aria-label="FLA--"
              onClick={handleBrandClick}
            >
              FLA--
            </button>
            <Show when={showBrandMessage()}>
              <div class="retro-brand-surprise" role="status">
                Wow your mom is now super proud of you
              </div>
            </Show>
          </div>
          <div class="retro-search-bar flex items-center gap-2">
            <span style={{ color: "var(--text)", opacity: 0.5 }}>🔍</span>
            <input
              type="text"
              placeholder="Search"
              class="retro-search-input flex-1"
              style={{ "min-width": "200px" }}
            />
          </div>
        </div>

        {/* Right: User Actions */}
        <div class="flex items-center gap-3">
          <ThemeToggle />
          <Show
            when={isLoggedIn()}
            fallback={
              <button
                class="retro-btn-base retro-btn-auth retro-btn-signin"
                onClick={() => (window.location.href = "/login?redirect=/")}
              >
                SIGN IN
              </button>
            }
          >
            <div class="flex items-center gap-4">
              <button
                class="retro-btn-base retro-btn-auth retro-btn-signout"
                onClick={() => authClient.signOut()}
                title={session().data?.user?.email}
              >
                SIGN OUT
              </button>
              <div class="retro-avatar w-10 h-10 flex items-center justify-center">
                {userInitial()}
              </div>
            </div>
          </Show>
        </div>
      </header>

      <div class="home-content" style={{ "max-width": "72rem", "margin": "0 auto", "padding": "0 1.5rem 2rem" }}>
        {/* Recent documents — only shown when logged in */}
        <Show when={isLoggedIn()}>
          <div class="retro-window">
            <h1>FLA-- TM Editor</h1>
            <hr class="retro-separator" />

            <div class="flex items-center justify-between mb-4">
              <h2 class="retro-text retro-section-title">
                Recent documents
              </h2>
              <div class="flex items-center gap-3">
                <span style={{ color: "var(--text)", "font-size": "12px" }}>
                  Owned by anyone
                </span>
                <button
                  class="pixel-btn retro-icon-btn"
                >
                  📋
                </button>
                <button
                  class="pixel-btn retro-icon-btn"
                >
                  🔤
                </button>
                <button
                  class="pixel-btn retro-icon-btn"
                >
                  📁
                </button>
              </div>
            </div>

            <div class="pixel-panel">
              <Show
                when={!files.loading}
                fallback={
                  <div class="text-center py-12">
                    <div class="text-3xl mb-4">⏳</div>
                    <span class="retro-text retro-status-text">
                      LOADING...
                    </span>
                  </div>
                }
              >
                <Show
                  when={(files() ?? []).length > 0}
                  fallback={
                    <div class="text-center py-12">
                      <div class="text-4xl mb-4">📄</div>
                      <p class="retro-text retro-status-text mb-2">
                        NO DOCUMENTS YET
                      </p>
                      <p style={{ color: "var(--text)", opacity: 0.7, "font-size": "14px" }}>
                        Create one above to get started!
                      </p>
                    </div>
                  }
                >
                  <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
                    <For each={files()}>
                      {(file) => (
                        <a
                          href={`/documents/${file.id}`}
                          class="retro-file-card block border-3 hover:translate-y-[-2px] transition-transform"
                        >
                          {/* Document Preview */}
                          <div
                            class="retro-file-card-preview h-32 p-3 border-b-2 flex flex-col items-start justify-start overflow-hidden"
                          >
                            <p
                              class="truncate w-full text-xs mb-1"
                              style={{
                                color: "white",
                                "font-weight": "bold",
                                "font-size": "11px"
                              }}
                            >

                            </p>
                            <MachineThumbnail fileId={file.id} />
                          </div>
                          {/* Document Info */}
                          <div class="p-3">
                            <p
                              class="retro-file-card-name truncate mb-1"
                              style={{ color: "white" }}
                            >
                              {file.filename}
                            </p>
                            <p
                              class="retro-file-card-meta"
                              style={{ color: "white" }}
                            >
                              Opened {formatRelativeTime(file.updated_at)}
                            </p>
                          </div>
                        </a>
                      )}
                    </For>
                  </div>
                </Show>
              </Show>
            </div>
          </div>

          {/* Shared with me section */}
          <Show when={!sharedFiles.loading && (sharedFiles() ?? []).length > 0}>
            <div class="retro-window mt-6">
              <h2 class="retro-text retro-section-title">
                Shared with me
              </h2>
              <hr class="retro-separator" />

              <div class="pixel-panel">
                <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
                  <For each={sharedFiles()}>
                    {(file) => (
                      <a
                        href={`/documents/${file.id}`}
                        class="retro-file-card block border-3 hover:translate-y-[-2px] transition-transform"
                      >
                        {/* Document Preview */}
                        <div
                          class="retro-file-card-preview h-32 p-3 border-b-2 flex flex-col items-start justify-start overflow-hidden"
                        >
                          <p
                            class="truncate w-full text-xs mb-1"
                            style={{
                              color: "white",
                              "font-weight": "bold",
                              "font-size": "11px"
                            }}
                          >
                            SHARED
                          </p>
                          <MachineThumbnail fileId={file.id} />
                        </div>
                        {/* Document Info */}
                        <div class="p-3">
                          <p
                            class="retro-file-card-name truncate mb-1"
                            style={{ color: "white" }}
                          >
                            {file.filename}
                          </p>
                          <p
                            class="retro-file-card-meta"
                            style={{ color: "white" }}
                          >
                            Updated {formatRelativeTime(file.updated_at)}
                          </p>
                        </div>
                      </a>
                    )}
                  </For>
                </div>
              </div>
            </div>
          </Show>
        </Show>

        {/* Not logged in prompt */}
        <Show when={!isLoggedIn()}>
          <div class="retro-window">
            <h1>FLA-- TM Editor</h1>
            <hr class="retro-separator" />

            {/* Document cards */}
            <div class="flex gap-4 justify-center mb-16" style={{ "width": "100%" }}>
              <button
                onClick={handleNewDocument}
                class="retro-doc-card flex-shrink-0 w-44 h-56 flex flex-col items-center justify-start gap-4 hover:translate-y-[-2px] transition-transform"
              >
                <div
                  class="retro-doc-card-thumb h-32 border-2 flex items-center justify-center self-stretch"
                >
                  <span style={{ "font-size": "40px", opacity: 0.3 }}>+</span>
                </div>
                <span class="retro-text retro-doc-card-label" style={{ "font-size": "0.9rem" }}>
                  NEW DOCUMENT
                </span>
              </button>

              <For each={Object.entries(examples)}>
                {([name, json]) => (
                  <a
                    href={`/editor/${name}`}
                    class="retro-doc-card flex-shrink-0 w-44 h-56 flex flex-col items-center justify-start gap-4 hover:translate-y-[-2px] transition-transform"
                  >
                    <div
                      class="retro-doc-card-thumb h-32 border-2 overflow-hidden flex self-stretch"
                    >
                      <MachineThumbnail machine={json} />
                    </div>
                    <span class="retro-text retro-doc-card-label" style={{ "font-size": "0.9rem" }}>
                      {name}
                    </span>
                  </a>
                )}
              </For>
            </div>

            <hr class="retro-separator" />

            <div class="pixel-panel retro-welcome-panel text-center py-12" style={{ "background-color": "var(--surface-light)" }}>
              <div class="text-5xl mb-6">📜</div>
              <p class="retro-text retro-welcome-title mb-3">
                YOUR MACHINES LIVE HERE
              </p>
              <p class="retro-text retro-welcome-text mb-8">
                Sign in to view, save, and create machines.
              </p>
              <button
                class="retro-btn-base retro-btn-welcome"
                onClick={() => (window.location.href = "/login?redirect=/")}
              >
                SIGN IN
              </button>
            </div>

            <hr class="retro-separator" />
          </div>
        </Show>

      </div>
    </div>
  );
}
