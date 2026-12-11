// Paradoxical Energy Cell, remodel in the new machine style (docs/models/REMODEL_BRIEF.md).
//
//   node tools/models/paradoxical_energy_cell.build.mjs           write the model, guide and painted texture
//   node tools/models/paradoxical_energy_cell.build.mjs --check   build in memory and run the checks only
//
// Writes only to docs/models/ParadoxicalEnergyCell/ (never the shipped asset pack). The shipped model has no clips
// and its item no states; no Java refers to its node names (grep of src/main/java, 2026-12-10), so names are free.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Rig, hiddenFaces, checkRig, checkJoints, checkHidden, checkCell, report, sizeOf, writePng, drawUvMap, paintRig, clearBoxTexels, rng, blotch, valueNoise, mixLab, KIT_VERSION } from './kit/index.mjs';
import { COPPER, STEEL, CERAMIC, CYAN, PURPLE, ORANGE, wear as baseWear, rivetRun, glow } from './machine-paint.mjs';

const wear = (f, o = {}) => baseWear(f, { mottle: 3.4, ...o });
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'docs/models/ParadoxicalEnergyCell');
const CHECK_ONLY = process.argv.includes('--check');
const NAME = 'paradoxical_energy_cell';
// Hitbox SM_Paradoxical_Energy_Cell, in units about the bottom centre of the cell.
const HITBOX = { min: [-14.5, 0, -13.5], max: [14.5, 45, 14] };
const MATERIALS = { default: '#8a8f9a', steel: '#3b4256', light: '#667192', copper: '#ac5d36', ceramic: '#cfe6e0', glow: '#52f1f5', purple: '#8950d8' };

// ------------------------------------------------------------------ the model
// A tall battery: ceramic insulator feet, an armoured plinth under a rim, a dark core with a purple charge window
// front and back, three copper containment rings (octagons of two crossed boxes), four pale corner rails, a
// heavy head and two terminals, the positive one glowing cyan.
const RING_Y = [17, 24, 31]; // the bottom of each ring, 3 units high
function buildModel() {
  const r = new Rig({ groups: ['Body', 'Core', 'Small'], shading: 'standard', format: 'prop' });
  r.bone('Cell');
  const P = { parent: 'Cell' };
  const foot = { key: 'Foot', group: 'Small', mat: 'ceramic', paired: 'sides' };
  for (const [x, z, n] of [[-10.5, -9, 'Foot_BL'], [10.5, -9, 'Foot_BR'], [-10.5, 9, 'Foot_FL'], [10.5, 9, 'Foot_FR']]) r.box(n, { ...P, from: [x - 3, 0, z - 3], to: [x + 3, 6, z + 3], uv: foot });
  r.box('Plinth', { ...P, from: [-14, 5, -12.5], to: [14, 13, 12.5], uv: { group: 'Body', mat: 'steel' } });
  r.box('Rim', { ...P, from: [-14.5, 12, -13.5], to: [14.5, 15, 13.5], uv: { group: 'Body', mat: 'light' } });
  r.box('Spine', { ...P, from: [-8, 14, -8], to: [8, 37, 8], uv: { group: 'Core', mat: 'steel', paired: 'sides' } });
  r.box('ChargeWindow', { ...P, from: [-5, 16, -9], to: [5, 35, 9], shading: 'fullbright', uv: { group: 'Core', mat: 'purple', paired: 'sides' } });
  RING_Y.forEach((y, i) => {
    r.box(`Ring${i}_A`, { ...P, from: [-9.5, y, -6], to: [9.5, y + 3, 6], uv: { key: 'RingA', group: 'Core', mat: 'copper', paired: 'sides' } });
    r.box(`Ring${i}_B`, { ...P, from: [-6, y, -10], to: [6, y + 3, 10], uv: { key: 'RingB', group: 'Core', mat: 'copper', paired: 'sides' } });
  });
  for (const [x, z, n] of [[-9, -9, 'Rail_BL'], [9, -9, 'Rail_BR'], [-9, 9, 'Rail_FL'], [9, 9, 'Rail_FR']]) r.box(n, { ...P, from: [x - 2, 14, z - 2], to: [x + 2, 37, z + 2], uv: { key: 'Rail', group: 'Body', mat: 'light', paired: 'sides' } });
  r.box('Head', { ...P, from: [-12, 36, -12], to: [12, 41, 12], uv: { group: 'Body', mat: 'steel' } });
  r.box('Terminal_Pos', { ...P, from: [-8.5, 40, -2.5], to: [-3.5, 45, 2.5], shading: 'fullbright', uv: { group: 'Small', mat: 'glow', paired: 'sides' } });
  r.box('Terminal_Neg', { ...P, from: [3.5, 40, -2.5], to: [8.5, 44, 2.5], uv: { group: 'Small', mat: 'ceramic', paired: 'sides' } });
  return r;
}

// ------------------------------------------------------------------ the paint
const each = (f, fn) => { for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) fn(p, q, f.world(p, q)); };
const front = (f) => f.faces.includes('front');

/** Insulator feet: pale ceramic with two ribs, a dark steel shoe at the bottom, sooted low. */
function foot(f) {
  if (f.kind === 'under') return f.fill(STEEL.tone(10));
  f.fill(CERAMIC.tone(f.kind === 'top' ? 82 : 74));
  if (f.kind === 'side') {
    f.seamH(1, 0, f.w, -9, 3);
    f.seamH(3, 0, f.w, -8, 2);
    for (let p = 0; p < f.w; p++) f.put(p, f.h - 1, STEEL.tone(20), 1);
  }
  return f.mottle(1.8, 4);
}

/** The plinth: armoured steel; a recessed service panel on the front with a copper label and status lamps. */
function plinth(f) {
  if (f.kind !== 'side') return f.fill(STEEL.tone(10)).mottle(1, 6);
  f.fill(STEEL.tone(22));
  const pick = rng(f.seed ^ 0x51);
  if (front(f)) {
    // The panel, a little left of centre: a recess (dark gap all round), its own plate, a label and lamps.
    const x0 = 4;
    const w = 17;
    for (let q = 1; q < f.h - 1; q++) for (let p = x0; p < x0 + w; p++) {
      const gap = p === x0 || p === x0 + w - 1 || q === 1 || q === f.h - 2;
      if (gap) f.light(p, q, -13);
      else { f.put(p, q, STEEL.tone(27), 1); if (q === 2) f.light(p, q, 5); }
    }
    for (let p = x0 + 2; p < x0 + 9; p++) for (const q of [3, 4]) { f.put(p, q, COPPER.tone(q === 3 ? 56 : 48), 1); if (q === 4 && p % 2) f.light(p, q, -9); }
    for (const [p, c] of [[x0 + 11, PURPLE], [x0 + 13, PURPLE], [x0 + 15 - 1, CYAN]]) { f.put(p, 4, c, 1); f.light(p, 4, 16); f.light(p, 5, -4); }
    // Corner bindings: lighter straps down both front corners.
    for (let q = 0; q < f.h; q++) for (const p of [0, 1, f.w - 2, f.w - 1]) f.put(p, q, STEEL.tone(40), 1);
    f.rivet(f.w - 2, 2, 2, 0.8, STEEL.tone(54));
  } else {
    const split = Math.round(f.w * (0.3 + pick() * 0.35));
    f.tone((p) => (p < split ? 3 : -3));
    f.seamV(split, 0, f.h, -10, 2);
    rivetRun(f, split + 2, 2, 1, 0, 3, pick, STEEL.tone(46));
    // A vent of slots on the sides, off to one end.
    if (!f.faces.includes('back')) for (let i = 0; i < 3; i++) for (let p = 2; p < 8; p++) { f.light(p, 2 + i * 2, -11); f.light(p, 3 + i * 2, 2); }
  }
  return wear(f, { grime: 9 });
}

/** The rim: thick pale steel; on top, bolts in clumps and the scuffs of the rails standing on it. */
function rim(f) {
  if (f.kind === 'under') return f.fill(STEEL.tone(14));
  f.fill(STEEL.tone(f.kind === 'top' ? 38 : 32));
  const pick = rng(f.seed ^ 0x61);
  if (f.kind === 'top') {
    rivetRun(f, 2, 1, 1, 0, 4, pick, STEEL.tone(54));
    rivetRun(f, f.w - 12, f.h - 3, 1, 0, 3, pick, STEEL.tone(54));
    rivetRun(f, 1, 8, 0, 1, 3, pick, STEEL.tone(54));
    const pa = Math.round(f.w * 0.58);
    f.seamV(pa, 0, f.h, -8, 2);
    f.tone((p) => (p < pa ? 1.5 : -1.5));
  } else if (f.w > 20) {
    rivetRun(f, 3 + Math.floor(pick() * 4), 1, 1, 0, 3, pick, STEEL.tone(50));
  }
  return wear(f, { edge: 9, grime: 5 });
}

/** The core: dark steel with vertical ribs, where it shows between the rings and the window. */
function spine(f) {
  f.fill(STEEL.tone(f.kind === 'side' ? 15 : 12));
  if (f.kind === 'side') for (const p of [3, 7, 12]) f.seamV(p, 0, f.h, -6, 3);
  return wear(f, { scratch: 3, grime: 5, edge: 4 });
}

/** The charge window: paradoxical purple, swirling, bright streaks running up it, the brightest core mid-height. */
function chargeWindow(f) {
  f.fill(PURPLE);
  const n = valueNoise(f.seed ^ 0x71, 3, 5);
  const pale = { L: Math.min(88, PURPLE.L + 22), a: PURPLE.a - 4, b: PURPLE.b + 6 };
  const across = f.w;
  f.tone((p, q) => {
    const d = Math.abs(p + 0.5 - across / 2) / (across / 2);
    return 8 - 14 * d * d + (n(p, q) - 0.5) * 10;
  });
  if (f.kind === 'side') each(f, (p, q) => {
    // Streaks: diagonal runs that wrap, as if the charge flowed both up and down at once.
    if ((p * 2 + q) % 9 === 0 && n(p, q) > 0.4) f.put(p, q, pale, 0.6);
    if ((p * 2 - q + 90) % 11 === 0 && n(p, q) < 0.5) f.put(p, q, CYAN, 0.25);
  });
  return f;
}

/** The rings: copper bands, deep red-brown in shadow, worn near yellow on their top lip, a wire groove. */
function ring(f) {
  f.fill(COPPER.tone(f.kind === 'top' ? 52 : f.kind === 'under' ? 28 : 44));
  if (f.kind === 'side') {
    for (let p = 0; p < f.w; p++) { f.light(p, 0, 7); f.light(p, 1, -5); }
    const tarnish = blotch(f.seed ^ 0x81, 4);
    each(f, (p, q) => { if (tarnish(p, q) > 0.62) f.put(p, q, COPPER.tone(30), 0.55); });
    const pick = rng(f.seed ^ 0x83);
    const cp = 2 + Math.floor(pick() * (f.w - 5)); // a clamp bolt, somewhere along the band
    f.rivet(cp, 1, 2, 0.8, STEEL.tone(48));
  } else if (f.kind === 'top') {
    each(f, (p, q) => { const e = Math.min(p, q, f.w - 1 - p, f.h - 1 - q); if (e === 0) f.light(p, q, 7); });
  }
  return wear(f, { mottle: 3, scratch: 5, grime: 3, edge: 9, scuff: 6 });
}

/** The rails: pale blue steel posts, a seam down them, clamp marks where the rings bear, grime at the foot. */
function rail(f) {
  f.fill(STEEL.tone(f.kind === 'top' ? 50 : 46));
  if (f.kind === 'side') {
    f.seamV(1, 0, f.h, -6, 2);
    each(f, (p, q, w) => {
      if (RING_Y.some((y) => w.y >= y - 1.5 && w.y < y - 0.5)) f.light(p, q, -4);
      if (RING_Y.some((y) => w.y >= y + 3.5 && w.y < y + 4.5)) f.light(p, q, 4);
    });
    f.rivet(1, 1, 2, 0.8, STEEL.tone(58));
    f.rivet(1, f.h - 4, 2, 0.8, STEEL.tone(58));
  }
  return wear(f, { scratch: 5, grime: 7, edge: 7 });
}

/** The head: heavy dark steel; on top, plates and bolts, a copper ring round each terminal; a nameplate in front. */
function head(f) {
  if (f.kind === 'under') return f.fill(STEEL.tone(12)).mottle(1, 6);
  f.fill(STEEL.tone(f.kind === 'top' ? 28 : 22));
  const pick = rng(f.seed ^ 0x91);
  if (f.kind === 'top') {
    const qa = Math.round(f.h * 0.7);
    f.seamH(qa, 0, f.w, -9, 2.5);
    f.tone((p, q) => (q < qa ? 1.5 : -2));
    each(f, (p, q, w) => {
      for (const tx of [-6, 6]) {
        const d = Math.max(Math.abs(w.x - tx), Math.abs(w.z));
        if (d >= 2.5 && d < 3.5) f.put(p, q, COPPER.tone(54), 1);
        if (d >= 3.5 && d < 4.2) f.light(p, q, -8);
      }
    });
    rivetRun(f, 2, 1, 1, 0, 3, pick, STEEL.tone(50));
    rivetRun(f, f.w - 3, f.h - 9, 0, 1, 3, pick, STEEL.tone(50));
    rivetRun(f, 3, qa + 2, 1, 0, 4, pick, STEEL.tone(50));
  } else {
    for (let p = 0; p < f.w; p++) f.light(p, f.h - 1, -6);
    if (front(f)) {
      // A copper nameplate off centre with engraved marks, and a purple charge lamp beside it.
      for (let q = 1; q < 4; q++) for (let p = 5; p < 15; p++) { f.put(p, q, COPPER.tone(q === 1 ? 58 : 50), 1); if (q === 2 && p > 5 && p < 14 && p % 2 === 0) f.light(p, q, -10); }
      for (let p = 5; p < 15; p++) f.light(p, 4, -6);
      f.put(18, 2, PURPLE, 1); f.light(18, 2, 18);
      f.put(20, 2, PURPLE, 1); f.light(20, 2, 12);
    } else rivetRun(f, 2 + Math.floor(pick() * 6), 1, 1, 0, 3, pick, STEEL.tone(46));
  }
  return wear(f, { edge: 9, grime: 4, scratch: 5 });
}

/** The negative terminal: ceramic with ribs, a steel cap on top. */
function negTerminal(f) {
  if (f.kind === 'top') return f.fill(STEEL.tone(46)).mottle(1.5, 3);
  f.fill(CERAMIC.tone(78));
  if (f.kind === 'side') { f.put(0, 0, STEEL.tone(44), 0); for (let p = 0; p < f.w; p++) f.put(p, 0, STEEL.tone(44), 1); f.seamH(1, 0, f.w, -9, 3); f.seamH(3, 0, f.w, -8, 2); }
  return f.mottle(1.5, 4);
}

const BY_ISLAND = {
  Foot: foot, Plinth: plinth, Rim: rim, Spine: spine, ChargeWindow: chargeWindow, RingA: ring, RingB: ring, Rail: rail,
  Head: head, Terminal_Pos: glow(CYAN), Terminal_Neg: negTerminal,
};
const BY_MATERIAL = { default: (f) => wear(f.fill(STEEL.tone(24))) };

// ------------------------------------------------------------------ build, check, write
const problems = [];
const rig = buildModel();
const hidden = hiddenFaces(rig, { loose: /^$/ });
const sheet = rig.unwrap({ gutter: 2, hidden, width: 128 });
const built = checkRig(NAME, rig, sheet);
problems.push(...built.problems);
const joints = checkJoints(NAME, rig, built.model, { anchor: 'Plinth' });
problems.push(...joints.problems, ...checkHidden(NAME, built.model, hidden).problems);
const cell = checkCell(NAME, built.model, { bounds: HITBOX, slack: 0 });
problems.push(...cell.problems);
if (cell.size.max[1] > HITBOX.max[1]) problems.push(`${NAME}: ${cell.size.max[1]} tall, over the hitbox's ${HITBOX.max[1]}`);
const painted = paintRig(rig, { byIsland: BY_ISLAND, byMaterial: BY_MATERIAL, light: 0.6 });
for (const bad of clearBoxTexels(painted)) problems.push(`${NAME}, painted: ${bad} is see-through on a box face`);
const guide = rig.texture(MATERIALS);

console.log(`model kit ${KIT_VERSION}`);
console.log(report(NAME, rig, sheet, built.nodes));
for (const note of [...joints.notes, ...cell.notes]) console.log(note);
const size = sizeOf(built.model, { unitsPerBlock: 32 });
console.log(`${NAME}: ${size.units.map((v) => Math.round(v * 10) / 10).join(' x ')} units, ${size.blocks.join(' x ')} blocks; min ${size.min}, max ${size.max}.`);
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
