// Client data access for the daily puzzle. Server-side row handling is in
// ~/lib/dailyRepo; this module only speaks HTTP and mirrors the shapes.
import type {
  DailyAttemptRow,
  DailyHistoryEntry,
  DailyReveal,
  DailyToday,
} from "~/engine/dailyTypes";
import type { CaseVerdict } from "~/engine/grader";
import type { Prediction, SlotResult } from "~/engine/trace";

export interface ProbeResponse {
  input: string;
  tape: string;
  result: string;
  steps: number;
  cutoff: boolean;
  probesLeft: number;
  answersLeft: number;
}

/**
 * One response shape for both kinds: a black-box answer comes back as slots,
 * a build answer as the usual per-case verdict.
 */
export interface AnswerResponse {
  accepted: boolean;
  total: number;
  /** blackbox */
  matched?: number;
  slots?: SlotResult[];
  /** build */
  passed?: number;
  cases?: CaseVerdict[];
  notes?: string[];
  error?: string[];
  solved: boolean;
  locked: boolean;
  probesLeft: number;
  answersLeft: number;
  reveal?: DailyReveal;
  retryAfter: number;
}

export type DailyResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; retryAfter: number; status: number };

async function toFailure(res: Response): Promise<DailyResult<never>> {
  let error = `Request failed (${res.status})`;
  let retryAfter = 0;
  try {
    const body = await res.json();
    if (Array.isArray(body?.error) && body.error.length) error = body.error.join(" ");
    if (typeof body?.retryAfter === "number") retryAfter = body.retryAfter;
  } catch {
    /* keep the status text */
  }
  return { ok: false, error, retryAfter, status: res.status };
}

function post(body: unknown): RequestInit {
  return {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(body),
  };
}

export async function fetchToday(): Promise<DailyResult<DailyToday>> {
  const res = await fetch("/api/daily/today", { credentials: "include" });
  if (!res.ok) return toFailure(res);
  return { ok: true, data: await res.json() };
}

export async function fetchDailyHistory(): Promise<
  DailyResult<{ today: string; streak: { current: number; best: number }; history: DailyHistoryEntry[] }>
> {
  const res = await fetch("/api/daily/history", { credentials: "include" });
  if (!res.ok) return toFailure(res);
  return { ok: true, data: await res.json() };
}

export async function probeDaily(input: string): Promise<DailyResult<ProbeResponse>> {
  const res = await fetch("/api/daily/probe", post({ input }));
  if (!res.ok) return toFailure(res);
  return { ok: true, data: await res.json() };
}

export async function answerDaily(payload: {
  predictions?: Prediction[];
  machine?: unknown;
}): Promise<DailyResult<AnswerResponse>> {
  const res = await fetch("/api/daily/answer", post(payload));
  if (!res.ok) return toFailure(res);
  return { ok: true, data: await res.json() };
}

export type { DailyAttemptRow };
