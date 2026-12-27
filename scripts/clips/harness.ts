// Bundled by scripts/build-clips.mjs and run in headless Chromium: renders every frame of one
// TalktoFit clip (src/lib/player3d) to PNG data URLs, one full repetition at the clip's own speed,
// either the correct form or one common mistake.
import { ExercisePlayer } from "../../src/lib/player3d/index";

type Out = { fps: number; frames: string[] };
declare global { interface Window { renderClip: (id: string, sex: "female" | "male", shares: number[], bg: string, accent: string, mistake?: { id: string; region: string }) => Promise<Out> } }

window.renderClip = async (id, sex, shares, bg, accent, mistake) => {
  const c = document.getElementById("c") as HTMLCanvasElement;
  const p = new ExercisePlayer(c, { data: "/3d", accent, background: bg });
  await p.load(id, sex, shares);
  p.pause();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const q = p as any;
  q.controls.autoRotate = false;
  // a mistake: the wrong form in red, framed on the body part (the page runs with reduced motion, so it switches at once)
  if (mistake) p.compare(mistake, true);
  await new Promise((r) => setTimeout(r, 1200)); // let the camera settle on its home view
  const frames: string[] = [];
  for (let i = 0; i < p.frames; i++) {
    p.seek(i);
    q.renderer.render(q.scene, q.camera);
    frames.push(c.toDataURL("image/png"));
  }
  const fps = p.fps;
  p.dispose();
  return { fps, frames };
};
