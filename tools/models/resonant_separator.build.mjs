// Resonant Separator, remodel in the new chunky style. Brief: docs/models/REMODEL_BRIEF.md
//
//   node tools/models/resonant_separator.build.mjs           write the model, guide and painted texture
//   node tools/models/resonant_separator.build.mjs --check   build in memory and run the checks only
//
// Writes only to docs/models/ResonantSeparator/ (never the shipped asset pack).
//
// Animated node names (resonant_separator_working.blockyanim), kept with the same job:
//   Separator_Jaw_Left   the jaw on the -X pillar; slides +X (inward) up to 1.1
//   Separator_Jaw_Right  the jaw on the +X pillar; slides -X (inward) up to 1.1
//   Separator_Ring       the suspension ring, upright in the XY plane; rocks +/-9 degrees round Z about its centre
//   Separator_Sample     the ore sample held between the jaws; bobs +/-0.6 in Y
// No Java refers to node names.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Rig, hiddenFaces, checkRig, checkJoints, checkHidden, checkCell, report, sizeOf, writePng, drawUvMap, paintRig, clearBoxTexels, rng, blotch, valueNoise, KIT_VERSION } from './kit/index.mjs';
import { COPPER, STEEL, CERAMIC, CYAN, PURPLE, ORANGE, wear, rivetRun, glow } from './machine-paint.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'docs/models/ResonantSeparator');
const CHECK_ONLY = process.argv.includes('--check');
const NAME = 'resonant_separator';
const CLIP = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/main/resources/Common/Blocks/StrangeMatter/Automation/resonant_separator_working.blockyanim'), 'utf8'));
const ANIMATED = /^Separator_(Jaw_Left|Jaw_Right|Ring|Sample)$/;

// ------------------------------------------------------------------ the model
// The shipped plinth and deck; two ore trays at the front of the deck; a gantry of two pillars (copper induction
// band on each) under a bridge with hazard stripes; a jaw on each pillar with a cyan tuning face; the violet
// suspension ring between them; the ore sample floating in the ring with a cyan crystal growing out of it, over a
// pedestal with a cyan focus. Power socket at the back of the plinth, screen at the front left, as shipped.
const RING = { c: [0, 30, -2.5], r: 8 };
const SAMPLE = [0, 29, -2.5];
const SPIKE_STRETCH = 0.7;
const SPIKES = [
  { name: 'SampleSpike', at: [0.5, 30.5, -2.5], rot: [8, 20, -12], size: [4, 8] },
];
const MATERIALS = { default: '#8a8f9a', steel: '#3b4256', light: '#667192', copper: '#ac5d36', ceramic: '#cfe6e0', glow: '#52f1f5', purple: '#8950d8', ore: '#6b6560' };

function buildModel() {
  const r = new Rig({ groups: ['Body', 'Parts', 'Small'], shading: 'standard', format: 'prop' });
  r.bone('Separator');
  const P = { parent: 'Separator' };
  const foot = { key: 'Foot', group: 'Small', mat: 'steel', paired: 'sides' };
  for (const [x, z, n] of [[-10, -10, 'Foot_BL'], [10, -10, 'Foot_BR'], [-10, 10, 'Foot_FL'], [10, 10, 'Foot_FR']]) r.box(n, { ...P, from: [x - 3, 0, z - 3], to: [x + 3, 6, z + 3], uv: foot });
  r.box('Plinth', { ...P, from: [-14, 4.5, -14], to: [14, 12.5, 14], uv: { group: 'Body', mat: 'steel' } });
  r.box('Deck', { ...P, from: [-15, 11.5, -15], to: [15, 14.5, 15], uv: { group: 'Body', mat: 'light' } });
  r.box('PowerSocket', { ...P, from: [-4, 5, -15], to: [4, 10, -13], uv: { group: 'Small', mat: 'copper', paired: 'sides' } });
  r.box('InstrumentScreen', { ...P, from: [-11, 6, 12.5], to: [-2, 10, 15.5], shading: 'fullbright', uv: { group: 'Small', mat: 'glow', paired: 'sides' } });
  const tray = { key: 'Tray', group: 'Parts', mat: 'steel', paired: 'sides' };
  r.box('OreTray_L', { ...P, from: [-11, 13.5, 2], to: [-1, 16.5, 12], uv: tray });
  r.box('OreTray_R', { ...P, from: [1, 13.5, 2], to: [11, 16.5, 12], uv: { ...tray, key: 'TrayR' } });
  // The gantry.
  const pillar = { key: 'Pillar', group: 'Parts', mat: 'steel', paired: 'sides' };
  r.box('ResonancePillar_L', { ...P, from: [-14.5, 13.5, -6], to: [-9.5, 41.5, 1], uv: pillar });
  r.box('ResonancePillar_R', { ...P, from: [9.5, 13.5, -6], to: [14.5, 41.5, 1], uv: pillar });
  const band = { key: 'Band', group: 'Parts', mat: 'copper', paired: 'sides' };
  r.box('InductionBand_L', { ...P, from: [-15, 16, -6.5], to: [-9, 24, 1.5], uv: band });
  r.box('InductionBand_R', { ...P, from: [9, 16, -6.5], to: [15, 24, 1.5], uv: band });
  r.box('UpperBridge', { ...P, from: [-15, 40.5, -7], to: [15, 44.5, 2], uv: { group: 'Body', mat: 'steel' } });
  // The jaws: a bone of the clip's name at the carriage centre; the carriage runs 2 into its pillar, so it stays
  // in it at full travel.
  for (const [s, sx, bone] of [['L', -1, 'Separator_Jaw_Left'], ['R', 1, 'Separator_Jaw_Right']]) {
    r.bone(bone, { ...P, at: [sx * 8.5, 29, -2.5] });
    const lo = (a, b) => [Math.min(sx * a, sx * b), Math.max(sx * a, sx * b)];
    const [cx0, cx1] = lo(5.5, 11.5);
    r.box(`JawCarriage_${s}`, { parent: bone, from: [cx0, 24.5, -5.5], to: [cx1, 33.5, 0.5], uv: { key: 'Carriage', group: 'Parts', mat: 'light', paired: 'sides' } });
    const [tx0, tx1] = lo(4.5, 6.5);
    r.box(`TuningFace_${s}`, { parent: bone, from: [tx0, 26, -4.5], to: [tx1, 32, -0.5], shading: 'fullbright', uv: { key: 'TuningFace', group: 'Small', mat: 'glow', paired: 'sides' } });
  }
  // The ring: eight segments round its centre. The straight ones are steel and 3 deep; the diagonal ones are
  // violet emitters, fullbright and 4 deep, so no two neighbours share a plane.
  r.bone('Separator_Ring', { ...P, at: RING.c });
  for (let k = 0; k < 8; k++) {
    const a = (k * 45 * Math.PI) / 180;
    const diag = k % 2 === 1;
    const prev = `SuspensionRing${(k + 7) % 8}`;
    r.box(`SuspensionRing${k}`, {
      parent: 'Separator_Ring', at: [RING.c[0] + RING.r * Math.sin(a), RING.c[1] + RING.r * Math.cos(a), RING.c[2]], rot: [0, 0, -k * 45], size: [9, 3, diag ? 4 : 3],
      ...(k > 0 ? { joins: [prev] } : {}), ...(diag ? { shading: 'fullbright' } : {}),
      uv: diag ? { key: 'RingEmitter', group: 'Small', mat: 'purple', paired: 'sides' } : { key: 'RingSegment', group: 'Parts', mat: 'light', paired: 'sides' },
    });
  }
  r.box('SamplePedestal', { ...P, from: [-3, 13.5, -5.5], to: [3, 18.5, 0.5], uv: { group: 'Parts', mat: 'steel', paired: 'sides' } });
  r.box('SampleFocus', { ...P, at: [0, 18.5, -2.5], rot: [0, 45, 0], size: [4, 2, 4], shading: 'fullbright', uv: { group: 'Small', mat: 'glow', paired: 'sides' } });
  // The sample: a chunk of raw ore, turned, with a cyan crystal growing out of it (two crossed planes, as on the
  // research machine).
  r.bone('Separator_Sample', { ...P, at: SAMPLE });
  r.box('SuspendedSample', { parent: 'Separator_Sample', at: SAMPLE, rot: [10, 30, 14], size: [5, 6, 5], uv: { group: 'Small', mat: 'ore' } });
  for (const sp of SPIKES) {
    r.bone(sp.name, { parent: 'Separator_Sample', at: sp.at, rot: sp.rot });
    const uv = { key: `Spike${sp.size[0]}x${sp.size[1]}`, group: 'Small', mat: 'glow' };
    for (const [k, yaw] of [['A', 45], ['B', -45]]) r.quad(`${sp.name}${k}`, { parent: sp.name, pos: [0, 0, 0], rot: [0, yaw, 0], offset: [0, (sp.size[1] * SPIKE_STRETCH) / 2, 0], size: sp.size, stretch: [SPIKE_STRETCH, SPIKE_STRETCH, 1], normal: '+Z', shading: 'fullbright', transparent: true, joins: ['SuspendedSample'], uv });
  }
  return r;
}

// ------------------------------------------------------------------ the paint
const W = (f, p, q) => f.world(p, q);

/** The plinth: blue steel, side vents, the screen's shadow, a purple switch and a cyan flow arrow at the front. */
function plinth(f) {
  if (f.kind !== 'side') return f.fill(STEEL.tone(10)).mottle(1, 6);
  f.fill(STEEL.tone(22));
  const pick = rng(f.seed ^ 0x51);
  const front = f.faces.includes('front');
  const back = f.faces.includes('back');
  const side = f.faces.includes('left') || f.faces.includes('right');
  const split = Math.round(f.w * (0.3 + pick() * 0.3));
  if (!front) {
    f.tone((p) => (p < split ? 1.5 : -1.5));
    f.seamV(split, 0, f.h, -10, 2);
  }
  if (side) {
    const p0 = 5 + Math.floor(pick() * 4);
    for (let i = 0; i < 2; i++) for (let p = p0; p < p0 + 16; p++) { f.light(p, 3 + i * 2, -14); f.light(p, 4 + i * 2, 3); }
    f.rivet(p0 - 2, 3, 2, 0.9, STEEL.tone(48));
    f.rivet(p0 + 17, 5, 2, 0.9, STEEL.tone(48));
  }
  if (back) {
    for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) {
      const w = W(f, p, q);
      if (Math.abs(w.x) < 5 && Math.abs(w.x) >= 4 && w.y < 11 && w.y > 4) f.light(p, q, -7);
    }
    rivetRun(f, f.w - 9, 2, 1, 0, 2, pick, STEEL.tone(46));
  }
  if (front) {
    for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) {
      const w = W(f, p, q);
      if (w.x >= -12 && w.x < -1 && w.y >= 5 && w.y < 11 && !(w.x >= -11 && w.x < -2 && w.y >= 6 && w.y < 10)) f.light(p, q, -8);
    }
    // The purple switch: a lit square in a dark surround. The cyan arrow points right, toward the output.
    const sp = Math.round(f.w * 0.66);
    for (let q = 2; q < 6; q++) for (let p = sp - 1; p < sp + 3; p++) f.light(p, q, -9);
    for (let q = 3; q < 5; q++) for (let p = sp; p < sp + 2; p++) { f.put(p, q, PURPLE, 1); f.light(p, q, 16); }
    const ap = sp + 5;
    for (const [dp, dq] of [[0, 3], [1, 3], [2, 3], [3, 3], [2, 2], [2, 4], [3, 3]]) { f.put(ap + dp, dq, CYAN, 0.9); f.light(ap + dp, dq, 12); }
    for (let p = sp - 1; p < sp + 6; p++) { f.put(p, f.h - 2, COPPER.tone(50), 1); f.light(p, f.h - 2, 4); }
  }
  for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) {
    const w = W(f, p, q);
    if (w.z > 10.5 && Math.abs(w.x) > 11.5) {
      f.put(p, q, STEEL.tone(40), 1);
      if (Math.abs(Math.abs(w.x) - 11.5) < 0.6 || Math.abs(w.z - 10.5) < 0.6) f.light(p, q, -7);
    }
  }
  return wear(f, { mottle: 3, grime: 11 });
}

/** The deck: pale steel rim round a dark teal glass floor marked in a grid, as the shipped deck is. */
function deck(f) {
  if (f.kind === 'under') return f.fill(STEEL.tone(14)).mottle(1, 6);
  f.fill(STEEL.tone(f.kind === 'top' ? 46 : 40));
  const pick = rng(f.seed ^ 0x61);
  if (f.kind === 'top') {
    const glass = { L: 28, a: -14, b: -8 };
    for (let q = 3; q < f.h - 3; q++) for (let p = 3; p < f.w - 3; p++) {
      const e = Math.min(p - 3, q - 3, f.w - 4 - p, f.h - 4 - q);
      f.put(p, q, glass, 1);
      if (e === 0) f.light(p, q, -8);
      else if ((p - 3) % 6 === 0 || (q - 3) % 7 === 0) f.light(p, q, 6);
    }
    rivetRun(f, 1, 2, 0, 1, 6, pick, STEEL.tone(58));
    rivetRun(f, f.w - 2, 4, 0, 1, 5, pick, STEEL.tone(58));
  } else if (f.w > 20) rivetRun(f, 4 + Math.floor(pick() * 5), 1, 1, 0, 3, pick, STEEL.tone(56));
  return wear(f, { edge: 9, grime: 4, scratch: 6 });
}

/** The trays: steel boxes; on top, a dark well with a divider, raw ore on the left, copper concentrate on the right. */
const tray = (contents) => (f) => {
  f.fill(STEEL.tone(f.kind === 'top' ? 40 : 26));
  if (f.kind === 'top') {
    const lumps = blotch(f.seed ^ 0x71, 2);
    for (let q = 1; q < f.h - 1; q++) for (let p = 1; p < f.w - 1; p++) {
      f.put(p, q, STEEL.tone(10), 1);
      if (p === Math.floor(f.w / 2)) { f.put(p, q, STEEL.tone(36), 1); continue; }
      const v = lumps(p, q);
      if (v > 0.4) { f.put(p, q, contents, 1); f.light(p, q, v > 0.7 ? 8 : 0); }
    }
  } else if (f.kind === 'side') {
    for (let p = 0; p < f.w; p++) f.light(p, 0, 7);
    if (f.w >= 10) f.rivet(2, 1, 2, 0.8, STEEL.tone(48));
  }
  return wear(f, { scratch: 3, grime: 6, edge: 6 });
};

/** The pillars: dark steel, a ceramic shoulder band below the bridge, a vertical seam, rivets. */
function pillar(f) {
  if (f.kind !== 'side') return f.fill(STEEL.tone(f.kind === 'top' ? 26 : 10));
  f.fill(STEEL.tone(19));
  const pick = rng(f.seed ^ 0x81);
  if (f.w >= 6) f.seamV(Math.floor(f.w / 2) - 1, 0, f.h, -6, 2);
  const cut = 8 + Math.floor(pick() * 5);
  f.tone((p, q) => (q < cut ? 2.5 : q > f.h - 6 ? -2 : 0) + (p < f.w / 2 ? 1 : -1));
  f.seamH(cut, 0, f.w, -9, 2);
  // The ceramic shoulder: a pale band near the top, between y 33 and 37 on the model.
  for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) {
    const w = W(f, p, q);
    if (w.y >= 34 && w.y < 38) { f.put(p, q, CERAMIC.tone(78), 1); if (w.y >= 37) f.light(p, q, 4); if (w.y < 35) f.light(p, q, -6); }
  }
  rivetRun(f, 1, f.h - 10, 0, 1, 2, pick, STEEL.tone(46));
  return wear(f, { mottle: 3, scratch: 5, grime: 9, edge: 6 });
}

/** The induction band: three copper windings with wire grooves between them. */
function band(f) {
  f.fill(COPPER.tone(f.kind === 'top' ? 52 : f.kind === 'under' ? 30 : 44));
  if (f.kind === 'side') {
    for (const q0 of [0, 3, 6]) for (let p = 0; p < f.w; p++) { f.light(p, q0, 6); if (q0 + 2 < f.h) f.light(p, q0 + 2, -10); }
    const tarnish = blotch(f.seed ^ 0x85, 4);
    for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) if (tarnish(p, q) > 0.64) f.light(p, q, -6);
  } else if (f.kind === 'top') {
    for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) {
      const e = Math.min(p, q, f.w - 1 - p, f.h - 1 - q);
      f.light(p, q, e === 0 ? 8 : -4);
    }
  }
  return wear(f, { mottle: 3, scratch: 5, grime: 3, edge: 9, scuff: 6 });
}

/** The bridge: dark steel with orange and dark hazard stripes along its top and front, as the shipped bridge has. */
function bridge(f) {
  if (f.kind === 'under') return f.fill(STEEL.tone(10)).mottle(1, 6);
  f.fill(STEEL.tone(f.kind === 'top' ? 26 : 20));
  const pick = rng(f.seed ^ 0x91);
  if (f.kind === 'top') {
    // A hazard band down the middle: diagonal stripes 3 texels wide, in two runs with a gap, off centre.
    for (let q = 2; q < f.h - 2; q++) for (let p = 4; p < f.w - 4; p++) {
      if (p > 13 && p < 16) continue;
      const stripe = Math.floor((p + q) / 3) % 2 === 0;
      f.put(p, q, stripe ? ORANGE : STEEL.tone(12), 0.9);
      f.light(p, q, stripe ? -6 : 0);
    }
    rivetRun(f, 1, 1, 0, 1, 2, pick, STEEL.tone(50));
    rivetRun(f, f.w - 2, 2, 0, 1, 2, pick, STEEL.tone(50));
  } else if (f.faces.includes('front') && f.w > 20) {
    for (let p = 0; p < f.w; p++) f.light(p, 0, 7);
    for (let p = 6; p < 13; p++) for (let q = 1; q < 3; q++) { f.put(p, q, COPPER.tone(52), 1); if (q === 1) f.light(p, q, 5); }
    rivetRun(f, f.w - 8, 2, 1, 0, 2, pick, STEEL.tone(48));
  } else if (f.w > 6) f.seamV(Math.floor(f.w * 0.4), 0, f.h, -8, 2);
  if (f.kind === 'side') { const sp = Math.round(f.w * (0.55 + pick() * 0.2)); f.tone((p) => (p < sp ? 2 : -2)); }
  return wear(f, { mottle: 3, scratch: 5, grime: 8, edge: 9 });
}

/** The jaw carriages: pale steel blocks, a lit top, a guide slot down the long sides. */
function carriage(f) {
  f.fill(STEEL.tone(f.kind === 'top' ? 50 : f.kind === 'under' ? 22 : 40));
  if (f.kind === 'side') {
    for (let p = 0; p < f.w; p++) f.light(p, 0, 6);
    if (f.w >= 6) { const p0 = Math.floor(f.w / 2) - 1; for (let q = 2; q < f.h - 2; q++) { f.light(p0, q, -12); f.light(p0 + 1, q, -5); } }
    f.rivet(1, f.h - 2, 2, 0.8, STEEL.tone(56));
  }
  f.tone((p, q) => (q > f.h * 0.6 ? -3 : 1));
  return wear(f, { mottle: 3, scratch: 5, grime: 8, edge: 7 });
}

/** The ring's steel segments: pale steel with a violet trace down the front, as the shipped ring has. */
function ringSegment(f) {
  f.fill(STEEL.tone(f.kind === 'top' ? 44 : f.kind === 'under' ? 22 : 34));
  if (f.faces.includes('front') && f.h <= 4) {
    for (let p = 1; p < f.w - 1; p++) { f.put(p, 1, PURPLE, 1); f.light(p, 1, 12); }
  } else if (f.kind === 'side' && f.w >= 6) f.rivet(Math.floor(f.w / 2), 1, 2, 0.8, STEEL.tone(52));
  return wear(f, { scratch: 2, grime: 3, edge: 6 });
}

/** Raw ore: a dull brown-grey rock with darker cracks and two cyan flecks. */
function ore(f) {
  f.fill({ L: 42, a: 3, b: 6 });
  const crack = blotch(f.seed ^ 0xa1, 2);
  for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) {
    const v = crack(p, q);
    if (v > 0.68) f.light(p, q, -12);
    else if (v < 0.2) f.light(p, q, 6);
  }
  if (f.w >= 5 && f.h >= 5) { f.put(1, 2, CYAN, 1); f.light(1, 2, 14); f.put(3, f.h - 2, CYAN, 0.8); f.light(3, f.h - 2, 10); }
  return f.mottle(2, 3);
}

/** The pedestal: dark steel column with a seam band near its top and a rivet. */
function pedestal(f) {
  f.fill(STEEL.tone(f.kind === 'top' ? 26 : 18));
  if (f.kind === 'side') { f.seamH(1, 0, f.w, -8, 2); f.rivet(1, 3, 2, 0.8, STEEL.tone(44)); }
  return wear(f, { scratch: 3, grime: 6, edge: 6 });
}

/** The screen: dark teal glass, a cyan split diagram (one stream in, two out). Fullbright. */
function screen(f) {
  f.fill({ L: 24, a: -14, b: -7 });
  if (!f.faces.includes('front') || f.w < 8) return f.mottle(1, 4);
  for (let p = 1; p < 4; p++) { f.put(p, 2, CYAN, 1); f.light(p, 2, 14); }
  for (let p = 4; p < f.w - 1; p++) for (const q of [1, 3]) { f.put(p, q, p > 5 && q === 3 ? ORANGE : CYAN, 1); f.light(p, q, 12); }
  f.put(4, 2, CYAN, 1);
  return f.tone((p, q) => (p + q < 3 ? 4 : 0));
}

/** The power socket: copper housing, a dark contact slot. */
function socket(f) {
  f.fill(COPPER.tone(f.kind === 'top' ? 52 : 42));
  if (f.kind === 'side' && f.w >= 6) {
    for (let q = 1; q < f.h - 1; q++) for (let p = 2; p < f.w - 2; p++) f.put(p, q, STEEL.tone(10), 1);
    for (let p = 3; p < f.w - 3; p += 2) { f.put(p, 2, COPPER.tone(64), 1); f.light(p, 2, 6); }
  }
  return wear(f, { scratch: 3, grime: 4, edge: 8, scuff: 5 });
}

/** A crystal spike on a plane, painted as on the research machine (in cyan): see-through, bright edges. */
function spike(f) {
  f.fill(CYAN);
  const deep = { L: CYAN.L - 26, a: CYAN.a + 4, b: CYAN.b - 10 };
  const pale = { L: Math.min(92, CYAN.L + 14), a: CYAN.a * 0.6, b: CYAN.b * 0.6 };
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
      f.light(p, q, 6 - (q / Math.max(1, f.h - 1)) * 16);
      const down = q / Math.max(1, f.h - 1);
      f.alpha[q * f.w + p] = edge ? 235 : Math.round((x > 0 ? 140 : 165) + 50 * (1 - down) * (q < tip ? 1 : 0.4));
    }
  }
  return f;
}

const BY_ISLAND = {
  Foot: (f) => wear(f.fill(STEEL.tone(f.kind === 'top' ? 20 : 15)), { edge: 9, scratch: 0, grime: 4 }),
  Plinth: plinth, Deck: deck, PowerSocket: socket, InstrumentScreen: screen,
  Tray: tray({ L: 40, a: 3, b: 6 }), TrayR: tray(COPPER.tone(54)), Pillar: pillar, Band: band, UpperBridge: bridge,
  Carriage: carriage, TuningFace: glow(CYAN), RingSegment: ringSegment, RingEmitter: glow(PURPLE),
  SamplePedestal: pedestal, SampleFocus: glow(CYAN), SuspendedSample: ore,
};
const BY_MATERIAL = { glow: spike, default: (f) => wear(f.fill(STEEL.tone(24))) };
// Moving parts are assemblies of their own: they leave no shadow on what they move over.
function assemblyOf(n) {
  for (let m = n; m; m = m.parent) if (ANIMATED.test(m.name)) return m.name;
  return 'body';
}

// ------------------------------------------------------------------ build, check, write
const countShapes = (model) => { let n = 0; const w = (l) => l.forEach((x) => { if (x.shape.type !== 'none') n++; if (x.children) w(x.children); }); w(model.nodes); return n; };
const problems = [];
const rig = buildModel();
const hidden = hiddenFaces(rig, { loose: /^Separator_/ });
const sheet = rig.unwrap({ gutter: 2, hidden, width: 128 });
const built = checkRig(NAME, rig, sheet);
problems.push(...built.problems);
const poses = [
  { anim: CLIP, frame: 30, label: 'jaws in, ring +9, sample up' },
  { anim: CLIP, frame: 90, label: 'jaws in, ring -9, sample down' },
];
const accepted = { SuspendedSample: 'the sample floats between the jaws, as shipped' };
const joints = checkJoints(NAME, rig, built.model, { anchor: 'Plinth', poses, accepted });
problems.push(...joints.problems, ...checkHidden(NAME, built.model, hidden, poses).problems);
const cell = checkCell(NAME, built.model, { cells: [1, 1, 1] });
problems.push(...cell.problems);
const size = sizeOf(built.model, { unitsPerBlock: 32 });
if (size.max[1] > 48) problems.push(`${NAME}: ${size.max[1]} units tall, above its 1.5 block hitbox`);
const painted = paintRig(rig, { byIsland: BY_ISLAND, byMaterial: BY_MATERIAL, light: 0.6, assemblyOf });
for (const bad of clearBoxTexels(painted)) problems.push(`${NAME}, painted: ${bad} is see-through on a box face`);
const guide = rig.texture(MATERIALS);

console.log(`model kit ${KIT_VERSION}`);
console.log(report(NAME, rig, sheet, built.nodes));
for (const note of [...joints.notes, ...cell.notes]) console.log(note);
console.log(`${NAME}: ${countShapes(built.model)} shapes, ${size.units.map((v) => Math.round(v * 10) / 10).join(' x ')} units, ${size.blocks.join(' x ')} blocks.`);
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
