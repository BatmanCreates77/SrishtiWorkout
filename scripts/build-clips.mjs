// Pre-renders every 3D exercise (src/data/model3d.json) into a short looping MP4 + poster JPG, so the app
// can show a "GIF" that plays instantly on any phone (the live 3D stays available behind a button).
// Each common mistake gets its own clip too (wrong form in red, framed on the body part).
//   node scripts/build-clips.mjs [--mistakes-only] [ogId ...]   (needs ffmpeg and the pre-installed Playwright Chromium)
// Output: public/clips/{female,male}/<openGym id>.{mp4,jpg} and <openGym id>~<mistake id>.{mp4,jpg}
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { createRequire } from "node:module";
import { build } from "esbuild";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const ROOT = new URL("..", import.meta.url).pathname;
const BG = "#f3eee9"; // fixed light card colour (the clip card keeps it in dark mode too)
const ACCENT = "#1f9e8a"; // teal for working muscles, so red only ever means a mistake
const W = 640, H = 480;

const map = JSON.parse(readFileSync(join(ROOT, "src/data/model3d.json"), "utf8"));
const args = process.argv.slice(2);
const mistakesOnly = args.includes("--mistakes-only");
const only = args.filter((a) => !a.startsWith("--"));
const [shard, shards] = (args.find((a) => a.startsWith("--shard="))?.slice(8) ?? "0/1").split("/").map(Number);
const ids = Object.keys(map).filter((k) => !only.length || only.includes(k)).filter((_, i) => i % shards === shard);

const work = mkdtempSync(join(tmpdir(), "clips-"));
await build({ entryPoints: [join(ROOT, "scripts/clips/harness.ts")], bundle: true, format: "iife", outfile: join(work, "bundle.js"), logLevel: "warning" });
writeFileSync(join(work, "index.html"), `<!doctype html><body style="margin:0"><canvas id="c" style="width:${W}px;height:${H}px;display:block"></canvas><script src="/bundle.js"></script>`);

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json" };
const server = createServer((req, res) => {
  const url = decodeURIComponent(req.url.split("?")[0]);
  const file = url.startsWith("/3d/") ? join(ROOT, "public", url) : join(work, url === "/" ? "index.html" : url);
  if (!file.startsWith(ROOT) && !file.startsWith(work)) { res.writeHead(403).end(); return; }
  if (!existsSync(file)) { res.writeHead(404).end(); return; }
  res.writeHead(200, { "Content-Type": TYPES[extname(file)] ?? "application/octet-stream" }).end(readFileSync(file));
}).listen(0);
const port = server.address().port;

const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1, reducedMotion: "reduce" });
page.on("pageerror", (e) => console.error("page error:", e.message));

let done = 0;
for (const og of ids) {
  const e = map[og];
  const variants = [...(mistakesOnly ? [] : [null]), ...e.mistakes];
  for (const sex of ["female", "male"]) for (const m of variants) {
    const name = m ? `${og}~${m.id}` : og;
    await page.goto(`http://localhost:${port}/`);
    let out;
    try { out = await page.evaluate(([id, sex, shares, bg, accent, mistake]) => window.renderClip(id, sex, shares, bg, accent, mistake), [e.id, sex, e.shares, BG, ACCENT, m ? { id: m.id, region: m.region } : undefined]); }
    catch (err) { console.error(`✗ ${name} ${e.id} ${sex}: ${err.message.split("\n")[0]}`); continue; }
    const dir = join(work, `${name}-${sex}`); mkdirSync(dir, { recursive: true });
    out.frames.forEach((d, i) => writeFileSync(join(dir, `${String(i).padStart(4, "0")}.png`), Buffer.from(d.split(",")[1], "base64")));
    const dest = join(ROOT, "public/clips", sex); mkdirSync(dest, { recursive: true });
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", String(out.fps), "-i", join(dir, "%04d.png"),
      "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "27", "-preset", "slow", "-movflags", "+faststart", "-an", join(dest, `${name}.mp4`)]);
    // poster: the middle of the movement (usually the hardest position) reads best as a still
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", join(dir, `${String(Math.floor(out.frames.length / 2)).padStart(4, "0")}.png`), "-q:v", "4", join(dest, `${name}.jpg`)]);
    rmSync(dir, { recursive: true });
  }
  done++;
  if (done % 10 === 0) console.log(`${done}/${ids.length}`);
}
await browser.close();
server.close();
rmSync(work, { recursive: true });
console.log(`Rendered ${done} exercises into public/clips`);
