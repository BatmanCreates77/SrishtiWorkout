"use client";
// Live 3D exercise demo (TalktoFit 3D Exercises, MIT). Loads three.js only when the demo is on screen,
// shows her body type (female/male from her profile), auto-rotates, and can show a common mistake.
// Falls back to `fallback` if WebGL or the clip fails.
import { useEffect, useRef, useState, type ReactNode } from "react";
import model3d from "@/data/model3d.json";
import { getLatestIntake } from "@/lib/data";
import { cx } from "./ui";

type Entry = { id: string; shares: number[]; muscles: string[]; mistakes: { id: string; region: string; label: string }[] };
const MAP = model3d as Record<string, Entry>;
export const musclesOf = (id: string) => MAP[id]?.muscles ?? [];
export const mistakesOf = (id: string) => MAP[id]?.mistakes ?? [];
/** Where the 3D model is the same movement with different kit, say how to hold the dumbbell. */
const DEMO_NOTES: Record<string, string> = {
  "3692": "Demo shows the movement without weight: hold one dumbbell at your chest and sit back to the bench.",
  "4742": "Demo shows a kettlebell: rest one dumbbell across your hips instead, upper back on the bench.",
};
export const demoNoteOf = (id: string) => DEMO_NOTES[id];
export const has3D = (id: string) => !!MAP[id];

let sexP: Promise<"female" | "male"> | null = null;
export const bodySex = () => (sexP ??= getLatestIntake().then((i) => (i?.sex === "male" ? "male" : "female") as "female" | "male").catch(() => "female" as const));

type Player = import("@/lib/player3d").ExercisePlayer;

export function Exercise3D({ id, alt, className, fallback }: { id: string; alt: string; className?: string; fallback: ReactNode }) {
  const entry = MAP[id];
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const player = useRef<Player | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "ready" | "failed">("idle");
  const [slow, setSlow] = useState(false);
  const [mistake, setMistake] = useState<string | null>(null);

  // start when the demo scrolls into view
  useEffect(() => {
    const el = wrap.current;
    if (!el || !entry) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setState((s) => (s === "idle" ? "loading" : s)); io.disconnect(); } }, { rootMargin: "200px" });
    io.observe(el);
    return () => io.disconnect();
  }, [entry]);

  useEffect(() => {
    if (state !== "loading" || !entry || !canvas.current) return;
    let alive = true;
    (async () => {
      try {
        const [{ ExercisePlayer }, sex] = await Promise.all([import("@/lib/player3d"), bodySex()]);
        if (!alive || !canvas.current) return;
        const accent = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#c8435a";
        const p = new ExercisePlayer(canvas.current, { data: "/3d", accent, background: null });
        // let vertical swipes scroll the page; horizontal drags still turn the body
        canvas.current.style.touchAction = "pan-y";
        player.current = p;
        await p.load(entry.id, sex, entry.shares);
        if (alive) setState("ready");
      } catch {
        if (alive) setState("failed");
      }
    })();
    return () => { alive = false; player.current?.dispose(); player.current = null; };
  }, [state, entry]);

  useEffect(() => { if (player.current) player.current.speed = slow ? 0.5 : 1; }, [slow, state]);
  useEffect(() => {
    const p = player.current; if (!p || state !== "ready") return;
    const m = entry?.mistakes.find((x) => x.id === mistake);
    p.compare(m ? { id: m.id, region: m.region } : null);
  }, [mistake, state, entry]);

  if (!entry || state === "failed") return <>{fallback}</>;
  return (
    <div className={cx("space-y-2", className)}>
      <div ref={wrap} className="relative aspect-[4/3] w-full overflow-hidden rounded-3xl bg-surface-2">
        <canvas ref={canvas} aria-label={`3D demo: ${alt}`} className="absolute inset-0 h-full w-full" />
        {state !== "ready" && <div className="absolute inset-0 grid place-items-center text-sm text-muted">Loading 3D demo…</div>}
        {state === "ready" && (
          <div className="absolute left-2 top-2 flex gap-1.5">
            <button type="button" onClick={() => setSlow(!slow)} aria-pressed={slow}
              className={cx("rounded-full px-2.5 py-1 text-xs font-semibold shadow-sm", slow ? "bg-accent text-accent-ink" : "bg-bg/85 text-ink")}>{slow ? "Slow ✓" : "Slow"}</button>
          </div>
        )}
        <span className="absolute bottom-1.5 right-2 rounded bg-bg/70 px-1.5 py-0.5 text-[9px] text-muted">3D: TalktoFit (MIT) · drag to turn</span>
      </div>
      {state === "ready" && (
        <div className="space-y-1.5">
          {entry.muscles.length > 0 && <p className="text-xs text-muted">Working: {entry.muscles.join(", ")}</p>}
          {entry.mistakes.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              <span className="self-center text-xs font-semibold text-muted">Common mistakes:</span>
              {entry.mistakes.map((m) => (
                <button key={m.id} type="button" onClick={() => setMistake(mistake === m.id ? null : m.id)} aria-pressed={mistake === m.id}
                  className={cx("min-h-8 rounded-full border px-2.5 text-xs", mistake === m.id ? "border-warn bg-warn-soft text-warn" : "border-line bg-surface")}>
                  {mistake === m.id ? "✕ " : ""}{m.label}
                </button>
              ))}
            </div>
          )}
          {mistake && <p className="text-xs text-warn">Showing the mistake in red. Tap it again to see the correct form.</p>}
        </div>
      )}
    </div>
  );
}
