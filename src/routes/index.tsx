import { createResource, createSignal, For, Show } from "solid-js";
import { authClient } from "~/lib/auth-client";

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

export default function Home() {
  const session = authClient.useSession();
  const [files, { refetch }] = createResource(
    () => session().data?.user?.id ?? null,
    (userId) => fetchFiles(!!userId)
  );

  const isLoggedIn = () => !!session().data?.user;
  const userInitial = () =>
    session().data?.user?.name?.[0]?.toUpperCase() ||
    session().data?.user?.email?.[0]?.toUpperCase() || "U";

  async function handleNewDocument() {
    window.location.href = "/editor";
  }

  return (
    <div class="min-h-screen" style={{ "background-color": "var(--bg-color)" }}>
      {/* Top Navigation Bar - Google Docs Style */}
      <header
        class="flex items-center justify-between px-6 py-4 border-b-4"
        style={{ "background-color": "var(--frame-bg)", "border-color": "var(--dark-border)" }}
      >
        {/* Left: Logo */}
        <div class="flex items-center gap-3">
          <div
            class="w-10 h-10 border-3 flex items-center justify-center text-xl font-bold"
            style={{
              "background-color": "var(--btn-red)",
              "border-color": "var(--dark-border)",
              color: "white"
            }}
          >
            F
          </div>
          <span
            class="font-bold"
            style={{
              color: "var(--dark-border)",
              "font-family": "'Press Start 2P', monospace",
              "font-size": "14px"
            }}
          >
            FLA--
          </span>
        </div>

        {/* Center: Search Bar */}
        <div class="flex-1 max-w-md mx-8">
          <div
            class="flex items-center gap-2 px-4 py-2 border-2"
            style={{
              "background-color": "white",
              "border-color": "var(--dark-border)",
              "border-radius": "4px"
            }}
          >
            <span style={{ color: "var(--dark-border)", opacity: 0.5 }}>🔍</span>
            <input
              type="text"
              placeholder="Search"
              class="flex-1 outline-none"
              style={{
                border: "none",
                "font-family": "'Press Start 2P', monospace",
                "font-size": "10px",
                color: "var(--dark-border)"
              }}
            />
          </div>
        </div>

        {/* Right: User Actions */}
        <Show
          when={isLoggedIn()}
          fallback={
            <button
              onClick={() => authClient.signIn.social({ provider: "google", callbackURL: "/" })}
              class="pixel-btn btn-start"
              style={{ "font-size": "9px", padding: "8px 16px" }}
            >
              SIGN IN
            </button>
          }
        >
          <div class="flex items-center gap-4">
            <button
              onClick={() => authClient.signOut()}
              class="pixel-btn"
              style={{
                "background-color": "var(--btn-blue)",
                "font-size": "9px",
                padding: "8px 16px"
              }}
              title={session().data?.user?.email}
            >
              SIGN OUT
            </button>
            <div
              class="w-10 h-10 rounded-full border-3 flex items-center justify-center font-bold"
              style={{
                "background-color": "var(--btn-blue)",
                "border-color": "var(--dark-border)",
                color: "white",
                "font-family": "'Press Start 2P', monospace",
                "font-size": "12px"
              }}
            >
              {userInitial()}
            </div>
          </div>
        </Show>
      </header>

      <div style={{ "max-width": "56rem", "margin": "0 auto", "padding": "2rem 1.5rem" }}>
        {/* Start a new document section */}
        <div class="mb-10">
          <h2
            class="mb-4 text-center"
            style={{
              color: "var(--dark-border)",
              "font-family": "'Press Start 2P', monospace",
              "font-size": "11px"
            }}
          >
            Start a new document
          </h2>
          <div class="flex gap-4 justify-center flex-wrap" style={{ "justify-content": "center", "width": "100%" }}>
            {/* Blank Document - Primary */}
            <button
              onClick={handleNewDocument}
              class="pixel-panel flex-shrink-0 w-44 h-56 flex flex-col items-center justify-center gap-4 hover:translate-y-[-2px] transition-transform"
              style={{ "background-color": "var(--panel-bg)", cursor: "pointer" }}
            >
              <div
                class="w-full h-32 border-2 flex items-center justify-center"
                style={{
                  "background-color": "white",
                  "border-color": "var(--dark-border)"
                }}
              >
                <span style={{ "font-size": "40px", opacity: 0.3 }}>+</span>
              </div>
              <span
                class="text-center"
                style={{
                  color: "var(--dark-border)",
                  "font-family": "'Press Start 2P', monospace",
                  "font-size": "8px"
                }}
              >
                BLANK
              </span>
            </button>

            {/* Template Cards - Turing Machine Specific */}
            <div class="pixel-panel flex-shrink-0 w-44 h-56 flex flex-col items-center justify-center gap-2 opacity-60">
              <div class="text-3xl">⚙️</div>
              <span
                class="text-center"
                style={{
                  color: "var(--dark-border)",
                  "font-family": "'Press Start 2P', monospace",
                  "font-size": "7px"
                }}
              >
                STATE DIAGRAM
              </span>
            </div>

            <div class="pixel-panel flex-shrink-0 w-44 h-56 flex flex-col items-center justify-center gap-2 opacity-60">
              <div class="text-3xl">📊</div>
              <span
                class="text-center"
                style={{
                  color: "var(--dark-border)",
                  "font-family": "'Press Start 2P', monospace",
                  "font-size": "7px"
                }}
              >
                TRANSITION TABLE
              </span>
            </div>

            <div class="pixel-panel flex-shrink-0 w-44 h-56 flex flex-col items-center justify-center gap-2 opacity-60">
              <div class="text-3xl">🔢</div>
              <span
                class="text-center"
                style={{
                  color: "var(--dark-border)",
                  "font-family": "'Press Start 2P', monospace",
                  "font-size": "7px"
                }}
              >
                ALGORITHM SPEC
              </span>
            </div>

            <div class="pixel-panel flex-shrink-0 w-44 h-56 flex flex-col items-center justify-center gap-2 opacity-60">
              <div class="text-3xl">📜</div>
              <span
                class="text-center"
                style={{
                  color: "var(--dark-border)",
                  "font-family": "'Press Start 2P', monospace",
                  "font-size": "7px"
                }}
              >
                TAPE CONFIG
              </span>
            </div>
          </div>
        </div>

        {/* Recent documents — only shown when logged in */}
        <Show when={isLoggedIn()}>
          <div>
            <div class="flex items-center justify-between mb-4">
              <h2
                style={{
                  color: "var(--dark-border)",
                  "font-family": "'Press Start 2P', monospace",
                  "font-size": "11px"
                }}
              >
                Recent documents
              </h2>
              <div class="flex items-center gap-3">
                <span style={{ color: "var(--dark-border)", "font-size": "12px" }}>
                  Owned by anyone
                </span>
                <button
                  class="pixel-btn"
                  style={{
                    "background-color": "var(--frame-bg)",
                    "font-size": "10px",
                    padding: "6px 12px"
                  }}
                >
                  📋
                </button>
                <button
                  class="pixel-btn"
                  style={{
                    "background-color": "var(--frame-bg)",
                    "font-size": "10px",
                    padding: "6px 12px"
                  }}
                >
                  🔤
                </button>
                <button
                  class="pixel-btn"
                  style={{
                    "background-color": "var(--frame-bg)",
                    "font-size": "10px",
                    padding: "6px 12px"
                  }}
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
                    <span
                      style={{
                        color: "var(--dark-border)",
                        "font-family": "'Press Start 2P', monospace",
                        "font-size": "9px"
                      }}
                    >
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
                      <p
                        class="mb-2"
                        style={{
                          color: "var(--dark-border)",
                          "font-family": "'Press Start 2P', monospace",
                          "font-size": "9px"
                        }}
                      >
                        NO DOCUMENTS YET
                      </p>
                      <p style={{ color: "var(--dark-border)", opacity: 0.7, "font-size": "14px" }}>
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
                          class="block border-3 hover:translate-y-[-2px] transition-transform"
                          style={{
                            "border-color": "var(--dark-border)",
                            "background-color": "var(--panel-bg)",
                            "box-shadow": "4px 4px 0 var(--dark-border)"
                          }}
                        >
                          {/* Document Preview */}
                          <div
                            class="h-32 p-3 border-b-2 flex flex-col items-start justify-start overflow-hidden"
                            style={{
                              "border-color": "var(--dark-border)",
                              "background-color": "white"
                            }}
                          >
                            <p
                              class="truncate w-full text-xs mb-1"
                              style={{
                                color: "var(--dark-border)",
                                "font-weight": "bold",
                                "font-size": "11px"
                              }}
                            >
                              {file.filename}
                            </p>
                            <div
                              class="w-full space-y-1 text-xs opacity-50"
                              style={{ "font-size": "9px", color: "var(--dark-border)" }}
                            >
                              <div>Document content...</div>
                              <div>Preview text here</div>
                              <div>More content...</div>
                            </div>
                          </div>
                          {/* Document Info */}
                          <div class="p-3">
                            <p
                              class="truncate mb-1"
                              style={{
                                color: "var(--dark-border)",
                                "font-weight": "bold",
                                "font-size": "12px"
                              }}
                            >
                              {file.filename}
                            </p>
                            <p
                              style={{
                                color: "var(--dark-border)",
                                opacity: 0.6,
                                "font-size": "10px"
                              }}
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
        </Show>

        {/* Not logged in prompt */}
        <Show when={!isLoggedIn()}>
          <div class="retro-window">
            <div class="panel-title">WELCOME TO FLA--</div>
            <div class="pixel-panel text-center py-12">
              <div class="text-5xl mb-6">📜</div>
              <p
                class="mb-3"
                style={{
                  color: "var(--dark-border)",
                  "font-family": "'Press Start 2P', monospace",
                  "font-size": "12px"
                }}
              >
                YOUR MACHINES LIVE HERE
              </p>
              <p class="mb-8" style={{ color: "var(--dark-border)", opacity: 0.8, "font-size": "14px" }}>
                Sign in to view, save, and create machines.
              </p>
              <button
                onClick={() => authClient.signIn.social({ provider: "google", callbackURL: "/" })}
                class="pixel-btn btn-start"
                style={{ "font-size": "10px", padding: "12px 24px" }}
              >
                SIGN IN WITH GOOGLE
              </button>
            </div>
          </div>
        </Show>
      </div>
    </div>
  );
}
