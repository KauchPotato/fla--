import { createSignal, createMemo, For, onMount, onCleanup } from 'solid-js';
import './retro.css';

interface StateNode {
  id: string;
  name: string;
  x: number;
  y: number;
  isHalt?: boolean;
}

interface Transition {
  id: string;
  fromState: string;
  readSymbol: string;
  writeSymbol: string;
  moveDirection: 'L' | 'R';
  toState: string;
}

interface MachineSnapshot {
  states: StateNode[];
  transitions: Transition[];
}

interface TransitionGroup {
  fromState: string;
  toState: string;
  rules: Transition[];
  hasOpposing: boolean;
}

const STUB_MACHINE_JSON = {
  initialState: 'Q1',
  tape: ['...', '0', '1', '1', '1', '0', '1', '0', '1', '1', '...'],
  states: [
    { id: '1', name: 'Q1', x: 80, y: 120, isHalt: false },
    { id: '2', name: 'Q2', x: 220, y: 120, isHalt: false },
    { id: '3', name: 'Q3', x: 360, y: 120, isHalt: true },
    { id: '4', name: 'Q4', x: 290, y: 240, isHalt: false },
  ],
  transitions: [
    { id: 't1', fromState: 'Q1', readSymbol: '1', writeSymbol: '0', moveDirection: 'R', toState: 'Q2' },
    { id: 't2', fromState: 'Q2', readSymbol: '1', writeSymbol: '0', moveDirection: 'R', toState: 'Q3' },
    { id: 't3', fromState: 'Q2', readSymbol: '0', writeSymbol: '0', moveDirection: 'R', toState: 'Q4' },
    { id: 't4', fromState: 'Q4', readSymbol: '0', writeSymbol: '0', moveDirection: 'R', toState: 'Q3' },
    { id: 't5', fromState: 'Q3', readSymbol: '0', writeSymbol: '0', moveDirection: 'R', toState: 'Q4' }, // Opposing transition Q3 -> Q4
  ],
};

export function App() {
  // Machine Execution Signals
  const [tape, setTape] = createSignal<string[]>([...STUB_MACHINE_JSON.tape]);
  const [headIndex, setHeadIndex] = createSignal<number>(3);
  const [currentState, setCurrentState] = createSignal<string>(STUB_MACHINE_JSON.initialState);
  const [isRunning, setIsRunning] = createSignal<boolean>(false);

  const [status, setStatus] = createSignal<{ text: string; type: 'error' | 'info' | 'neutral' }>({
    text: 'System Ready',
    type: 'neutral',
  });

  // Interactive Graph Signals
  const [stateNodes, setStateNodes] = createSignal<StateNode[]>([...STUB_MACHINE_JSON.states]);
  const [transitions, setTransitions] = createSignal<Transition[]>([...STUB_MACHINE_JSON.transitions]);

  // History Stacks
  const [undoStack, setUndoStack] = createSignal<MachineSnapshot[]>([]);
  const [redoStack, setRedoStack] = createSignal<MachineSnapshot[]>([]);

  // Form Signals
  const [newStateName, setNewStateName] = createSignal('');
  const [isNewHalt, setIsNewHalt] = createSignal(false);
  const [formFrom, setFormFrom] = createSignal('Q1');
  const [formRead, setFormRead] = createSignal('1');
  const [formWrite, setFormWrite] = createSignal('0');
  const [formDir, setFormDir] = createSignal<'L' | 'R'>('R');
  const [formTo, setFormTo] = createSignal('Q2');

  // Dragging & Interaction Signals
  const [draggedNodeId, setDraggedNodeId] = createSignal<string | null>(null);
  const [dragOffset, setDragOffset] = createSignal<{ x: number; y: number }>({ x: 0, y: 0 });
  const [dragStartNode, setDragStartNode] = createSignal<StateNode | null>(null);
  const [mousePos, setMousePos] = createSignal<{ x: number; y: number }>({ x: 0, y: 0 });
  const [highlightedRuleId, setHighlightedRuleId] = createSignal<string | null>(null);

  let svgRef: SVGSVGElement | undefined;
  let timer: number | undefined;

  // --- HISTORY MANAGEMENT ---
  const saveHistory = () => {
    const snapshot: MachineSnapshot = {
      states: JSON.parse(JSON.stringify(stateNodes())),
      transitions: JSON.parse(JSON.stringify(transitions())),
    };
    setUndoStack([...undoStack(), snapshot]);
    setRedoStack([]);
  };

  const handleUndo = () => {
    const stack = undoStack();
    if (stack.length === 0) return;
    const currentSnapshot: MachineSnapshot = {
      states: JSON.parse(JSON.stringify(stateNodes())),
      transitions: JSON.parse(JSON.stringify(transitions())),
    };
    setRedoStack([...redoStack(), currentSnapshot]);
    const prevState = stack[stack.length - 1];
    setStateNodes(prevState.states);
    setTransitions(prevState.transitions);
    setUndoStack(stack.slice(0, -1));
    setStatus({ text: 'Action Undone', type: 'neutral' });
  };

  const handleRedo = () => {
    const stack = redoStack();
    if (stack.length === 0) return;
    const currentSnapshot: MachineSnapshot = {
      states: JSON.parse(JSON.stringify(stateNodes())),
      transitions: JSON.parse(JSON.stringify(transitions())),
    };
    setUndoStack([...undoStack(), currentSnapshot]);
    const nextState = stack[stack.length - 1];
    setStateNodes(nextState.states);
    setTransitions(nextState.transitions);
    setRedoStack(stack.slice(0, -1));
    setStatus({ text: 'Action Redone', type: 'neutral' });
  };

  const clearDiagram = () => {
    saveHistory();
    setStateNodes([]);
    setTransitions([]);
    stop();
    setStatus({ text: 'Diagram Cleared!', type: 'info' });
  };

  // --- REAL-TIME DRAGGING MECHANICS ---
  const handleNodeMouseDown = (e: MouseEvent, node: StateNode) => {
    if (e.button !== 0) return; // Left click only
    e.stopPropagation();
    e.preventDefault();

    if (!svgRef) return;
    const rect = svgRef.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    saveHistory();
    setDraggedNodeId(node.id);
    setDragOffset({ x: mouseX - node.x, y: mouseY - node.y });
  };

  // Global mouse event listeners guarantee smooth live dragging
  onMount(() => {
    const onMouseMove = (e: MouseEvent) => {
      if (!svgRef) return;
      const rect = svgRef.getBoundingClientRect();
      const mouseX = Math.round(e.clientX - rect.left);
      const mouseY = Math.round(e.clientY - rect.top);

      if (dragStartNode()) {
        setMousePos({ x: mouseX, y: mouseY });
      }

      const activeId = draggedNodeId();
      if (activeId) {
        const newX = mouseX - dragOffset().x;
        const newY = mouseY - dragOffset().y;
        setStateNodes(
          stateNodes().map((n) => (n.id === activeId ? { ...n, x: newX, y: newY } : n))
        );
      }
    };

    const onMouseUp = () => {
      if (draggedNodeId()) {
        setDraggedNodeId(null);
      }
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);

    onCleanup(() => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    });
  });

  // --- GROUPED TRANSITIONS MEMO ---
  // Groups transitions by (fromState, toState) and checks for opposing paths
  const groupedTransitions = createMemo(() => {
    const nodes = stateNodes();
    const rules = transitions();

    const groups: TransitionGroup[] = [];

    rules.forEach((rule) => {
      let existing = groups.find(
        (g) => g.fromState === rule.fromState && g.toState === rule.toState
      );
      if (existing) {
        existing.rules.push(rule);
      } else {
        groups.push({
          fromState: rule.fromState,
          toState: rule.toState,
          rules: [rule],
          hasOpposing: false,
        });
      }
    });

    // Mark opposing pairs so curves bow away from each other
    groups.forEach((g) => {
      if (g.fromState !== g.toState) {
        const opposing = groups.some(
          (other) => other.fromState === g.toState && other.toState === g.fromState
        );
        if (opposing) {
          g.hasOpposing = true;
        }
      }
    });

    return groups;
  });

  // Calculates curve geometry and text position offset
  const getEdgeGeometry = (group: TransitionGroup) => {
    const fromNode = stateNodes().find((n) => n.name === group.fromState);
    const toNode = stateNodes().find((n) => n.name === group.toState);

    if (!fromNode || !toNode) return null;

    const R = 25; // Circle radius offset

    // 1. Self Loop
    if (fromNode.id === toNode.id) {
      return {
        path: `M ${fromNode.x - 12} ${fromNode.y - 20} A 20 20 0 1 1 ${fromNode.x + 12} ${fromNode.y - 20}`,
        textX: fromNode.x,
        textY: fromNode.y - 45,
      };
    }

    const dx = toNode.x - fromNode.x;
    const dy = toNode.y - fromNode.y;
    const dist = Math.sqrt(dx * dx + dy * dy) || 1;

    const uX = dx / dist;
    const uY = dy / dist;

    // Normal vector pointing perpendicular to line
    const nX = -uY;
    const nY = uX;

    if (group.hasOpposing) {
      // Curve offset
      const curveHeight = 32;

      const midX = (fromNode.x + toNode.x) / 2;
      const midY = (fromNode.y + toNode.y) / 2;
      const cX = midX + nX * curveHeight;
      const cY = midY + nY * curveHeight;

      const v1X = cX - fromNode.x;
      const v1Y = cY - fromNode.y;
      const len1 = Math.sqrt(v1X * v1X + v1Y * v1Y) || 1;
      const startX = fromNode.x + (v1X / len1) * R;
      const startY = fromNode.y + (v1Y / len1) * R;

      const v2X = toNode.x - cX;
      const v2Y = toNode.y - cY;
      const len2 = Math.sqrt(v2X * v2X + v2Y * v2Y) || 1;
      const endX = toNode.x - (v2X / len2) * R;
      const endY = toNode.y - (v2Y / len2) * R;

      const path = `M ${startX} ${startY} Q ${cX} ${cY} ${endX} ${endY}`;

      // Calculate midpoint on curve (t = 0.5)
      const curveMidX = 0.25 * startX + 0.5 * cX + 0.25 * endX;
      const curveMidY = 0.25 * startY + 0.5 * cY + 0.25 * endY;

      // Position text offset slightly outside the curve
      const textX = curveMidX + nX * 14;
      const textY = curveMidY + nY * 14;

      return { path, textX, textY };
    } else {
      // Straight line for single directional transitions
      const startX = fromNode.x + uX * R;
      const startY = fromNode.y + uY * R;
      const endX = toNode.x - uX * R;
      const endY = toNode.y - uY * R;

      const path = `M ${startX} ${startY} L ${endX} ${endY}`;

      const midX = (startX + endX) / 2;
      const midY = (startY + endY) / 2;

      // Position text slightly offset from straight line
      const textX = midX + nX * 12;
      const textY = midY + nY * 12;

      return { path, textX, textY };
    }
  };

  // --- ACTIONS ---
  const toggleHaltState = (e: MouseEvent, nodeId: string) => {
    e.preventDefault();
    saveHistory();
    setStateNodes(
      stateNodes().map((n) => (n.id === nodeId ? { ...n, isHalt: !n.isHalt } : n))
    );
    setStatus({ text: 'Toggled Halt State', type: 'neutral' });
  };

  const addState = (e: Event) => {
    e.preventDefault();
    const name = newStateName().trim().toUpperCase();
    if (name && !stateNodes().some((n) => n.name === name)) {
      saveHistory();
      const nextNumber = stateNodes().length + 1;
      const x = 70 + (nextNumber % 4) * 70;
      const y = 70 + Math.floor(nextNumber / 4) * 70;
      setStateNodes([
        ...stateNodes(),
        { id: Date.now().toString(), name, x, y, isHalt: isNewHalt() },
      ]);
      setNewStateName('');
      setIsNewHalt(false);
      setStatus({ text: `Added State: ${name}`, type: 'neutral' });
    }
  };

  const addTransition = (e: Event) => {
    e.preventDefault();
    saveHistory();
    const newRule: Transition = {
      id: Date.now().toString(),
      fromState: formFrom(),
      readSymbol: formRead().trim() || '0',
      writeSymbol: formWrite().trim() || '0',
      moveDirection: formDir(),
      toState: formTo(),
    };
    setTransitions([...transitions(), newRule]);
    setStatus({ text: `Added Instruction for ${formFrom()}`, type: 'neutral' });
  };

  const handleCanvasClick = (e: MouseEvent) => {
    if (!svgRef || draggedNodeId()) return;

    if (dragStartNode()) {
      setDragStartNode(null);
      setStatus({ text: 'Transition line canceled.', type: 'neutral' });
      return;
    }

    saveHistory();
    const rect = svgRef.getBoundingClientRect();
    const clickX = Math.round(e.clientX - rect.left);
    const clickY = Math.round(e.clientY - rect.top);
    const name = `Q${stateNodes().length + 1}`;
    setStateNodes([...stateNodes(), { id: Date.now().toString(), name, x: clickX, y: clickY, isHalt: false }]);
    setStatus({ text: `Created Node: ${name}`, type: 'neutral' });
  };

  const handleNodeDblClick = (e: MouseEvent, node: StateNode) => {
    e.stopPropagation();
    setDragStartNode(node);
    setStatus({ text: `Locked [${node.name}]. Click another state to connect!`, type: 'neutral' });
  };

  const handleNodeClick = (e: MouseEvent, targetNode: StateNode) => {
    e.stopPropagation();
    const sourceNode = dragStartNode();
    if (sourceNode) {
      saveHistory();
      const newTransition: Transition = {
        id: Date.now().toString(),
        fromState: sourceNode.name,
        readSymbol: '1',
        writeSymbol: '0',
        moveDirection: 'R',
        toState: targetNode.name,
      };
      setTransitions([...transitions(), newTransition]);
      setDragStartNode(null);
      setStatus({ text: `Connected ${sourceNode.name} ➔ ${targetNode.name}`, type: 'neutral' });
    }
  };

  const removeTransition = (id: string) => {
    saveHistory();
    setTransitions(transitions().filter((t) => t.id !== id));
  };

  const updateTransition = (id: string, field: keyof Transition, value: string) => {
    saveHistory();
    setTransitions(
      transitions().map((rule) => (rule.id === id ? { ...rule, [field]: value } : rule))
    );
  };

  // --- EXECUTION ENGINE ---
  const step = () => {
    const currentTape = [...tape()];
    const index = headIndex();
    const symbol = currentTape[index];
    const stateName = currentState();

    const node = stateNodes().find((n) => n.name === stateName);

    if (node?.isHalt) {
      stop();
      setStatus({ text: `🏁 HALTED (Halt State Reached)`, type: 'info' });
      return;
    }

    const rule = transitions().find(
      (t) => t.fromState === stateName && t.readSymbol === symbol
    );

    if (!rule) {
      stop();
      setStatus({ text: `🏁 HALTED`, type: 'info' });
      return;
    }

    currentTape[index] = rule.writeSymbol;
    setTape(currentTape);
    setHeadIndex(rule.moveDirection === 'R' ? index + 1 : index - 1);
    setCurrentState(rule.toState);
    setStatus({ text: `Executing ${rule.fromState} ➔ ${rule.toState}`, type: 'neutral' });
  };

  const start = () => {
    if (isRunning()) return;
    setIsRunning(true);
    setStatus({ text: 'Machine Running...', type: 'neutral' });
    timer = window.setInterval(step, 600);
  };

  const stop = () => {
    setIsRunning(false);
    if (timer) clearInterval(timer);
  };

  const resetMachine = () => {
    stop();
    setTape([...STUB_MACHINE_JSON.tape]);
    setHeadIndex(3);
    setCurrentState(stateNodes().length > 0 ? stateNodes()[0].name : STUB_MACHINE_JSON.initialState);
    setStatus({ text: 'Machine Reset', type: 'neutral' });
  };

  onCleanup(() => stop());

  return (
    <div class="retro-window">
      <div class="layout-grid">
        {/* Canvas Area */}
        <div class="pixel-panel">
          <div class="panel-title">Diagram Area</div>
          <div class="canvas-hint">
            💡 Drag state to MOVE | Dbl-click state to CONNECT | Right-click state for HALT
          </div>
          <div class="diagram-canvas">
            <svg
              ref={svgRef}
              class="diagram-svg"
              onClick={handleCanvasClick}
            >
              <defs>
                <marker
                  id="arrow"
                  viewBox="0 0 10 10"
                  refX="6"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 0 L 10 5 L 0 10 z" fill="#4A3018" />
                </marker>
              </defs>

              {/* Render Transition Lines with Dynamic Curves & Clear Text Offsets */}
              <For each={groupedTransitions()}>
                {(group) => {
                  const geom = getEdgeGeometry(group);
                  if (!geom) return null;

                  return (
                    <g>
                      <path
                        d={geom.path}
                        fill="none"
                        stroke="#4A3018"
                        stroke-width="3"
                        marker-end="url(#arrow)"
                      />
                      <text
                        x={geom.textX}
                        y={geom.textY}
                        font-family="'Press Start 2P'"
                        font-size="7"
                        fill="#4A3018"
                        text-anchor="middle"
                        dominant-baseline="middle"
                      >
                        <For each={group.rules}>
                          {(rule, idx) => (
                            <tspan x={geom.textX} dy={idx() === 0 ? 0 : 10}>
                              {rule.readSymbol}➔{rule.writeSymbol},{rule.moveDirection}
                            </tspan>
                          )}
                        </For>
                      </text>
                    </g>
                  );
                }}
              </For>

              {/* Locked Drag-Line Preview */}
              {dragStartNode() && (
                <line
                  x1={dragStartNode()!.x}
                  y1={dragStartNode()!.y}
                  x2={mousePos().x}
                  y2={mousePos().y}
                  stroke="#C84630"
                  stroke-width="3"
                  stroke-dasharray="4"
                />
              )}

              {/* Render Movable State Nodes */}
              <For each={stateNodes()}>
                {(node) => {
                  const isCurrent = node.name === currentState();
                  const isLocked = dragStartNode()?.id === node.id;

                  return (
                    <g
                      class="state-node"
                      style={{ cursor: 'grab' }}
                      onMouseDown={(e) => handleNodeMouseDown(e, node)}
                      onDblClick={(e) => handleNodeDblClick(e, node)}
                      onClick={(e) => handleNodeClick(e, node)}
                      onContextMenu={(e) => toggleHaltState(e, node.id)}
                    >
                      {node.isHalt && (
                        <circle
                          cx={node.x}
                          cy={node.y}
                          r="27"
                          fill="none"
                          stroke="#4A3018"
                          stroke-width="2"
                        />
                      )}
                      <circle
                        cx={node.x}
                        cy={node.y}
                        r="22"
                        fill={isCurrent ? '#C84630' : isLocked ? '#FFDE59' : '#EBD1A2'}
                        stroke={isLocked ? '#C84630' : '#4A3018'}
                        stroke-width={isLocked ? '4' : '3'}
                      />
                      <text
                        x={node.x}
                        y={node.y + 4}
                        text-anchor="middle"
                        font-family="'Press Start 2P'"
                        font-size="8"
                        fill={isCurrent ? '#FFFFFF' : '#4A3018'}
                      >
                        {node.name}
                      </text>
                    </g>
                  );
                }}
              </For>
            </svg>
          </div>
        </div>

        {/* Instructions & Controls */}
        <div style={{ display: 'flex', 'flex-direction': 'column', gap: '16px' }}>
          <div class="pixel-panel">
            <div class="panel-title">Instructions</div>
            <div class="instructions-scroll">
              <For each={transitions()}>
                {(rule) => (
                  <div class={`rule-row ${highlightedRuleId() === rule.id ? 'highlighted' : ''}`}>
                    <span class="rule-from-label">{rule.fromState}:</span>
                    <input
                      type="text"
                      class="retro-input-mini"
                      maxLength={1}
                      value={rule.readSymbol}
                      onInput={(e) => updateTransition(rule.id, 'readSymbol', e.currentTarget.value)}
                    />
                    <span>➔</span>
                    <input
                      type="text"
                      class="retro-input-mini"
                      maxLength={1}
                      value={rule.writeSymbol}
                      onInput={(e) => updateTransition(rule.id, 'writeSymbol', e.currentTarget.value)}
                    />
                    <select
                      class="retro-select-mini"
                      value={rule.moveDirection}
                      onChange={(e) => updateTransition(rule.id, 'moveDirection', e.currentTarget.value as 'L' | 'R')}
                    >
                      <option value="R">R</option>
                      <option value="L">L</option>
                    </select>
                    <select
                      class="retro-select-mini"
                      value={rule.toState}
                      onChange={(e) => updateTransition(rule.id, 'toState', e.currentTarget.value)}
                    >
                      <For each={stateNodes()}>{(s) => <option value={s.name}>{s.name}</option>}</For>
                    </select>
                    <button class="pixel-btn btn-del" onClick={() => removeTransition(rule.id)}>X</button>
                  </div>
                )}
              </For>
            </div>
          </div>

          <div class="pixel-panel">
            <div class="panel-title">Control Panel</div>
            
            <div class="button-grid" style={{ 'margin-bottom': '8px' }}>
              <button class="pixel-btn btn-start" onClick={start}>START</button>
              <button class="pixel-btn btn-stop" onClick={stop}>STOP</button>
              <button class="pixel-btn btn-step" onClick={step}>STEP ▶</button>
              <button class="pixel-btn btn-reset" onClick={resetMachine}>RESET</button>
            </div>

            <div style={{ display: 'flex', gap: '8px', 'margin-bottom': '16px' }}>
              <button
                class="pixel-btn"
                style={{ flex: '1', 'background-color': '#D9C398' }}
                onClick={handleUndo}
                disabled={undoStack().length === 0}
              >
                ↶ UNDO
              </button>
              <button
                class="pixel-btn"
                style={{ flex: '1', 'background-color': '#D9C398' }}
                onClick={handleRedo}
                disabled={redoStack().length === 0}
              >
                REDO ↷
              </button>
              <button class="pixel-btn btn-del" style={{ flex: '1' }} onClick={clearDiagram}>CLEAR</button>
            </div>

            <div class="status-box">
              <p>State: {currentState()}</p>
              <p>Head Index: {headIndex()}</p>
            </div>
            
            <div class={`status-alert ${status().type}`}>{status().text}</div>
          </div>
        </div>
      </div>

      {/* Forms Section */}
      <div class="layout-grid" style={{ 'margin-top': '16px', 'margin-bottom': '16px' }}>
        <div class="pixel-panel">
          <div class="panel-title">Add State</div>
          <form onSubmit={addState}>
            <div class="form-group" style={{ display: 'flex', gap: '8px', 'align-items': 'center' }}>
              <input
                type="text"
                class="retro-input"
                placeholder="State Name"
                value={newStateName()}
                onInput={(e) => setNewStateName(e.currentTarget.value)}
              />
              <label style={{ 'font-size': '8px', display: 'flex', gap: '4px', 'align-items': 'center' }}>
                <input
                  type="checkbox"
                  checked={isNewHalt()}
                  onChange={(e) => setIsNewHalt(e.currentTarget.checked)}
                />
                Halt?
              </label>
            </div>
            <button type="submit" class="pixel-btn btn-add">+ Add State</button>
          </form>
        </div>

        <div class="pixel-panel">
          <div class="panel-title">Add Instruction Rule</div>
          <form onSubmit={addTransition}>
            <div style={{ display: 'grid', 'grid-template-columns': '1fr 1fr', gap: '6px' }}>
              <select class="retro-select" value={formFrom()} onChange={(e) => setFormFrom(e.currentTarget.value)}>
                <For each={stateNodes()}>{(s) => <option value={s.name}>From: {s.name}</option>}</For>
              </select>
              <input type="text" class="retro-input" placeholder="Read" maxLength={1} value={formRead()} onInput={(e) => setFormRead(e.currentTarget.value)} />
              <input type="text" class="retro-input" placeholder="Write" maxLength={1} value={formWrite()} onInput={(e) => setFormWrite(e.currentTarget.value)} />
              <select class="retro-select" value={formDir()} onChange={(e) => setFormDir(e.currentTarget.value as 'L' | 'R')}>
                <option value="R">Move R</option>
                <option value="L">Move L</option>
              </select>
              <select class="retro-select" value={formTo()} onChange={(e) => setFormTo(e.currentTarget.value)}>
                <For each={stateNodes()}>{(s) => <option value={s.name}>To: {s.name}</option>}</For>
              </select>
            </div>
            <button type="submit" class="pixel-btn btn-add">+ Add Rule</button>
          </form>
        </div>
      </div>

      {/* Tape Panel */}
      <div class="pixel-panel">
        <div class="panel-title">Tape</div>
        <div class="tape-strip">
          <For each={tape()}>
            {(symbol, index) => (
              <div class={`tape-cell ${index() === headIndex() ? 'active' : ''}`}>
                {index() === headIndex() && <div class="head-pointer">▼</div>}
                {symbol}
              </div>
            )}
          </For>
        </div>
      </div>
    </div>
  );
}