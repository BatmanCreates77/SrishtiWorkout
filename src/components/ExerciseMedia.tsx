"use client";
// Exercise demo.
//  - 3D exercises (TalktoFit, MIT): pre-rendered looping clips (public/clips, scripts/build-clips.mjs) that play
//    instantly like a GIF: the correct form (working muscles in teal) and each common mistake (in red, framed on the
//    body part), picked with chips. A "3D" button opens the live, turnable model.
//  - Real video (wger.de, CC BY-SA) where we have one: looping, muted, inline; poster image on small sizes.
//  - Otherwise free-exercise-db start/end photos with a smooth eased crossfade and a hold on each pose (CSS, GPU).
// Both respect prefers-reduced-motion (static first frame).
import Image from "next/image";
import { useEffect, useState } from "react";
import credits from "@/data/video-credits.json";
import { hasDemo } from "@/lib/coach/skill";
import { bodySex, demoNoteOf, Exercise3D, has3D, mistakesOf, musclesOf } from "./Exercise3D";
import { cx } from "./ui";

const VIDEO = credits as Record<string, { author: string; license: string; source: string }>;
export const hasVideo = (id: string) => !!VIDEO[id];

function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const m = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!m) return;
    setReduced(m.matches);
    const on = () => setReduced(m.matches);
    m.addEventListener?.("change", on);
    return () => m.removeEventListener?.("change", on);
  }, []);
  return reduced;
}

type Props = { id: string; alt: string; size?: "sm" | "md" | "lg"; className?: string; flat?: boolean };

export function ExerciseMedia(props: Props) {
  if (!props.flat && has3D(props.id)) return <ClipMedia {...props} />;
  return <FlatMedia {...props} />;
}

function useBodySex() {
  const [sex, setSex] = useState<"female" | "male">("female");
  useEffect(() => { bodySex().then(setSex); }, []);
  return sex;
}

/** Looping pre-rendered 3D clip; "3D" swaps in the live model. Falls back to photos/video if the clip is missing. */
function ClipMedia(props: Props) {
  const { id, alt, size = "lg", className } = props;
  const sex = useBodySex();
  const reduced = useReducedMotion();
  const [live, setLive] = useState(false);
  const [broken, setBroken] = useState(false);
  const [mistake, setMistake] = useState<string | null>(null);
  const flat = <FlatMedia {...props} />;
  if (broken) return flat;
  const base = `/clips/${sex}/${id}`;
  const src = mistake ? `${base}~${mistake}` : base;

  if (size !== "lg") {
    const box = size === "sm" ? "h-14 w-14 rounded-xl" : "aspect-[4/3] w-full rounded-2xl";
    return (
      <div className={cx(box, "relative overflow-hidden bg-[#f3eee9]", className)}>
        <Image src={`${base}.jpg`} alt={alt} fill sizes={size === "sm" ? "56px" : "(max-width: 640px) 50vw, 320px"} unoptimized className="object-cover" onError={() => setBroken(true)} />
      </div>
    );
  }

  const muscles = musclesOf(id);
  const mistakes = mistakesOf(id);
  return (
    <div className={cx("space-y-2", className)}>
      {live ? (
        <div className="relative">
          <Exercise3D id={id} alt={alt} fallback={flat} />
          <button type="button" onClick={() => setLive(false)} className="absolute right-2 top-2 rounded-full bg-bg/85 px-2.5 py-1 text-xs font-semibold text-ink shadow-sm">▶ Clip</button>
        </div>
      ) : (
        <>
          <div className="relative aspect-[4/3] w-full overflow-hidden rounded-3xl bg-[#f3eee9]">
            {reduced
              ? <Image src={`${src}.jpg`} alt={alt} fill sizes="(max-width: 640px) 100vw, 640px" unoptimized className="object-cover" onError={() => setBroken(true)} />
              : <video key={src} src={`${src}.mp4`} poster={`${src}.jpg`} autoPlay muted loop playsInline preload="auto" aria-label={`Demo: ${alt}${mistake ? " (wrong form)" : ""}`}
                  onError={() => (mistake ? setMistake(null) : setBroken(true))} className="absolute inset-0 h-full w-full object-cover" />}
            <span className={cx("absolute left-2 top-2 rounded-full px-2.5 py-1 text-xs font-bold shadow-sm", mistake ? "bg-[#e5342a] text-white" : "bg-[#1f9e8a] text-white")}>
              {mistake ? "✕ Wrong form" : "✓ Correct form"}
            </span>
            <button type="button" onClick={() => setLive(true)} className="absolute right-2 top-2 rounded-full bg-white/90 px-2.5 py-1 text-xs font-semibold text-[#2a2420] shadow-sm">3D ⟳</button>
            <span className="absolute bottom-1.5 right-2 rounded bg-white/70 px-1.5 py-0.5 text-[9px] text-[#6b625b]">3D model: TalktoFit (MIT)</span>
          </div>
          {mistakes.length > 0 && (
            <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5">
              <button type="button" onClick={() => setMistake(null)} aria-pressed={!mistake}
                className={cx("min-h-9 shrink-0 rounded-full border px-3 text-xs font-semibold", !mistake ? "border-[#1f9e8a] bg-[#1f9e8a] text-white" : "border-line bg-surface")}>✓ Correct form</button>
              {mistakes.map((m) => (
                <button key={m.id} type="button" onClick={() => setMistake(m.id)} aria-pressed={mistake === m.id}
                  className={cx("min-h-9 shrink-0 rounded-full border px-3 text-xs font-semibold", mistake === m.id ? "border-[#e5342a] bg-[#e5342a] text-white" : "border-line bg-surface")}>✕ {m.label}</button>
              ))}
            </div>
          )}
          {demoNoteOf(id) && <p className="rounded-xl bg-surface-2 px-3 py-2 text-xs font-medium">{demoNoteOf(id)}</p>}
          <p className="text-xs text-muted">
            {mistake ? "Red shows what goes wrong. Tap ✓ Correct form to compare." : muscles.length ? `Working: ${muscles.join(", ")} (teal).` : ""}
          </p>
        </>
      )}
    </div>
  );
}

function FlatMedia({ id, alt, size = "lg", className }: { id: string; alt: string; size?: "sm" | "md" | "lg"; className?: string }) {
  const reduced = useReducedMotion();
  const animate = size !== "sm" && !reduced;
  const video = VIDEO[id];
  const box = { sm: "h-14 w-14 rounded-xl", md: "aspect-[4/3] w-full rounded-2xl", lg: "aspect-[4/3] w-full rounded-3xl" }[size];

  if (video && size === "lg") {
    return (
      <div className={cx("relative aspect-video w-full overflow-hidden rounded-3xl bg-black", className)}>
        {reduced
          ? <Image src={`/video/${id}.jpg`} alt={alt} fill sizes="(max-width: 640px) 100vw, 640px" unoptimized className="object-cover" />
          : <video key={id} src={`/video/${id}.mp4`} poster={`/video/${id}.jpg`} autoPlay muted loop playsInline preload="auto" aria-label={alt} className="absolute inset-0 h-full w-full object-cover" />}
        <a href={video.source} target="_blank" rel="noreferrer" className="absolute bottom-1.5 right-2 rounded bg-black/45 px-1.5 py-0.5 text-[9px] text-white/85">
          Video: {video.author} · wger · {video.license}
        </a>
      </div>
    );
  }
  if (video) {
    return (
      <div className={cx(box, "relative overflow-hidden bg-black", className)}>
        <Image src={`/video/${id}.jpg`} alt={alt} fill sizes={size === "sm" ? "56px" : "(max-width: 640px) 50vw, 320px"} unoptimized className="object-cover" />
      </div>
    );
  }
  if (!hasDemo(id)) {
    return (
      <div className={cx(box, "grid place-items-center bg-surface-2 text-center text-muted", className)} aria-label={alt}>
        <svg viewBox="0 0 24 24" className={size === "sm" ? "h-6 w-6" : "h-10 w-10"} fill="none" stroke="currentColor" strokeWidth={1.6}><path d="M6 9v6M18 9v6M3 11v2M21 11v2M6 12h12" strokeLinecap="round" /></svg>
      </div>
    );
  }
  const sizes = size === "sm" ? "56px" : "(max-width: 640px) 100vw, 640px";
  return (
    <div className={cx(box, "relative overflow-hidden bg-white", className)}>
      <Image src={`/demo/${id}/0.jpg`} alt={alt} fill sizes={sizes} unoptimized priority={size === "lg"} className="object-contain" />
      {animate && <Image src={`/demo/${id}/1.jpg`} alt="" fill sizes={sizes} unoptimized className="demo-swap object-contain" />}
    </div>
  );
}
