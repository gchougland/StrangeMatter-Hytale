// Stasis Projector, remodel in the new style (docs/models/REMODEL_BRIEF.md).
//
//   node tools/models/stasis_projector.build.mjs           write the model, guide and painted texture
//   node tools/models/stasis_projector.build.mjs --check   build in memory and run the checks only
//
// Writes only to docs/models/StasisProjector/ (never the shipped asset pack). The block has no clips and no Java
// refers to its node names, so names here are free.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Rig, hiddenFaces, checkRig, checkJoints, checkHidden, checkCell, report, sizeOf, writePng, drawUvMap, paintRig, clearBoxTexels, rng, blotch, KIT_VERSION } from './kit/index.mjs';
import { COPPER, STEEL, CERAMIC, CYAN, PURPLE, wear, rivetRun, glow } from './machine-paint.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'docs/models/StasisProjector');
const CHECK_ONLY = process.argv.includes('--check');
const NAME = 'stasis_projector';

// ------------------------------------------------------------------ the model
// A floor pad, as shipped: a dark isolation base under a broad bevelled pad, a lens bed let into its top with a
// copper containment coil painted round it, a glowing emitter in the middle, and four corner guards with purple
// status lamps. The hitbox (SM_Stasis_Projector) is only 6.1 units high, so the parts here are 2 to 3 thick:
// the brief's 4-unit rule gives way to the block's height. The 24 thin coil and aperture boxes are paint now.
const MATERIALS = { default: '#8a8f9a', steel: '#3b4256', light: '#667192', copper: '#ac5d36', ceramic: '#cfe6e0', glow: '#52f1f5', purple: '#8950d8' };
const GUARDS = [[-12.5, -12.5, 'BL'], [12.5, -12.5, 'BR'], [-12.5, 12.5, 'FL'], [12.5, 12.5, 'FR']];

function buildModel() {
  const r = new Rig({ groups: ['Body', 'Small'], shading: 'standard', format: 'prop' });
  r.bone('Projector');
  const P = { parent: 'Projector' };
  r.box('isolation_base', { ...P, from: [-13, 0, -13], to: [13, 2, 13], uv: { group: 'Body', mat: 'steel', paired: 'sides' } });
  r.box('bevelled_pad', { ...P, from: [-15, 1, -15], to: [15, 4, 15], uv: { group: 'Body', mat: 'steel', paired: 'sides' } });
  r.box('lens_bed', { ...P, from: [-10, 3, -10], to: [10, 5, 10], uv: { group: 'Body', mat: 'copper', paired: 'sides' } });
  r.box('upward_emitter', { ...P, from: [-4, 4, -4], to: [4, 6, 4], shading: 'fullbright', uv: { group: 'Small', mat: 'glow', paired: 'sides' } });
  for (const [x, z, s] of GUARDS) {
    r.box(`corner_guard_${s}`, { ...P, from: [x - 2, 3, z - 2], to: [x + 2, 5, z + 2], uv: { key: 'Guard', group: 'Small', mat: 'light', paired: 'sides' } });
    r.box(`status_light_${s}`, { ...P, from: [x - 1, 4, z - 1], to: [x + 1, 6, z + 1], shading: 'fullbright', uv: { key: 'Lamp', group: 'Small', mat: 'purple', paired: 'sides' } });
  }
  return r;
}

// ------------------------------------------------------------------ the paint
/** Radius of a top-face texel from the middle of the face. */
const radius = (f, p, q) => Math.hypot(p + 0.5 - f.w / 2, q + 0.5 - f.h / 2);
/** Its angle round the middle, in degrees 0..360. */
const angle = (f, p, q) => ((Math.atan2(q + 0.5 - f.h / 2, p + 0.5 - f.w / 2) * 180) / Math.PI + 360) % 360;

/** The isolation base: near-black steel, a ceramic insulating strip along its foot. */
function isoBase(f) {
  if (f.kind !== 'side') return f.fill(STEEL.tone(f.kind === 'top' ? 16 : 8)).mottle(1, 6);
  f.fill(STEEL.tone(12));
  for (let p = 0; p < f.w; p++) f.put(p, f.h - 1, CERAMIC.tone(54), 1);
  return wear(f, { scratch: 0, grime: 4, edge: 3 });
}

/** The pad: blue steel; sides bevelled by paint (a lit upper band, a dark foot), top in uneven plates. */
function pad(f) {
  const pick = rng(f.seed ^ 0x51);
  if (f.kind === 'under') return f.fill(STEEL.tone(10)).mottle(1, 6);
  if (f.kind === 'side') {
    f.fill(STEEL.tone(22));
    for (let p = 0; p < f.w; p++) { f.light(p, 0, 9); f.light(p, f.h - 1, -8); }
    // A vent slot off centre, and two rivets clumped at one end.
    const p0 = 6 + Math.floor(pick() * 8);
    for (let p = p0; p < p0 + 8; p++) f.light(p, 1, -12);
    f.seamV(p0 - 3, 0, f.h, -8, 1);
    f.rivet(f.w - 5, 1, 2, 0.8, STEEL.tone(46));
    return wear(f, { grime: 6, edge: 6, scratch: 3 });
  }
  f.fill(STEEL.tone(30));
  // Uneven plates: a seam across a third of the way down, and one from it to the edge, off centre.
  const qa = Math.round(f.h * 0.3);
  const pa = Math.round(f.w * 0.64);
  f.seamH(qa, 0, f.w, -9, 2);
  f.seamV(pa, qa, f.h, -9, 2);
  f.tone((p, q) => (q < qa ? 1.5 : p < pa ? -1 : 2));
  // A worn walkway scuff toward the front, and rivet clumps by the seams.
  const dirt = blotch(f.seed ^ 0x33, 5);
  for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) if (q > f.h * 0.75 && dirt(p, q) > 0.5) f.light(p, q, 4);
  rivetRun(f, 2, qa + 2, 1, 0, 3, pick, STEEL.tone(52));
  rivetRun(f, pa + 2, f.h - 4, 1, 0, 2, pick, STEEL.tone(52));
  return wear(f, { edge: 8, grime: 6, scratch: 5 });
}

/** The lens bed: a dark recess with the copper containment coil painted round it in twelve wound segments. */
function lensBed(f) {
  if (f.kind === 'under') return f.fill(STEEL.tone(10)).mottle(1, 5);
  if (f.kind === 'side') {
    f.fill(COPPER.tone(40));
    for (let p = 0; p < f.w; p++) { f.light(p, 0, 7); f.light(p, f.h - 1, -6); }
    const tarnish = blotch(f.seed ^ 0x81, 4);
    for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) if (tarnish(p, q) > 0.62) f.light(p, q, -6);
    return wear(f, { mottle: 3, scratch: 0, grime: 3, edge: 6 });
  }
  f.fill(STEEL.tone(14));
  for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) {
    const r = radius(f, p, q);
    const a = angle(f, p, q);
    // The coil: a ring from 6.2 to 9.6, cut into twelve wound segments by thin dark gaps, lit on its outer edge.
    if (r > 6.2 && r < 9.6) {
      const gap = (a + 7) % 30 < 2.5;
      f.put(p, q, COPPER.tone(gap ? 26 : r > 8.6 ? 56 : 46), 1);
      if (!gap && r < 7.2) f.light(p, q, -5);
    } else if (r >= 9.6) {
      f.put(p, q, STEEL.tone(20), 1); // the bed's corners, outside the coil
      if (r < 10.3) f.light(p, q, -8);
    } else if (r > 4.4 && r < 5.4) f.light(p, q, -10); // the dark seat round the emitter
  }
  return wear(f, { mottle: 2.2, scratch: 3, grime: 4, edge: 5 });
}

/** The emitter: glowing cyan; on top an aperture ring and a bright core, dimmer glass between. */
function emitter(f) {
  f.fill(CYAN);
  if (f.kind !== 'top') return glow(CYAN)(f);
  return f.tone((p, q) => {
    const r = radius(f, p, q);
    if (r < 1.3) return 12; // the core
    if (r > 2.2 && r < 3.5) return 8; // the aperture ring
    return r >= 3.6 ? -20 : -8; // the corners outside the ring darkest, so the round aperture reads
  });
}

/** A corner guard: pale steel, worn bright on top, a bolt on one side. */
function guard(f) {
  f.fill(STEEL.tone(f.kind === 'top' ? 46 : 38));
  if (f.kind === 'side') { f.light(0, 0, 4); f.rivet(f.w - 2, 0, 1, 0.8, STEEL.tone(54)); }
  return wear(f, { edge: 8, scratch: 0, grime: 4 });
}

const BY_ISLAND = { isolation_base: isoBase, bevelled_pad: pad, lens_bed: lensBed, upward_emitter: emitter, Guard: guard, Lamp: glow(PURPLE) };
const BY_MATERIAL = { default: (f) => wear(f.fill(STEEL.tone(24))) };

// ------------------------------------------------------------------ build, check, write
const problems = [];
const rig = buildModel();
const hidden = hiddenFaces(rig, { loose: /^$/ });
const sheet = rig.unwrap({ gutter: 2, hidden, width: 128 });
const built = checkRig(NAME, rig, sheet);
problems.push(...built.problems);
const joints = checkJoints(NAME, rig, built.model, { anchor: 'bevelled_pad' });
problems.push(...joints.problems, ...checkHidden(NAME, built.model, hidden).problems);
const cell = checkCell(NAME, built.model, { cells: [1, 1, 1] });
problems.push(...cell.problems);
// The hitbox: x and z 0.03125..0.96875, y 0..0.190625 blocks: -15..15 and 0..6.1 units.
const HIT = { min: [-15, 0, -15], max: [15, 6.1, 15] };
const sz = sizeOf(built.model, { unitsPerBlock: 32 });
for (let i = 0; i < 3; i++) if (sz.min[i] < HIT.min[i] - 0.01 || sz.max[i] > HIT.max[i] + 0.01) problems.push(`${NAME}: leaves the hitbox on axis ${'xyz'[i]} (${sz.min[i].toFixed(2)}..${sz.max[i].toFixed(2)})`);
const painted = paintRig(rig, { byIsland: BY_ISLAND, byMaterial: BY_MATERIAL, light: 0.6 });
for (const bad of clearBoxTexels(painted)) problems.push(`${NAME}, painted: ${bad} is see-through on a box face`);
const guide = rig.texture(MATERIALS);

console.log(`model kit ${KIT_VERSION}`);
console.log(report(NAME, rig, sheet, built.nodes));
for (const note of [...joints.notes, ...cell.notes]) console.log(note);
console.log(`${NAME}: ${sz.units.map((v) => Math.round(v)).join(' x ')} units, ${sz.blocks.join(' x ')} blocks.`);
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
