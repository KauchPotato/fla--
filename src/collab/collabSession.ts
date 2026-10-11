import * as Y from "yjs";
import { WebsocketProvider } from "y-websocket";
import { yCollab, yUndoManagerKeymap } from "y-codemirror.next";
import type { Extension } from "@codemirror/state";
import { keymap } from "@codemirror/view";
import { assignColor } from "./colors";
import type { Awareness } from "y-protocols/awareness";

export interface CollaboratorCursor {
  userId: string;
  userName: string;
  color: string;
  x: number;
  y: number;
}

export interface Peer {
  userId: string;
  userName: string;
  color: string;
}

export interface CollabSession {
  ydoc: Y.Doc;
  ytext: Y.Text;
  ytestText: Y.Text;
  ystatePositions: Y.Map<{ x: number; y: number }>;
  provider: WebsocketProvider;
  awareness: Awareness;
  collabExtension: Extension;
  isSynced: () => boolean;
  onSynced: (callback: () => void) => () => void;
  applyExternalChange: (newText: string) => void;
  seedContent: (content: string) => void;
  updateStatePosition: (label: string, x: number, y: number) => void;
  onStatePositionsChange: (callback: () => void) => () => void;
  getStatePositions: () => Map<string, { x: number; y: number }>;
  setCursorPosition: (x: number, y: number) => void;
  getOtherCursors: () => CollaboratorCursor[];
  onCursorChange: (callback: () => void) => () => void;
  getPeers: () => Peer[];
  onPeersChange: (callback: () => void) => () => void;
  destroy: () => void;
}

interface CreateSessionOptions {
  fileId: string;
  userName: string;
  userId: string;
  initialContent: string;
}

export function createCollabSession(
  opts: CreateSessionOptions,
): CollabSession {
  const { fileId, userName, userId, initialContent } = opts;

  const ydoc = new Y.Doc();
  const ytext = ydoc.getText("codemirror");
  const ytestText = ydoc.getText("tests");
  const ystatePositions = ydoc.getMap<{ x: number; y: number }>("statePositions");

  // In dev, y-websocket runs on a separate port (1234).
  // In production, connect via reverse proxy at /yjs-ws path.
  const wsUrl =
    import.meta.env.VITE_YJS_WS_URL ||
    (import.meta.env.DEV
      ? "ws://localhost:1234"
      : `${window.location.protocol === "https:" ? "wss:" : "ws:"}//${window.location.host}/yjs-ws`);

  console.log(`[collab] Connecting to Yjs server: ${wsUrl} (room: ${fileId})`);

  const provider = new WebsocketProvider(wsUrl, fileId, ydoc);
  const awareness = provider.awareness;

  provider.on("status", (event: { status: string }) => {
    console.log(`[collab] Provider status: ${event.status}`);
  });

  provider.on("connection-error", (event: Event) => {
    console.error(`[collab] Connection error:`, event);
  });

  provider.on("connection-close", () => {
    console.warn(`[collab] Connection closed`);
  });

  awareness.setLocalStateField("user", {
    id: userId,
    name: userName,
    color: assignColor(userId),
    colorLight: assignColor(userId) + "40",
  });

  awareness.on("change", () => {
    const states = awareness.getStates();
    console.log(`[collab] Awareness change - ${states.size} participant(s)`);
    states.forEach((state, clientId) => {
      if (clientId !== awareness.clientID && state.user) {
        console.log(`[collab]   - ${state.user.name} (${clientId})`);
      }
    });
  });

  const undoManager = new Y.UndoManager(ytext, {
    trackedOrigins: new Set([ydoc.clientID]),
  });

  const collabExtension = yCollab(ytext, awareness, { undoManager });

  // Seed only after sync if the room is empty — seeding earlier would merge
  // as a concurrent insert against existing server content and duplicate lines
  let synced = false;
  const syncCallbacks = new Set<() => void>();
  const seedIfEmpty = () => {
    if (ytext.length === 0 && initialContent) {
      ydoc.transact(() => {
        ytext.insert(0, initialContent);
      });
    }
  };
  const markSynced = () => {
    if (synced) return;
    synced = true;
    console.log(
      `[collab] synced room=${fileId} ytextLen=${ytext.length} seed=${!!initialContent}`,
    );
    seedIfEmpty();
    syncCallbacks.forEach((cb) => cb());
  };

  provider.on("sync", (isSynced: boolean) => {
    console.log(`[collab] Sync event: ${isSynced}`);
    if (isSynced) markSynced();
  });

  // Offline fallback: if the server never responds, mark synced and seed
  // locally so the editor still shows the file content (local-only editing)
  setTimeout(() => {
    if (!synced) markSynced();
  }, 1500);

  return {
    ydoc,
    ytext,
    ytestText,
    ystatePositions,
    provider,
    awareness,
    collabExtension: [collabExtension, keymap.of(yUndoManagerKeymap)],
    isSynced: () => synced,
    onSynced: (cb: () => void): (() => void) => {
      if (synced) cb();
      syncCallbacks.add(cb);
      return () => syncCallbacks.delete(cb);
    },
    applyExternalChange,
    seedContent,
    updateStatePosition,
    onStatePositionsChange,
    getStatePositions,
    setCursorPosition,
    getOtherCursors,
    onCursorChange,
    getPeers,
    onPeersChange,
    destroy,
  };

  function applyExternalChange(newText: string) {
    ydoc.transact(() => {
      const currentText = ytext.toString();
      if (currentText === newText) return;
      ytext.delete(0, currentText.length);
      ytext.insert(0, newText);
    });
  }

  function seedContent(content: string) {
    if (ytext.length === 0 && content) {
      ydoc.transact(() => {
        ytext.insert(0, content);
      });
    }
  }

  function updateStatePosition(label: string, x: number, y: number) {
    ystatePositions.set(label, { x, y });
  }

  function onStatePositionsChange(callback: () => void): () => void {
    ystatePositions.observe(callback);
    return () => ystatePositions.unobserve(callback);
  }

  function getStatePositions(): Map<string, { x: number; y: number }> {
    const positions = new Map<string, { x: number; y: number }>();
    ystatePositions.forEach((value, key) => {
      positions.set(key, value);
    });
    return positions;
  }

  function setCursorPosition(x: number, y: number) {
    // Must NOT use the "cursor" field — y-codemirror.next reserves it for
    // CM selection sync and renders nothing if it holds anything else
    awareness.setLocalStateField("diagramCursor", { x, y });
  }

  function getOtherCursors(): CollaboratorCursor[] {
    const cursors: CollaboratorCursor[] = [];
    const states = awareness.getStates();

    states.forEach((state, clientId) => {
      if (clientId === awareness.clientID) return;
      const user = state.user;
      const diagramCursor = state.diagramCursor;
      if (
        user &&
        diagramCursor &&
        typeof diagramCursor.x === "number" &&
        typeof diagramCursor.y === "number"
      ) {
        cursors.push({
          userId: user.id,
          userName: user.name,
          color: user.color,
          x: diagramCursor.x,
          y: diagramCursor.y,
        });
      }
    });

    return cursors;
  }

  function onCursorChange(callback: () => void): () => void {
    awareness.on("change", callback);
    return () => awareness.off("change", callback);
  }

  function getPeers(): Peer[] {
    const byUser = new Map<string, Peer>();
    awareness.getStates().forEach((state, clientId) => {
      if (clientId === awareness.clientID) return;
      const user = state.user;
      if (!user || typeof user.id !== "string") return;
      if (byUser.has(user.id)) return; // one user, two tabs → one chip
      byUser.set(user.id, {
        userId: user.id,
        userName: user.name || user.email || "Anonymous",
        color: user.color,
      });
    });
    return Array.from(byUser.values());
  }

  function onPeersChange(callback: () => void): () => void {
    awareness.on("change", callback);
    return () => awareness.off("change", callback);
  }

  function destroy() {
    provider.destroy();
    ydoc.destroy();
  }
}

export { yUndoManagerKeymap };

/** Splice newText into ytext with a minimal prefix/suffix diff, in one transaction */
export function applyTextDiff(ytext: Y.Text, newText: string) {
  const oldText = ytext.toString();
  if (oldText === newText) return;
  const splice = () => {
    let start = 0;
    const minLen = Math.min(oldText.length, newText.length);
    while (start < minLen && oldText[start] === newText[start]) start++;
    let endOld = oldText.length;
    let endNew = newText.length;
    while (
      endOld > start &&
      endNew > start &&
      oldText[endOld - 1] === newText[endNew - 1]
    ) {
      endOld--;
      endNew--;
    }
    if (endOld > start) ytext.delete(start, endOld - start);
    if (endNew > start) ytext.insert(start, newText.slice(start, endNew));
  };
  if (ytext.doc) ytext.doc.transact(splice);
  else splice();
}
