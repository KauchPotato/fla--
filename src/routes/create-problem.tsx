import { Title } from "@solidjs/meta";
import { For, Show, createSignal } from "solid-js";
import "~/components/ProblemPanel.css";
import ThemeToggle from "~/components/ThemeToggle";
import { authClient } from "~/lib/auth-client";
import { publishProblem } from "~/lib/problems";
import testParser, { serializeTests } from "~/engine/testParser";
import type { ProblemCase } from "~/engine/problemTypes";

const VARIANTS = [
  "single-tape",
  "multi-tape",
  "multi-step",
  "multi-tape-multi-step",
  "computational",
  "nondeterministic",
];

type Difficulty = "easy" | "medium" | "hard";

// Default case text shows the real format, including the visibility tag.
const EXAMPLE_CASES = serializeTests([
  { id: "1", name: "example", input: "101", expectedOutput: "101", expected: "acc", cutoff: 0 },
  { id: "2", name: "hidden one", input: "111", expectedOutput: "111", expected: "rej", cutoff: 0 },
] as ProblemCase[]);

export default function CreateProblemPage() {
  const session = authClient.useSession();
  const isLoggedIn = () => !!session().data?.user;

  const [slug, setSlug] = createSignal("");
  const [title, setTitle] = createSignal("");
  const [difficulty, setDifficulty] = createSignal<Difficulty>("easy");
  const [variant, setVariant] = createSignal("single-tape");
  const [tapeCount, setTapeCount] = createSignal(1);
  const [statement, setStatement] = createSignal("");
  const [starterSource, setStarterSource] = createSignal("");
  const [casesText, setCasesText] = createSignal(EXAMPLE_CASES);
  const [errors, setErrors] = createSignal<string[]>([]);
  const [publishing, setPublishing] = createSignal(false);

  async function handlePublish() {
    setPublishing(true);
    setErrors([]);
    try {
      const result = await publishProblem({
        slug: slug().trim(),
        title: title().trim(),
        difficulty: difficulty(),
        statement: statement(),
        variant: variant(),
        tapeCount: Number(tapeCount()) || 1,
        starterSource: starterSource(),
        cases: testParser(casesText()),
      });
      if (result.problem) {
        window.location.href = `/problems/${result.problem.slug}`;
        return;
      }
      setErrors(result.errors);
    } finally {
      setPublishing(false);
    }
  }

  return (
    // base.css clips the body, so long pages scroll inside their own container.
    <div
      class="min-h-screen"
      style={{ "background-color": "var(--bg)", height: "100vh", "overflow-y": "auto" }}
    >
      <Title>New problem · FLA--</Title>

      <header class="retro-navbar flex items-center justify-between px-4 flex-wrap">
        <div class="flex items-center gap-3">
          <a href="/" class="retro-brand retro-brand-button flex items-center justify-center" aria-label="FLA-- home">
            FLA--
          </a>
          <nav class="flex items-center gap-2" aria-label="Sections">
            <a href="/" class="retro-btn-base retro-btn-auth retro-btn-signout flex items-center">HOME</a>
            <a href="/problems" class="retro-btn-base retro-btn-auth retro-btn-signin flex items-center">
              PROBLEMS
            </a>
          </nav>
        </div>
        <ThemeToggle />
      </header>

      <div
        class="home-content"
        style={{ "max-width": "72rem", margin: "0 auto", padding: "0 1.5rem 2rem" }}
      >
        <div class="retro-window">
          <h1>NEW PROBLEM</h1>
          <hr class="retro-separator" />

          <Show
            when={isLoggedIn()}
            fallback={
              <div
                class="pixel-panel retro-welcome-panel text-center py-12"
                style={{ "background-color": "var(--surface-light)" }}
              >
                <div class="text-5xl mb-6">🔒</div>
                <p class="retro-text retro-welcome-title mb-3">ONLY PLAYERS CAN BUILD LEVELS</p>
                <p class="retro-welcome-text mb-8">
                  Sign in to publish a problem to the shared catalog.
                </p>
                <a
                  href="/login?redirect=/create-problem"
                  class="retro-btn-base retro-btn-welcome flex items-center justify-center"
                >
                  SIGN IN
                </a>
              </div>
            }
          >
            <div class="pixel-panel retro-problem-form">
              <Show when={errors().length > 0}>
                <div role="alert">
                  <For each={errors()}>
                    {(message) => <div class="retro-problem-error">{message}</div>}
                  </For>
                </div>
              </Show>

              <div class="flex gap-3 flex-wrap">
                <div style={{ flex: "1", "min-width": "200px" }}>
                  <label for="problem-slug">SLUG (used in the URL)</label>
                  <input
                    id="problem-slug"
                    value={slug()}
                    onInput={(e) => setSlug(e.currentTarget.value)}
                    placeholder="my-problem"
                  />
                </div>
                <div style={{ flex: "2", "min-width": "200px" }}>
                  <label for="problem-title">TITLE</label>
                  <input
                    id="problem-title"
                    value={title()}
                    onInput={(e) => setTitle(e.currentTarget.value)}
                    placeholder="Copy The Tape"
                  />
                </div>
              </div>

              <div class="flex gap-3 flex-wrap">
                <div style={{ flex: "1", "min-width": "160px" }}>
                  <label for="problem-difficulty">DIFFICULTY</label>
                  <select
                    id="problem-difficulty"
                    value={difficulty()}
                    onChange={(e) => setDifficulty(e.currentTarget.value as Difficulty)}
                  >
                    <option value="easy">easy</option>
                    <option value="medium">medium</option>
                    <option value="hard">hard</option>
                  </select>
                </div>
                <div style={{ flex: "1", "min-width": "160px" }}>
                  <label for="problem-variant">VARIANT</label>
                  <select id="problem-variant" value={variant()} onChange={(e) => setVariant(e.currentTarget.value)}>
                    <For each={VARIANTS}>{(name) => <option value={name}>{name}</option>}</For>
                  </select>
                </div>
                <div style={{ flex: "1", "min-width": "120px" }}>
                  <label for="problem-tapecount">TAPE COUNT</label>
                  <input
                    id="problem-tapecount"
                    type="number"
                    min="1"
                    max="8"
                    value={tapeCount()}
                    onInput={(e) => setTapeCount(Number(e.currentTarget.value))}
                  />
                </div>
              </div>

              <div>
                <label for="problem-statement">
                  QUESTION (## heading, ### subheading, - list, `code`, **bold**)
                </label>
                <textarea
                  id="problem-statement"
                  value={statement()}
                  onInput={(e) => setStatement(e.currentTarget.value)}
                  placeholder={"## Title\n\nDescribe the scenario here.\n\n### Rules\n- one rule per line"}
                />
              </div>

              <div>
                <label for="problem-starter">STARTER MACHINE (optional)</label>
                <textarea
                  id="problem-starter"
                  value={starterSource()}
                  onInput={(e) => setStarterSource(e.currentTarget.value)}
                  placeholder={"setVariant(single-tape);\nmakeStates(q0,q1);\nmakeInit(q0);"}
                />
              </div>

              <div>
                <label for="problem-cases">
                  TEST CASES — makeiotest(name, cutoff, input, expectedTape, result[, public|private]);
                </label>
                <textarea
                  id="problem-cases"
                  value={casesText()}
                  onInput={(e) => setCasesText(e.currentTarget.value)}
                />
                <p class="retro-problem-card-meta">
                  Use <span class="retro-problem-code">*</span> for "do not check the tape", and
                  mark a case <span class="retro-problem-code">private</span> to hide it from solvers.
                </p>
              </div>

              <button
                type="button"
                class="pixel-btn btn-start"
                onClick={handlePublish}
                disabled={publishing()}
              >
                {publishing() ? "PUBLISHING…" : "PUBLISH PROBLEM"}
              </button>
            </div>
          </Show>
        </div>
      </div>
    </div>
  );
}
