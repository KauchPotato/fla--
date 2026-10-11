// Client calls for the daily scheduler. Every one of these is admin-only on the
// server; the page shows a sign-in/refused panel based on the status it gets
// back, because the browser cannot be the thing that decides it is an admin.
import type { DailyKind, RevealPolicy } from "~/engine/dailyTypes";

export interface ScheduledPuzzle {
  id: string;
  date: string;
  kind: DailyKind;
  statement: string;
  probe_budget: number;
  answer_budget: number;
  reveal_policy: RevealPolicy;
  problem_id: string | null;
  problem_slug: string | null;
  slot_count: number;
  case_count: number;
  solved_by: number;
  played_by: number;
}

export interface DraftPayload {
  date: string;
  kind: DailyKind;
  statement: string;
  probeBudget: number;
  answerBudget: number;
  revealPolicy: RevealPolicy;
  problemSlug?: string;
  machineSource?: string;
  inputs?: string[];
  privateInputs?: string[];
  hiddenRefs?: string[];
}

export interface PreviewTransition {
  id: string;
  text: string;
  reached: boolean;
  hidden: boolean;
}

export interface PreviewResult {
  errors: string[];
  warnings: string[];
  summary: {
    kind: DailyKind;
    slots: number;
    cases: number;
    publicCases: number;
    hiddenTransitions: number;
    starterLines: number;
    scheduledDate: string;
  };
  transitions: PreviewTransition[];
}

async function result(res: Response): Promise<{ ok: true; data: any } | { ok: false; error: string; status: number }> {
  let body: any = null;
  try {
    body = await res.json();
  } catch {
    /* no body */
  }
  if (!res.ok) {
    const error = Array.isArray(body?.error) ? body.error.join("\n") : (body?.error ?? `Request failed (${res.status})`);
    return { ok: false, error, status: res.status };
  }
  return { ok: true, data: body };
}

export async function listScheduled(): Promise<
  { ok: true; data: { today: string; rows: ScheduledPuzzle[] } } | { ok: false; error: string; status: number }
> {
  const res = await fetch("/api/admin/daily", { credentials: "include" });
  return result(res);
}

export async function previewDraft(
  draft: DraftPayload,
): Promise<{ ok: true; data: PreviewResult } | { ok: false; error: string; status: number }> {
  const res = await fetch("/api/admin/daily/preview", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(draft),
  });
  return result(res);
}

export async function scheduleDraft(
  draft: DraftPayload,
): Promise<{ ok: true; data: { id: string; date: string; warnings: string[] } } | { ok: false; error: string; status: number }> {
  const res = await fetch("/api/admin/daily", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(draft),
  });
  return result(res);
}

export async function removeScheduled(id: string): Promise<{ ok: boolean; error?: string }> {
  const res = await fetch(`/api/admin/daily/${id}`, { method: "DELETE", credentials: "include" });
  if (res.ok) return { ok: true };
  const out = await result(res);
  return { ok: false, error: "error" in out ? out.error : "failed" };
}
