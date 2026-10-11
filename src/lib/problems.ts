// Client-side data access for the problem catalog. Server-side row handling
// lives in ~/lib/problemRepo — this module only speaks HTTP.
import type { ProblemListItem, ProblemPublicView } from "~/engine/problemTypes";
import type { Verdict } from "~/engine/grader";

export interface SubmissionResult extends Verdict {
  /** False when the solver is signed out: graded, but not recorded. */
  recorded: boolean;
  attempts: number | null;
}

export interface ProblemDraft {
  slug: string;
  title: string;
  difficulty: "easy" | "medium" | "hard";
  statement: string;
  variant: string;
  tapeCount: number;
  starterSource: string;
  cases: unknown[];
}

async function readError(res: Response): Promise<string[]> {
  try {
    const body = await res.json();
    if (Array.isArray(body?.error)) return body.error;
    if (typeof body?.error === "string") return [body.error];
  } catch {
    /* fall through to the status text */
  }
  return [`Request failed (${res.status})`];
}

export async function fetchProblemList(mine = false): Promise<ProblemListItem[]> {
  const res = await fetch(`/api/problems${mine ? "?mine=1" : ""}`, { credentials: "include" });
  if (!res.ok) return [];
  return res.json();
}

/** Resolves to null when the slug does not exist or the server is unreachable. */
export async function fetchProblem(slug: string): Promise<ProblemPublicView | null> {
  const res = await fetch(`/api/problems/${encodeURIComponent(slug)}`, { credentials: "include" });
  if (!res.ok) return null;
  return res.json();
}

export async function submitProblem(slug: string, machine: unknown): Promise<SubmissionResult> {
  const res = await fetch(`/api/problems/${encodeURIComponent(slug)}/submit`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ machine }),
  });
  if (!res.ok) {
    return {
      accepted: false,
      passed: 0,
      total: 0,
      cases: [],
      notes: await readError(res),
      recorded: false,
      attempts: null,
    };
  }
  return res.json();
}

export async function publishProblem(
  draft: ProblemDraft,
): Promise<{ problem: ProblemPublicView | null; errors: string[] }> {
  const res = await fetch("/api/problems", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(draft),
  });
  if (!res.ok) return { problem: null, errors: await readError(res) };
  return { problem: await res.json(), errors: [] };
}
