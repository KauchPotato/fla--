import { createMemo, createSignal, onMount, Show, For, type Accessor } from "solid-js";
import { buildComputationTree, isAccepted, type TreeNode } from "../engine/simulator";
import { machine } from "../store/machineStore";
import { isNondeterministicVariant } from "../engine/tmUtils";
import type { Configuration, TuringMachine } from "../engine/types";

function toEngineMachine(): TuringMachine {
  return {
    states: machine.states.map((s) => ({ ...s })),
    transitions: machine.transitions.map((t) => ({ ...t })),
    tape: [],
    inputAlphabet: machine.inputAlphabet,
    tapeAlphabet: machine.tapeAlphabet,
    variant: machine.variant,
    tapeCount: machine.tapeCount,
  };
}

interface ComputationTreePanelProps {
  singleInput: string;
  onSelectConfig?: (config: Configuration | undefined) => void;
  highlightedConfig?: Configuration;
}

function countNodes(node: TreeNode): number {
  return 1 + node.children.reduce((sum, c) => sum + countNodes(c), 0);
}

function treeDepth(node: TreeNode): number {
  if (node.children.length === 0) return 0;
  return 1 + Math.max(...node.children.map(treeDepth));
}

function nodeLabel(node: TreeNode): string {
  const stateId = node.config.stateId;
  const state = machine.states.find((s) => s.id === stateId);
  return state?.label ?? stateId;
}

function nodeColor(node: TreeNode): string {
  if (node.config.halted && node.config.accepted) return "var(--text-green)";
  if (node.config.halted && !node.config.accepted) return "var(--text-red)";
  return "var(--text)";
}

function nodeBg(node: TreeNode, selected: boolean): string {
  if (selected) return "var(--tab-active)";
  if (node.config.halted && node.config.accepted) return "rgba(46,125,50,0.12)";
  if (node.config.halted) return "rgba(211,47,47,0.08)";
  return "var(--surface-light)";
}

function tapeSummary(config: Configuration): string {
  return config.tapes
    .map((t) => {
      const cells = t.content.join("");
      return `[${t.headIndex}]${cells}`;
    })
    .join(" | ");
}

function configMatches(a: Configuration, b: Configuration): boolean {
  if (a.stateId !== b.stateId || a.step !== b.step) return false;
  if (a.tapes.length !== b.tapes.length) return false;
  for (let i = 0; i < a.tapes.length; i++) {
    if (a.tapes[i].headIndex !== b.tapes[i].headIndex) return false;
  }
  return true;
}

export function ComputationTreePanel(props: ComputationTreePanelProps) {
  const [selectedNode, setSelectedNode] = createSignal<TreeNode | null>(null);

  const tree = createMemo<TreeNode | null>(() => {
    if (!isNondeterministicVariant(machine.variant)) return null;
    const engineMachine = toEngineMachine();
    if (engineMachine.states.length === 0) return null;
    return buildComputationTree(engineMachine, props.singleInput, 20, 200);
  });

  const accepted = createMemo(() => {
    const t = tree();
    return t ? isAccepted(t) : false;
  });

  const nodeCount = createMemo(() => {
    const t = tree();
    return t ? countNodes(t) : 0;
  });

  const depth = createMemo(() => {
    const t = tree();
    return t ? treeDepth(t) : 0;
  });

  const path = createMemo<TreeNode[]>(() => {
    const sel = selectedNode();
    if (!sel || !tree()) return [];
    const result: TreeNode[] = [];
    function findPath(node: TreeNode, target: TreeNode): boolean {
      result.push(node);
      if (node === target) return true;
      for (const child of node.children) {
        if (findPath(child, target)) return true;
      }
      result.pop();
      return false;
    }
    findPath(tree()!, sel);
    return result;
  });

  function handleSelect(node: TreeNode) {
    setSelectedNode(node);
    props.onSelectConfig?.(node.config);
  }

  return (
    <div
      class="flex flex-col h-full overflow-hidden"
      style={{ "background-color": "var(--bg)" }}
    >
      <Show
        when={isNondeterministicVariant(machine.variant)}
        fallback={
          <div
            style={{
              padding: "16px",
              "font-family": "var(--font-retro)",
              "font-size": "11px",
              color: "var(--text)",
              opacity: 0.6,
              "text-align": "center",
            }}
          >
            Switch to NON-DETERMINISTIC mode to view the computation tree.
          </div>
        }
      >
        <Show
          when={tree() !== null}
          fallback={
            <div
              style={{
                padding: "16px",
                "font-family": "var(--font-retro)",
                "font-size": "11px",
                color: "var(--text)",
                opacity: 0.6,
                "text-align": "center",
              }}
            >
              Define a machine to build the computation tree.
            </div>
          }
        >
          {/* Summary bar */}
          <div
            style={{
              display: "flex",
              "align-items": "center",
              gap: "12px",
              padding: "8px 12px",
              "border-bottom": "2px solid var(--ink)",
              "background-color": "var(--surface-light)",
              "font-family": "var(--font-retro)",
              "font-size": "10px",
              color: "var(--text)",
            }}
          >
            <span>
              INPUT: <strong>{props.singleInput || "\u03B5"}</strong>
            </span>
            <span>
              NODES: <strong>{nodeCount()}</strong>
            </span>
            <span>
              DEPTH: <strong>{depth()}</strong>
            </span>
            <span
              style={{
                "font-weight": "bold",
                color: accepted() ? "var(--text-green)" : "var(--text-red)",
              }}
            >
              {accepted() ? "ACCEPTED" : "REJECTED"}
            </span>
          </div>

          {/* Breadcrumb path */}
          <Show when={path().length > 0}>
            <div
              style={{
                display: "flex",
                "align-items": "center",
                gap: "4px",
                padding: "6px 12px",
                "border-bottom": "1px solid rgba(74,48,24,0.15)",
                "background-color": "var(--frame-bg)",
                "font-family": "var(--font-retro)",
                "font-size": "9px",
                color: "var(--text)",
                overflow: "auto",
                "white-space": "nowrap",
              }}
            >
              <For each={path()}>
                {(node, i) => (
                  <>
                    <Show when={i() > 0}>
                      <span style={{ opacity: 0.4 }}>&rarr;</span>
                    </Show>
                    <span
                      style={{
                        padding: "2px 6px",
                        "background-color":
                          node === selectedNode()
                            ? "var(--tab-active)"
                            : "var(--surface-light)",
                        color:
                          node === selectedNode() ? "white" : nodeColor(node),
                        "border-radius": "2px",
                        "font-weight": node === selectedNode() ? "bold" : "normal",
                        cursor: "pointer",
                      }}
                      onClick={() => handleSelect(node)}
                    >
                      {nodeLabel(node)}
                    </span>
                  </>
                )}
              </For>
            </div>
          </Show>

          {/* Tree visualization */}
          <div class="flex-1 min-h-0 overflow-hidden p-3">
            <Show when={tree()}>
              <TreeVisualization
                tree={tree()!}
                selectedNode={selectedNode}
                onSelect={handleSelect}
                highlightedConfig={props.highlightedConfig}
              />
            </Show>
          </div>

          {/* Selected node details */}
          <Show when={selectedNode()}>
            <div
              style={{
                padding: "8px 12px",
                "border-top": "2px solid var(--ink)",
                "background-color": "var(--surface-light)",
                "font-family": "var(--font-retro)",
                "font-size": "9px",
                color: "var(--text)",
              }}
            >
              <div>
                <strong>STATE:</strong> {nodeLabel(selectedNode()!)} &nbsp;
                <strong>STEP:</strong> {selectedNode()!.config.step} &nbsp;
                <strong>HALTED:</strong>{" "}
                {selectedNode()!.config.halted ? "YES" : "NO"}
              </div>
              <div style={{ "margin-top": "2px", opacity: 0.7 }}>
                TAPE: {tapeSummary(selectedNode()!.config)}
              </div>
            </div>
          </Show>
        </Show>
      </Show>
    </div>
  );
}

interface TreeVisualizationProps {
  tree: TreeNode;
  selectedNode: Accessor<TreeNode | null>;
  onSelect: (node: TreeNode) => void;
  highlightedConfig?: Configuration;
}

interface NodePosition {
  node: TreeNode;
  x: number;
  y: number;
}

function calculateLayout(tree: TreeNode): { positions: NodePosition[]; width: number; height: number } {
  const nodeRadius = 28;
  const horizontalSpacing = 70;
  const verticalSpacing = 90;
  const padding = 40;

  function subtreeWidth(node: TreeNode): number {
    if (node.children.length === 0) return horizontalSpacing;
    return node.children.reduce((sum, child) => sum + subtreeWidth(child), 0);
  }

  const positions: NodePosition[] = [];

  function assignPositions(node: TreeNode, x: number, y: number): number {
    const width = subtreeWidth(node);
    const nodeX = x + width / 2;
    positions.push({ node, x: nodeX, y });

    let childX = x;
    for (const child of node.children) {
      const childWidth = subtreeWidth(child);
      assignPositions(child, childX, y + verticalSpacing);
      childX += childWidth;
    }

    return width;
  }

  const totalWidth = assignPositions(tree, 0, padding);
  const maxDepth = treeDepth(tree);
  const totalHeight = padding + maxDepth * verticalSpacing + padding;

  return {
    positions,
    width: Math.max(totalWidth, 200),
    height: Math.max(totalHeight, 150),
  };
}

function TreeVisualization(props: TreeVisualizationProps) {
  const layout = createMemo(() => calculateLayout(props.tree));
  const [zoom, setZoom] = createSignal(1);
  const [pan, setPan] = createSignal({ x: 0, y: 0 });
  const [dragging, setDragging] = createSignal(false);
  let viewport: HTMLDivElement | undefined;
  let dragStartX = 0;
  let dragStartY = 0;
  let panStartX = 0;
  let panStartY = 0;
  let dragMoved = false;

  function handlePointerDown(event: PointerEvent) {
    if (event.button !== 0) return;
    if (event.target instanceof Element && event.target.closest("button")) return;
    event.preventDefault();
    dragStartX = event.clientX;
    dragStartY = event.clientY;
    panStartX = pan().x;
    panStartY = pan().y;
    dragMoved = false;
    setDragging(true);
    (event.currentTarget as HTMLDivElement).setPointerCapture?.(event.pointerId);
  }

  function handlePointerMove(event: PointerEvent) {
    if (!dragging()) return;
    const deltaX = event.clientX - dragStartX;
    const deltaY = event.clientY - dragStartY;
    if (Math.hypot(deltaX, deltaY) > 4) dragMoved = true;
    if (dragMoved) {
      setPan({ x: panStartX + deltaX, y: panStartY + deltaY });
    }
  }

  function handlePointerUp(event: PointerEvent) {
    if (!dragging()) return;
    setDragging(false);
    (event.currentTarget as HTMLDivElement).releasePointerCapture?.(event.pointerId);
  }

  function handleWheel(event: WheelEvent) {
    event.preventDefault();
    const factor = event.deltaY < 0 ? 1.12 : 0.89;
    changeZoom(factor);
  }

  function zoomAroundCenter(nextZoom: number) {
    const bounds = viewport?.getBoundingClientRect();
    const currentZoom = zoom();
    if (!bounds || bounds.width <= 0 || bounds.height <= 0) {
      setZoom(nextZoom);
      return;
    }

    const centerX = bounds.width / 2;
    const centerY = bounds.height / 2;
    const currentPan = pan();
    const worldCenterX = (centerX - currentPan.x) / currentZoom;
    const worldCenterY = (centerY - currentPan.y) / currentZoom;
    setPan({
      x: centerX - worldCenterX * nextZoom,
      y: centerY - worldCenterY * nextZoom,
    });
    setZoom(nextZoom);
  }

  function changeZoom(factor: number) {
    zoomAroundCenter(Math.min(4, Math.max(0.05, zoom() * factor)));
  }

  function fitToView() {
    if (!viewport) return;
    const bounds = viewport.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0) {
      setZoom(1);
      setPan({ x: 0, y: 0 });
      return;
    }

    const padding = 24;
    const fittedZoom = Math.min(
      4,
      (bounds.width - padding * 2) / layout().width,
      (bounds.height - padding * 2) / layout().height,
    );
    const nextZoom = Math.max(0.05, fittedZoom);
    setZoom(nextZoom);
    setPan({
      x: (bounds.width - layout().width * nextZoom) / 2,
      y: (bounds.height - layout().height * nextZoom) / 2,
    });
  }

  onMount(fitToView);

  const isSelected = (node: TreeNode) => props.selectedNode() === node;

  const isHighlighted = (node: TreeNode) =>
    props.highlightedConfig != null &&
    configMatches(node.config, props.highlightedConfig);

  const getNodeColor = (node: TreeNode) => {
    if (isSelected(node)) return "white";
    if (node.config.halted && node.config.accepted) return "var(--text-green)";
    if (node.config.halted && !node.config.accepted) return "var(--text-red)";
    return "var(--text)";
  };

  const getNodeBg = (node: TreeNode) => {
    if (isSelected(node)) return "var(--tab-active)";
    if (node.config.halted && node.config.accepted) return "rgba(76,175,80,0.35)";
    if (node.config.halted) return "rgba(244,67,54,0.35)";
    if (isHighlighted(node)) return "rgba(255,152,0,0.25)";
    return "var(--surface-light)";
  };

  const getNodeBorder = (node: TreeNode) => {
    if (isSelected(node)) return "3px solid var(--tab-active)";
    if (node.config.halted && node.config.accepted) return "3px solid var(--text-green)";
    if (node.config.halted) return "3px solid var(--text-red)";
    if (isHighlighted(node)) return "3px solid var(--accent-yellow)";
    return "2px solid var(--ink)";
  };

  return (
    <div
      class="flex h-full w-full min-h-0 flex-col"
      style={{ "background-color": "var(--bg)" }}
    >
      <div
        class="flex shrink-0 items-center justify-center gap-1 py-1"
        style={{
          "background-color": "var(--surface)",
          "border-bottom": "1px solid var(--ink)",
        }}
        onPointerDown={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          aria-label="Zoom in on computation tree"
          title="Zoom in"
          onClick={() => changeZoom(1.2)}
          style={zoomButtonStyle}
        >
          +
        </button>
        <button
          type="button"
          aria-label="Zoom out on computation tree"
          title="Zoom out"
          onClick={() => changeZoom(1 / 1.2)}
          style={zoomButtonStyle}
        >
          −
        </button>
        <button
          type="button"
          aria-label="Fit computation tree to view"
          title="Fit to view"
          onClick={fitToView}
          style={zoomButtonStyle}
        >
          ⛶
        </button>
        <button
          type="button"
          aria-label="Reset computation tree view"
          title="Reset view"
          onClick={() => {
            setZoom(1);
            setPan({ x: 0, y: 0 });
          }}
          style={zoomButtonStyle}
        >
          ↺
        </button>
        <span
          aria-live="polite"
          style={{
            "min-width": "34px",
            "text-align": "center",
            color: "var(--text)",
            "font-family": "var(--font-retro)",
            "font-size": "8px",
          }}
        >
          {Math.round(zoom() * 100)}%
        </span>
      </div>

      <div
      ref={viewport}
      role="region"
      aria-label="Computation tree viewport"
        class="relative w-full flex-1 min-h-0 overflow-hidden"
      style={{
        "touch-action": "none",
        cursor: dragging() ? "grabbing" : "grab",
        "background-color": "var(--bg)",
      }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onWheel={handleWheel}
    >
      <div
        class="computation-tree-content absolute left-0 top-0"
        style={{
          width: `${layout().width}px`,
          height: `${layout().height}px`,
          transform: `translate(${pan().x}px, ${pan().y}px) scale(${zoom()})`,
          "transform-origin": "top left",
        }}
      >
        <svg width={layout().width} height={layout().height} style={{ display: "block" }}>
          <defs>
            <marker
              id="arrowhead"
              markerWidth="10"
              markerHeight="10"
              refX="9"
              refY="3"
              orient="auto"
              markerUnits="strokeWidth"
            >
              <polygon points="0 0, 10 3, 0 6" fill="var(--ink)" />
            </marker>
          </defs>

          <For each={layout().positions}>
            {(pos) => (
              <For each={pos.node.children}>
                {(child) => {
                  const childPos = layout().positions.find((p) => p.node === child)!;
                  return (
                    <line
                      x1={pos.x}
                      y1={pos.y + 28}
                      x2={childPos.x}
                      y2={childPos.y - 28}
                      stroke="var(--ink)"
                      stroke-width="2"
                      marker-end="url(#arrowhead)"
                    />
                  );
                }}
              </For>
            )}
          </For>

          <For each={layout().positions}>
            {(pos) => (
              <g
                style={{ cursor: "pointer" }}
                onClick={() => {
                  if (!dragMoved) props.onSelect(pos.node);
                }}
              >
                <circle
                  cx={pos.x}
                  cy={pos.y}
                  r={28}
                  fill={getNodeBg(pos.node)}
                  stroke={getNodeBorder(pos.node)}
                  stroke-width={isSelected(pos.node) || isHighlighted(pos.node) ? 3 : 2}
                />
                <text
                  x={pos.x}
                  y={pos.y}
                  text-anchor="middle"
                  dominant-baseline="central"
                  fill={getNodeColor(pos.node)}
                  font-family="var(--font-retro)"
                  font-size="12"
                  font-weight={isSelected(pos.node) || isHighlighted(pos.node) ? "bold" : "normal"}
                >
                  {nodeLabel(pos.node)}
                </text>
                <Show when={pos.node.config.halted}>
                  <text
                    x={pos.x}
                    y={pos.y + 12}
                    text-anchor="middle"
                    fill={pos.node.config.accepted ? "var(--text-green)" : "var(--text-red)"}
                    font-family="var(--font-retro)"
                    font-size="9"
                    font-weight="bold"
                    opacity="0.9"
                  >
                    {pos.node.config.accepted ? "ACC" : "REJ"}
                  </text>
                </Show>
              </g>
            )}
          </For>
        </svg>
      </div>
      </div>
    </div>
  );
}

const zoomButtonStyle = {
  width: "28px",
  height: "28px",
  padding: 0,
  border: "2px solid var(--ink)",
  "background-color": "var(--surface-light)",
  color: "var(--text)",
  "font-family": "var(--font-retro)",
  "font-size": "14px",
  cursor: "pointer",
};
