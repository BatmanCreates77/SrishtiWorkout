"use client";
// Focus workout: one exercise per screen, big demo, today's sets/reps/weight (no logging inputs, no timers).
// Feedback only: Easy / Just right / Hard per exercise (src/lib/science/progression.ts), 1–10 for the day,
// and an end-of-workout discomfort check that makes the next workouts lighter, then swaps
// (src/lib/science/discomfort.ts).
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useCoach } from "@/components/AppShell";
import { ExerciseMedia } from "@/components/ExerciseMedia";
import { CoachBubble } from "@/components/CoachBubble";
import { Button, cx, inputCls, Notice, Spinner } from "@/components/ui";
import { activateProgram, getLatestIntake, saveLog } from "@/lib/data";
import { diffPlans, swapInPlan, swapOptions } from "@/lib/science/adjust";
import { getExercise, titleCase } from "@/lib/science/program";
import { BODY_PARTS, loadingToday, partLabel, sorePartsFor, swapsAfterPain } from "@/lib/science/discomfort";
import { FEELS, lighten, nextTarget, type Target } from "@/lib/science/progression";
import type { Intake, LogEntry, Prescription } from "@/lib/science/types";
import { useProgram } from "@/lib/useProgram";

type SetRow = LogEntry["sets"][number];

export default function WorkoutPage() {
  const { key } = useParams<{ key: string }>();
  const router = useRouter();
  const coach = useCoach();
  const { loading, program, sched, logs, history, reload } = useProgram();
  const session = sched.find((s) => s.key === key);
  const existing = logs.find((l) => l.session_key === key);
  const [intake, setIntake] = useState<Intake | null>(null);
  const [items, setItems] = useState<Prescription[]>([]);
  const [entries, setEntries] = useState<Record<string, LogEntry>>({});
  const [step, setStep] = useState(0); // 0 = warm-up, 1..n = exercises, n+1 = finish
  const [swapFor, setSwapFor] = useState<Prescription | null>(null);
  const [showHow, setShowHow] = useState(false);
  const [rpe, setRpe] = useState<number | undefined>();
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");
  // discomfort check: body part -> exercise she thinks caused it ("" = not sure)
  const [pain, setPain] = useState<Record<string, string> | null>(null);
  const [savedMsg, setSavedMsg] = useState<string[] | null>(null);

  useEffect(() => { getLatestIntake().then(setIntake); }, []);
  useEffect(() => {
    if (!session) return;
    const list = [...session.main, ...(session.finisher ?? [])];
    const prev = (existing?.entries as LogEntry[] | undefined) ?? [];
    setItems(list);
    // keep sets already ticked in this session (e.g. after an "Always" swap creates a new plan version)
    setEntries((old) => Object.fromEntries(list.map((p) => [p.exerciseId, old[p.exerciseId] ?? prev.find((e) => e.exerciseId === p.exerciseId) ?? { exerciseId: p.exerciseId, sets: Array.from({ length: p.sets }, () => ({ done: false })) }])));
    setRpe(existing?.session_rpe ?? undefined);
    setNotes(existing?.notes ?? "");
    const prevPain: Record<string, string> = {};
    for (const x of prev) for (const part of x.pain ?? []) prevPain[part] = prevPain[part] === undefined ? x.exerciseId : "";
    setPain(Object.keys(prevPain).length ? prevPain : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.key, program?.id]);

  // keep the screen awake while training
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null;
    (navigator as unknown as { wakeLock?: { request: (t: string) => Promise<typeof lock> } }).wakeLock?.request("screen").then((l) => { lock = l; }).catch(() => {});
    return () => { lock?.release().catch(() => {}); };
  }, []);

  // last performance per exercise (sets + how it felt), across plan versions
  const lastEntry = useMemo(() => {
    const map: Record<string, LogEntry> = {};
    for (const l of history) if (l.session_key !== key || l.performed_at !== existing?.performed_at)
      for (const e of (l.entries as LogEntry[]) ?? []) if (e.sets.some((s) => s.done)) map[e.exerciseId] = e;
    return map;
  }, [history, key, existing?.performed_at]);
  const last = useMemo(() => Object.fromEntries(Object.entries(lastEntry).map(([id, e]) => [id, e.sets.filter((s) => s.done)])) as Record<string, SetRow[]>, [lastEntry]);
  const soreFor = (p: Prescription) => sorePartsFor(p, history, existing?.performed_at).map(partLabel);
  const targetFor = (p: Prescription): Target => lighten(nextTarget(p, lastEntry[p.exerciseId], intake), p, intake, soreFor(p));

  if (loading) return <Spinner />;
  if (!program || !session) return <div className="pt-6"><Notice>That session isn&apos;t in your current plan.</Notice><Link className="mt-4 block underline" href="/home">Back to Today</Link></div>;

  const n = items.length;
  const cur = step >= 1 && step <= n ? items[step - 1] : null;
  const e = cur ? entries[cur.exerciseId] : null;
  const doneCount = items.filter((p) => !entries[p.exerciseId]?.skipped).length;

  // No logging: every exercise she didn't skip is recorded as done at today's target.
  const asDone = (p: Prescription): LogEntry => {
    const e = entries[p.exerciseId];
    const t = targetFor(p);
    const sets: SetRow[] = e.skipped ? e.sets.map(() => ({ done: false })) : Array.from({ length: p.sets }, () => ({
      done: true, reps: p.hold ? undefined : t.reps, seconds: p.hold ? t.reps : undefined, weightKg: t.weightKg,
    }));
    const parts = Object.entries(pain ?? {}).filter(([part, ex]) => (ex ? ex === p.exerciseId : loadingToday(part, items).includes(p.exerciseId))).map(([part]) => part);
    return { exerciseId: p.exerciseId, sets, skipped: e.skipped || undefined, feel: e.feel, pain: parts.length ? parts : undefined };
  };

  function swapHere(toId: string, everywhere: boolean) {
    if (!swapFor) return;
    const ex = getExercise(toId)!;
    const repl: Prescription = { ...swapFor, exerciseId: toId, name: titleCase(ex.name), hold: ex.hold || swapFor.hold, swappedFrom: swapFor.exerciseId };
    setItems((list) => list.map((p) => (p.exerciseId === swapFor.exerciseId ? repl : p)));
    setEntries((m) => { const c = { ...m }; delete c[swapFor.exerciseId]; c[toId] = { exerciseId: toId, sets: Array.from({ length: repl.sets }, () => ({ done: false })) }; return c; });
    if (everywhere && intake) {
      const res = swapInPlan(program!.plan, intake, swapFor.exerciseId, toId);
      activateProgram(res.plan, program!.start_date, "swap", diffPlans(program, { plan: res.plan, start_date: program!.start_date })).then(() => reload());
    }
    setSwapFor(null);
  }

  async function finish(status: "done" | "skipped") {
    setSaving(true); setErr("");
    try {
      const st = status === "skipped" ? "skipped" : doneCount >= n * 0.8 ? "done" : "partial";
      const performed_at = existing?.performed_at ?? new Date().toISOString();
      const list = status === "skipped" ? items.map((p) => ({ exerciseId: p.exerciseId, sets: [], skipped: true })) : items.map(asDone);
      await saveLog(program!.id, {
        session_key: session!.key, status: st, performed_at,
        session_rpe: status === "skipped" ? null : rpe ?? null, notes: notes || null, entries: list,
      });
      if (status === "skipped") { router.push("/home"); coach.open("I had to skip today's workout"); return; }
      // discomfort → what changes next time
      const msg: string[] = [];
      const parts = Object.keys(pain ?? {});
      if (parts.length) {
        const res = intake ? swapsAfterPain(program!.plan, intake, { performed_at, entries: list }, history.filter((l) => l.performed_at !== performed_at)) : { plan: program!.plan, swaps: [] };
        if (res.swaps.length) {
          await activateProgram(res.plan, program!.start_date, "discomfort", diffPlans(program, { plan: res.plan, start_date: program!.start_date }));
          for (const s of res.swaps) msg.push(`Your ${partLabel(s.part)} hurt two sessions in a row, so I've swapped ${s.from} for ${s.to} from now on.`);
        }
        const swapped = new Set(res.swaps.map((s) => s.part));
        const rest = parts.filter((p) => !swapped.has(p));
        if (rest.length) msg.push(`Next time, exercises that load your ${rest.map(partLabel).join(" and ")} will be one step lighter. If it still hurts then, I'll swap them for gentler ones.`);
      }
      if (msg.length) setSavedMsg(msg); else router.push("/home?done=1");
    } catch (x) { setErr((x as Error).message); setSaving(false); }
  }

  if (savedMsg) return (
    <div className="space-y-4 pt-8">
      <h1 className="text-2xl font-bold">Workout saved 💪</h1>
      {savedMsg.map((m) => <CoachBubble key={m}>{m}</CoachBubble>)}
      <Button full className="min-h-13 text-base" onClick={() => router.push("/home?done=1")}>Done</Button>
    </div>
  );

  return (
    <div className="flex min-h-dvh flex-col">
      <div className="sticky top-0 z-10 -mx-4 bg-bg/95 px-4 pb-2 pt-[max(12px,env(safe-area-inset-top))] backdrop-blur">
        <div className="flex items-center gap-3">
          <Link href="/home" aria-label="Close workout" className="grid h-10 w-10 place-items-center rounded-full border border-line text-lg">✕</Link>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold">{session.title} · Week {session.week}{session.week === 4 ? " deload" : ""}</div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-2"><div className="h-full rounded-full bg-accent transition-all" style={{ width: `${(Math.min(step, n) / Math.max(1, n)) * 100}%` }} /></div>
          </div>
          <span className="text-xs tabular-nums text-muted">{Math.min(step, n)}/{n}</span>
        </div>
        <div className="mt-2 flex gap-1 overflow-x-auto">
          {["Warm-up", ...items.map((_, i) => String(i + 1)), "Finish"].map((label, i) => (
            <button key={label + i} type="button" onClick={() => { setStep(i); setShowHow(false); }}
              className={cx("min-h-8 shrink-0 rounded-full px-3 text-xs font-semibold", step === i ? "bg-accent text-accent-ink" : i >= 1 && i <= n && entries[items[i - 1]?.exerciseId]?.feel ? "bg-good-soft text-good" : "bg-surface-2 text-muted")}>
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 pb-32 pt-3">
        {step === 0 && (
          <div className="space-y-4">
            <h1 className="text-2xl font-bold">Warm-up</h1>
            <p className="text-[15px] text-muted">3–5 minutes of easy movement (marching, skipping, cycling), then:</p>
            {session.warmup.map((w, i) => (
              <div key={w.exerciseId} className="space-y-2 rounded-3xl bg-surface p-3">
                <ExerciseMedia id={w.exerciseId} alt={w.name} />
                <div className="flex items-baseline justify-between gap-3 px-1">
                  <div className="text-lg font-bold">{i + 1}. {w.name}</div>
                  <div className="shrink-0 rounded-full bg-surface-2 px-3 py-1 text-sm font-semibold">{w.reps}</div>
                </div>
                {getExercise(w.exerciseId)?.instructions?.[0] && <p className="px-1 text-sm text-muted">{getExercise(w.exerciseId)!.instructions[0]}</p>}
              </div>
            ))}
            <p className="text-sm text-muted">Before your first main lift, do 1–2 lighter ramp-up sets.</p>
            {existing && <Notice tone="good">Already logged as <b>{existing.status}</b>. Edit and save again if you like.</Notice>}
          </div>
        )}

        {cur && e && (
          <div className="space-y-4">
            <ExerciseMedia key={cur.exerciseId} id={cur.exerciseId} alt={cur.name} />
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-semibold uppercase tracking-wide text-accent">{cur.pattern === "cardio" ? "Finisher" : cur.note?.startsWith("Main") ? "Main lift" : "Exercise"} {step} of {n}</div>
                <h1 className="text-2xl font-bold leading-tight">{cur.name}</h1>
                <div className="text-sm text-muted">{getExercise(cur.exerciseId)?.target}{cur.swappedFrom ? " · swapped" : ""}</div>
              </div>
              {cur.pattern !== "cardio" && <button type="button" onClick={() => setSwapFor(cur)} className="min-h-10 shrink-0 rounded-full border border-line px-3 text-sm font-medium">⇄ Swap</button>}
            </div>
            {(() => {
              const t = targetFor(cur);
              return (
                <div className="rounded-2xl bg-surface p-4">
                  <div className="text-xs font-semibold uppercase tracking-wide text-muted">Today</div>
                  <div className="mt-0.5 text-xl font-bold">
                    {cur.sets} sets × {cur.hold ? `${t.reps}s` : `${t.reps} reps`}{t.weightKg ? ` · ${t.weightKg} kg` : ""}
                  </div>
                  <div className="text-sm text-muted">
                    Range {cur.hold ? cur.reps : `${t.range[0]}–${t.range[1]} reps`}{t.weightKg ? " · each dumbbell" : ""}{t.why ? ` · ${t.why}` : ""}
                  </div>
                </div>
              );
            })()}
            {cur.note && <p className="text-sm text-muted">{cur.note}</p>}
            <button type="button" onClick={() => setShowHow(!showHow)} className="text-sm font-semibold text-accent">{showHow ? "Hide" : "How to do it"}</button>
            {showHow && <ol className="list-decimal space-y-1 rounded-2xl bg-surface-2 p-4 pl-8 text-[15px]">{getExercise(cur.exerciseId)?.instructions.map((s) => <li key={s}>{s}</li>)}</ol>}

            {e.skipped ? (
              <Notice>Skipped. <button type="button" className="font-semibold underline" onClick={() => setEntries((m) => ({ ...m, [cur.exerciseId]: { ...e, skipped: false } }))}>Undo</button></Notice>
            ) : (
              <div className="space-y-2">
                <div className="pt-2">
                  <div className="mb-1.5 text-sm font-semibold">How did this exercise feel?</div>
                  <div className="grid grid-cols-3 gap-2">
                    {FEELS.map((f) => (
                      <button key={f.value} type="button" aria-pressed={e.feel === f.value} onClick={() => setEntries((m) => ({ ...m, [cur.exerciseId]: { ...e, feel: e.feel === f.value ? undefined : f.value } }))}
                        className={cx("min-h-14 rounded-2xl border px-2 py-2 text-center", e.feel === f.value ? "border-accent bg-accent-soft" : "border-line bg-surface")}>
                        <div className={cx("text-[15px] font-semibold", e.feel === f.value && "text-accent")}>{f.label}</div>
                        <div className="text-[11px] leading-tight text-muted">{f.hint}</div>
                      </button>
                    ))}
                  </div>
                  <p className="mt-1 text-xs text-muted">Next time I&apos;ll adjust reps or weight from this.</p>
                </div>
                {last[cur.exerciseId]?.length > 0 && <p className="text-xs text-muted">Last time: {last[cur.exerciseId].map((s) => (cur.hold ? `${s.seconds ?? "-"}s` : `${s.reps ?? "-"}${s.weightKg ? `×${s.weightKg}kg` : ""}`)).join(", ")}</p>}
                <button type="button" className="text-sm text-muted underline" onClick={() => setEntries((m) => ({ ...m, [cur.exerciseId]: { ...e, skipped: true } }))}>Skip this exercise</button>
              </div>
            )}
          </div>
        )}

        {step === n + 1 && (
          <div className="space-y-5">
            <h1 className="text-2xl font-bold">Nice work!</h1>
            <p className="text-muted">{doneCount} of {n} exercises done.</p>
            <div>
              <div className="mb-2 font-semibold">How hard was today overall?</div>
              <div className="grid grid-cols-5 gap-2">
                {Array.from({ length: 10 }, (_, i) => i + 1).map((v) => (
                  <button key={v} type="button" onClick={() => setRpe(v)} className={cx("h-12 rounded-xl border font-semibold", rpe === v ? "border-accent bg-accent text-accent-ink" : "border-line bg-surface")}>{v}</button>
                ))}
              </div>
              <div className="mt-1 flex justify-between text-xs text-muted"><span>Very easy</span><span>Max effort</span></div>
            </div>
            <div>
              <div className="mb-2 font-semibold">Any pain or discomfort today?</div>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" aria-pressed={pain === null} onClick={() => setPain(null)}
                  className={cx("min-h-12 rounded-xl border font-semibold", pain === null ? "border-accent bg-accent-soft text-accent" : "border-line bg-surface")}>No, all good</button>
                <button type="button" aria-pressed={pain !== null} onClick={() => setPain(pain ?? {})}
                  className={cx("min-h-12 rounded-xl border font-semibold", pain !== null ? "border-accent bg-accent-soft text-accent" : "border-line bg-surface")}>Yes</button>
              </div>
              {pain !== null && (
                <div className="mt-3 space-y-3 rounded-2xl bg-surface p-3">
                  <div className="text-sm font-semibold">Where?</div>
                  <div className="flex flex-wrap gap-2">
                    {BODY_PARTS.map((b) => {
                      const on = b.key in pain;
                      return (
                        <button key={b.key} type="button" aria-pressed={on}
                          onClick={() => setPain((m) => { const c = { ...(m ?? {}) }; if (on) delete c[b.key]; else c[b.key] = ""; return c; })}
                          className={cx("min-h-10 rounded-full border px-4 text-sm font-semibold", on ? "border-accent bg-accent text-accent-ink" : "border-line bg-bg")}>{b.label}</button>
                      );
                    })}
                  </div>
                  {Object.keys(pain).map((part) => (
                    <div key={part}>
                      <div className="mb-1.5 text-sm font-semibold">Which exercise bothered your {partLabel(part)}?</div>
                      <div className="flex flex-wrap gap-2">
                        {[...items.filter((p) => !entries[p.exerciseId]?.skipped).map((p) => ({ id: p.exerciseId, label: p.name })), { id: "", label: "Not sure" }].map((o) => (
                          <button key={o.id || "unsure"} type="button" aria-pressed={pain[part] === o.id}
                            onClick={() => setPain((m) => ({ ...(m ?? {}), [part]: o.id }))}
                            className={cx("min-h-9 rounded-full border px-3 text-xs font-semibold", pain[part] === o.id ? "border-accent bg-accent-soft text-accent" : "border-line bg-bg")}>{o.label}</button>
                        ))}
                      </div>
                    </div>
                  ))}
                  <p className="text-xs text-muted">I&apos;ll make those exercises lighter next time. If it hurts again, I&apos;ll swap them for gentler ones. Sharp or lasting pain: stop and check with a doctor.</p>
                </div>
              )}
            </div>
            <textarea id="workout-notes" rows={3} className={inputCls} placeholder="Anything else for Maya? Energy, period symptoms, what felt good…" value={notes} onChange={(ev) => setNotes(ev.target.value)} />
            {err && <Notice>{err}</Notice>}
            <button type="button" className="text-sm text-muted underline" onClick={() => finish("skipped")} disabled={saving}>I couldn&apos;t train today: mark as skipped</button>
          </div>
        )}
      </div>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-bg/95 px-4 pt-3 backdrop-blur" style={{ paddingBottom: "max(16px, env(safe-area-inset-bottom))" }}>
        <div className="mx-auto flex max-w-xl gap-2">
          {step > 0 && <Button variant="ghost" onClick={() => { setStep(step - 1); setShowHow(false); window.scrollTo(0, 0); }}>Back</Button>}
          {step <= n
            ? <Button full className="min-h-13 text-base" onClick={() => { setStep(step + 1); setShowHow(false); window.scrollTo(0, 0); }}>{step === 0 ? "Start first exercise" : step === n ? "Finish" : "Next exercise"}</Button>
            : <Button full className="min-h-13 text-base" onClick={() => finish("done")} disabled={saving}>{saving ? "Saving…" : "Save workout"}</Button>}
        </div>
      </div>

      {swapFor && intake && (
        <div className="fixed inset-0 z-40 flex flex-col justify-end bg-black/40" onClick={() => setSwapFor(null)}>
          <div className="mx-auto max-h-[80dvh] w-full max-w-xl overflow-y-auto rounded-t-3xl bg-bg p-4" onClick={(ev) => ev.stopPropagation()} style={{ paddingBottom: "max(16px, env(safe-area-inset-bottom))" }}>
            <div className="mb-1 text-lg font-bold">Swap {swapFor.name}</div>
            <p className="mb-3 text-sm text-muted">Same movement, fits your equipment and limits.</p>
            <div className="space-y-2">
              {swapOptions(program.plan, intake, swapFor.exerciseId).map((o) => (
                <div key={o.id} className="flex items-center gap-3 rounded-2xl bg-surface p-3">
                  <ExerciseMedia id={o.id} alt={o.name} size="sm" />
                  <div className="min-w-0 flex-1"><div className="font-semibold">{o.name}</div><div className="text-xs text-muted">{["", "Easier", "Standard", "Harder"][o.tier]}</div></div>
                  <div className="flex flex-col gap-1">
                    <button type="button" onClick={() => swapHere(o.id, false)} className="min-h-9 rounded-lg bg-surface-2 px-3 text-xs font-semibold">Today</button>
                    <button type="button" onClick={() => swapHere(o.id, true)} className="min-h-9 rounded-lg bg-accent px-3 text-xs font-semibold text-accent-ink">Always</button>
                  </div>
                </div>
              ))}
              {swapOptions(program.plan, intake, swapFor.exerciseId).length === 0 && <Notice>No alternatives fit your equipment and limits. Ask Maya for ideas.</Notice>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
