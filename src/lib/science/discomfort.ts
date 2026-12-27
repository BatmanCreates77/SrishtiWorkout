// Discomfort feedback after a workout ("my knee hurt") and how the next workouts react.
// Rule: lighter first, then swap.
//  - Pain in a body part in the last session that worked it → every exercise loading that part is
//    lighter next time (one dumbbell step down, or fewer reps / seconds).
//  - Pain again in the next session that worked it → the exercise she blamed (or, if unsure, every
//    exercise loading that part that day) is swapped in the plan for a gentler one of the same movement.
import type { LogRow } from "./schedule";
import { PATTERNS, type EquipKey, type Pattern, type Tag } from "./patterns";
import type { Intake, LogEntry, Prescription, Program } from "./types";
import { swapInPlan, swapOptions } from "./adjust";

export const BODY_PARTS = [
  { key: "knee", label: "Knee" },
  { key: "lower back", label: "Lower back" },
  { key: "shoulder", label: "Shoulder" },
  { key: "wrist", label: "Wrist" },
  { key: "hip", label: "Hip" },
  { key: "elbow", label: "Elbow" },
  { key: "neck", label: "Neck" },
  { key: "ankle", label: "Ankle" },
] as const;
export type BodyPart = (typeof BODY_PARTS)[number]["key"];
export const partLabel = (k: string) => BODY_PARTS.find((b) => b.key === k)?.label.toLowerCase() ?? k;

/** Which movement patterns / exercise tags load each body part, and which tags to avoid when swapping. */
const LOADS: Record<BodyPart, { patterns: Pattern[]; tags: Tag[]; avoid: Tag[] }> = {
  knee: { patterns: ["squat", "lunge"], tags: ["deep_knee", "jump", "impact"], avoid: ["deep_knee", "jump", "impact"] },
  "lower back": { patterns: ["hinge"], tags: ["spine"], avoid: ["spine"] },
  shoulder: { patterns: ["vpush", "hpush", "shoulders", "vpull"], tags: ["overhead"], avoid: ["overhead"] },
  wrist: { patterns: ["hpush"], tags: ["wrist"], avoid: ["wrist"] },
  hip: { patterns: ["hinge", "lunge", "glute"], tags: ["deep_knee"], avoid: ["deep_knee"] },
  elbow: { patterns: ["biceps", "triceps"], tags: [], avoid: [] },
  neck: { patterns: ["vpush", "carry"], tags: ["overhead"], avoid: ["overhead"] },
  ankle: { patterns: ["calves", "lunge"], tags: ["jump", "impact"], avoid: ["jump", "impact"] },
};

function candidate(pattern: string, id: string) {
  return PATTERNS[pattern as Pattern]?.find((c) => c.id === id);
}
function tagsOf(id: string): Tag[] {
  for (const list of Object.values(PATTERNS)) { const c = list.find((x) => x.id === id); if (c) return c.tags ?? []; }
  return [];
}

/** Does this exercise put load on the body part? */
export function loads(part: string, exerciseId: string, pattern?: string): boolean {
  const l = LOADS[part as BodyPart];
  if (!l) return false;
  if (pattern && l.patterns.includes(pattern as Pattern)) return true;
  return tagsOf(exerciseId).some((t) => l.tags.includes(t));
}

const patternOf = (id: string, plan?: Program) => {
  if (plan) for (const w of plan.weeks) for (const s of w) for (const p of [...s.main, ...(s.finisher ?? [])]) if (p.exerciseId === id) return p.pattern;
  for (const [k, list] of Object.entries(PATTERNS)) if (list.some((c) => c.id === id)) return k;
  return undefined;
};

type Report = { part: string; exerciseId: string };
const reportsOf = (log: LogRow): Report[] =>
  ((log.entries as LogEntry[]) ?? []).flatMap((e) => (e.pain ?? []).map((part) => ({ part, exerciseId: e.exerciseId })));
const worked = (log: LogRow, part: string) =>
  ((log.entries as LogEntry[]) ?? []).some((e) => !e.skipped && loads(part, e.exerciseId, patternOf(e.exerciseId)));

/** Logs in date order, newest first, within the last `days`. */
function recent(history: LogRow[], days: number, before?: string) {
  const since = Date.now() - days * 86400000;
  return history
    .filter((l) => l.status !== "skipped" && new Date(l.performed_at).getTime() >= since && (!before || l.performed_at < before))
    .sort((a, b) => b.performed_at.localeCompare(a.performed_at));
}

/** Body parts that hurt the last time they were trained (within 2 weeks) and that this exercise loads. */
export function sorePartsFor(p: Prescription, history: LogRow[], excludeLogAt?: string): string[] {
  const out: string[] = [];
  for (const part of Object.keys(LOADS)) {
    if (!loads(part, p.exerciseId, p.pattern)) continue;
    const lastWorked = recent(history, 14).find((l) => l.performed_at !== excludeLogAt && worked(l, part));
    if (lastWorked && reportsOf(lastWorked).some((r) => r.part === part)) out.push(part);
  }
  return out;
}

/**
 * After saving a workout with discomfort: if the previous session that worked the same body part also
 * had discomfort there, swap the exercises involved for gentler ones in the plan.
 */
export function swapsAfterPain(
  plan: Program, intake: Intake, today: { performed_at: string; entries: LogEntry[] }, history: LogRow[],
): { plan: Program; swaps: { from: string; to: string; part: string }[] } {
  const swaps: { from: string; to: string; part: string }[] = [];
  let next = plan;
  const parts = new Set(today.entries.flatMap((e) => e.pain ?? []));
  for (const part of parts) {
    const prev = recent(history, 21, today.performed_at).find((l) => worked(l, part));
    if (!prev || !reportsOf(prev).some((r) => r.part === part)) continue; // first time → lighter only
    const l = LOADS[part as BodyPart];
    for (const e of today.entries.filter((x) => (x.pain ?? []).includes(part))) {
      const pattern = patternOf(e.exerciseId, next);
      if (!pattern) continue;
      const cur = candidate(pattern, e.exerciseId);
      const equip = new Set<EquipKey>(["bodyweight", ...intake.equipment]);
      const opts = swapOptions(next, intake, e.exerciseId)
        .map((o) => ({ ...o, c: candidate(pattern, o.id)! }))
        .filter((o) => o.c && o.c.needs.every((n) => equip.has(n)) && !(o.c.tags ?? []).some((t) => l.avoid.includes(t)))
        .filter((o) => o.tier <= (cur?.tier ?? 3))
        .sort((a, b) => b.tier - a.tier);
      const to = opts[0] ?? (l.avoid.length ? undefined : swapOptions(next, intake, e.exerciseId).filter((o) => o.tier < (cur?.tier ?? 3))[0]);
      if (!to) continue;
      const res = swapInPlan(next, intake, e.exerciseId, to.id);
      next = { ...res.plan, constraints: { ...res.plan.constraints!, excludeTags: [...new Set([...(res.plan.constraints?.excludeTags ?? []), ...l.avoid])] } };
      swaps.push({ from: res.fromName, to: res.toName, part });
    }
  }
  return { plan: next, swaps };
}

/** Exercises in today's list that load a body part (used when she isn't sure which one caused it). */
export function loadingToday(part: string, items: Prescription[]) {
  return items.filter((p) => loads(part, p.exerciseId, p.pattern)).map((p) => p.exerciseId);
}


