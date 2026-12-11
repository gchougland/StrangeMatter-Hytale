// Rift Stabilizer, remodel in the new style (docs/models/REMODEL_BRIEF.md).
//
//   node tools/models/rift_stabilizer.build.mjs           write the model, guide and painted texture
//   node tools/models/rift_stabilizer.build.mjs --check   build in memory and run the checks only
//
// Writes only to docs/models/RiftStabilizer/ (never the shipped asset pack).
//
// Animated node names, kept from rift_stabilizer_working.blockyanim (no Java refers to any node name):
//   inner_conductor0__SMWorking28 .. inner_conductor11__SMWorking39
//       twelve glowing purple strips on the ring's front face, every 30 degrees from the top, each laid along
//       the ring (its own X is the ring's tangent). The clip stretches each along its X, 0.935 to 1.065, in a
//       travelling wave. Built at stretch 1.
//   suspended_seed_shaft__SMWorking46
//       the seed's crystal body, hovering in the ring's middle. The clip lifts it 0.62 and back.
//   suspended_seed_point1_0__SMWorking51, point1_1__SMWorking52   the two quads of the long upward spike
//   suspended_seed_point1_2__SMWorking53, point1_3__SMWorking54   the two quads of the short upward spike
//   suspended_seed_point-1_0__SMWorking47, point-1_1__SMWorking48 the two quads of the long downward spike
//   suspended_seed_point-1_2__SMWorking49, point-1_3__SMWorking50 the two quads of the short downward spike
//       The clip lifts each 0.62 with the shaft, so the seed bobs as one. Each spike is a joint of its own
//       (seed_spike_*, not animated) holding its two quads crossed at +/-45 degrees, as on the research machine.
//       The spike joints hang from the machine's root, only tipped a little, so the clip's lift (given in the
//       joint's frame) stays close to straight up; downward spikes turn their quads, not their joint.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Rig, hiddenFaces, checkRig, checkJoints, checkHidden, checkCell, report, sizeOf, writePng, drawUvMap, paintRig, clearBoxTexels, rng, blotch, KIT_VERSION } from './kit/index.mjs';
import { COPPER, STEEL, CERAMIC, CYAN, PURPLE, wear, rivetRun, glow } from './machine-paint.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'docs/models/RiftStabilizer');
const CHECK_ONLY = process.argv.includes('--check');
const NAME = 'rift_stabilizer';

// ------------------------------------------------------------------ the model
// A heavy plinth on four feet with a lip round its top, a pale ring foot, and on it an upright octagonal
// containment ring of eight chunky segments. Twelve purple conductors run round the ring's front face; three
// clamps with cyan lamps hold it at the left, right and top; a pink-purple crystal seed hovers in the middle.
const CY = 31; // the ring's centre height
const RO = 14; // outer apothem of the ring
const RI = 9; // inner apothem
const RM = (RO + RI) / 2;
const COND_R = 10.3; // conductor centres, on the inner band clear of the clamps
const CONDUCTORS = Array.from({ length: 12 }, (_, k) => `inner_conductor${k}__SMWorking${28 + k}`);
const SHAFT = 'suspended_seed_shaft__SMWorking46';
const SPIKE_STRETCH = 0.7;
const SPIKES = [
  { bone: 'seed_spike_up_a', at: [0, CY + 2, 0], rot: [0, 0, 6], down: false, size: [6, 9], quads: ['suspended_seed_point1_0__SMWorking51', 'suspended_seed_point1_1__SMWorking52'] },
  { bone: 'seed_spike_up_b', at: [0.8, CY + 2, 0.6], rot: [12, 30, -16], down: false, size: [5, 6], quads: ['suspended_seed_point1_2__SMWorking53', 'suspended_seed_point1_3__SMWorking54'] },
  { bone: 'seed_spike_down_a', at: [0, CY - 2, 0], rot: [0, 0, -5], down: true, size: [6, 8], quads: ['suspended_seed_point-1_0__SMWorking47', 'suspended_seed_point-1_1__SMWorking48'] },
  { bone: 'seed_spike_down_b', at: [-0.7, CY - 2, -0.5], rot: [-10, 25, 14], down: true, size: [5, 5], quads: ['suspended_seed_point-1_2__SMWorking49', 'suspended_seed_point-1_3__SMWorking50'] },
];
const MATERIALS = { default: '#8a8f9a', steel: '#3b4256', light: '#667192', copper: '#ac5d36', ceramic: '#cfe6e0', glow: '#52f1f5', purple: '#8950d8' };
const rad = (d) => (d * Math.PI) / 180;

function buildModel() {
  const r = new Rig({ groups: ['Body', 'Ring', 'Small'], shading: 'standard', format: 'prop' });
  r.bone('Stabilizer');
  const P = { parent: 'Stabilizer' };
  const foot = { key: 'Foot', group: 'Small', mat: 'steel', paired: 'sides' };
  for (const [x, z, n] of [[-10.5, -9.5, 'isolation_foot_BL'], [10.5, -9.5, 'isolation_foot_BR'], [-10.5, 9.5, 'isolation_foot_FL'], [10.5, 9.5, 'isolation_foot_FR']]) r.box(n, { ...P, from: [x - 3, 0, z - 3], to: [x + 3, 5, z + 3], uv: foot });
  r.box('armoured_plinth', { ...P, from: [-14, 4, -13], to: [14, 13, 13], uv: { group: 'Body', mat: 'steel' } });
  r.box('upper_rim', { ...P, at: [0, 13.5, 0], size: [29, 3, 27], uv: { group: 'Body', mat: 'light' } });
  r.box('ring_foot', { ...P, from: [-5, 14, -5], to: [5, 21, 5], uv: { group: 'Small', mat: 'light', paired: 'sides' } });
  // The ring: eight segments, each turned to its place round the centre, a unit into its neighbours.
  for (let k = 0; k < 8; k++) {
    const a = k * 45;
    // The straight segments (top, bottom, sides) are sleeves 8 deep; the diagonals between them 6 deep, so no
    // two faces meet on one plane where they overlap.
    const sleeve = k % 2 === 0;
    r.box(`containment_arch${k}`, { ...P, at: [RM * Math.sin(rad(a)), CY + RM * Math.cos(rad(a)), 0], rot: [0, 0, -a], size: [sleeve ? 12 : 11, RO - RI, sleeve ? 8 : 6], joins: k ? [`containment_arch${k - 1}`] : ['containment_arch7'], uv: { key: sleeve ? 'Sleeve' : 'Arch', group: 'Ring', mat: 'steel', paired: 'sides' } });
  }
  for (let k = 0; k < 12; k++) {
    const a = k * 30;
    // 4 deep, so each stands 0.8 proud of the deeper sleeves too, where it runs over a joint.
    r.box(CONDUCTORS[k], { ...P, at: [COND_R * Math.sin(rad(a)), CY + COND_R * Math.cos(rad(a)), 2.8], rot: [0, 0, -a], size: [4, 1, 4], shading: 'fullbright', uv: { key: 'Conductor', group: 'Small', mat: 'purple', paired: 'sides' } });
  }
  // The clamps: on the ring's outer band, at the left, right and top, each with a cyan lamp on its front.
  for (const [s, a] of [['L', -90], ['R', 90], ['T', 0]]) {
    const at = [13.5 * Math.sin(rad(a)), CY + 13.5 * Math.cos(rad(a)), 0];
    r.box(`field_clamp_${s}`, { ...P, at, rot: [0, 0, -a], size: [6, 5, 10], uv: { key: 'Clamp', group: 'Ring', mat: 'light', paired: 'sides' } });
    r.box(`clamp_light_${s}`, { ...P, at: [at[0], at[1], 5], rot: [0, 0, -a], size: [3, 3, 2], shading: 'fullbright', uv: { key: 'ClampLight', group: 'Small', mat: 'glow', paired: true } });
  }
  // The seed: a crystal body and four spikes, hovering.
  r.box(SHAFT, { ...P, at: [0, CY, 0], rot: [0, 45, 0], size: [4, 6, 4], shading: 'fullbright', uv: { key: 'Shaft', group: 'Small', mat: 'purple', paired: 'sides' } });
  for (const sp of SPIKES) {
    r.bone(sp.bone, { ...P, at: sp.at, rot: sp.rot });
    const uv = { key: `Spike${sp.size[0]}x${sp.size[1]}`, group: 'Small', mat: 'crystal' };
    sp.quads.forEach((name, i) => {
      const yaw = i ? -45 : 45;
      r.quad(name, { parent: sp.bone, pos: [0, 0, 0], rot: [sp.down ? 180 : 0, yaw, 0], offset: [0, (sp.size[1] * SPIKE_STRETCH) / 2, 0], size: sp.size, stretch: [SPIKE_STRETCH, SPIKE_STRETCH, 1], normal: '+Z', shading: 'fullbright', transparent: true, joins: [SHAFT], uv });
    });
  }
  return r;
}

// ------------------------------------------------------------------ the paint
const W = (f, p, q) => f.world(p, q);
// Undersides and the deepest shadows: navy that keeps its colour, not steel mixed toward grey.
const NAVY = (L) => ({ L, a: 4, b: -18 });
const SEED = { L: PURPLE.L + 8, a: PURPLE.a + 18, b: PURPLE.b + 14 }; // the shipped seed is pinker than the conductors

/** The plinth: blue steel; a recessed service panel on the front, bindings round the front corners, a bevel low. */
function plinth(f) {
  if (f.kind !== 'side') return f.fill(NAVY(10)).mottle(1, 6);
  f.fill(STEEL.tone(20));
  const pick = rng(f.seed ^ 0x51);
  const front = f.faces.includes('front');
  // The lower bevel: a darker band along the foot, a lit line over it.
  for (let p = 0; p < f.w; p++) { f.light(p, f.h - 2, -6); f.light(p, f.h - 1, -9); f.light(p, f.h - 3, 4); }
  for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) {
    const w = W(f, p, q);
    if (w.z > 10.5 && Math.abs(w.x) > 11.5) { f.put(p, q, STEEL.tone(40), 1); if (Math.abs(Math.abs(w.x) - 11.5) < 0.6 || Math.abs(w.z - 10.5) < 0.6) f.light(p, q, -7); }
  }
  if (front) {
    // The service panel, set in: a dark groove round it, its plate darker, a copper pull bar across it.
    const x0 = 5;
    const x1 = f.w - 5;
    for (let q = 1; q < 7; q++) for (let p = x0; p < x1; p++) {
      const gap = p === x0 || p === x1 - 1 || q === 1 || q === 6;
      if (gap) f.light(p, q, q === 1 ? -14 : -9);
      else { f.put(p, q, STEEL.tone(16), 1); }
    }
    for (let p = x0 + 4; p < x1 - 6; p++) { f.put(p, 3, COPPER.tone(52), 1); f.light(p, 3, 5); f.light(p, 4, -9); }
    for (let p = x1 - 4; p < x1 - 2; p++) for (const q of [3, 4]) f.put(p, q, CERAMIC.tone(74), 1); // a label card
  } else {
    const split = Math.round(f.w * (0.35 + pick() * 0.25));
    f.tone((p) => (p < split ? 1.5 : -1.5));
    f.seamV(split, 0, f.h - 2, -10, 2);
    rivetRun(f, split + 2, 1, 0, 1, 2, pick, STEEL.tone(46));
  }
  return wear(f, { grime: 9 });
}

/** The rim: thick pale steel lip; on top an off-centre seam and a scuffed ring of wear where the foot stands. */
function rim(f) {
  if (f.kind === 'under') return f.fill(NAVY(13)).mottle(1, 6);
  f.fill(STEEL.tone(f.kind === 'top' ? 36 : 32));
  const pick = rng(f.seed ^ 0x61);
  if (f.kind === 'top') {
    const pa = Math.round(f.w * 0.3);
    f.seamV(pa, 0, f.h, -9, 2);
    f.tone((p) => (p < pa ? 1.5 : -0.5));
    rivetRun(f, f.w - 4, 3, 0, 1, 3, pick, STEEL.tone(54));
    rivetRun(f, 2, f.h - 6, 0, 1, 2, pick, STEEL.tone(54));
  } else if (f.w > 20) rivetRun(f, 3 + Math.floor(pick() * 4), 1, 1, 0, 2, pick, STEEL.tone(50));
  return wear(f, { edge: 9, grime: 5, scratch: 6 });
}

const foot = (f) => {
  f.fill(STEEL.tone(f.kind === 'top' ? 20 : 14));
  if (f.kind === 'side') for (let p = 0; p < f.w; p++) { f.put(p, 0, CERAMIC.tone(70), 1); f.light(p, 1, -7); } // an insulating pad under the plinth
  return wear(f, { edge: 6, scratch: 0, grime: 4 });
};

/** The ring foot: pale steel block, a copper strap round it, dark where the ring sits in. */
function ringFoot(f) {
  f.fill(STEEL.tone(f.kind === 'top' ? 52 : 44));
  if (f.kind === 'side') {
    for (let p = 0; p < f.w; p++) { f.put(p, 3, COPPER.tone(50), 1); f.put(p, 4, COPPER.tone(42), 1); f.light(p, 3, 4); f.light(p, 5, -8); }
    f.rivet(1, 1, 2, 0.8, STEEL.tone(60));
  }
  return wear(f, { edge: 7, scratch: 4, grime: 5 });
}

/** A ring segment: dark blue steel, a lit outer edge, a groove along its middle, a copper band at one end. */
function arch(f) {
  f.fill(f.kind === 'under' ? NAVY(13) : STEEL.tone(f.kind === 'top' ? 24 : 17));
  const pick = rng(f.seed ^ 0x71);
  if (f.faces.includes('front')) {
    // Front and back: the outer edge (q = 0, the segment's own top) lit, a groove inside the conductors' band.
    for (let p = 0; p < f.w; p++) { f.light(p, 0, 7); f.light(p, 1, 2); f.light(p, f.h - 1, -5); }
    f.seamH(2, 1, f.w - 1, -6, 1);
    // The sleeves carry a copper band across each end, where the diagonals are let into them.
    if (f.name === 'Sleeve') for (let q = 0; q < f.h; q++) for (const [p, t, d] of [[0, 48, 0], [1, 42, 0], [2, 0, -7], [f.w - 1, 46, 0], [f.w - 2, 40, 0], [f.w - 3, 0, -7]]) { if (t) f.put(p, q, COPPER.tone(t), 1); if (d) f.light(p, q, d); }
  } else if (f.kind === 'top') {
    // The outer rim of the ring: worn bright, a rivet clump.
    rivetRun(f, 3 + Math.floor(pick() * 3), 2, 1, 0, 2, pick, STEEL.tone(46));
  }
  // Two plates of a slightly different blue, split off centre, and a soft sheen toward the lit edge.
  const split = Math.round(f.w * (0.4 + pick() * 0.2));
  f.tone((p, q) => (p < split ? 2.5 : -2) + (f.h > 3 ? 3 * (1 - q / (f.h - 1)) : 0));
  if (f.w > 8) f.seamV(split, 0, f.h, -7, 1.5);
  return wear(f, { mottle: 3.5, scratch: 6, grime: 6, edge: 6 });
}

/** A clamp: pale steel block, a dark collar where it grips the ring, a bolt on each side. */
function clamp(f) {
  f.fill(STEEL.tone(f.kind === 'top' ? 48 : 40));
  if (f.faces.includes('front')) {
    // The lamp's bezel: a dark square round the light's place.
    for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) {
      const dx = Math.abs(p + 0.5 - f.w / 2);
      const dy = Math.abs(q + 0.5 - f.h / 2);
      if (Math.max(dx, dy) < 2.6 && Math.max(dx, dy) > 1.4) f.light(p, q, -12);
    }
  } else if (f.kind === 'side') {
    f.seamV(Math.round(f.w * 0.4), 0, f.h, -8, 1);
    f.rivet(1, 1, 2, 0.8, STEEL.tone(56));
    f.rivet(f.w - 3, f.h - 3, 2, 0.8, STEEL.tone(56));
  }
  return wear(f, { edge: 7, scratch: 4, grime: 4 });
}

/** The seed's body: pink-purple crystal, lit facets above, a darker heart. */
function shaft(f) {
  f.fill(SEED);
  // Facets: a pale lit band down one side, a dark one down the other, brightest at the top.
  return f.tone((p, q) => (q === 0 ? 10 : p === 0 ? 8 : p === f.w - 1 ? -9 : 0) + (f.h > 1 ? 6 - 12 * (q / (f.h - 1)) : 0));
}

/** One crystal spike, painted as on the research machine: a pointed outline, a lit and a shadowed facet. */
function spike(f) {
  const base = SEED;
  f.fill(base);
  const deep = { L: base.L - 26, a: base.a + 4, b: base.b - 10 };
  const pale = { L: Math.min(90, base.L + 24), a: base.a + 6, b: base.b + 2 };
  const c = f.w / 2;
  const tip = Math.round(f.w * 1.3);
  for (let q = 0; q < f.h; q++) {
    const half = q < tip ? c * ((q + 0.9) / tip) : c;
    for (let p = 0; p < f.w; p++) {
      const x = p + 0.5 - c;
      if (Math.abs(x) > half + 0.25) { f.cut(p, q); continue; }
      if (x > 0) f.put(p, q, deep, 0.55);
      const edge = Math.abs(x) > half - 0.75;
      if (edge) f.put(p, q, pale, x < 0 ? 0.8 : 0.45);
      f.light(p, q, 8 - (q / Math.max(1, f.h - 1)) * 18);
      const down = q / Math.max(1, f.h - 1);
      f.alpha[q * f.w + p] = edge ? 235 : Math.round((x > 0 ? 140 : 165) + 50 * (1 - down) * (q < tip ? 1 : 0.4));
    }
  }
  return f;
}

const BY_ISLAND = { armoured_plinth: plinth, upper_rim: rim, Foot: foot, ring_foot: ringFoot, Arch: arch, Sleeve: arch, Clamp: clamp, Conductor: glow(PURPLE), ClampLight: glow(CYAN), Shaft: shaft };
const BY_MATERIAL = { crystal: spike, default: (f) => wear(f.fill(STEEL.tone(24))) };

// ------------------------------------------------------------------ build, check, write
const problems = [];
const rig = buildModel();
const hidden = hiddenFaces(rig, { loose: /SMWorking/ });
const sheet = rig.unwrap({ gutter: 2, hidden, width: 128 });
const built = checkRig(NAME, rig, sheet);
problems.push(...built.problems);
const joints = checkJoints(NAME, rig, built.model, { anchor: 'armoured_plinth', accepted: { [SHAFT]: 'the seed hovers in the ring and bobs, as shipped' } });
problems.push(...joints.problems, ...checkHidden(NAME, built.model, hidden).problems);
const cell = checkCell(NAME, built.model, { cells: [1, 2, 1] });
problems.push(...cell.problems);
// The hitbox (SM_Rift_Stabilizer): x 0..1, y 0..1.46875, z 0.078125..0.9375 blocks, in units from the bottom centre.
const HIT = { min: [-16, 0, -13.5], max: [16, 47, 14] };
const sz = sizeOf(built.model, { unitsPerBlock: 32 });
const painted = paintRig(rig, { byIsland: BY_ISLAND, byMaterial: BY_MATERIAL, light: 0.6 });
for (const bad of clearBoxTexels(painted)) problems.push(`${NAME}, painted: ${bad} is see-through on a box face`);
const guide = rig.texture(MATERIALS);

console.log(`model kit ${KIT_VERSION}`);
console.log(report(NAME, rig, sheet, built.nodes));
for (const note of [...joints.notes, ...cell.notes]) console.log(note);
console.log(`${NAME}: ${sz.units.map((v) => Math.round(v)).join(' x ')} units, ${sz.blocks.join(' x ')} blocks.`);
if (sz.min && sz.max) {
  for (let i = 0; i < 3; i++) if (sz.min[i] < HIT.min[i] - 0.01 || sz.max[i] > HIT.max[i] + 0.01) problems.push(`${NAME}: leaves the hitbox on axis ${'xyz'[i]} (${sz.min[i].toFixed(2)}..${sz.max[i].toFixed(2)})`);
}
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
