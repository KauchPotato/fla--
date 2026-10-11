import { createSignal, createEffect, onCleanup, For, Show } from "solid-js";
import { authClient } from "~/lib/auth-client";

interface User {
  id: string;
  name: string | null;
  email: string;
  image: string | null;
}

interface Contributor {
  user_id: string;
  added_at: string;
}

interface PendingInvite {
  id: string;
  invitee_id: string;
  created_at: string;
  name?: string | null;
  email?: string | null;
}

interface InviteModalProps {
  open: boolean;
  fileId: string;
  isOwner: boolean;
  onClose: () => void;
}

export default function InviteModal(props: InviteModalProps) {
  const session = authClient.useSession();
  const [searchQuery, setSearchQuery] = createSignal("");
  const [searchResults, setSearchResults] = createSignal<User[]>([]);
  const [searching, setSearching] = createSignal(false);
  const [contributors, setContributors] = createSignal<Contributor[]>([]);
  const [contributorDetails, setContributorDetails] = createSignal<User[]>([]);
  const [pendingInvites, setPendingInvites] = createSignal<PendingInvite[]>([]);
  const [recentCollaborators, setRecentCollaborators] = createSignal<User[]>([]);
  const [inviting, setInviting] = createSignal<string | null>(null);
  const [error, setError] = createSignal<string | null>(null);

  let searchTimeout: number | undefined;
  let modalEl: HTMLDivElement | undefined;
  let startX = 0;
  let startY = 0;
  let dragOffsetX = 0;
  let dragOffsetY = 0;
  const [posX, setPosX] = createSignal(0);
  const [posY, setPosY] = createSignal(0);
  const [dragging, setDragging] = createSignal(false);

  createEffect(() => {
    if (props.open && props.fileId) {
      loadContributors();
      loadPendingInvites();
      loadRecentCollaborators();
      setCenterPosition();
    }
  });

  async function loadRecentCollaborators() {
    try {
      const res = await fetch("/api/users/recent", { credentials: "include" });
      if (res.ok) {
        const rows = await res.json();
        // The API returns user_id; the modal's User shape uses id
        setRecentCollaborators(
          rows.map((r: any) => ({
            id: r.user_id,
            name: r.name,
            email: r.email,
            image: r.image,
          })),
        );
      }
    } catch (err) {
      console.error("Failed to load recent collaborators:", err);
    }
  }

  function setCenterPosition() {
    setPosX((window.innerWidth - 420) / 2);
    setPosY((window.innerHeight - 500) / 2);
  }

  function onDragStart(e: MouseEvent) {
    e.preventDefault();
    startX = e.clientX;
    startY = e.clientY;
    dragOffsetX = posX();
    dragOffsetY = posY();
    setDragging(true);

    const onMove = (ev: MouseEvent) => {
      setPosX(dragOffsetX + ev.clientX - startX);
      setPosY(dragOffsetY + ev.clientY - startY);
    };
    const onUp = () => {
      setDragging(false);
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
    };
    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
  }

  async function loadContributors() {
    try {
      const res = await fetch(`/api/files/${props.fileId}/contributors`, {
        credentials: "include",
      });
      if (res.ok) {
        const contribs: Contributor[] = await res.json();
        setContributors(contribs);

        const details = await Promise.all(
          contribs.map(async (c) => {
            const userRes = await fetch(`/api/users/search?q=${c.user_id}`, {
              credentials: "include",
            });
            if (userRes.ok) {
              const users: User[] = await userRes.json();
              return users.find((u) => u.id === c.user_id) || null;
            }
            return null;
          })
        );
        setContributorDetails(details.filter((u): u is User => u !== null));
      }
    } catch (err) {
      console.error("Failed to load contributors:", err);
    }
  }

  async function loadPendingInvites() {
    try {
      const res = await fetch(`/api/files/${props.fileId}/invites`, {
        credentials: "include",
      });
      if (res.ok) {
        setPendingInvites(await res.json());
      }
    } catch (err) {
      console.error("Failed to load pending invites:", err);
    }
  }

  createEffect(() => {
    const q = searchQuery();
    if (searchTimeout) clearTimeout(searchTimeout);
    if (q.length < 2) {
      setSearchResults([]);
      return;
    }
    setSearching(true);
    searchTimeout = window.setTimeout(async () => {
      try {
        const res = await fetch(`/api/users/search?q=${encodeURIComponent(q)}`, {
          credentials: "include",
        });
        if (res.ok) {
          const users: User[] = await res.json();
          const currentUserId = session().data?.user?.id;
          setSearchResults(users.filter((u) => u.id !== currentUserId));
        }
      } catch (err) {
        console.error("Search failed:", err);
      } finally {
        setSearching(false);
      }
    }, 300);
  });

  onCleanup(() => {
    if (searchTimeout) clearTimeout(searchTimeout);
  });

  async function inviteUser(user: User) {
    setInviting(user.id);
    setError(null);
    try {
      const res = await fetch(`/api/files/${props.fileId}/invites`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: user.id }),
        credentials: "include",
      });
      if (res.ok) {
        setSearchQuery("");
        await Promise.all([loadContributors(), loadPendingInvites()]);
      } else {
        const data = await res.json();
        setError(data.error || "Failed to invite user");
      }
    } catch (err) {
      setError("Network error");
    } finally {
      setInviting(null);
    }
  }

  async function cancelInvite(inviteId: string) {
    try {
      const res = await fetch(`/api/invites/${inviteId}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (res.ok || res.status === 404) {
        await loadPendingInvites();
      }
    } catch (err) {
      console.error("Failed to cancel invite:", err);
    }
  }

  async function removeContributor(userId: string) {
    if (!confirm("Remove this contributor?")) return;
    try {
      const res = await fetch(`/api/files/${props.fileId}/contributors`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId }),
        credentials: "include",
      });
      if (res.ok) {
        await loadContributors();
      }
    } catch (err) {
      console.error("Failed to remove contributor:", err);
    }
  }

  const isContributor = (userId: string) =>
    contributors().some((c) => c.user_id === userId);

  const isPending = (userId: string) =>
    pendingInvites().some((i) => i.invitee_id === userId);

  return (
    <Show when={props.open}>
      <div
        class="fixed inset-0 z-50"
        style={{ "pointer-events": dragging() ? "none" : "auto" }}
      >
        <div
          class="absolute inset-0"
          style={{ "background-color": "rgba(0,0,0,0.4)" }}
          onClick={props.onClose}
        />
        <div
          ref={modalEl}
          class="absolute flex flex-col"
          style={{
            left: `${posX()}px`,
            top: `${posY()}px`,
            width: "420px",
            "max-height": "500px",
            "background-color": "var(--surface)",
            border: "3px solid var(--ink)",
            "box-shadow": "6px 6px 0 var(--shadow)",
            "font-family": "var(--font-retro)",
          }}
          onClick={(e) => e.stopPropagation()}
        >
        <div
          class="flex items-center justify-between px-4 py-3 cursor-move select-none"
          style={{
            "background-color": "var(--primary-blue)",
            color: "white",
            "border-bottom": "3px solid var(--ink)",
          }}
          onMouseDown={onDragStart}
        >
          <span class="font-bold text-sm tracking-wide">INVITE COLLABORATORS</span>
          <button
            onClick={props.onClose}
            onMouseDown={(e) => e.stopPropagation()}
            class="text-white hover:text-gray-200 text-lg leading-none"
          >
            ×
          </button>
        </div>

        <div class="flex-1 overflow-y-auto p-4 flex flex-col gap-4">
          <Show when={props.isOwner}>
            <div>
              <label class="block text-xs font-bold mb-2 tracking-wide">
                SEARCH BY EMAIL
              </label>
              <input
                type="text"
                value={searchQuery()}
                onInput={(e) => setSearchQuery(e.currentTarget.value)}
                placeholder="user@example.com"
                class="w-full px-3 py-2 text-sm"
                style={{
                  border: "2px solid var(--ink)",
                  "background-color": "var(--bg)",
                  color: "white",
                  "font-family": "var(--font-retro)",
                }}
              />
              <Show when={searching()}>
                <div class="text-xs text-gray-400 mt-2">Searching...</div>
              </Show>
              <Show when={searchResults().length > 0}>
                <div class="mt-2 flex flex-col gap-1">
                  <For each={searchResults()}>
                    {(user) => (
                      <div
                        class="flex items-center justify-between p-2"
                        style={{
                          border: "1px solid var(--ink)",
                          "background-color": "var(--bg)",
                        }}
                      >
                        <div class="flex items-center gap-2">
                          <Show
                            when={user.image}
                            fallback={
                              <div
                                class="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold"
                                style={{
                                  "background-color": "var(--primary-blue)",
                                  color: "white",
                                }}
                              >
                                {user.name?.[0] || user.email[0].toUpperCase()}
                              </div>
                            }
                          >
                            <img
                              src={user.image!}
                              alt=""
                              class="w-8 h-8 rounded-full"
                            />
                          </Show>
                          <div>
                            <div class="text-sm font-bold">{user.name || "Unknown"}</div>
                            <div class="text-xs text-gray-400">{user.email}</div>
                          </div>
                        </div>
                        <button
                          onClick={() => inviteUser(user)}
                          disabled={
                            inviting() === user.id ||
                            isContributor(user.id) ||
                            isPending(user.id)
                          }
                          class="px-3 py-1 text-xs font-bold"
                          style={{
                            border: "2px solid var(--ink)",
                            "background-color": isPending(user.id)
                              ? "var(--accent-yellow)"
                              : isContributor(user.id)
                                ? "var(--ink)"
                                : "var(--primary-green)",
                            color: "white",
                            cursor:
                              isContributor(user.id) || isPending(user.id)
                                ? "default"
                                : "pointer",
                            opacity: inviting() === user.id ? 0.6 : 1,
                          }}
                        >
                          {isContributor(user.id)
                            ? "ADDED"
                            : isPending(user.id)
                              ? "PENDING"
                              : inviting() === user.id
                                ? "..."
                                : "INVITE"}
                        </button>
                      </div>
                    )}
                  </For>
                </div>
              </Show>
              <Show when={error()}>
                <div class="text-xs text-red-400 mt-2">{error()}</div>
              </Show>
            </div>
          </Show>

          <Show
            when={
              props.isOwner && recentCollaborators().length > 0
            }
          >
            <div>
              <label class="block text-xs font-bold mb-2 tracking-wide">
                RECENT COLLABORATORS
              </label>
              <div class="flex flex-col gap-1">
                <For each={recentCollaborators()}>
                  {(user) => (
                    <div
                      class="flex items-center justify-between p-2"
                      style={{
                        border: "1px solid var(--ink)",
                        "background-color": "var(--bg)",
                      }}
                    >
                      <div class="flex items-center gap-2">
                        <Show
                          when={user.image}
                          fallback={
                            <div
                              class="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold"
                              style={{
                                "background-color": "var(--primary-blue)",
                                color: "white",
                              }}
                            >
                              {user.name?.[0] || user.email[0].toUpperCase()}
                            </div>
                          }
                        >
                          <img
                            src={user.image!}
                            alt=""
                            class="w-8 h-8 rounded-full"
                          />
                        </Show>
                        <div>
                          <div class="text-sm font-bold">{user.name || "Unknown"}</div>
                          <div class="text-xs text-gray-400">{user.email}</div>
                        </div>
                      </div>
                      <button
                        onClick={() => inviteUser(user)}
                        disabled={
                          inviting() === user.id ||
                          isContributor(user.id) ||
                          isPending(user.id)
                        }
                        class="px-3 py-1 text-xs font-bold"
                        style={{
                          border: "2px solid var(--ink)",
                          "background-color": isPending(user.id)
                            ? "var(--accent-yellow)"
                            : isContributor(user.id)
                              ? "var(--ink)"
                              : "var(--primary-green)",
                          color: "white",
                          cursor:
                            isContributor(user.id) || isPending(user.id)
                              ? "default"
                              : "pointer",
                          opacity: inviting() === user.id ? 0.6 : 1,
                        }}
                      >
                        {isContributor(user.id)
                          ? "ADDED"
                          : isPending(user.id)
                            ? "PENDING"
                            : inviting() === user.id
                              ? "..."
                              : "INVITE"}
                      </button>
                    </div>
                  )}
                </For>
              </div>
            </div>
          </Show>

          <Show when={props.isOwner && pendingInvites().length > 0}>
            <div>
              <label class="block text-xs font-bold mb-2 tracking-wide">
                PENDING INVITATIONS ({pendingInvites().length})
              </label>
              <div class="flex flex-col gap-1">
                <For each={pendingInvites()}>
                  {(invite) => (
                    <div
                      class="flex items-center justify-between p-2"
                      style={{
                        border: "1px solid var(--ink)",
                        "background-color": "var(--bg)",
                      }}
                    >
                      <div class="flex items-center gap-2">
                        <div
                          class="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold"
                          style={{
                            "background-color": "var(--accent-yellow)",
                            color: "white",
                          }}
                        >
                          {(invite.name || invite.email || "?")[0].toUpperCase()}
                        </div>
                        <div>
                          <div class="text-sm font-bold">
                            {invite.name || "Unknown"}
                          </div>
                          <div class="text-xs text-gray-400">
                            {invite.email || "Awaiting response"}
                          </div>
                        </div>
                      </div>
                      <button
                        onClick={() => cancelInvite(invite.id)}
                        class="px-2 py-1 text-xs"
                        style={{
                          border: "2px solid var(--ink)",
                          "background-color": "var(--primary-red, #ff4444)",
                          color: "white",
                        }}
                      >
                        CANCEL
                      </button>
                    </div>
                  )}
                </For>
              </div>
            </div>
          </Show>

          <div>
            <label class="block text-xs font-bold mb-2 tracking-wide">
              COLLABORATORS ({contributorDetails().length})
            </label>
            <Show
              when={contributorDetails().length > 0}
              fallback={
                <div class="text-xs text-gray-400 p-2" style={{ border: "1px dashed var(--ink)" }}>
                  No collaborators yet
                </div>
              }
            >
              <div class="flex flex-col gap-1">
                <For each={contributorDetails()}>
                  {(user) => (
                    <div
                      class="flex items-center justify-between p-2"
                      style={{
                        border: "1px solid var(--ink)",
                        "background-color": "var(--bg)",
                      }}
                    >
                      <div class="flex items-center gap-2">
                        <Show
                          when={user.image}
                          fallback={
                            <div
                              class="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold"
                              style={{
                                "background-color": "var(--primary-blue)",
                                color: "white",
                              }}
                            >
                              {user.name?.[0] || user.email[0].toUpperCase()}
                            </div>
                          }
                        >
                          <img src={user.image!} alt="" class="w-8 h-8 rounded-full" />
                        </Show>
                        <div>
                          <div class="text-sm font-bold">{user.name || "Unknown"}</div>
                          <div class="text-xs text-gray-400">{user.email}</div>
                        </div>
                      </div>
                      <Show when={props.isOwner}>
                        <button
                          onClick={() => removeContributor(user.id)}
                          class="px-2 py-1 text-xs"
                          style={{
                            border: "2px solid var(--ink)",
                            "background-color": "var(--primary-red, #ff4444)",
                            color: "white",
                          }}
                        >
                          REMOVE
                        </button>
                      </Show>
                    </div>
                  )}
                </For>
              </div>
            </Show>
          </div>
        </div>
        </div>
      </div>
    </Show>
  );
}
