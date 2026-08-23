import { createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import { useNavigate } from '@solidjs/router';
import { authClient } from '~/lib/auth-client';

const INITIAL_TAPE = ['...', '0', '1', '1', '1', '0', '1', '0', '1', '1', '...'];
const INITIAL_HEAD = 3;

export default function Home() {
  const navigate = useNavigate();
  const [checking, setChecking] = createSignal(true);

  onMount(async () => {
    const { data } = await authClient.getSession();
    if (!data?.user) {
      navigate('/login');
      return;
    }
    setChecking(false);
  });

  const [tape, setTape] = createSignal<string[]>([...INITIAL_TAPE]);
  const [headIndex, setHeadIndex] = createSignal<number>(INITIAL_HEAD);
  const [currentState, setCurrentState] = createSignal<string>('Q1');
  const [isRunning, setIsRunning] = createSignal<boolean>(false);

  let timer: number | undefined;

  // Logout
  const logout = async () => {
    await authClient.signOut();
    navigate('/login');
  };

  // Turing Machine Step Execution Logic
  const step = () => {
    const currentTape = [...tape()];
    const index = headIndex();
    const symbol = currentTape[index];
    const state = currentState();

    if (state === 'Q1') {
      if (symbol === '1') {
        currentTape[index] = '0';
        setTape(currentTape);
        setHeadIndex(index + 1);
        setCurrentState('Q2');
      } else if (symbol === '0') {
        currentTape[index] = '1';
        setTape(currentTape);
        setHeadIndex(index - 1);
        setCurrentState('Q2');
      }
    } else if (state === 'Q2') {
      if (symbol === '1') {
        currentTape[index] = '0';
        setTape(currentTape);
        setHeadIndex(index + 1);
      } else if (symbol === '0') {
        currentTape[index] = '1';
        setTape(currentTape);
        setHeadIndex(index - 1);
        setCurrentState('Q1');
      }
    }
  };

  const start = () => {
    if (isRunning()) return;

    setIsRunning(true);

    timer = window.setInterval(() => {
      step();
    }, 600);
  };

  const stop = () => {
    setIsRunning(false);

    if (timer) {
      clearInterval(timer);
      timer = undefined;
    }
  };

  const reset = () => {
    stop();
    setTape([...INITIAL_TAPE]);
    setHeadIndex(INITIAL_HEAD);
    setCurrentState('Q1');
  };

  onCleanup(() => stop());

  return (
    <Show when={!checking()} fallback={<div class="auth-loading">Loading...</div>}>
      <div class="retro-window">

        {/* Top Section */}
        <div class="layout-grid">

          {/* State Diagram Box */}
          <div class="pixel-panel">
            <div class="panel-title">Diagram Area</div>

            <div class="diagram-canvas">
              <svg width="220" height="120" viewBox="0 0 220 120">

                {/* Q1 Node */}
                <circle
                  cx="50"
                  cy="60"
                  r="22"
                  fill="#EBD1A2"
                  stroke="#4A3018"
                  stroke-width="3"
                />

                <text
                  x="50"
                  y="65"
                  text-anchor="middle"
                  font-family="'Press Start 2P'"
                  font-size="10"
                  fill="#4A3018"
                >
                  Q1
                </text>

                {/* Q2 Node */}
                <circle
                  cx="170"
                  cy="60"
                  r="22"
                  fill="#EBD1A2"
                  stroke="#4A3018"
                  stroke-width="3"
                />

                <text
                  x="170"
                  y="65"
                  text-anchor="middle"
                  font-family="'Press Start 2P'"
                  font-size="10"
                  fill="#4A3018"
                >
                  Q2
                </text>

                {/* Transition Arrows */}
                <path
                  d="M 72 50 L 148 50"
                  stroke="#4A3018"
                  stroke-width="3"
                  marker-end="url(#arrow)"
                />

                <text
                  x="110"
                  y="42"
                  text-anchor="middle"
                  font-family="'Press Start 2P'"
                  font-size="7"
                  fill="#4A3018"
                >
                  1→0,R
                </text>

                <path
                  d="M 148 70 L 72 70"
                  stroke="#4A3018"
                  stroke-width="3"
                />

                <text
                  x="110"
                  y="85"
                  text-anchor="middle"
                  font-family="'Press Start 2P'"
                  font-size="7"
                  fill="#4A3018"
                >
                  0→1,L
                </text>

              </svg>
            </div>
          </div>

          {/* Right Side Stack */}
          <div style={{
            display: 'flex',
            'flex-direction': 'column',
            gap: '16px'
          }}>

            {/* Instructions */}
            <div class="pixel-panel">
              <div class="panel-title">Instructions</div>

              <ol class="instructions-list">
                <li>Start in Q1</li>
                <li>If 1, write 0, move R</li>
                <li>If 0, write 1, move L</li>
              </ol>
            </div>

            {/* Control Panel */}
            <div class="pixel-panel">
              <div class="panel-title">Control Panel</div>

              <div class="button-grid">
                <button
                  class="pixel-btn btn-start"
                  onClick={start}
                >
                  START
                </button>

                <button
                  class="pixel-btn btn-stop"
                  onClick={stop}
                >
                  STOP
                </button>

                <button
                  class="pixel-btn btn-step"
                  onClick={step}
                >
                  STEP ▶
                </button>

                <button
                  class="pixel-btn btn-reset"
                  onClick={reset}
                >
                  RESET
                </button>
              </div>

              <div class="status-box">
                <p>State: {currentState()}</p>
                <p>Head: ▶</p>
              </div>
            </div>

          </div>
        </div>

        {/* Bottom Tape Panel */}
        <div class="pixel-panel">
          <div class="panel-title">Tape</div>

          <div class="tape-strip">
            <For each={tape()}>
              {(symbol, index) => (
                <div
                  class={`tape-cell ${
                    index() === headIndex() ? 'active' : ''
                  }`}
                >
                  {index() === headIndex() && (
                    <div class="head-pointer">▼</div>
                  )}

                  {symbol}
                </div>
              )}
            </For>
          </div>
        </div>

        {/* Logout */}
        <div style={{
          display: 'flex',
          'justify-content': 'flex-end',
          'margin-top': '16px'
        }}>
          <button
            class="pixel-btn btn-stop"
            onClick={logout}
          >
            LOGOUT
          </button>
        </div>

      </div>
    </Show>
  );
}
