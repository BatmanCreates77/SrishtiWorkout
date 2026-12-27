// Session-to-session progression from her "Easy / Just right / Hard" feedback.
// Weights move along the dumbbells she actually owns (adjustable: 2, 4, 8 … 32 kg per dumbbell).
//  - Muscle / tone / most goals: double progression: add reps up to the top of the range, then the next
//    dumbbell step and back to the bottom of the range.
//  - Strength: weight first: "easy" moves straight to the next dumbbell step.
//  - Bodyweight moves: more reps (or seconds for holds).
//  - "Hard" holds steady; missing the bottom of the range steps the weight down.
import type { Intake, LogEntry, Prescription } from "./types";
import { getExercise } from "./program";

export type Feel = "easy" | "right" | "hard";
export const FEELS: { value: Feel; label: string; hint: string }[] = [
  { value: "easy", label: "Easy", hint: "Could do lots more" },
  { value: "right", label: "Just right", hint: "Last reps were tough" },
  { value: "hard", label: "Hard", hint: "Struggled or slowed down" },
];

/** Dumbbell weights available (per dumbbell, kg), from her answer to "what dumbbells do you have". */
export function dumbbellLadder(intake: Intake | null): number[] {
  const w = String(intake?.extras?.dumbbell_weights ?? "adjustable");
  if (w === "light") return [1, 2, 3, 4];
  if (w === "medium") return [2, 4, 6, 8, 10];
  return [2, 4, 8, 12, 16, 20, 24, 28, 32]; // adjustable dumbbells: 2 kg, then 4 kg steps to 32 kg
}

export const usesDumbbell = (id: string) => /dumbbell/i.test(getExercise(id)?.equipment ?? "");

/** Sensible first weight per dumbbell for a movement, before she has logged it. */
function startKg(id: string, intake: Intake | null): number {
  const n = (getExercise(id)?.name ?? "").toLowerCase();
  let kg = 4;
  if (/lateral raise|rear lateral|front raise|fly/.test(n)) kg = 2;
  else if (/curl|triceps|kickback|extension/.test(n)) kg = 4;
  else if (/overhead|shoulder press|military/.test(n)) kg = 4;
  else if (/bench press|incline|chest press|floor press/.test(n)) kg = 8;
  else if (/row/.test(n)) kg = 8;
  else if (/single leg deadlift|single-leg deadlift/.test(n)) kg = 4;
  else if (/romanian|deadlift/.test(n)) kg = 8;
  else if (/hip thrust|glute bridge/.test(n)) kg = 12;
  else if (/farmer|carry|walk/.test(n)) kg = 12;
  else if (/squat|lunge|step-up|step up|split/.test(n)) kg = 4;
  if (intake?.sex === "male") kg *= 2;
  if ((intake?.trainingAge ?? 0) >= 2) kg *= 1.5;
  return kg;
}

const snap = (kg: number, ladder: number[]) => ladder.reduce((best, x) => (Math.abs(x - kg) < Math.abs(best - kg) ? x : best), ladder[0]);
const stepKg = (kg: number, ladder: number[], dir: 1 | -1) => {
  const i = ladder.indexOf(snap(kg, ladder));
  return ladder[Math.min(ladder.length - 1, Math.max(0, i + dir))];
};

export function repRange(p: Prescription): [number, number] {
  const m = p.reps.match(/(\d+)\s*[-–]\s*(\d+)/);
  if (m) return [Number(m[1]), Number(m[2])];
  const one = Number.parseInt(p.reps, 10);
  return Number.isFinite(one) ? [one, one] : [8, 12];
}

export type Target = { weightKg?: number; reps: number; range: [number, number]; why?: string };

/** What to aim for today, from the last time she did this exercise and how it felt. */
export function nextTarget(p: Prescription, last: LogEntry | undefined, intake: Intake | null): Target {
  const range = repRange(p);
  const [lo, hi] = range;
  const ladder = dumbbellLadder(intake);
  const db = usesDumbbell(p.exerciseId);
  const done = (last?.sets ?? []).filter((s) => s.done);
  const strength = intake?.primaryGoal === "strength";

  if (p.hold) {
    const lastSec = done.length ? Math.min(...done.map((s) => s.seconds ?? lo)) : undefined;
    if (lastSec === undefined) return { reps: lo, range };
    const add = last?.feel === "easy" ? 10 : last?.feel === "right" ? 5 : 0;
    return { reps: lastSec + add, range, why: add ? `Felt ${last?.feel === "easy" ? "easy" : "right"} last time: +${add}s` : "Same as last time" };
  }

  if (!done.length) return { weightKg: db ? snap(startKg(p.exerciseId, intake), ladder) : undefined, reps: lo, range, why: db ? "Starting weight: adjust if it feels off" : undefined };

  const lastKg = db ? Math.max(...done.map((s) => s.weightKg ?? 0)) || snap(startKg(p.exerciseId, intake), ladder) : undefined;
  const lastReps = Math.min(...done.map((s) => s.reps ?? lo));
  const feel = last?.feel;

  if (!db) {
    const add = feel === "easy" ? 2 : feel === "right" ? 1 : 0;
    const reps = Math.max(lo, lastReps + add);
    return { reps, range: [lo, Math.max(hi, reps)], why: add ? `Felt ${feel === "easy" ? "easy" : "right"} last time: +${add} reps` : undefined };
  }

  const up = (why: string): Target => { const kg = stepKg(lastKg!, ladder, 1); return kg > lastKg! ? { weightKg: kg, reps: lo, range, why } : { weightKg: lastKg, reps: Math.min(hi + 4, lastReps + 2), range, why: "Heaviest dumbbell reached: more reps instead" }; };
  if (feel === "hard") {
    if (lastReps < lo) return { weightKg: stepKg(lastKg!, ladder, -1), reps: lo, range, why: "Hard last time and below the range: one step lighter" };
    return { weightKg: lastKg, reps: Math.max(lo, lastReps), range, why: "Felt hard: same weight, own the reps" };
  }
  if (feel === "easy") {
    if (strength || lastReps >= hi - 1) return up(`Felt easy: up to the next dumbbell (${stepKg(lastKg!, ladder, 1)} kg)`);
    return { weightKg: lastKg, reps: Math.min(hi, lastReps + 2), range, why: "Felt easy: +2 reps" };
  }
  if (lastReps >= hi) return up(`Top of the range: up to ${stepKg(lastKg!, ladder, 1)} kg`);
  return { weightKg: lastKg, reps: Math.min(hi, lastReps + 1), range, why: feel === "right" ? "Just right: +1 rep" : undefined };
}

/** Discomfort last time this body part was trained: go one step lighter (rule: lighter first, then swap). */
export function lighten(t: Target, p: Prescription, intake: Intake | null, soreParts: string[]): Target {
  if (!soreParts.length) return t;
  const why = `Lighter today: ${soreParts.join(" and ")} discomfort last time`;
  if (p.hold) return { ...t, reps: Math.max(10, t.reps - 10), why };
  if (t.weightKg) {
    const ladder = dumbbellLadder(intake);
    const kg = stepKg(t.weightKg, ladder, -1);
    return kg < t.weightKg ? { ...t, weightKg: kg, why } : { ...t, reps: Math.max(5, t.reps - 2), why };
  }
  return { ...t, reps: Math.max(5, t.reps - 2), why };
}
