import { createSignal } from "solid-js";
import {
  answerDaily,
  fetchToday,
  probeDaily,
  type AnswerResponse,
  type ProbeResponse,
} from "~/lib/daily";
import type { DailyAttemptRow, DailyToday } from "~/engine/dailyTypes";
import type { Prediction } from "~/engine/trace";

const [today, setToday] = createSignal<DailyToday | null>(null);
const [loading, setLoading] = createSignal(true);
const [busy, setBusy] = createSignal(false);
const [error, setError] = createSignal<string | null>(null);
const [lockedUntil, setLockedUntil] = createSignal(0);
// The guess just committed, kept separately from the server rows so the newest
// row can animate in without a re-fetch. Cleared on the next load.
const [lastAnswer, setLastAnswer] = createSignal<AnswerResponse | null>(null);

export { today, loading, busy, error, lockedUntil, lastAnswer };

export async function loadToday(): Promise<DailyToday | null> {
  setLoading(true);
  try {
    const result = await fetchToday();
    if (!result.ok) {
      setError(result.error);
      return null;
    }
    setError(null);
    setLastAnswer(null);
    setToday(result.data);
    setLockedUntil(
      result.data.puzzle && !result.data.solved && result.data.answersLeft === 0
        ? Date.now() + result.data.secondsUntilRollover * 1000
        : 0,
    );
    return result.data;
  } finally {
    setLoading(false);
  }
}

/**
 * Probes and answers both come back with the authoritative counters, so the
 * local row list is appended from the server's response rather than guessed at
 * client-side — a rejected request must simply not appear.
 */
export async function runProbe(input: string): Promise<ProbeResponse | null> {
  setBusy(true);
  setError(null);
  try {
    const result = await probeDaily(input);
    if (!result.ok) {
      setError(result.error);
      if (result.status === 429) setLockedUntil(Date.now() + result.retryAfter * 1000);
      return null;
    }
    applyCounters(result.data.probesLeft, result.data.answersLeft);
    const current = today();
    if (current) {
      setToday({
        ...current,
        probesLeft: result.data.probesLeft,
        attempts: [
          ...current.attempts,
          {
            id: `probe-${current.attempts.length + 1}`,
            kind: "probe",
            createdAt: new Date().toISOString(),
            payload: { input: result.data.input },
            accepted: false,
            tape: result.data.tape,
            result: result.data.result as never,
            steps: result.data.steps,
            cutoff: result.data.cutoff,
          } satisfies DailyAttemptRow,
        ],
      });
    }
    return result.data;
  } finally {
    setBusy(false);
  }
}

export async function commitAnswer(payload: {
  predictions?: Prediction[];
  machine?: unknown;
}): Promise<AnswerResponse | null> {
  setBusy(true);
  setError(null);
  try {
    const result = await answerDaily(payload);
    if (!result.ok) {
      setError(result.error);
      if (result.status === 429) setLockedUntil(Date.now() + result.retryAfter * 1000);
      return null;
    }
    const data = result.data;
    const current = today();
    if (current) {
      setToday({
        ...current,
        solved: data.solved,
        probesLeft: data.probesLeft,
        answersLeft: data.answersLeft,
        attempts: [
          ...current.attempts,
          {
            id: `answer-${current.attempts.length + 1}`,
            kind: "answer",
            createdAt: new Date().toISOString(),
            payload: { predictions: payload.predictions ?? [] },
            accepted: data.accepted,
            slots: (data.slots ?? []).map((slot) => ({
              input: slot.input,
              cellTiles: slot.cellTiles,
              resultTile: slot.resultTile,
              matched: slot.matched,
              steps: slot.steps,
            })),
          } satisfies DailyAttemptRow,
        ],
      });
    }
    setLastAnswer(data);
    if (!data.accepted && data.locked) {
      setLockedUntil(Date.now() + data.retryAfter * 1000);
    }
    return data;
  } finally {
    setBusy(false);
  }
}

/** Reload after a day rolls over, so an open tab becomes tomorrow's player. */
export async function rollOverIfDue(): Promise<void> {
  const current = today();
  if (!current) return;
  if (current.secondsUntilRollover > 0) return;
  await loadToday();
}

function applyCounters(probesLeft: number, answersLeft: number): void {
  const current = today();
  if (!current) return;
  setToday({ ...current, probesLeft, answersLeft });
}

export function clearDaily(): void {
  setToday(null);
  setError(null);
  setBusy(false);
  setLastAnswer(null);
  setLockedUntil(0);
}
