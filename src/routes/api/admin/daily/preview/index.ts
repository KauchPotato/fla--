// src/routes/api/admin/daily/preview.ts
import { isAdminHandle, requireAdmin } from "~/lib/admin";
import { prepareDailyDraft, validateDailyDraft } from "~/lib/dailyRepo";
import {
  describeTransition,
  machineFromSource,
  transitionsUsedBy,
} from "~/lib/dailyAuthoring";

// POST /api/admin/daily/preview — compile, generate and self-grade a draft
// without writing anything. Returns the transition inventory the editor lists
// with a "hide this" checkbox, and whether each rule is actually reached by the
// observations, which is what turns "is this a fair puzzle?" from a guess into
// a check.
export async function POST(event) {
  const admin = await requireAdmin(event);
  if (isAdminHandle(admin)) return admin;

  let body: unknown;
  try {
    body = await event.request.json();
  } catch {
    return Response.json({ error: ["Body must be JSON"] }, { status: 400 });
  }

  const { draft, errors } = validateDailyDraft(body);
  if (!draft) return Response.json({ error: errors, warnings: [], transitions: [] }, { status: 400 });

  const prepared = await prepareDailyDraft(draft);

  const compiled = draft.machineSource.trim() ? machineFromSource(draft.machineSource) : null;
  const machine = compiled?.machine ?? null;
  const observations = [...draft.inputs, ...draft.privateInputs];
  const used = machine && observations.length ? transitionsUsedBy(machine, observations) : new Set<string>();

  return Response.json({
    errors: prepared.errors,
    warnings: prepared.warnings,
    summary: {
      kind: draft.kind,
      slots: prepared.values.answerSlots.length,
      cases: prepared.values.cases.length,
      publicCases: prepared.values.cases.filter((c) => c.visibility === "public").length,
      hiddenTransitions: prepared.values.hiddenRefs.length,
      starterLines: prepared.values.starterSource ? prepared.values.starterSource.split("\n").length : 0,
      scheduledDate: draft.date,
    },
    transitions: machine
      ? machine.transitions.map((t) => ({
          id: t.id,
          text: describeTransition(machine, t),
          reached: used.has(t.id),
          hidden: draft.hiddenRefs.includes(t.id),
        }))
      : [],
  });
}
