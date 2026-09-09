import { createSignal, createUniqueId, onCleanup, onMount, Show } from "solid-js";
import type { Transition } from "../engine/types";

const STATE_RADIUS = 30;
const GENERATION_TIMEOUT_MS = 10000;

interface ThumbState {
  id: string;
  label: string;
  x: number;
  y: number;
  isStart: boolean;
  isAccept: boolean;
  isReject: boolean;
}

type Edge =
  | { kind: "curve"; d: string; labelX: number; labelY: number; label: string }
  | {
      kind: "loop";
      cx: number;
      cy: number;
      r: number;
      arrowPoints: string;
      labelX: number;
      labelY: number;
      label: string;
    };

interface ThumbSpec {
  states: ThumbState[];
  edges: Edge[];
  viewBox: { x: number; y: number; w: number; h: number };
}

function dist(x1: number, y1: number, x2: number, y2: number): number {
  return Math.sqrt((x2 - x1) ** 2 + (y2 - y1) ** 2);
}

function circleEdgePoint(cx: number, cy: number, tx: number, ty: number, r: number) {
  const d = dist(cx, cy, tx, ty);
  if (d === 0) return { x: cx + r, y: cy };
  return { x: cx + ((tx - cx) / d) * r, y: cy + ((ty - cy) / d) * r };
}

function arrowheadPoints(tx: number, ty: number, angle: number, size: number): string {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const p2x = tx - size * cos + (size / 2) * sin;
  const p2y = ty - size * sin - (size / 2) * cos;
  const p3x = tx - size * cos - (size / 2) * sin;
  const p3y = ty - size * sin + (size / 2) * cos;
  return `${tx},${ty} ${p2x},${p2y} ${p3x},${p3y}`;
}

function arrowGroupIndex(transitions: Transition[], trans: Transition) {
  const pair = transitions.filter(
    (t) =>
      (t.curr_state === trans.curr_state && t.next_state === trans.next_state) ||
      (t.curr_state === trans.next_state && t.next_state === trans.curr_state)
  );
  return { index: pair.findIndex((t) => t.id === trans.id), total: pair.length };
}

function buildSpec(data: any): ThumbSpec | null {
  if (!data || !Array.isArray(data.states) || data.states.length === 0) return null;

  const states: ThumbState[] = [];
  for (const s of data.states) {
    const x = Number(s?.x);
    const y = Number(s?.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    states.push({
      id: String(s.id),
      label: String(s.label ?? ""),
      x,
      y,
      isStart: !!s.isStart,
      isAccept: !!s.isAccept,
      isReject: !!s.isReject,
    });
  }
  if (states.length === 0) return null;

  const byId = new Map(states.map((s) => [s.id, s]));
  const rawTransitions: any[] = Array.isArray(data.transitions) ? data.transitions : [];
  const transitions: Transition[] = rawTransitions
    .map((t: any, i: number) => ({
      id: String(t?.id ?? i),
      curr_state: String(t?.curr_state),
      next_state: String(t?.next_state),
      input: String(t?.input ?? "_"),
      output: String(t?.output ?? "_"),
      direction: t?.direction === "L" ? ("L" as const) : ("R" as const),
    }))
    .filter((t) => byId.has(t.curr_state) && byId.has(t.next_state));

  const edges: Edge[] = [];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const grow = (x: number, y: number) => {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  };

  for (const s of states) {
    grow(s.x - STATE_RADIUS, s.y - STATE_RADIUS);
    grow(s.x + STATE_RADIUS, s.y + STATE_RADIUS);
    if (s.isStart) grow(s.x - STATE_RADIUS - 40, s.y);
  }

  const loopR = STATE_RADIUS * 0.8;
  for (const t of transitions) {
    const from = byId.get(t.curr_state);
    const to = byId.get(t.next_state);
    if (!from || !to) continue;
    const label = `${t.input}, ${t.output}, ${t.direction}`;

    if (from.id === to.id) {
      const cx = from.x;
      const cy = from.y - STATE_RADIUS - loopR;
      const arrowAngle = Math.PI / 2 + 0.3;
      const ax = cx + loopR * Math.cos(arrowAngle);
      const ay = cy + loopR * Math.sin(arrowAngle);
      edges.push({
        kind: "loop",
        cx,
        cy,
        r: loopR,
        arrowPoints: arrowheadPoints(ax, ay, arrowAngle + Math.PI / 2, 10),
        labelX: cx,
        labelY: cy - loopR - 5,
        label,
      });
      grow(cx - loopR, cy - loopR - 20);
      grow(cx + loopR, cy + loopR);
    } else {
      const { index, total } = arrowGroupIndex(transitions, t);
      const offset = total > 1 ? (index - (total - 1) / 2) * 25 : 0;
      const angle = Math.atan2(to.y - from.y, to.x - from.x);
      const start = circleEdgePoint(from.x, from.y, to.x, to.y, STATE_RADIUS);
      const end = circleEdgePoint(to.x, to.y, from.x, from.y, STATE_RADIUS + 10);
      const midX = (start.x + end.x) / 2;
      const midY = (start.y + end.y) / 2;
      const perpX = -Math.sin(angle);
      const perpY = Math.cos(angle);
      const ctrlX = midX + perpX * offset;
      const ctrlY = midY + perpY * offset;
      edges.push({
        kind: "curve",
        d: `M ${start.x} ${start.y} Q ${ctrlX} ${ctrlY} ${end.x} ${end.y}`,
        labelX: ctrlX + perpX * 15,
        labelY: ctrlY + perpY * 15,
        label,
      });
      grow(start.x, start.y);
      grow(end.x, end.y);
      grow(ctrlX + perpX * 30, ctrlY + perpY * 30);
    }
  }

  const pad = 8;
  return {
    states,
    edges,
    viewBox: {
      x: minX - pad,
      y: minY - pad,
      w: Math.max(maxX - minX + pad * 2, 80),
      h: Math.max(maxY - minY + pad * 2, 80),
    },
  };
}

async function loadSpec(fileId: string): Promise<ThumbSpec | null> {
  try {
    const res = await fetch(`/api/files/${fileId}`, { credentials: "include" });
    if (!res.ok) return null;
    const text = await res.text();
    let data: any;
    try {
      data = JSON.parse(text);
    } catch {
      return null;
    }
    return buildSpec(data);
  } catch {
    return null;
  }
}

function ThumbnailSvg(props: { spec: ThumbSpec }) {
  const spec = props.spec;
  const markerId = `mt-arrow-${createUniqueId()}`;
  return (
    <svg
      class="block w-full h-full"
      viewBox={`${spec.viewBox.x} ${spec.viewBox.y} ${spec.viewBox.w} ${spec.viewBox.h}`}
      preserveAspectRatio="xMidYMid meet"
    >
      <defs>
        <marker
          id={markerId}
          viewBox="0 0 10 10"
          refX="10"
          refY="5"
          markerWidth="10"
          markerHeight="10"
          orient="auto-start-reverse"
        >
          <path d="M 0 0 L 10 5 L 0 10 Z" fill="#333" />
        </marker>
      </defs>

      {spec.states
        .filter((s) => s.isStart)
        .map((s) => (
          <line
            x1={s.x - STATE_RADIUS - 40}
            y1={s.y}
            x2={s.x - STATE_RADIUS - 2}
            y2={s.y}
            stroke="#333"
            stroke-width="2"
            marker-end={`url(#${markerId})`}
          />
        ))}

      {spec.edges.map((e) =>
        e.kind === "curve" ? (
          <g>
            <path d={e.d} fill="none" stroke="#333" stroke-width="2" marker-end={`url(#${markerId})`} />
            <text
              x={e.labelX}
              y={e.labelY}
              font-size="12"
              font-family="Arial"
              text-anchor="middle"
              fill="#333"
            >
              {e.label}
            </text>
          </g>
        ) : (
          <g>
            <circle cx={e.cx} cy={e.cy} r={e.r} fill="none" stroke="#333" stroke-width="2" />
            <polygon points={e.arrowPoints} fill="#333" />
            <text
              x={e.labelX}
              y={e.labelY}
              font-size="12"
              font-family="Arial"
              text-anchor="middle"
              fill="#333"
            >
              {e.label}
            </text>
          </g>
        )
      )}

      {spec.states.map((s) => (
        <g>
          <circle
            cx={s.x}
            cy={s.y}
            r={STATE_RADIUS}
            fill="#fff"
            stroke={s.isAccept ? "#2a9d2a" : s.isReject ? "#d32f2f" : "#333"}
            stroke-width="2"
          />
          {s.isAccept && (
            <circle cx={s.x} cy={s.y} r={STATE_RADIUS - 5} fill="none" stroke="#2a9d2a" stroke-width="2" />
          )}
          {s.isReject && (
            <rect
              x={s.x - STATE_RADIUS * 0.5}
              y={s.y - STATE_RADIUS * 0.5}
              width={STATE_RADIUS}
              height={STATE_RADIUS}
              fill="none"
              stroke="#d32f2f"
              stroke-width="3"
            />
          )}
          <text
            x={s.x}
            y={s.y}
            font-size="14"
            font-family="Arial"
            text-anchor="middle"
            dominant-baseline="central"
            fill="#333"
          >
            {s.label}
          </text>
        </g>
      ))}
    </svg>
  );
}

function ThumbnailFallback() {
  return (
    <div
      class="w-full h-full flex flex-col justify-center gap-1 opacity-50"
      style={{ "font-size": "9px", color: "var(--dark-border)" }}
    >
      <div>Document content...</div>
      <div>Preview text here</div>
      <div>More content...</div>
    </div>
  );
}

export default function MachineThumbnail(props: { fileId?: string; machine?: any }) {
  const [spec, setSpec] = createSignal<ThumbSpec | null>(null);
  let timer: number | undefined;

  onCleanup(() => {
    if (timer !== undefined) window.clearTimeout(timer);
  });

  onMount(async () => {
    // Failsafe: if generation exceeds 10s, keep the placeholder
    const timeout = new Promise<null>((resolve) => {
      timer = window.setTimeout(() => resolve(null), GENERATION_TIMEOUT_MS);
    });
    const work =
      props.machine !== undefined
        ? Promise.resolve()
            .then(() => buildSpec(props.machine))
            .catch(() => null)
        : props.fileId
          ? loadSpec(props.fileId)
          : Promise.resolve(null);
    const result = await Promise.race([work, timeout]);
    if (result) setSpec(result);
  });

  return (
    <div class="flex-1 min-h-0 w-full">
      <Show when={spec()} keyed fallback={<ThumbnailFallback />}>
        {(s) => <ThumbnailSvg spec={s} />}
      </Show>
    </div>
  );
}
