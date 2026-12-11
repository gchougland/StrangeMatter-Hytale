// Resonant Charging Station, remodel in the new chunky style (brief: docs/models/REMODEL_BRIEF.md).
//
//   node tools/models/resonant_charging_station.build.mjs           write the model, guide and painted textures
//   node tools/models/resonant_charging_station.build.mjs --check   build in memory and run the checks only
//
// Writes only to docs/models/ResonantChargingStation/ (never the shipped asset pack).
//
// Animated node names, kept from resonant_charging_station_working.blockyanim (the clip flickers them by
// shapeStretch in x, about their centres):
//   ClampLight_16, ClampLight_21          the cyan lamps on the front of the left (-X) and right (+X) clamps
//   StoredCharge_25, _26, _27             the three cyan charge bars in the tower's window, bottom to top
// Each is a box, unturned, stretch 1 at rest. No Java refers to any node name of this model (grep, 2026-12-10).
//
// Java (GadgetDockDisplays.spawn) sets the docked gadget at x 0, z +4 units, its base at y 11.8, up to 18.5
// units across: the bed stays below that (rails' tops at 11.5) and the tower and clamps stay where the shipped
// ones are.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Rig, hiddenFaces, checkRig, checkJoints, checkHidden, checkCell, report, sizeOf, writePng, drawUvMap, paintRig, clearBoxTexels, rng, blotch, valueNoise, KIT_VERSION } from './kit/index.mjs';
import { COPPER, STEEL, CERAMIC, CYAN, ORANGE, wear, rivetRun, glow } from './machine-paint.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'docs/models/ResonantChargingStation');
const CLIP = path.join(ROOT, 'src/main/resources/Common/Blocks/StrangeMatter/resonant_charging_station_working.blockyanim');
const CHECK_ONLY = process.argv.includes('--check');
const NAME = 'resonant_charging_station';

const LIGHTS = [{ name: 'ClampLight_16', side: -1 }, { name: 'ClampLight_21', side: 1 }];
const CHARGES = [['StoredCharge_25', 12.5], ['StoredCharge_26', 15.25], ['StoredCharge_27', 18]]; // bottoms, 2 tall, gaps of 0.75 so the three read apart
const ANIMATED = /^(ClampLight_|StoredCharge_)/;
const MATERIALS = { default: '#8a8f9a', steel: '#3b4256', light: '#667192', copper: '#ac5d36', ceramic: '#cfe6e0', glow: '#52f1f5' };

// ------------------------------------------------------------------ the model
// Block model: 32 units a block, origin at the bottom centre of the cell, front +Z (the gauge). Hitbox:
// x -14.6..14.7, z -15.4..16, y 0..24. Every part runs into what it stands on.
function buildModel() {
  const r = new Rig({ groups: ['Body', 'Tower', 'Small'], shading: 'standard', format: 'prop' });
  r.bone('Station');
  const P = { parent: 'Station' };
  const foot = { key: 'Foot', group: 'Small', mat: 'steel', paired: 'sides' };
  for (const [x, z, n] of [[-9.5, -9.5, 'Foot_BL'], [9.5, -9.5, 'Foot_BR'], [-9.5, 9.5, 'Foot_FL'], [9.5, 9.5, 'Foot_FR']]) r.box(n, { ...P, from: [x - 3, 0, z - 3], to: [x + 3, 4, z + 3], uv: foot });
  r.box('Base', { ...P, from: [-14, 3, -14], to: [14, 8, 14], uv: { group: 'Body', mat: 'steel' } });
  r.box('Instrument', { ...P, from: [-6, 4, 13], to: [6, 10, 16], uv: { group: 'Small', mat: 'steel', paired: 'sides' } });
  r.box('Deck', { ...P, from: [-12, 7, -12], to: [12, 10, 13], uv: { group: 'Body', mat: 'ceramic' } });
  for (const s of [-1, 1]) {
    const tag = s < 0 ? 'L' : 'R';
    const xs = (a, b) => (s < 0 ? [-b, -a] : [a, b]);
    const [rx0, rx1] = xs(7, 11);
    r.box(`${tag}_GuideRail`, { ...P, from: [rx0, 8.5, -8], to: [rx1, 11.5, 10], uv: { key: 'Rail', group: 'Small', mat: 'light', paired: 'sides' } });
    const [cx0, cx1] = xs(6.5, 11.5);
    r.box(`${tag}_Clamp`, { ...P, from: [cx0, 10, -8.5], to: [cx1, 16, -2.5], uv: { key: 'Clamp', group: 'Small', mat: 'ceramic', paired: 'sides' } });
    const [lx0, lx1] = xs(7.5, 10.5);
    r.box(LIGHTS.find((l) => l.side === s).name, { ...P, from: [lx0, 12, -3.5], to: [lx1, 14, -1.5], shading: 'fullbright', uv: { key: 'Lamp', group: 'Small', mat: 'glow', paired: true } });
  }
  r.box('PowerTower', { ...P, from: [-6, 7, -13], to: [6, 21, -6], uv: { group: 'Tower', mat: 'steel', paired: false } });
  r.box('PowerTowerTop', { ...P, from: [-7, 20, -14], to: [7, 23, -5], uv: { group: 'Tower', mat: 'light' } });
  for (const [n, y] of CHARGES) r.box(n, { ...P, from: [-2.5, y, -7], to: [2.5, y + 2, -5], shading: 'fullbright', uv: { key: 'Charge', group: 'Small', mat: 'glow', paired: true } });
  return r;
}

// ------------------------------------------------------------------ the paint
const W = (f, p, q) => f.world(p, q);
function decal(f, test, fn) {
  for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) { const w = W(f, p, q); if (w && test(w)) fn(p, q, w); }
}

/** The base: armoured blue steel; vents on the sides, a copper conduit socket at the back, bindings at the front corners. */
function base(f) {
  if (f.kind !== 'side') return f.fill(STEEL.tone(f.kind === 'top' ? 26 : 10)).mottle(1, 6);
  f.fill(STEEL.tone(21));
  const pick = rng(f.seed ^ 0x51);
  const front = f.faces.includes('front');
  const back = f.faces.includes('back');
  decal(f, (w) => w.z > 10.5 && Math.abs(w.x) > 11, (p, q, w) => {
    f.put(p, q, STEEL.tone(44), 1);
    if (Math.abs(Math.abs(w.x) - 11) < 0.6 || Math.abs(w.z - 10.5) < 0.6) f.light(p, q, -8);
  });
  if (back) {
    // The conduit socket: a dark port with a copper contact, off centre, lit on its top edge.
    decal(f, (w) => Math.abs(w.x - 2) < 4 && w.y >= 4 && w.y < 7, (p, q, w) => {
      f.put(p, q, STEEL.tone(10), 1);
      if (Math.abs(w.x - 2) < 2 && w.y >= 4.5 && w.y < 6) f.put(p, q, COPPER.tone(52), 1);
    });
    decal(f, (w) => Math.abs(w.x - 2) < 4 && w.y >= 7 && w.y < 8, (p, q) => f.light(p, q, 6));
    rivetRun(f, f.w - 6, 1, 1, 0, 2, pick, STEEL.tone(46));
  } else if (!front) {
    // Vent slots: one short run, a different place on each side.
    const p0 = 3 + Math.floor(pick() * (f.w - 14));
    for (let p = p0; p < p0 + 9; p++) { f.light(p, 1, -12); f.light(p, 2, 3); f.light(p, 3, -12); }
    f.seamV(Math.round(f.w * (0.6 + pick() * 0.15)), 0, f.h, -9, 2);
  } else {
    rivetRun(f, 1, 1, 1, 0, 2, pick, STEEL.tone(46));
  }
  return wear(f, { grime: 8, edge: 8 });
}

/** The ceramic deck: mint glaze; on top a dark charging bed with two copper contact strips, chipped where the clamps sit. */
function deck(f) {
  if (f.kind === 'under') return f.fill(CERAMIC.tone(42)).mottle(1, 5);
  f.fill(CERAMIC.tone(f.kind === 'top' ? 82 : 74));
  if (f.kind === 'top') {
    decal(f, (w) => Math.abs(w.x) < 6 && w.z > -6 && w.z < 11, (p, q, w) => {
      f.put(p, q, STEEL.tone(14), 1);
      if (w.z > 10) f.light(p, q, 6); // the lit far lip
      if (Math.abs(Math.abs(w.x) - 4.5) < 0.6 && w.z > -4 && w.z < 9) f.put(p, q, COPPER.tone(52), 1); // contacts
      if (Math.abs(w.x) < 3 && Math.abs(w.z - 2) < 0.6) f.light(p, q, 4); // a worn line across the bed
    });
    decal(f, (w) => Math.abs(w.x) < 7 && (Math.abs(w.x) >= 6 || w.z <= -6 || w.z >= 11) && w.z > -7 && w.z < 12, (p, q) => f.light(p, q, -10)); // the bed's shadow line
    // Chips and grime in the glaze.
    const chip = valueNoise(f.seed ^ 0x13, 3);
    for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) if (chip(p, q) > 0.8) f.light(p, q, -7);
  } else {
    for (let p = 0; p < f.w; p++) f.light(p, f.h - 1, -6);
  }
  return wear(f, { mottle: 2, scratch: 3, grime: 6, edge: 6 });
}

/** The gauge housing: steel; its face a dark glass with an orange charge bar and a cyan tick, a lit brow. */
function instrument(f) {
  f.fill(STEEL.tone(f.kind === 'top' ? 32 : 22));
  if (f.faces.includes('front') && f.w >= 10) {
    for (let p = 0; p < f.w; p++) { f.light(p, 0, 7); f.light(p, 1, 2); }
    for (let q = 2; q < 5; q++) for (let p = 2; p < f.w - 2; p++) {
      f.put(p, q, STEEL.tone(8), 1);
      if (q === 3 && p >= 3 && p < 7) { f.put(p, q, ORANGE, 1); f.light(p, q, 8); }
      if (q === 3 && p >= 7 && p < f.w - 3) { f.put(p, q, CYAN, 0.9); f.light(p, q, 6); }
    }
    for (let p = 2; p < f.w - 2; p++) f.light(p, 5, -6);
    f.rivet(0, 4, 2, 0.8, STEEL.tone(46));
  }
  return wear(f, { scratch: 3, grime: 4, edge: 7 });
}

/** Guide rails: pale steel with a groove along the top and a worn bright edge. */
function rail(f) {
  f.fill(STEEL.tone(f.kind === 'top' ? 46 : 38));
  if (f.kind === 'top') for (let q = 0; q < f.h; q++) { f.light(Math.floor(f.w / 2), q, -9); f.light(Math.floor(f.w / 2) + 1, q, 3); }
  if (f.kind === 'side' && f.w > 10) { f.rivet(2, 1, 2, 0.8, STEEL.tone(56)); f.rivet(f.w - 5, 1, 2, 0.8, STEEL.tone(56)); }
  return wear(f, { scratch: 5, grime: 3, edge: 8 });
}

/** The clamps: mint ceramic blocks under a navy steel cap (painted), two ribs, a dark socket round the lamp. */
function clamp(f) {
  if (f.kind === 'top') {
    f.fill(STEEL.tone(24));
    for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) { const e = Math.min(p, q, f.w - 1 - p, f.h - 1 - q); if (e === 0) f.light(p, q, 7); }
    f.rivet(1, 1, 2, 0.8, STEEL.tone(46));
    return wear(f, { scratch: 0, grime: 3, edge: 6 });
  }
  f.fill(CERAMIC.tone(f.kind === 'under' ? 50 : 78));
  if (f.kind === 'side') {
    for (let p = 0; p < f.w; p++) { f.put(p, 0, STEEL.tone(26), 1); f.light(p, 0, 5); f.put(p, 1, STEEL.tone(22), 1); f.light(p, 2, -8); }
    f.seamH(f.h - 2, 0, f.w, -8, 2);
    decal(f, (w) => w.z > -3 && w.y >= 11.5 && w.y < 14.5 && Math.abs(Math.abs(w.x) - 9) < 2, (p, q) => f.light(p, q, -14)); // lamp socket
  }
  return f.mottle(1.5, 4);
}

/** The tower: dark steel; its front a recessed window round the charge bars with copper leads either side; plated back. */
function tower(f) {
  if (f.kind !== 'side') return f.fill(STEEL.tone(14)).mottle(1, 5);
  f.fill(STEEL.tone(19));
  const pick = rng(f.seed ^ 0x71);
  if (f.faces.includes('front')) {
    decal(f, (w) => Math.abs(w.x) < 3.5 && w.y >= 12 && w.y < 20.5, (p, q, w) => {
      f.put(p, q, STEEL.tone(9), 1);
      if (w.y < 13) f.light(p, q, -4);
    });
    decal(f, (w) => Math.abs(w.x) < 4.5 && w.y >= 20.5 && w.y < 21, (p, q) => f.light(p, q, 6));
    decal(f, (w) => Math.abs(Math.abs(w.x) - 5) < 0.6 && w.y >= 10 && w.y < 20, (p, q) => { f.put(p, q, COPPER.tone(50), 1); f.light(p, q, 3); });
    decal(f, (w) => Math.abs(w.x) < 4 && w.y >= 8 && w.y < 10.5, (p, q, w) => { if (Math.round(w.x * 2) % 3 === 0) f.light(p, q, -10); });
  } else {
    // A bolted plate, set off centre, its seam lit on top.
    const x0 = 2 + Math.floor(pick() * 2);
    for (let q = 2; q < f.h - 2; q++) for (let p = x0; p < f.w - 2; p++) {
      const e = q === 2 || q === f.h - 3 || p === x0 || p === f.w - 3;
      if (e) f.light(p, q, q === 2 ? 5 : -8); else f.put(p, q, STEEL.tone(23), 1);
    }
    if (f.w >= 10) { f.rivet(x0 + 1, 3, 2, 0.8, STEEL.tone(46)); f.rivet(f.w - 5, f.h - 6, 2, 0.8, STEEL.tone(46)); }
  }
  return wear(f, { scratch: 4, grime: 5, edge: 6 });
}

/** The tower's cap: thick pale steel, a seam and a rivet clump on top. */
function towerTop(f) {
  if (f.kind === 'under') return f.fill(STEEL.tone(14)).mottle(1, 6);
  f.fill(STEEL.tone(f.kind === 'top' ? 40 : 33));
  const pick = rng(f.seed ^ 0x61);
  if (f.kind === 'top') {
    f.seamV(Math.round(f.w * 0.62), 0, f.h, -9, 2);
    rivetRun(f, 2, 2, 1, 0, 2, pick, STEEL.tone(54));
  }
  return wear(f, { edge: 9, grime: 4, scratch: 5 });
}

const foot = (f) => wear(f.fill(STEEL.tone(f.kind === 'top' ? 20 : 15)), { edge: 9, scratch: 0, grime: 4 });

const BY_ISLAND = { Foot: foot, Base: base, Instrument: instrument, Deck: deck, Rail: rail, Clamp: clamp, PowerTower: tower, PowerTowerTop: towerTop, Lamp: glow(CYAN), Charge: glow(CYAN) };
const BY_MATERIAL = { default: (f) => wear(f.fill(STEEL.tone(24))) };

// ------------------------------------------------------------------ build, check, write
const problems = [];
const rig = buildModel();
const hidden = hiddenFaces(rig, { loose: ANIMATED });
const sheet = rig.unwrap({ gutter: 2, hidden, width: 128 });
const built = checkRig(NAME, rig, sheet);
problems.push(...built.problems);
const joints = checkJoints(NAME, rig, built.model, { anchor: 'Base' });
problems.push(...joints.problems, ...checkHidden(NAME, built.model, hidden).problems);
// The hitbox, not just the cell.
const cell = checkCell(NAME, built.model, { bounds: { min: [-14.6, 0, -15.4], max: [14.7, 24, 16] }, slack: 0 });
problems.push(...cell.problems);
const painted = paintRig(rig, { byIsland: BY_ISLAND, byMaterial: BY_MATERIAL, light: 0.6 });
for (const bad of clearBoxTexels(painted)) problems.push(`${NAME}, painted: ${bad} is see-through on a box face`);
const guide = rig.texture(MATERIALS);

const clip = JSON.parse(fs.readFileSync(CLIP, 'utf8'));
const names = new Set();
(function walk(ns) { for (const n of ns) { names.add(n.name); walk(n.children || []); } })(built.model.nodes);
for (const k of Object.keys(clip.nodeAnimations)) if (!names.has(k)) problems.push(`${NAME}: the working clip moves "${k}", which no node is called`);

console.log(`model kit ${KIT_VERSION}`);
console.log(report(NAME, rig, sheet, built.nodes));
for (const note of [...joints.notes, ...cell.notes]) console.log(note);
const size = sizeOf(built.model, { unitsPerBlock: 32 });
console.log(`${NAME}: ${size.units.map((v) => Math.round(v * 10) / 10).join(' x ')} units, from [${size.min}] to [${size.max}].`);
console.log(`clip nodes kept: ${Object.keys(clip.nodeAnimations).join(', ')}`);
if (problems.length) {
  console.error(`\n${problems.length} problem(s):\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
if (CHECK_ONLY) { console.log('\nChecks passed (nothing written).'); process.exit(0); }
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, `${NAME}.blockymodel`), JSON.stringify(built.model, null, 2) + '\n');
writePng(path.join(OUT, `${NAME}_guide.png`), sheet.width, sheet.height, guide);
writePng(path.join(OUT, `${NAME}_painted.png`), painted.width, painted.height, painted.rgba);
const map = drawUvMap(sheet, guide);
writePng(path.join(OUT, `${NAME}_uv_map.png`), map.width, map.height, map.rgba);
console.log(`\nWritten to ${path.relative(ROOT, OUT)}.`);
