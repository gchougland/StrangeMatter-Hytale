// Levitation Pad, remodel in the new chunky style (brief: docs/models/REMODEL_BRIEF.md).
//
//   node tools/models/levitation_pad.build.mjs           write the model, guide and painted textures
//   node tools/models/levitation_pad.build.mjs --check   build in memory and run the checks only
//
// Writes only to docs/models/LevitationPad/ (never the shipped asset pack). The pad has no clip and no Java refers
// to its node names (grep of src/main/java, 2026-12-10), so names are free; levitation_plate and levitation_rune
// are kept for the plate and the rune ring.
//
// The rune ring: the shipped pad is twelve turned slivers. Here it is one fullbright slab let into the plate, a
// half a unit proud, tucked under the corner coils, its top painted with the purple ring and twelve rune breaks on a dark ground (paint on a 'standard'
// face would not glow).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Rig, hiddenFaces, checkRig, checkJoints, checkHidden, checkCell, report, sizeOf, writePng, drawUvMap, paintRig, clearBoxTexels, rng, blotch, valueNoise, hexLab, KIT_VERSION } from './kit/index.mjs';
import { COPPER, STEEL, CYAN, PURPLE, wear, rivetRun, glow } from './machine-paint.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'docs/models/LevitationPad');
const CHECK_ONLY = process.argv.includes('--check');
const NAME = 'levitation_pad';
const MATERIALS = { default: '#8a8f9a', steel: '#3b4256', light: '#667192', copper: '#ac5d36', glow: '#52f1f5', purple: '#8950d8' };
const RING = { r0: 7.4, r1: 10.2 }; // the purple band, in units from the centre

// ------------------------------------------------------------------ the model
// Block model: 32 units a block, origin at the bottom centre of the cell, front +Z. Hitbox: x -14.5..14.5,
// z -14..14, y 0..13.5. Every part runs into what it stands on.
const CORNERS = [[-1, -1, 'BL'], [1, -1, 'BR'], [-1, 1, 'FL'], [1, 1, 'FR']];

function buildModel() {
  const r = new Rig({ groups: ['Body', 'Top', 'Small'], shading: 'standard', format: 'prop' });
  r.bone('Pad');
  const P = { parent: 'Pad' };
  for (const [sx, sz, t] of CORNERS) r.box(`Foot_${t}`, { ...P, from: [sx * 9.5 - 3, 0, sz * 8.5 - 3], to: [sx * 9.5 + 3, 5, sz * 8.5 + 3], uv: { key: 'Foot', group: 'Small', mat: 'steel', paired: 'sides' } });
  r.box('Body', { ...P, from: [-13, 4, -12], to: [13, 9, 12], uv: { group: 'Body', mat: 'steel' } });
  r.box('levitation_plate', { ...P, from: [-14, 8, -14], to: [14, 12, 14], uv: { group: 'Top', mat: 'steel' } });
  r.box('levitation_rune', { ...P, from: [-11, 10.5, -11], to: [11, 12.5, 11], shading: 'fullbright', uv: { group: 'Top', mat: 'purple', paired: 'sides' } });
  for (const [sx, sz, t] of CORNERS) {
    const x0 = sx < 0 ? -13.5 : 9.5;
    const z0 = sz < 0 ? -13.5 : 9.5;
    r.box(`corner_coil_${t}`, { ...P, from: [x0, 9, z0], to: [x0 + 4, 13, z0 + 4], uv: { key: 'Coil', group: 'Small', mat: 'copper', paired: 'sides' } });
    r.box(`pad_beacon_${t}`, { ...P, from: [x0 + 0.5, 11.5, z0 + 0.5], to: [x0 + 3.5, 13.5, z0 + 3.5], shading: 'fullbright', uv: { key: 'Beacon', group: 'Small', mat: 'glow', paired: 'sides' } });
  }
  return r;
}

// ------------------------------------------------------------------ the paint
const W = (f, p, q) => f.world(p, q);
function decal(f, test, fn) {
  for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) { const w = W(f, p, q); if (w && test(w)) fn(p, q, w); }
}

/** An underside: dark steel, a cross of plate seams off centre, darker toward the middle where no light reaches, smudged. */
function underside(f) {
  f.fill(STEEL.tone(13));
  const pa = Math.round(f.w * 0.42);
  const qa = Math.round(f.h * 0.58);
  f.seamV(pa, 0, f.h, -7, 2);
  f.seamH(qa, 0, f.w, -7, 2);
  f.tone((p, q) => 14 * (1 - Math.min(p, q, f.w - 1 - p, f.h - 1 - q) / (Math.min(f.w, f.h) / 2)) - 7 + (p < pa ? (q < qa ? 4 : 0) : (q < qa ? -3 : 2)));
  f.mottle(4.5, 3);
  const smudge = blotch(f.seed ^ 0x45, 5);
  for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) if (smudge(p, q) > 0.6) f.light(p, q, -4);
  return f;
}

/** The body: blue steel under the plate; a louvred hatch off centre on the front, bindings, plate seams elsewhere. */
function body(f) {
  if (f.kind !== 'side') return underside(f);
  f.fill(STEEL.tone(20));
  const pick = rng(f.seed ^ 0x51);
  const front = f.faces.includes('front');
  decal(f, (w) => Math.abs(w.z) > 9.5 && Math.abs(w.x) > 10.5, (p, q, w) => {
    f.put(p, q, STEEL.tone(32), 1);
    if (Math.abs(Math.abs(w.x) - 10.5) < 0.6 || Math.abs(Math.abs(w.z) - 9.5) < 0.6) f.light(p, q, -8);
  });
  if (front) {
    // A low louvred grille left of centre, and a small copper plate right of it.
    decal(f, (w) => w.x >= -8 && w.x < 2 && w.y >= 5 && w.y < 8, (p, q, w) => f.light(p, q, Math.floor(w.y - 5) % 2 === 0 ? -12 : 4));
    decal(f, (w) => w.x >= 4 && w.x < 8 && w.y >= 5 && w.y < 7, (p, q, w) => { f.put(p, q, COPPER.tone(50), 1); if (w.y >= 6) f.light(p, q, 6); });
  } else {
    const s = Math.round(f.w * (0.3 + pick() * 0.35));
    f.seamV(s, 0, f.h, -10, 2);
    f.tone((p) => (p < s ? 1.5 : -1.5));
    rivetRun(f, s + 2, 1, 1, 0, 2, pick, STEEL.tone(46));
  }
  return wear(f, { mottle: 3.5, grime: 10, edge: 6 });
}

/** The plate: thick dark navy steel; a pale worn rim on top round the ring, corner seams, rivet clumps on its sides. */
function plate(f) {
  if (f.kind === 'under') return underside(f);
  const pick = rng(f.seed ^ 0x61);
  if (f.kind === 'top') {
    f.fill(STEEL.tone(24));
    // Uneven plates: a tone of their own each side of an off-centre cross.
    f.tone((p, q) => (p < f.w * 0.36 ? (q < f.h * 0.6 ? 5 : -2) : (q < f.h * 0.3 ? -5 : 2)));
    f.seamV(Math.round(f.w * 0.36), 0, f.h, -9, 2);
    f.seamH(Math.round(f.h * 0.3), Math.round(f.w * 0.36), f.w, -9, 2);
    // Seams from the ring's corners out to the plate's edges, not all of them, so it is not a frame.
    decal(f, (w) => Math.abs(Math.abs(w.x) - Math.abs(w.z)) < 0.6 && Math.max(Math.abs(w.x), Math.abs(w.z)) > 11 && w.x + w.z * 0.3 > -6, (p, q) => f.light(p, q, -9));
    // A band of lighter, scuffed steel round the ring, where feet stand.
    decal(f, (w) => Math.max(Math.abs(w.x), Math.abs(w.z)) < 12.5, (p, q) => f.light(p, q, 4));
    rivetRun(f, 3, f.h - 3, 1, 0, 3, pick, STEEL.tone(52));
    rivetRun(f, f.w - 3, 13, 0, -1, 2, pick, STEEL.tone(52));
    return wear(f, { mottle: 3.5, edge: 9, grime: 6, scratch: 6 });
  }
  f.fill(STEEL.tone(23));
  // A lighter steel lip along the top, a groove under it, then uneven plates.
  for (let p = 0; p < f.w; p++) { f.put(p, 0, STEEL.tone(40), 1); f.light(p, 1, -9); }
  const s = Math.round(f.w * (0.55 + pick() * 0.2));
  f.seamV(s, 2, f.h, -9, 2);
  f.tone((p) => (p < s ? 2 : -2));
  rivetRun(f, 2 + Math.floor(pick() * 4), 2, 1, 0, 3, pick, STEEL.tone(48));
  return wear(f, { mottle: 3.5, edge: 6, grime: 8, scratch: 5 });
}

/** The rune ring (fullbright): a purple band with a bright core and twelve rune breaks, on dark steel; the centre a faint swirl. */
function rune(f) {
  const dark = STEEL.tone(12);
  const deep = { L: PURPLE.L - 24, a: PURPLE.a + 6, b: PURPLE.b - 12 };
  const pale = { L: Math.min(88, PURPLE.L + 22), a: PURPLE.a + 6, b: PURPLE.b + 4 };
  if (f.kind !== 'top') {
    // The slab's edge: dark steel, a thin purple line where it leaves the plate.
    f.fill(dark);
    for (let p = 0; p < f.w; p++) { f.put(p, 0, STEEL.tone(22), 1); f.put(p, f.h - 1, deep, 1); }
    return f.mottle(1, 4);
  }
  f.fill(dark);
  const swirl = valueNoise(f.seed ^ 0x2d, 4);
  decal(f, () => true, (p, q, w) => {
    const d = Math.hypot(w.x, w.z);
    const a = Math.atan2(w.z, w.x);
    const seg = ((a / (Math.PI * 2)) * 12 + 12.5) % 1; // 0..1 across each of 12 runes
    if (d >= RING.r0 && d < RING.r1) {
      const t = (d - RING.r0) / (RING.r1 - RING.r0);
      f.put(p, q, PURPLE, 1);
      if (t > 0.3 && t < 0.7) f.put(p, q, pale, 0.8);
      if (t < 0.15 || t > 0.85) f.put(p, q, deep, 0.7);
      if (seg < 0.09) f.put(p, q, deep, 1); // the break between two runes
      if (seg > 0.4 && seg < 0.6 && t > 0.3 && t < 0.7) f.light(p, q, 6); // a lit glyph mark in each
    } else if (d < RING.r0 - 1) {
      // The well inside the ring: dark, with a soft inner glow and a faint second ring.
      f.put(p, q, deep, Math.max(0, 0.55 - d * 0.045) + (swirl(p, q) > 0.6 ? 0.15 : 0));
      if (Math.abs(d - 4) < 0.5) f.put(p, q, PURPLE, 0.45);
    } else if (d >= RING.r1 && d < RING.r1 + 0.8) f.put(p, q, deep, 0.6); // glow spill outside the band
  });
  return f;
}

/** The corner coils: copper, wound grooves round them, tarnish, a lit top lip. */
function coil(f) {
  f.fill(COPPER.tone(f.kind === 'top' ? 50 : f.kind === 'under' ? 28 : 44));
  if (f.kind === 'top') {
    // A dark socket ring round the beacon, worn bright at the outer edge.
    for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) { const e = Math.min(p, q, f.w - 1 - p, f.h - 1 - q); f.light(p, q, e === 0 ? 8 : -10 + (p + q) * 1.5); }
  }
  if (f.kind === 'side') {
    for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) f.light(p, q, q % 2 ? -8 : 3 - p * 0.8); // windings, lit from one side
    const tarnish = blotch(f.seed ^ 0x81, 3);
    for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) if (tarnish(p, q) > 0.66) f.light(p, q, -5);
  }
  return wear(f, { mottle: 3, scratch: 0, grime: 3, edge: 10, scuff: 6 });
}

/** The feet: dark heavy steel under a paler cap band (as the shipped foot caps), a groove under the cap, scuffed low. */
function foot(f) {
  f.fill(STEEL.tone(f.kind === 'side' ? 15 : f.kind === 'top' ? 20 : 10));
  if (f.kind === 'side') {
    for (let p = 0; p < f.w; p++) { f.put(p, 0, STEEL.tone(38), 1); f.put(p, 1, STEEL.tone(32), 1); f.light(p, 2, -8); }
    for (let p = 1; p < f.w - 1; p += 3) f.light(p, f.h - 2, 5); // scuffs near the floor
  } else if (f.kind === 'under') f.mottle(2, 3);
  return wear(f, { edge: 9, scratch: 0, grime: 4 });
}

const BY_ISLAND = { Foot: foot, Body: body, levitation_plate: plate, levitation_rune: rune, Coil: coil, Beacon: glow(CYAN) };
const BY_MATERIAL = { default: (f) => wear(f.fill(STEEL.tone(24))) };

// ------------------------------------------------------------------ build, check, write
const problems = [];
const rig = buildModel();
const hidden = hiddenFaces(rig, { loose: /^$/ });
const sheet = rig.unwrap({ gutter: 2, hidden, width: 128 });
const built = checkRig(NAME, rig, sheet);
problems.push(...built.problems);
const joints = checkJoints(NAME, rig, built.model, { anchor: 'Body' });
problems.push(...joints.problems, ...checkHidden(NAME, built.model, hidden).problems);
// The hitbox, not just the cell; standing taller than it is checked by hand below.
const cell = checkCell(NAME, built.model, { bounds: { min: [-14.5, 0, -14], max: [14.5, 13.5, 14] }, slack: 0 });
problems.push(...cell.problems);
const size = sizeOf(built.model, { unitsPerBlock: 32 });
if (size.max[1] > 13.5) problems.push(`${NAME}: stands ${size.max[1]} units tall, over the hitbox's 13.5`);
const painted = paintRig(rig, { byIsland: BY_ISLAND, byMaterial: BY_MATERIAL, light: 0.6 });
for (const bad of clearBoxTexels(painted)) problems.push(`${NAME}, painted: ${bad} is see-through on a box face`);
const guide = rig.texture(MATERIALS);

console.log(`model kit ${KIT_VERSION}`);
console.log(report(NAME, rig, sheet, built.nodes));
for (const note of [...joints.notes, ...cell.notes]) console.log(note);
console.log(`${NAME}: ${size.units.map((v) => Math.round(v * 10) / 10).join(' x ')} units, from [${size.min}] to [${size.max}].`);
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
