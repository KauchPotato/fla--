import { createSignal, createEffect, onMount, onCleanup } from "solid-js";
import { machine, addState, updateState, removeState, addTransition, updateTransition, removeTransition, generateId, currentUserId } from "../store/machineStore";
import type { State, Transition } from "../engine/types";
import { BLANK } from "../engine/types";
import { formatTransitionLabel } from "../engine/tmUtils";
import TransitionForm, { TransitionFormData } from "./TransitionForm";
import type { CollabSession, CollaboratorCursor } from "../collab/collabSession";
import { assignColor } from "../collab/colors";


const STATE_RADIUS = 30;
const ARROW_HIT_TOLERANCE = 8;

// Geometry helpers
function dist(x1: number, y1: number, x2: number, y2: number): number {
  return Math.sqrt((x2 - x1) ** 2 + (y2 - y1) ** 2);
}

function circleEdgePoint(cx: number, cy: number, tx: number, ty: number, r: number) {
  const d = dist(cx, cy, tx, ty);
  if (d === 0) return { x: cx + r, y: cy };
  return { x: cx + ((tx - cx) / d) * r, y: cy + ((ty - cy) / d) * r };
}

function distToSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number) {
  const dx = x2 - x1, dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return dist(px, py, x1, y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return dist(px, py, x1 + t * dx, y1 + t * dy);
}

function getArrowGroupIndex(states: State[], transitions: Transition[], trans: Transition) {
  const pairTrans = transitions.filter(
    (t) =>
      (t.curr_state === trans.curr_state && t.next_state === trans.next_state) ||
      (t.curr_state === trans.next_state && t.next_state === trans.curr_state)
  );
  const idx = pairTrans.findIndex((t) => t.id === trans.id);
  return { index: idx, total: pairTrans.length };
}

function drawArrowhead(ctx: CanvasRenderingContext2D, toX: number, toY: number, angle: number, size: number) {
  ctx.save();
  ctx.translate(toX, toY);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(-size, -size / 2);
  ctx.lineTo(-size, size / 2);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function hitTestState(states: State[], x: number, y: number): State | null {
  for (const s of states) {
    if (dist(x, y, s.x, s.y) <= STATE_RADIUS) return s;
  }
  return null;
}

function hitTestArrow(states: State[], transitions: Transition[], x: number, y: number): Transition | null {
  // Group transitions by (from, to) pair to match the rendering logic
  const tested = new Set<string>();
  
  for (const t of transitions) {
    const from = states.find((s) => s.id === t.curr_state);
    const to = states.find((s) => s.id === t.next_state);
    if (!from || !to) continue;

    const key = `${from.id}->${to.id}`;
    if (tested.has(key)) continue; // Already tested this arrow group
    tested.add(key);

    if (from.id === to.id) {
      // Self-loop hit test — single loop at centered position
      const loopR = STATE_RADIUS * 0.8;
      const loopCX = from.x;
      const loopCY = from.y - STATE_RADIUS - loopR;
      if (Math.abs(dist(x, y, loopCX, loopCY) - loopR) < ARROW_HIT_TOLERANCE) {
        // Return the first transition in this group
        return transitions.find(
          (st) => st.curr_state === from.id && st.next_state === to.id
        ) || null;
      }
    } else {
      // Regular transition hit test — single straight arrow
      const d = distToSegment(x, y, from.x, from.y, to.x, to.y);
      if (d < ARROW_HIT_TOLERANCE) {
        // Return the first transition in this group
        return transitions.find(
          (st) => st.curr_state === from.id && st.next_state === to.id
        ) || null;
      }
    }
  }
  return null;
}

export default function DiagramView(props: {
  currentStateId?: string;
  activeTransitionId?: string;
  dynamicMode?: boolean;
  testResults?: Map<string, { greenCount: number; redCount: number; blueCount: number; orangeCount: number }>;
  collabSession?: CollabSession | null;
}) {
  let canvas: HTMLCanvasElement | undefined;
  let container: HTMLDivElement | undefined;

  // Draggable dialog helpers
  let renamePanelEl: HTMLDivElement | undefined;
  let editPanelEl: HTMLDivElement | undefined;

  function setupDrag(el: HTMLDivElement | undefined, e: MouseEvent) {
    if (!el) return;
    e.preventDefault();
    const rect = el.getBoundingClientRect();
    const offX = e.clientX - rect.left;
    const offY = e.clientY - rect.top;
    el.style.left = rect.left + "px";
    el.style.top = rect.top + "px";
    el.style.transform = "none";
    el.style.userSelect = "none";
    el.style.cursor = "grabbing";
    const onMove = (ev: MouseEvent) => {
      el.style.left = (ev.clientX - offX) + "px";
      el.style.top = (ev.clientY - offY) + "px";
    };
    const onUp = () => {
      el.style.userSelect = "auto";
      el.style.cursor = "grab";
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
    };
    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
  }

  const [showGrid, setShowGrid] = createSignal(false);
  const [collaboratorCursors, setCollaboratorCursors] = createSignal<CollaboratorCursor[]>([]);

  // Subscribe to awareness changes for cursor updates
  createEffect(() => {
    const session = props.collabSession;
    if (!session) return;
    
    const unsubscribe = session.onCursorChange(() => {
      setCollaboratorCursors(session.getOtherCursors());
    });
    
    onCleanup(unsubscribe);
  });

  const [contextMenu, setContextMenu] = createSignal<{
    x: number;
    y: number;
    type: "state" | "arrow";
    targetId: string;
  } | null>(null);

  const [editDialog, setEditDialog] = createSignal<{
    transitionId: string;
    curr_state: string;
    next_state: string;
    input: string[];
    output: string[];
    direction: string[];
  } | null>(null);

  const [renameDialog, setRenameDialog] = createSignal<{
    stateId: string;
    label: string;
  } | null>(null);

  let interactionMode: "idle" | "creatingArrow" | "draggingState" | "pendingArrow" = "idle";
  let draggingStateId: string | null = null;
  let arrowSourceStateId: string | null = null;
  let pointerStartX = 0;
  let pointerStartY = 0;
  let pointerMoved = false;
  let tempArrowEnd = { x: 0, y: 0 };
  let longPressTimer: number | null = null;
  let longPressTriggered = false;
  let animFrameId: number | null = null;
  let pulsingStateId: string | null = null;
  let lastTapTime = 0;
  let lastTapStateId: string | null = null;
  let shiftHeld = false;
  let dismissedMenu = false;

  // --- Camera state (for cinematic dynamic mode) ---
  let camZoom = 1;
  let camOffsetX = 0;
  let camOffsetY = 0;
  let camTargetZoom = 1;
  let camTargetOffsetX = 0;
  let camTargetOffsetY = 0;

  // --- User camera (manual pan/zoom, persists across dynamic mode) ---
  let userZoom = 1;
  let userOffsetX = 0;
  let userOffsetY = 0;
  let isPanning = false;
  let panStartX = 0;
  let panStartY = 0;
  let panStartOffsetX = 0;
  let panStartOffsetY = 0;
  let spaceHeld = false;

  const fitToView = () => {
    const store = machine;
    if (store.states.length === 0 || !canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const cw = canvas.width / dpr;
    const ch = canvas.height / dpr;

    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const s of store.states) {
      if (s.x < minX) minX = s.x;
      if (s.y < minY) minY = s.y;
      if (s.x > maxX) maxX = s.x;
      if (s.y > maxY) maxY = s.y;
    }
    // Account for start-state arrow and self-loops
    const startState = store.states.find(s => s.isStart);
    if (startState) minX = Math.min(minX, startState.x - STATE_RADIUS - 50);
    minY = Math.min(minY, ...store.states.filter(s => store.transitions.some(
      t => t.curr_state === s.id && t.next_state === s.id
    )).map(s => s.y - STATE_RADIUS * 2.5));

    const padding = 60;
    const bw = Math.max(maxX - minX, 100);
    const bh = Math.max(maxY - minY, 100);
    const zoom = Math.min((cw - padding * 2) / bw, (ch - padding * 2) / bh, 2.5);
    userZoom = Math.max(zoom, 0.15);
    userOffsetX = cw / 2 - ((minX + maxX) / 2) * userZoom;
    userOffsetY = ch / 2 - ((minY + maxY) / 2) * userZoom;
  };

  const getCanvasCoords = (e: PointerEvent | MouseEvent) => {
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  // Convert screen (CSS) coords to world coords, accounting for both user and dynamic camera
  const screenToWorld = (sx: number, sy: number) => ({
    x: (sx - userOffsetX - camOffsetX) / (userZoom * camZoom),
    y: (sy - userOffsetY - camOffsetY) / (userZoom * camZoom),
  });

  const handleWheel = (e: WheelEvent) => {
    e.preventDefault();
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;

    // World point under cursor before zoom
    const wx = (mx - userOffsetX - camOffsetX) / (userZoom * camZoom);
    const wy = (my - userOffsetY - camOffsetY) / (userZoom * camZoom);

    // Apply zoom factor
    const factor = e.deltaY > 0 ? 0.9 : 1.1;
    userZoom = Math.max(0.1, Math.min(5, userZoom * factor));

    // Adjust offset so the world point stays under cursor
    userOffsetX = mx - wx * userZoom * camZoom - camOffsetX;
    userOffsetY = my - wy * userZoom * camZoom - camOffsetY;
  };

  const handlePointerDown = (e: PointerEvent) => {
    if (contextMenu()) {
      setContextMenu(null);
      dismissedMenu = true;
      return;
    }
    const screen = getCanvasCoords(e);
    const { x, y } = screenToWorld(screen.x, screen.y);
    pointerStartX = screen.x;
    pointerStartY = screen.y;
    pointerMoved = false;
    longPressTriggered = false;

    const store = machine;
    const hitState = hitTestState(store.states, x, y);
    const isTouch = e.pointerType === "touch";

    // Middle-click or Space+left-click: start panning
    if (e.button === 1 || (e.button === 0 && spaceHeld)) {
      isPanning = true;
      panStartX = screen.x;
      panStartY = screen.y;
      panStartOffsetX = userOffsetX;
      panStartOffsetY = userOffsetY;
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
      if (canvas) canvas.style.cursor = "grabbing";
      return;
    }

    if (e.button === 0 && hitState) {
      // Check for double-tap on touch
      const now = Date.now();
      if (isTouch && lastTapStateId === hitState.id && now - lastTapTime < 300) {
        // Double-tap: start arrow creation
        interactionMode = "creatingArrow";
        arrowSourceStateId = hitState.id;
        tempArrowEnd = { x, y };
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
        lastTapTime = 0;
        lastTapStateId = null;
        return;
      }
      lastTapTime = now;
      lastTapStateId = hitState.id;

      if (isTouch) {
        // Touch: start drag immediately, long press for context menu
        interactionMode = "draggingState";
        draggingStateId = hitState.id;
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
      } else {
        // Mouse: start drag, long press will switch to arrow mode
        interactionMode = "draggingState";
        draggingStateId = hitState.id;
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
      }
    } else if (e.button === 0 && !hitState) {
      // Clicking on empty canvas
      const hitArrow = hitTestArrow(store.states, store.transitions, x, y);
      if (hitArrow && !isTouch) {
        // Mouse: click on arrow starts arrow creation from that state
        interactionMode = "creatingArrow";
        arrowSourceStateId = hitArrow.curr_state;
        tempArrowEnd = { x, y };
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
      }
    }

    // Long press timer
    longPressTimer = window.setTimeout(() => {
      if (!pointerMoved) {
        longPressTriggered = true;
        const store = machine;
        const worldStart = screenToWorld(pointerStartX, pointerStartY);
        const hitState = hitTestState(store.states, worldStart.x, worldStart.y);
        
        if (isTouch) {
          // Touch: long press shows context menu
          if (hitState) {
            setContextMenu({ x: pointerStartX, y: pointerStartY, type: "state", targetId: hitState.id });
          } else {
            const hitArrow = hitTestArrow(store.states, store.transitions, worldStart.x, worldStart.y);
            if (hitArrow) {
              setContextMenu({ x: pointerStartX, y: pointerStartY, type: "arrow", targetId: hitArrow.id });
            }
          }
        } else if (hitState) {
          // Mouse: long press on state starts arrow creation with pulse
          interactionMode = "pendingArrow";
          arrowSourceStateId = hitState.id;
          pulsingStateId = hitState.id;
          tempArrowEnd = { x: pointerStartX, y: pointerStartY };
        }
      }
    }, 500);
  };

  const handlePointerMove = (e: PointerEvent) => {
    const screen = getCanvasCoords(e);
    const { x, y } = screenToWorld(screen.x, screen.y);
    
    // Broadcast cursor position to collaborators
    if (props.collabSession) {
      props.collabSession.setCursorPosition(x, y);
    }
    
    if (dist(screen.x, screen.y, pointerStartX, pointerStartY) > 5) {
      pointerMoved = true;
      if (longPressTimer) {
        clearTimeout(longPressTimer);
        longPressTimer = null;
      }
      
      // If we were in pendingArrow mode and started moving, switch to creatingArrow
      if (interactionMode === "pendingArrow") {
        interactionMode = "creatingArrow";
        pulsingStateId = null;
      }
    }

    if (isPanning) {
      userOffsetX = panStartOffsetX + (screen.x - panStartX);
      userOffsetY = panStartOffsetY + (screen.y - panStartY);
    } else if (interactionMode === "draggingState" && draggingStateId) {
      updateState(draggingStateId, { x, y });
    } else if (interactionMode === "creatingArrow" || interactionMode === "pendingArrow") {
      tempArrowEnd = { x, y };
    }
  };

  const handlePointerUp = (e: PointerEvent) => {
    if (dismissedMenu) {
      dismissedMenu = false;
      return;
    }
    if (longPressTimer) {
      clearTimeout(longPressTimer);
      longPressTimer = null;
    }

    // End panning
    if (isPanning) {
      isPanning = false;
      interactionMode = "idle";
      if (canvas) canvas.style.cursor = spaceHeld ? "grab" : "";
      return;
    }

    const screen = getCanvasCoords(e);
    const { x, y } = screenToWorld(screen.x, screen.y);
    const store = machine;
    const isTouch = e.pointerType === "touch";

    if (!pointerMoved && !longPressTriggered) {
      if (e.button === 2 && !isTouch) {
        // Right click (mouse only) — use screen coords for menu positioning
        const hitState = hitTestState(store.states, x, y);
        if (hitState) {
          setContextMenu({ x: screen.x, y: screen.y, type: "state", targetId: hitState.id });
        } else {
          const hitArrow = hitTestArrow(store.states, store.transitions, x, y);
          if (hitArrow) {
            setContextMenu({ x: screen.x, y: screen.y, type: "arrow", targetId: hitArrow.id });
          }
        }
      } else if (e.button === 0) {
        // Left click
        if (interactionMode !== "draggingState") {
          const hitState = hitTestState(store.states, x, y);
          if (!hitState) {
            const hitArrow = hitTestArrow(store.states, store.transitions, x, y);
            if (!hitArrow) {
              // Create new state
              const newState: State = {
                id: generateId(),
                label: `q${store.states.length}`,
                x,
                y,
                isStart: store.states.length === 0,
                isAccept: false,
                isReject: false,
              };
              addState(newState);
              
            }
          }
        }
      }
    } else if ((interactionMode === "creatingArrow" || interactionMode === "pendingArrow") && arrowSourceStateId) {
      const hitState = hitTestState(store.states, x, y);
      const allowSelfLoop = shiftHeld || e.shiftKey || (e as PointerEvent).pointerType === "touch";
      if (hitState && (hitState.id !== arrowSourceStateId || allowSelfLoop)) {
        const tapeCount = machine.tapeCount;
        const newTrans: Transition = {
          id: generateId(),
          curr_state: arrowSourceStateId,
          input: Array(tapeCount).fill(BLANK),
          next_state: hitState.id,
          output: Array(tapeCount).fill(BLANK),
          direction: Array(tapeCount).fill("R"),
        };
        addTransition(newTrans);
      }
    }

    interactionMode = "idle";
    draggingStateId = null;
    arrowSourceStateId = null;
    pulsingStateId = null;
    longPressTriggered = false;
  };

  const handleContextMenu = (e: MouseEvent) => {
    e.preventDefault();
  };

  // Rendering
  const render = () => {
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const store = machine;
    const dpr = window.devicePixelRatio || 1;

    // --- Camera interpolation for cinematic mode ---
    if (props.dynamicMode) {
      let targetX: number | undefined;
      let targetY: number | undefined;

      if (props.activeTransitionId) {
        // Pan to midpoint of active arrow
        const trans = store.transitions.find(t => t.id === props.activeTransitionId);
        if (trans) {
          const from = store.states.find(s => s.id === trans.curr_state);
          const to = store.states.find(s => s.id === trans.next_state);
          if (from && to) {
            targetX = (from.x + to.x) / 2;
            targetY = (from.y + to.y) / 2;
          } else if (from) {
            targetX = from.x;
            targetY = from.y;
          }
        }
      } else if (props.currentStateId) {
        // Pan to active state
        const activeState = store.states.find(s => s.id === props.currentStateId);
        if (activeState) {
          targetX = activeState.x;
          targetY = activeState.y;
        }
      }

      if (targetX !== undefined && targetY !== undefined && canvas) {
        const cw = canvas.width / dpr;
        const ch = canvas.height / dpr;
        const targetZoom = 1.8;
        camTargetZoom = targetZoom;
        camTargetOffsetX = cw / 2 - targetX * targetZoom;
        camTargetOffsetY = ch / 2 - targetY * targetZoom;
      } else {
        camTargetZoom = 1;
        camTargetOffsetX = 0;
        camTargetOffsetY = 0;
      }
    } else {
      camTargetZoom = 1;
      camTargetOffsetX = 0;
      camTargetOffsetY = 0;
    }
    // Smooth lerp toward targets
    const lerpRate = 0.06;
    camZoom += (camTargetZoom - camZoom) * lerpRate;
    camOffsetX += (camTargetOffsetX - camOffsetX) * lerpRate;
    camOffsetY += (camTargetOffsetY - camOffsetY) * lerpRate;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, canvas.width / dpr, canvas.height / dpr);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width / dpr, canvas.height / dpr);

    // Apply camera transforms: user (base pan/zoom) then dynamic (cinematic)
    ctx.translate(userOffsetX, userOffsetY);
    ctx.scale(userZoom, userZoom);
    ctx.translate(camOffsetX, camOffsetY);
    ctx.scale(camZoom, camZoom);

    // Draw grid
    if (showGrid()) {
      const cw = canvas.width / dpr;
      const ch = canvas.height / dpr;
      // Compute visible world bounds
      const totalZoom = userZoom * camZoom;
      const worldLeft = (-userOffsetX - camOffsetX) / totalZoom;
      const worldTop = (-userOffsetY - camOffsetY) / totalZoom;
      const worldRight = (cw - userOffsetX - camOffsetX) / totalZoom;
      const worldBottom = (ch - userOffsetY - camOffsetY) / totalZoom;
      const gridSize = 50;
      const startX = Math.floor(worldLeft / gridSize) * gridSize;
      const startY = Math.floor(worldTop / gridSize) * gridSize;

      ctx.save();
      ctx.strokeStyle = "rgba(74, 48, 24, 0.12)";
      ctx.lineWidth = 1 / totalZoom;
      ctx.beginPath();
      for (let x = startX; x <= worldRight; x += gridSize) {
        ctx.moveTo(x, worldTop);
        ctx.lineTo(x, worldBottom);
      }
      for (let y = startY; y <= worldBottom; y += gridSize) {
        ctx.moveTo(worldLeft, y);
        ctx.lineTo(worldRight, y);
      }
      ctx.stroke();
      ctx.restore();
    }

    // Draw start state arrow
    const startState = store.states.find(s => s.isStart);
    if (startState) {
      const arrowLen = 40;
      const startX = startState.x - STATE_RADIUS - arrowLen;
      const startY = startState.y;
      const endX = startState.x - STATE_RADIUS - 2;
      const endY = startState.y;
      ctx.strokeStyle = "#333";
      ctx.fillStyle = "#333";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.lineTo(endX, endY);
      ctx.stroke();
      drawArrowhead(ctx, endX, endY, 0, 10);
    }

    // Draw transitions — group by (from, to) pair and show combined labels
    const transitionGroups = new Map<string, { from: State; to: State; transitions: Transition[] }>();
    
    for (const trans of store.transitions) {
      const from = store.states.find((s) => s.id === trans.curr_state);
      const to = store.states.find((s) => s.id === trans.next_state);
      if (!from || !to) continue;

      const key = `${from.id}->${to.id}`;
      if (!transitionGroups.has(key)) {
        transitionGroups.set(key, { from, to, transitions: [] });
      }
      transitionGroups.get(key)!.transitions.push(trans);
    }

    for (const [key, group] of transitionGroups) {
      const { from, to, transitions } = group;
      
      // Check if any transition in this group is active
      const hasActive = transitions.some((t) => t.id === props.activeTransitionId);
      
      // Determine color: active > creator > default
      let transColor: string;
      if (hasActive) {
        transColor = "#e67700";
      } else if (props.collabSession) {
        // Use the first transition's creator color if available
        const creatorId = transitions.find((t) => t.createdBy)?.createdBy;
        transColor = creatorId ? assignColor(creatorId) : "#333";
      } else {
        transColor = "#333";
      }
      
      ctx.strokeStyle = transColor;
      ctx.fillStyle = transColor;
      ctx.lineWidth = hasActive ? 3.5 : 2;

      if (from.id === to.id) {
        // Self-loop
        const loopR = STATE_RADIUS * 0.8;
        const loopCX = from.x;
        const loopCY = from.y - STATE_RADIUS - loopR;
        ctx.beginPath();
        ctx.arc(loopCX, loopCY, loopR, 0, Math.PI * 2);
        ctx.stroke();

        const arrowAngle = Math.PI / 2 + 0.3;
        const arrowX = loopCX + loopR * Math.cos(arrowAngle);
        const arrowY = loopCY + loopR * Math.sin(arrowAngle);
        drawArrowhead(ctx, arrowX, arrowY, arrowAngle + Math.PI / 2, 10);

        const labels = transitions.map((t) => formatTransitionLabel(t, store.tapeCount));
        ctx.font = "12px Arial";
        ctx.textAlign = "center";
        ctx.fillText(labels.join("; "), loopCX, loopCY - loopR - 5);
      } else {
        // Regular transition — single arrow for the group
        const angle = Math.atan2(to.y - from.y, to.x - from.x);
        const start = circleEdgePoint(from.x, from.y, to.x, to.y, STATE_RADIUS);
        const end = circleEdgePoint(to.x, to.y, from.x, from.y, STATE_RADIUS + 10);

        const midX = (start.x + end.x) / 2;
        const midY = (start.y + end.y) / 2;

        ctx.beginPath();
        ctx.moveTo(start.x, start.y);
        ctx.lineTo(end.x, end.y);
        ctx.stroke();

        const arrowAngle = Math.atan2(end.y - start.y, end.x - start.x);
        drawArrowhead(ctx, end.x, end.y, arrowAngle, 10);

        const labels = transitions.map((t) => formatTransitionLabel(t, store.tapeCount));
        const combinedLabel = labels.join("; ");
        
        ctx.font = "12px Arial";
        ctx.textAlign = "center";
        const perpX = -Math.sin(angle);
        const perpY = Math.cos(angle);
        const labelX = midX + perpX * 15;
        const labelY = midY + perpY * 15;
        ctx.fillText(combinedLabel, labelX, labelY);
      }
    }

    // Draw states
    for (const state of store.states) {
      // Determine stroke color: creator color takes priority if collab is active
      let strokeColor: string;
      if (state.createdBy && props.collabSession) {
        strokeColor = assignColor(state.createdBy);
      } else {
        strokeColor = state.isAccept ? "#2a9d2a" : state.isReject ? "#d32f2f" : state.isHalt ? "#2979ff" : "#333";
      }
      
      ctx.strokeStyle = strokeColor;
      ctx.fillStyle = "#fff";
      ctx.lineWidth = 2;

      ctx.beginPath();
      ctx.arc(state.x, state.y, STATE_RADIUS, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (state.isAccept || state.isHalt) {
        ctx.beginPath();
        ctx.arc(state.x, state.y, STATE_RADIUS - 5, 0, Math.PI * 2);
        ctx.stroke();
      }

      if (state.isHalt) {
        ctx.fillStyle = "#2979ff";
        ctx.font = "bold 10px Arial";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("H", state.x + STATE_RADIUS - 8, state.y - STATE_RADIUS + 10);
      }

      if (state.isReject) {
        ctx.strokeStyle = "#d32f2f";
        ctx.lineWidth = 3;
        const s = STATE_RADIUS * 0.5;
        ctx.strokeRect(state.x - s, state.y - s, s * 2, s * 2);
      }

      // Pulsing effect for pending arrow
      if (pulsingStateId === state.id) {
        const pulse = Math.sin(Date.now() / 200) * 0.3 + 0.7;
        ctx.strokeStyle = `rgba(0, 123, 255, ${pulse})`;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(state.x, state.y, STATE_RADIUS + 5, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.fillStyle = "#333";
      ctx.font = "14px Arial";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(state.label, state.x, state.y);

      // Active state highlight (simulation)
      if (state.id === props.currentStateId) {
        ctx.save();
        ctx.strokeStyle = "#e67700";
        ctx.lineWidth = 3;
        ctx.shadowColor = "#e67700";
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.arc(state.x, state.y, STATE_RADIUS + 5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Test result LED indicators
      const led = props.testResults?.get(state.id);
      if (led) {
        const ledX = state.x + STATE_RADIUS + 12;
        const ledY = state.y;
        const ledR = 5;
        const gap = 50;
        let col = 0;

        const drawLed = (count: number, color: string, x: number) => {
          if (count <= 0) return;
          ctx.save();
          ctx.fillStyle = color;
          ctx.shadowColor = color;
          ctx.shadowBlur = 8;
          ctx.beginPath();
          ctx.arc(x, ledY, ledR, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
          ctx.fillStyle = color;
          ctx.font = "bold 10px Arial";
          ctx.textAlign = "left";
          ctx.textBaseline = "middle";
          ctx.fillText(`(${count})`, x + ledR + 3, ledY);
          col++;
        };

        drawLed(led.redCount, "#d32f2f", ledX + col * gap);
        drawLed(led.greenCount, "#2a9d2a", ledX + col * gap);
        drawLed(led.blueCount, "#2979ff", ledX + col * gap);
        drawLed(led.orangeCount, "#e67700", ledX + col * gap);
      }
    }

    // Draw temp arrow
    if ((interactionMode === "creatingArrow" || interactionMode === "pendingArrow") && arrowSourceStateId) {
      const source = store.states.find((s) => s.id === arrowSourceStateId);
      if (source) {
        ctx.strokeStyle = "#666";
        ctx.setLineDash([5, 5]);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(source.x, source.y);
        ctx.lineTo(tempArrowEnd.x, tempArrowEnd.y);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // Draw collaborator cursors as plus signs
    const cursors = collaboratorCursors();
    for (const cursor of cursors) {
      const size = 12;
      ctx.save();
      ctx.strokeStyle = cursor.color;
      ctx.lineWidth = 2.5;
      ctx.lineCap = "round";
      
      // Draw plus sign
      ctx.beginPath();
      ctx.moveTo(cursor.x - size, cursor.y);
      ctx.lineTo(cursor.x + size, cursor.y);
      ctx.moveTo(cursor.x, cursor.y - size);
      ctx.lineTo(cursor.x, cursor.y + size);
      ctx.stroke();
      
      // Draw name label
      ctx.font = "bold 10px Arial";
      ctx.textAlign = "left";
      ctx.textBaseline = "bottom";
      
      const labelX = cursor.x + size + 4;
      const labelY = cursor.y - 4;
      const textWidth = ctx.measureText(cursor.userName).width;
      
      // Label background
      ctx.fillStyle = cursor.color;
      ctx.fillRect(labelX - 2, labelY - 12, textWidth + 4, 14);
      
      // Label text
      ctx.fillStyle = "#fff";
      ctx.fillText(cursor.userName, labelX, labelY);
      
      ctx.restore();
    }

    ctx.restore();
  };

  onMount(() => {
    if (!canvas || !container) return;

    const resizeCanvas = () => {
      const dpr = window.devicePixelRatio || 1;
      const rect = container!.getBoundingClientRect();
      canvas!.width = rect.width * dpr;
      canvas!.height = rect.height * dpr;
      canvas!.style.width = rect.width + "px";
      canvas!.style.height = rect.height + "px";
    };

    resizeCanvas();
    const resizeObserver = new ResizeObserver(resizeCanvas);
    resizeObserver.observe(container);

    const loop = () => {
      render();
      animFrameId = requestAnimationFrame(loop);
    };
    loop();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Shift") shiftHeld = true;
      if (e.key === " " && !spaceHeld) {
        spaceHeld = true;
        if (canvas) canvas.style.cursor = "grab";
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === "Shift") shiftHeld = false;
      if (e.key === " ") {
        spaceHeld = false;
        isPanning = false;
        if (canvas) canvas.style.cursor = "";
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    canvas.addEventListener("wheel", handleWheel, { passive: false });

    onCleanup(() => {
      resizeObserver.disconnect();
      if (animFrameId) cancelAnimationFrame(animFrameId);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      canvas!.removeEventListener("wheel", handleWheel);
    });
  });

  createEffect(() => {
    const store = machine;
    void store.states;
    void store.transitions;
  });

  const handleSetAccept = () => {
    const menu = contextMenu();
    if (menu && menu.type === "state") {
      updateState(menu.targetId, { isAccept: true, isReject: false });
      
    }
    setContextMenu(null);
  };

  const handleSetReject = () => {
    const menu = contextMenu();
    if (menu && menu.type === "state") {
      updateState(menu.targetId, { isReject: true, isAccept: false });

    }
    setContextMenu(null);
  };

  const handleSetHalt = () => {
    const menu = contextMenu();
    if (menu && menu.type === "state") {
      updateState(menu.targetId, { isHalt: true, isAccept: false, isReject: false });

    }
    setContextMenu(null);
  };

  const handleRename = () => {
    const menu = contextMenu();
    if (menu && menu.type === "state") {
      const store = machine;
      const state = store.states.find((s) => s.id === menu.targetId);
      if (state) {
        setRenameDialog({ stateId: state.id, label: state.label });
      }
    }
    setContextMenu(null);
  };

  const handleDeleteState = () => {
    const menu = contextMenu();
    if (menu && menu.type === "state") {
      removeState(menu.targetId);
      
    }
    setContextMenu(null);
  };

  const handleCreateSelfLoop = () => {
    const menu = contextMenu();
    if (menu && menu.type === "state") {
      const store = machine;
      const exists = store.transitions.some(
        (t) => t.curr_state === menu.targetId && t.next_state === menu.targetId
      );
      if (!exists) {
        addTransition({
          id: generateId(),
          curr_state: menu.targetId,
          input: Array(machine.tapeCount).fill(BLANK),
          next_state: menu.targetId,
          output: Array(machine.tapeCount).fill(BLANK),
          direction: Array(machine.tapeCount).fill("R"),
        });
      }
    }
    setContextMenu(null);
  };

  const handleEditTransition = () => {
    const menu = contextMenu();
    if (menu && menu.type === "arrow") {
      const store = machine;
      const trans = store.transitions.find((t) => t.id === menu.targetId);
      if (trans) {
        setEditDialog({
          transitionId: trans.id,
          curr_state: trans.curr_state,
          next_state: trans.next_state,
          input: trans.input,
          output: trans.output,
          direction: trans.direction,
        });
      }
    }
    setContextMenu(null);
  };

  const handleDeleteArrow = () => {
    const menu = contextMenu();
    if (menu && menu.type === "arrow") {
      removeTransition(menu.targetId);
      
    }
    setContextMenu(null);
  };

  const handleSaveRename = () => {
    const dialog = renameDialog();
    if (dialog) {
      updateState(dialog.stateId, { label: dialog.label });
      
    }
    setRenameDialog(null);
  };

  const handleSaveTransition = (data: TransitionFormData) => {
    const dialog = editDialog();
    if (dialog) {
      updateTransition(dialog.transitionId, {
        curr_state: data.curr_state,
        input: data.input,
        next_state: data.next_state,
        output: data.output,
        direction: data.direction,
      });
    }
    setEditDialog(null);
  };

  return (
    <div class="diagram-container relative w-full h-full overflow-hidden rounded" style={{ "background-color": "var(--editor-bg)", border: "1px solid var(--editor-border)" }} ref={container} onContextMenu={handleContextMenu}>
      <canvas
        ref={canvas}
        class="block cursor-crosshair touch-none"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onContextMenu={handleContextMenu}
      />

      {/* Grid toggle */}
      <button
        onClick={() => setShowGrid(!showGrid())}
        title={showGrid() ? "Hide grid" : "Show grid"}
        style={{
          "font-family": "var(--font-retro)",
          position: "absolute",
          top: "8px",
          left: "8px",
          width: "32px",
          height: "32px",
          padding: 0,
          border: "3px solid var(--ink)",
          "background-color": showGrid() ? "var(--accent-yellow)" : "var(--diagram-control-bg)",
          "box-shadow": "4px 3px 0 var(--shadow)",
          cursor: "pointer",
          display: "flex",
          "align-items": "center",
          "justify-content": "center",
          opacity: showGrid() ? 1 : 0.7,
          transition: "opacity 0.15s",
        }}
      >
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
          <line x1="5" y1="1" x2="5" y2="15" stroke="var(--ink)" stroke-width="1" />
          <line x1="11" y1="1" x2="11" y2="15" stroke="var(--ink)" stroke-width="1" />
          <line x1="1" y1="5" x2="15" y2="5" stroke="var(--ink)" stroke-width="1" />
          <line x1="1" y1="11" x2="15" y2="11" stroke="var(--ink)" stroke-width="1" />
        </svg>
      </button>

      {/* Fit to view */}
      <button
        onClick={fitToView}
        title="Fit diagram to view"
        style={{
          "font-family": "var(--font-retro)",
          position: "absolute",
          top: "44px",
          left: "8px",
          width: "32px",
          height: "32px",
          padding: 0,
          border: "3px solid var(--ink)",
          "background-color": "var(--diagram-control-bg)",
          "box-shadow": "4px 3px 0 var(--shadow)",
          cursor: "pointer",
          display: "flex",
          "align-items": "center",
          "justify-content": "center",
          opacity: 0.7,
          transition: "opacity 0.15s",
        }}
      >
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
          <rect x="3" y="3" width="10" height="10" rx="1" stroke="var(--ink)" stroke-width="1.2" fill="none" stroke-dasharray="2 1" />
          <circle cx="6" cy="7" r="1.5" fill="var(--ink)" />
          <circle cx="10" cy="6" r="1.5" fill="var(--ink)" />
          <circle cx="9" cy="11" r="1.5" fill="var(--ink)" />
          <line x1="6" y1="7" x2="10" y2="6" stroke="var(--ink)" stroke-width="0.8" />
          <line x1="10" y1="6" x2="9" y2="11" stroke="var(--ink)" stroke-width="0.8" />
        </svg>
      </button>

      {/* Reset pan/zoom */}
      <button
        onClick={() => { userZoom = 1; userOffsetX = 0; userOffsetY = 0; }}
        title="Reset zoom"
        style={{
          "font-family": "var(--font-retro)",
          position: "absolute",
          top: "80px",
          left: "8px",
          width: "32px",
          height: "32px",
          padding: 0,
          border: "3px solid var(--ink)",
          "background-color": "var(--diagram-control-bg)",
          "box-shadow": "4px 3px 0 var(--shadow)",
          cursor: "pointer",
          display: "flex",
          "align-items": "center",
          "justify-content": "center",
          opacity: 0.7,
          transition: "opacity 0.15s",
        }}
      >
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M4 8a4 4 0 0 1 7-2.6" stroke="var(--ink)" stroke-width="1.3" fill="none" stroke-linecap="round" />
          <path d="M12 8a4 4 0 0 1-7 2.6" stroke="var(--ink)" stroke-width="1.3" fill="none" stroke-linecap="round" />
          <polyline points="11,3 11,5.5 8.5,5.5" stroke="var(--ink)" stroke-width="1.3" fill="none" stroke-linecap="round" stroke-linejoin="round" />
          <polyline points="5,13 5,10.5 7.5,10.5" stroke="var(--ink)" stroke-width="1.3" fill="none" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>

      {contextMenu() && (
        <div
          class="absolute z-[100] min-w-[180px]"
          style={{
            left: contextMenu()!.x + "px",
            top: contextMenu()!.y + "px",
            "background-color": "var(--surface)",
            border: "3px solid var(--ink)",
            "box-shadow": "4px 4px 0 rgba(0,0,0,0.3)",
            "font-family": "var(--font-retro)",
          }}
        >
          <div
            style={{
              "background-color": "var(--ink)",
              color: "var(--text-on-ink)",
              padding: "6px 10px",
              "font-size": "8px",
              "letter-spacing": "1px",
            }}
          >
            {contextMenu()!.type === "state" ? "STATE" : "TRANSITION"}
          </div>
          {contextMenu()!.type === "state" ? (
            <>
              <div class="px-3 py-2 cursor-pointer select-none" style={{ "font-size": "10px", color: "var(--text)", "border-bottom": "1px solid rgba(74,48,24,0.15)" }} onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "rgba(74,48,24,0.1)")} onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "transparent")} onClick={handleSetAccept}>Set Accept</div>
              <div class="px-3 py-2 cursor-pointer select-none" style={{ "font-size": "10px", color: "var(--text)", "border-bottom": "1px solid rgba(74,48,24,0.15)" }} onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "rgba(74,48,24,0.1)")} onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "transparent")} onClick={handleSetReject}>Set Reject</div>
              <div class="px-3 py-2 cursor-pointer select-none" style={{ "font-size": "10px", color: "#2979ff", "border-bottom": "1px solid rgba(74,48,24,0.15)" }} onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "rgba(41,121,255,0.1)")} onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "transparent")} onClick={handleSetHalt}>Set Halt</div>
              <div class="px-3 py-2 cursor-pointer select-none" style={{ "font-size": "10px", color: "var(--text)", "border-bottom": "1px solid rgba(74,48,24,0.15)" }} onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "rgba(74,48,24,0.1)")} onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "transparent")} onClick={handleRename}>Rename</div>
              <div class="px-3 py-2 cursor-pointer select-none" style={{ "font-size": "10px", color: "var(--text)", "border-bottom": "1px solid rgba(74,48,24,0.15)" }} onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "rgba(74,48,24,0.1)")} onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "transparent")} onClick={handleCreateSelfLoop}>Self-Loop</div>
              <div class="px-3 py-2 cursor-pointer select-none" style={{ "font-size": "10px", color: "var(--text-red)" }} onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "rgba(210,60,42,0.1)")} onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "transparent")} onClick={handleDeleteState}>Delete</div>
            </>
          ) : (
            <>
              <div class="px-3 py-2 cursor-pointer select-none" style={{ "font-size": "10px", color: "var(--text)", "border-bottom": "1px solid rgba(74,48,24,0.15)" }} onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "rgba(74,48,24,0.1)")} onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "transparent")} onClick={handleEditTransition}>Edit</div>
              <div class="px-3 py-2 cursor-pointer select-none" style={{ "font-size": "10px", color: "var(--text-red)" }} onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "rgba(210,60,42,0.1)")} onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "transparent")} onClick={handleDeleteArrow}>Delete</div>
            </>
          )}
        </div>
      )}

      {renameDialog() && (
        <div
          ref={(el: HTMLDivElement) => (renamePanelEl = el)}
          style={{
            position: "fixed",
            left: "50%",
            top: "50%",
            transform: "translate(-50%, -50%)",
            "z-index": 1000,
            "background-color": "var(--surface)",
            border: "4px solid var(--ink)",
            "box-shadow": "8px 8px 0 rgba(0,0,0,0.3)",
            padding: "0",
            "min-width": "320px",
            "font-family": "var(--font-retro)",
          }}
        >
          <div
            style={{
              "background-color": "var(--ink)",
              color: "var(--text-on-ink)",
              padding: "8px 12px",
              "font-size": "10px",
              "letter-spacing": "1px",
              cursor: "grab",
              display: "flex",
              "justify-content": "space-between",
              "align-items": "center",
            }}
            onMouseDown={(e: MouseEvent) => setupDrag(renamePanelEl, e)}
          >
            <span>RENAME STATE</span>
            <button
              style={{ background: "none", border: "none", color: "var(--text-on-ink)", "font-family": "var(--font-retro)", "font-size": "20px", cursor: "pointer", "line-height": 1 }}
              onClick={() => setRenameDialog(null)}
            >
              {"\u00d7"}
            </button>
          </div>
          <div style={{ padding: "16px", cursor: "default" }}>
            <input
              type="text"
              style={{ display: "block", width: "100%", padding: "8px", "margin-top": "8px", border: "3px solid var(--ink)", "background-color": "var(--input-bg)", "font-family": "var(--font-retro)", "font-size": "10px", color: "var(--text)", "box-sizing": "border-box" }}
              value={renameDialog()!.label}
              onInput={(e) => setRenameDialog({ ...renameDialog()!, label: e.currentTarget.value })}
            />
            <div class="flex gap-2 justify-end" style={{ "margin-top": "16px" }}>
              <button style={{ "font-family": "var(--font-retro)", "font-size": "9px", color: "white", padding: "8px 16px", border: "3px solid var(--ink)", "box-shadow": "0 3px 0 var(--ink)", "background-color": "var(--primary-green)", cursor: "pointer" }} onClick={handleSaveRename}>Save</button>
              <button style={{ "font-family": "var(--font-retro)", "font-size": "9px", color: "var(--text)", padding: "8px 16px", border: "3px solid var(--ink)", "box-shadow": "0 3px 0 var(--ink)", "background-color": "var(--frame-bg)", cursor: "pointer" }} onClick={() => setRenameDialog(null)}>Cancel</button>
            </div>
          </div>
        </div>
      )}

      {editDialog() && (
        <div
          ref={(el: HTMLDivElement) => (editPanelEl = el)}
          style={{
            position: "fixed",
            left: "50%",
            top: "50%",
            transform: "translate(-50%, -50%)",
            "z-index": 1000,
            "background-color": "var(--surface)",
            border: "4px solid var(--ink)",
            "box-shadow": "8px 8px 0 rgba(0,0,0,0.3)",
            padding: "0",
            "min-width": "340px",
            "font-family": "var(--font-retro)",
          }}
        >
          <div
            style={{
              "background-color": "var(--ink)",
              color: "var(--text-on-ink)",
              padding: "8px 12px",
              "font-size": "10px",
              "letter-spacing": "1px",
              cursor: "grab",
              display: "flex",
              "justify-content": "space-between",
              "align-items": "center",
            }}
            onMouseDown={(e: MouseEvent) => setupDrag(editPanelEl, e)}
          >
            <span>EDIT TRANSITION</span>
            <button
              style={{ background: "none", border: "none", color: "var(--text-on-ink)", "font-family": "var(--font-retro)", "font-size": "20px", cursor: "pointer", "line-height": 1 }}
              onClick={() => setEditDialog(null)}
            >
              {"\u00d7"}
            </button>
          </div>
          <div style={{ padding: "16px", cursor: "default" }}>
            <TransitionForm
              tapeCount={machine.tapeCount}
              states={machine.states}
              initialFromId={editDialog()!.curr_state}
              initialToId={editDialog()!.next_state}
              initialInput={editDialog()!.input}
              initialOutput={editDialog()!.output}
              initialDirection={editDialog()!.direction}
              submitLabel="Save"
              onSubmit={handleSaveTransition}
              onCancel={() => setEditDialog(null)}
            />
          </div>
        </div>
      )}
    </div>
  );
}
