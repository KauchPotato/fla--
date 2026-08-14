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
  tape: string[];
  headIndex: number;
}

interface TransitionGroup {
  fromState: string;
  toState: string;
  rules: Transition[];
  hasOpposing: boolean;
}

const DEFAULT_BLANK = '_';

const STUB_MACHINE_JSON = {
  initialState: 'Q1',
  tape: ['_', '_', '1', '0', '1', '1', '_', '_'],
  states: [
    { id: '1', name: 'Q1', x: 80, y: 120, isHalt: false },
    { id: '2', name: 'Q2', x: 220, y: 120, isHalt: false },
    { id: '3', name: 'Q3', x: 360, y: 120, isHalt: true },
  ],
  transitions: [
    { id: 't1', fromState: 'Q1', readSymbol: '1', writeSymbol: '0', moveDirection: 'R', toState: 'Q2' },
    { id: 't2', fromState: 'Q2', readSymbol: '0', writeSymbol: '_', moveDirection: 'R', toState: 'Q3' },
  ],
};

export function App() {
  // Machine Execution Signals
  const [tape, setTape] = createSignal<string[]>([...STUB_MACHINE_JSON.tape]);
  const [headIndex, setHeadIndex] = createSignal<number>(2);
  const [currentState, setCurrentState] = createSignal<string>(STUB_MACHINE_JSON.initialState);
  const [isRunning, setIsRunning] = createSignal<boolean>(false);
  const [inputTestString, setInputTestString] = createSignal<string>('1011');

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

  // Interaction Signals
  const [draggedNodeId, setDraggedNodeId] = createSignal<string | null>(null);
  const [dragOffset, setDragOffset] = createSignal<{ x: number; y: number }>({ x: 0, y: 0 });
  const [dragStartNode, setDragStartNode] = createSignal<StateNode | null>(null);
  const [mousePos, setMousePos] = createSignal<{ x: number; y: number }>({ x: 0, y: 0 });

  let svgRef: SVGSVGElement | undefined;
  let timer: number | undefined;

  // --- HISTORY MANAGEMENT ---
  const saveHistory = () => {
    const snapshot: MachineSnapshot = {
      states: JSON.parse(JSON.stringify(stateNodes())),
      transitions: JSON.parse(JSON.stringify(transitions())),
      tape: [...tape()],
      headIndex: headIndex(),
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
      tape: [...tape()],
      headIndex: headIndex(),
    };
    setRedoStack([...redoStack(), currentSnapshot]);
    const prevState = stack[stack.length - 1];
    setStateNodes(prevState.states);
    setTransitions(prevState.transitions);
    setTape(prevState.tape);
    setHeadIndex(prevState.headIndex);
    setUndoStack(stack.slice(0, -1));
    setStatus({ text: 'Action Undone', type: 'neutral' });
  };

  const handleRedo = () => {
    const stack = redoStack();
    if (stack.length === 0) return;
    const currentSnapshot: MachineSnapshot = {
      states: JSON.parse(JSON.stringify(stateNodes())),
      transitions: JSON.parse(JSON.stringify(transitions())),
      tape: [...tape()],
      headIndex: headIndex(),
    };
    setUndoStack([...undoStack(), currentSnapshot]);
    const nextState = stack[stack.length - 1];
    setStateNodes(nextState.states);
    setTransitions(nextState.transitions);
    setTape(nextState.tape);
    setHeadIndex(nextState.headIndex);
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

  // --- INPUT TEST STRING LOADER ---
  const loadInputTape = (e?: Event) => {
    if (e) e.preventDefault();
    stop();
    saveHistory();

    const inputChars = inputTestString().split('').map((c) => (c === ' ' ? DEFAULT_BLANK : c));
    const newTape = [DEFAULT_BLANK, DEFAULT_BLANK, ...(inputChars.length > 0 ? inputChars : [DEFAULT_BLANK]), DEFAULT_BLANK, DEFAULT_BLANK];
    
    setTape(newTape);
    setHeadIndex(2);
    setCurrentState(stateNodes().length > 0 ? stateNodes()[0].name : STUB_MACHINE_JSON.initialState);
    setStatus({ text: `Loaded Test Input: "${inputTestString()}"`, type: 'neutral' });
  };

  // --- DRAGGING & CANVAS LOGIC ---
  const handleNodeMouseDown = (e: MouseEvent, node: StateNode) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();

    if (!svgRef) return;
    const rect = svgRef.getBoundingClientRect();
    saveHistory();
    setDraggedNodeId(node.id);
    setDragOffset({ x: e.clientX - rect.left - node.x, y: e.clientY - rect.top - node.y });
  };

  onMount(() => {
    const onMouseMove = (e: MouseEvent) => {
      if (!svgRef) return;
      const rect = svgRef.getBoundingClientRect();
      const mouseX = Math.round(e.clientX - rect.left);
      const mouseY = Math.round(e.clientY - rect.top);

      if (dragStartNode()) setMousePos({ x: mouseX, y: mouseY });

      const activeId = draggedNodeId();
      if (activeId) {
        setStateNodes(
          stateNodes().map((n) => (n.id === activeId ? { ...n, x: mouseX - dragOffset().x, y: mouseY - dragOffset().y } : n))
        );
      }
    };

    const onMouseUp = () => setDraggedNodeId(null);

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);

    onCleanup(() => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    });
  });

  // --- GROUPED TRANSITIONS FOR CURVED ARROWS ---
  const groupedTransitions = createMemo(() => {
    const groups: TransitionGroup[] = [];
    transitions().forEach((rule) => {
      let existing = groups.find((g) => g.fromState === rule.fromState && g.toState === rule.toState);
      if (existing) {
        existing.rules.push(rule);
      } else {
        groups.push({ fromState: rule.fromState, toState: rule.toState, rules: [rule], hasOpposing: false });
      }
    });

    groups.forEach((g) => {
      if (g.fromState !== g.toState) {
        g.hasOpposing = groups.some((other) => other.fromState === g.toState && other.toState === g.fromState);
      }
    });

    return groups;
  });

  const getEdgeGeometry = (group: TransitionGroup) => {
    const fromNode = stateNodes().find((n) => n.name === group.fromState);
    const toNode = stateNodes().find((n) => n.name === group.toState);
    if (!fromNode || !toNode) return null;

    const R = 25;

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
    const nX = -uY;
    const nY = uX;

    if (group.hasOpposing) {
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
      const curveMidX = 0.25 * startX + 0.5 * cX + 0.25 * endX;
      const curveMidY = 0.25 * startY + 0.5 * cY + 0.25 * endY;

      return { path, textX: curveMidX + nX * 14, textY: curveMidY + nY * 14 };
    } else {
      const startX = fromNode.x + uX * R;
      const startY = fromNode.y + uY * R;
      const endX = toNode.x - uX * R;
      const endY = toNode.y - uY * R;
      const path = `M ${startX} ${startY} L ${endX} ${endY}`;
      const midX = (startX + endX) / 2;
      const midY = (startY + endY) / 2;

      return { path, textX: midX + nX * 12, textY: midY + nY * 12 };
    }
  };

  // --- ACTIONS ---
  const toggleHaltState = (e: MouseEvent, nodeId: string) => {
    e.preventDefault();
    saveHistory();
    setStateNodes(stateNodes().map((n) => (n.id === nodeId ? { ...n, isHalt: !n.isHalt } : n)));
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
      setStateNodes([...stateNodes(), { id: Date.now().toString(), name, x, y, isHalt: isNewHalt() }]);
      setNewStateName('');
      setIsNewHalt(false);
      setStatus({ text: `Added State: ${name}`, type: 'neutral' });
    }
  };

  const addTransition = (e: Event) => {
    e.preventDefault();
    saveHistory();
    const read = formRead().trim() || DEFAULT_BLANK;
    const write = formWrite().trim() || DEFAULT_BLANK;
    const newRule: Transition = {
      id: Date.now().toString(),
      fromState: formFrom(),
      readSymbol: read,
      writeSymbol: write,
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
      setTransitions([
        ...transitions(),
        {
          id: Date.now().toString(),
          fromState: sourceNode.name,
          readSymbol: '1',
          writeSymbol: '0',
          moveDirection: 'R',
          toState: targetNode.name,
        },
      ]);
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
    setTransitions(transitions().map((rule) => (rule.id === id ? { ...rule, [field]: value } : rule)));
  };

  // --- DYNAMIC INFINITE TAPE EXECUTION ENGINE ---
  const step = () => {
    let currentTape = [...tape()];
    let index = headIndex();
    const symbol = currentTape[index] || DEFAULT_BLANK;
    const stateName = currentState();

    const node = stateNodes().find((n) => n.name === stateName);

    if (node?.isHalt) {
      stop();
      setStatus({ text: `🏁 HALTED (Halt State Reached)`, type: 'info' });
      return;
    }

    const rule = transitions().find((t) => t.fromState === stateName && t.readSymbol === symbol);

    if (!rule) {
      stop();
      setStatus({ text: `🏁 HALTED`, type: 'info' });
      return;
    }

    currentTape[index] = rule.writeSymbol;
    let nextIndex = rule.moveDirection === 'R' ? index + 1 : index - 1;

    if (nextIndex < 0) {
      currentTape.unshift(DEFAULT_BLANK);
      nextIndex = 0;
    } else if (nextIndex >= currentTape.length) {
      currentTape.push(DEFAULT_BLANK);
    }

    setTape(currentTape);
    setHeadIndex(nextIndex);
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
    loadInputTape();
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
            <svg ref={svgRef} class="diagram-svg" onClick={handleCanvasClick}>
              <defs>
                <marker id="arrow" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                  <path d="M 0 0 L 10 5 L 0 10 z" fill="#4A3018" />
                </marker>
              </defs>

              <For each={groupedTransitions()}>
                {(group) => {
                  const geom = getEdgeGeometry(group);
                  if (!geom) return null;

                  return (
                    <g>
                      <path d={geom.path} fill="none" stroke="#4A3018" stroke-width="3" marker-end="url(#arrow)" />
                      <text x={geom.textX} y={geom.textY} font-family="'Press Start 2P'" font-size="7" fill="#4A3018" text-anchor="middle" dominant-baseline="middle">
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

              {dragStartNode() && (
                <line x1={dragStartNode()!.x} y1={dragStartNode()!.y} x2={mousePos().x} y2={mousePos().y} stroke="#C84630" stroke-width="3" stroke-dasharray="4" />
              )}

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
                      {node.isHalt && <circle cx={node.x} cy={node.y} r="27" fill="none" stroke="#4A3018" stroke-width="2" />}
                      <circle cx={node.x} cy={node.y} r="22" fill={isCurrent ? '#C84630' : isLocked ? '#FFDE59' : '#EBD1A2'} stroke={isLocked ? '#C84630' : '#4A3018'} stroke-width={isLocked ? '4' : '3'} />
                      <text x={node.x} y={node.y + 4} text-anchor="middle" font-family="'Press Start 2P'" font-size="8" fill={isCurrent ? '#FFFFFF' : '#4A3018'}>
                        {node.name}
                      </text>
                    </g>
                  );
                }}
              </For>
            </svg>
          </div>

          {/* Test Input String Loader */}
          <div style={{ 'margin-top': '12px', padding: '8px', background: '#E3C896', border: '2px solid #4A3018' }}>
            <div style={{ 'font-size': '8px', 'margin-bottom': '6px', 'font-weight': 'bold', color: '#4A3018' }}>
              Test Input String:
            </div>
            <form onSubmit={loadInputTape} style={{ display: 'flex', gap: '8px', 'align-items': 'center', width: '100%' }}>
              <input
                type="text"
                class="retro-input"
                style={{ flex: '1 1 auto', 'min-width': '0', width: '100%' }}
                placeholder="e.g. 1011 (use _ or space for blank)"
                value={inputTestString()}
                onInput={(e) => setInputTestString(e.currentTarget.value)}
              />
              <button
                type="submit"
                class="pixel-btn btn-add"
                style={{ width: 'auto', flex: '0 0 auto', 'white-space': 'nowrap', padding: '8px 16px', 'margin-top': '0' }}
              >
                LOAD TAPE
              </button>
            </form>
          </div>
        </div>

        {/* Instructions & Controls */}
        <div style={{ display: 'flex', 'flex-direction': 'column', gap: '16px' }}>
          <div class="pixel-panel">
            <div class="panel-title">Instructions</div>
            <div class="instructions-scroll">
              <For each={transitions()}>
                {(rule) => (
                  <div class="rule-row">
                    <span class="rule-from-label">{rule.fromState}:</span>
                    <input type="text" class="retro-input-mini" maxLength={1} value={rule.readSymbol} onInput={(e) => updateTransition(rule.id, 'readSymbol', e.currentTarget.value)} />
                    <span>➔</span>
                    <input type="text" class="retro-input-mini" maxLength={1} value={rule.writeSymbol} onInput={(e) => updateTransition(rule.id, 'writeSymbol', e.currentTarget.value)} />
                    <select class="retro-select-mini" value={rule.moveDirection} onChange={(e) => updateTransition(rule.id, 'moveDirection', e.currentTarget.value as 'L' | 'R')}>
                      <option value="R">R</option>
                      <option value="L">L</option>
                    </select>
                    <select class="retro-select-mini" value={rule.toState} onChange={(e) => updateTransition(rule.id, 'toState', e.currentTarget.value)}>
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
              <button class="pixel-btn" style={{ flex: '1', 'background-color': '#D9C398' }} onClick={handleUndo} disabled={undoStack().length === 0}>↶ UNDO</button>
              <button class="pixel-btn" style={{ flex: '1', 'background-color': '#D9C398' }} onClick={handleRedo} disabled={redoStack().length === 0}>REDO ↷</button>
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
              <input type="text" class="retro-input" placeholder="State Name" value={newStateName()} onInput={(e) => setNewStateName(e.currentTarget.value)} />
              <label style={{ 'font-size': '8px', display: 'flex', gap: '4px', 'align-items': 'center' }}>
                <input type="checkbox" checked={isNewHalt()} onChange={(e) => setIsNewHalt(e.currentTarget.checked)} />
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
              <input type="text" class="retro-input" placeholder="Read (use _ for blank)" maxLength={1} value={formRead()} onInput={(e) => setFormRead(e.currentTarget.value)} />
              <input type="text" class="retro-input" placeholder="Write (use _ for blank)" maxLength={1} value={formWrite()} onInput={(e) => setFormWrite(e.currentTarget.value)} />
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