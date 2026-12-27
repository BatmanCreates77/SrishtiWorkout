#!/usr/bin/env node
// Maintainer script (not part of the hosted build): copy the 3D demos we use from a checkout of
// TalktoFit 3D Exercises (MIT, github.com/cihataykas/talktofit-3d-exercises) into public/3d/.
//   node scripts/build-3d.mjs <path-to-talktofit-checkout>
// Only the clips listed in coach-skill/content/model3d-map.json are copied, with the rigs, skins and
// equipment those clips need, and both licence files (the gym3d licence must ship with its meshes).
import fs from "node:fs";
import path from "node:path";

const src = process.argv[2];
if (!src || !fs.existsSync(path.join(src, "data/catalog.json"))) { console.error("usage: node scripts/build-3d.mjs <talktofit checkout>"); process.exit(1); }
const map = JSON.parse(fs.readFileSync("coach-skill/content/model3d-map.json", "utf8")).map;
const catalog = JSON.parse(fs.readFileSync(path.join(src, "data/catalog.json"), "utf8"));
const out = "public/3d";
fs.rmSync(out, { recursive: true, force: true });
for (const d of ["clips", "rigs", "equipment", "skins"]) fs.mkdirSync(path.join(out, d), { recursive: true });
const copy = (rel) => fs.copyFileSync(path.join(src, "data", rel), path.join(out, rel));

function header(file) {
  const buf = fs.readFileSync(file);
  if (buf.toString("latin1", 0, 4) !== "TTF1") throw new Error(`${file}: not a TTF1 clip`);
  const start = buf.readUInt32LE(4);
  return JSON.parse(buf.toString("utf8", 8, start).trim());
}

const rigs = new Set(), gear = new Set(), used = new Set(Object.values(map));
for (const id of used) {
  for (const sex of ["female", "male"]) {
    const rel = `clips/${id}-${sex}.bin`;
    copy(rel);
    const h = header(path.join(src, "data", rel));
    rigs.add(h.rig);
    for (const g of [h.prop, h.stationary, ...(h.pieces ?? []).map((p) => p[0]), ...(h.rigid ?? [])]) if (g) gear.add(g);
  }
}
for (const r of rigs) for (const ext of ["json", "bin"]) copy(`rigs/${r}.${ext}`);
for (const g of gear) for (const ext of ["json", "bin"]) copy(`equipment/${g}.${ext}`);
for (const s of ["female", "male"]) copy(`skins/${s}.jpg`);
fs.copyFileSync(path.join(src, "LICENSE"), path.join(out, "LICENSE-talktofit.txt"));
const gymLicense = path.join(src, "data/equipment/gym3d-LICENSE.txt");
if (fs.existsSync(gymLicense)) fs.copyFileSync(gymLicense, path.join(out, "equipment/gym3d-LICENSE.txt"));

// openGym id -> { id, shares, muscles, mistakes } for the app (shares = how hard each highlighted muscle works)
const byId = Object.fromEntries(catalog.map((c) => [c.id, c]));
const app = Object.fromEntries(Object.entries(map).map(([og, id]) => [og, {
  id, shares: (byId[id]?.muscles ?? []).map((m) => m.share), muscles: (byId[id]?.muscles ?? []).map((m) => m.name),
  mistakes: (byId[id]?.mistakes ?? []).map((m) => ({ id: m.id, region: m.region, label: m.label })),
}]));
fs.writeFileSync("src/data/model3d.json", JSON.stringify(app));
const size = (d) => fs.readdirSync(d, { recursive: true }).reduce((t, f) => { const p = path.join(d, String(f)); return t + (fs.statSync(p).isFile() ? fs.statSync(p).size : 0); }, 0);
console.log(`✓ 3D: ${used.size} clips ×2 bodies, ${rigs.size} rigs, ${gear.size} equipment, ${(size(out) / 1048576).toFixed(1)} MB`);
