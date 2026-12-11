// Flux Furnace and Flux Furnace tier 2, remodel in the new chunky style. Brief: docs/models/REMODEL_BRIEF.md
//
//   node tools/models/flux_furnace.build.mjs           write both models, the guide and the painted texture
//   node tools/models/flux_furnace.build.mjs --check   build in memory and run the checks only
//
// Writes only to docs/models/FluxFurnace/ (never the shipped asset pack).
//
// Animated node names (flux_furnace_working.blockyanim drives both tiers), kept with the same job:
//   Furnace_Fan       spins a full turn round Y, pivot at the fan centre on top of the chamber
//   Furnace_Shutters  slides 0.25 out along +Z, the two heat shutters in front of the crucible
// No Java refers to node names. The item picks the tier 2 model by block state (Tier2, Tier2Working), set by
// MachineWorkEffects from the factory tier.
//
// ONE rig holds every part of tier 2. Tier 1 is the same written model with the TierTwo* nodes taken out, so the
// two share one UV sheet and one painted texture. The tier 2 parts are a joint group of their own for hidden
// faces (they hide nothing tier 1 shows) and an assembly of their own for painting (they leave no shadow on the
// chamber that tier 1 would show).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Rig, hiddenFaces, checkRig, checkJoints, checkHidden, checkCell, report, sizeOf, writePng, drawUvMap, paintRig, clearBoxTexels, rng, blotch, valueNoise, KIT_VERSION } from './kit/index.mjs';
import { COPPER, STEEL, CERAMIC, CYAN, PURPLE, ORANGE, wear, rivetRun, glow } from './machine-paint.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'docs/models/FluxFurnace');
const CHECK_ONLY = process.argv.includes('--check');
const NAME = 'flux_furnace';
const NAME2 = 'flux_furnace_tier2';
const CLIP = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/main/resources/Common/Blocks/StrangeMatter/Automation/flux_furnace_working.blockyanim'), 'utf8'));
const ANIMATED = /^(Furnace_Fan|Furnace_Shutters)$/;
const TIER2 = /^TierTwo/;

// ------------------------------------------------------------------ the model
// A heavy plinth on four feet with a pale deck; on it the insulated chamber between two ceramic cheeks; round
// the front window a ring of copper induction coil (eight chunky segments); the orange crucible behind two heat
// shutters; an octagonal exhaust collar on top with the fan in it; a rear service hatch; the power socket at the
// back of the plinth where the shipped one is; the instrument screen at the front left.
const RING = { c: [0, 20.25], r: 8.5, z: 9 }; // lowered 0.75 so the diagonal corners stay under the cell top // centre (x, y), radius to the middle of the coil, depth of its middle
const FAN = [0, 30, -2]; // fan pivot: centre of the collar
const MATERIALS = { default: '#8a8f9a', steel: '#3b4256', light: '#667192', copper: '#ac5d36', ceramic: '#cfe6e0', glow: '#52f1f5', orange: '#ff9a3c', purple: '#8950d8' };

function buildModel() {
  const r = new Rig({ groups: ['Body', 'Parts', 'Small'], shading: 'standard', format: 'prop' });
  r.bone('Furnace');
  const P = { parent: 'Furnace' };
  const foot = { key: 'Foot', group: 'Small', mat: 'steel', paired: 'sides' };
  for (const [x, z, n] of [[-10, -10, 'Foot_BL'], [10, -10, 'Foot_BR'], [-10, 10, 'Foot_FL'], [10, 10, 'Foot_FR']]) r.box(n, { ...P, from: [x - 3, 0, z - 3], to: [x + 3, 6, z + 3], uv: foot });
  r.box('Plinth', { ...P, from: [-14, 4.5, -14], to: [14, 11.5, 14], uv: { group: 'Body', mat: 'steel' } });
  r.box('Deck', { ...P, from: [-15, 10.5, -15], to: [15, 13.5, 15], uv: { group: 'Body', mat: 'light' } });
  r.box('PowerSocket', { ...P, from: [-4, 5, -15], to: [4, 10, -13], uv: { group: 'Small', mat: 'copper', paired: 'sides' } });
  r.box('InstrumentBezel', { ...P, from: [-11, 5, 13], to: [-1, 10, 15], uv: { group: 'Small', mat: 'steel', paired: 'sides' } });
  r.box('InstrumentScreen', { ...P, from: [-10, 6, 13.5], to: [-2, 9, 15.5], shading: 'fullbright', uv: { group: 'Small', mat: 'glow', paired: 'sides' } });
  r.box('Chamber', { ...P, from: [-11, 12.5, -12], to: [11, 28.5, 8], uv: { group: 'Body', mat: 'steel' } });
  const cheek = { key: 'Cheek', group: 'Parts', mat: 'ceramic', paired: 'sides' };
  r.box('CeramicCheek_L', { ...P, from: [-13, 12.5, -9], to: [-9, 29.5, 9], uv: cheek });
  r.box('CeramicCheek_R', { ...P, from: [9, 12.5, -9], to: [13, 29.5, 9], uv: cheek });
  r.box('RearHatch', { ...P, from: [-8, 15, -13], to: [8, 25, -11], uv: { group: 'Parts', mat: 'light', paired: 'sides' } });
  r.box('HotCrucible', { ...P, from: [-5, 15.5, 6.5], to: [5, 21.5, 9.5], shading: 'fullbright', uv: { group: 'Small', mat: 'orange', paired: 'sides' } });
  // The coil: eight segments, each 10 long and 4 thick, turned round the window's centre and overlapping their
  // neighbours at the corners.
  for (let k = 0; k < 8; k++) {
    const a = (k * 45 * Math.PI) / 180;
    // Straight and diagonal segments differ in depth (4 and 5), so no two neighbours share a front or back plane.
    const diag = k % 2 === 1;
    r.box(`InductionCoil${k}`, { ...P, at: [RING.c[0] + RING.r * Math.sin(a), RING.c[1] + RING.r * Math.cos(a), RING.z], rot: [0, 0, -k * 45], size: [11, 4, diag ? 5 : 4], ...(k === 0 ? { joins: ['Chamber'] } : {}), uv: { key: diag ? 'CoilD' : 'Coil', group: 'Parts', mat: 'copper', paired: 'sides' } });
  }
  // The heat shutters: a bone of the clip's name, at the middle of the pair.
  r.bone('Furnace_Shutters', { ...P, at: [0, 21, 8.5] });
  const shutter = { key: 'Shutter', group: 'Small', mat: 'light', paired: 'sides' };
  r.box('HeatShutter_L', { parent: 'Furnace_Shutters', from: [-8, 16, 7.25], to: [-4, 26, 12.25], uv: shutter });
  r.box('HeatShutter_R', { parent: 'Furnace_Shutters', from: [4, 16, 7.25], to: [8, 26, 12.25], uv: shutter });
  // The exhaust collar: an octagon of two crossed boxes, one a unit lower so their tops do not share a plane.
  r.box('ExhaustCollarA', { ...P, from: [-6, 27.5, -6], to: [6, 30.5, 2], uv: { group: 'Parts', mat: 'light', paired: 'sides' } });
  r.box('ExhaustCollarB', { ...P, from: [-4, 27, -8], to: [4, 30, 4], uv: { group: 'Parts', mat: 'light', paired: 'sides' } });
  // The fan: two crossed blades on a bone at the collar's centre, spinning round Y.
  r.bone('Furnace_Fan', { ...P, at: FAN });
  r.box('FanBlade0', { parent: 'Furnace_Fan', at: [FAN[0], 30.25, FAN[2]], size: [10, 2, 3], uv: { key: 'Blade', group: 'Small', mat: 'steel', paired: 'sides' } });
  r.box('FanBlade1', { parent: 'Furnace_Fan', at: [FAN[0], 30.75, FAN[2]], rot: [0, 90, 0], size: [10, 2, 3], uv: { key: 'Blade', group: 'Small', mat: 'steel', paired: 'sides' } });
  // ---- tier 2: a capacitor stack on each side with a cyan power strip, and a purple badge at the front.
  const cap = { key: 'TierTwoCapacitor', group: 'Parts', mat: 'steel', paired: 'sides' };
  r.box('TierTwoCapacitor_L', { ...P, from: [-14.5, 13, -7], to: [-10.5, 26, 4], uv: cap });
  r.box('TierTwoCapacitor_R', { ...P, from: [10.5, 13, -7], to: [14.5, 26, 4], uv: cap });
  const strip = { key: 'TierTwoStrip', group: 'Small', mat: 'glow', paired: 'sides' };
  r.box('TierTwoPowerStrip_L', { ...P, from: [-15.5, 15.5, -3], to: [-13.5, 24.5, 0], shading: 'fullbright', uv: strip });
  r.box('TierTwoPowerStrip_R', { ...P, from: [13.5, 15.5, -3], to: [15.5, 24.5, 0], shading: 'fullbright', uv: strip });
  r.box('TierTwoBadge', { ...P, from: [9.5, 25, 8], to: [12.5, 28, 10], shading: 'fullbright', uv: { group: 'Small', mat: 'purple', paired: 'sides' } });
  return r;
}

// ------------------------------------------------------------------ the paint
const W = (f, p, q) => f.world(p, q);

/** The plinth: blue steel plates, a vent slot band on each side, a copper serial plate and an orange gauge in front. */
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
    // The side service vent, as on the shipped plinth: long slots between y 5 and 9, a little off centre.
    const p0 = 6 + Math.floor(pick() * 3);
    for (let i = 0; i < 2; i++) for (let p = p0; p < p0 + 16; p++) { f.light(p, 2 + i * 2, -14); f.light(p, 3 + i * 2, 3); }
    f.rivet(p0 - 2, 2, 2, 0.9, STEEL.tone(48));
    f.rivet(p0 + 17, 4, 2, 0.9, STEEL.tone(48));
  }
  if (back) {
    // The socket's shadow on the plinth, deepest under it.
    for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) {
      const w = W(f, p, q);
      if (Math.abs(w.x) < 5 && w.y < 11 && w.y > 4) f.light(p, q, Math.abs(w.x) >= 4 ? -7 : 0);
    }
    rivetRun(f, 3, 2, 1, 0, 2, pick, STEEL.tone(46));
  }
  if (front) {
    // The bezel's shadow, a copper serial plate and an orange thermal gauge right of centre.
    for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) {
      const w = W(f, p, q);
      if (w.x >= -12 && w.x < 0 && w.y < 10.5 && !(w.x >= -11 && w.x < -1 && w.y >= 5)) f.light(p, q, -8);
    }
    const gp = Math.round(f.w * 0.66);
    for (let p = gp; p < gp + 6; p++) for (let q = 2; q < 4; q++) { f.put(p, q, ORANGE, 0.95); f.light(p, q, q === 2 ? 14 : 8); }
    for (let p = gp - 1; p < gp + 7; p++) { f.light(p, 1, -8); f.light(p, 4, -8); }
    for (let q = 2; q < 4; q++) { f.light(gp - 1, q, -8); f.light(gp + 6, q, -8); }
    for (let q = 5; q < 7; q++) for (let p = gp; p < gp + 5; p++) { f.put(p, q, COPPER.tone(50), 1); if (q === 5) f.light(p, q, 6); }
    f.rivet(f.w - 3, 2, 2, 0.9, STEEL.tone(50));
  }
  // Bindings round the front corners, in model space so they run round them.
  for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) {
    const w = W(f, p, q);
    if (w.z > 10.5 && Math.abs(w.x) > 11.5) {
      f.put(p, q, STEEL.tone(40), 1);
      if (Math.abs(Math.abs(w.x) - 11.5) < 0.6 || Math.abs(w.z - 10.5) < 0.6) f.light(p, q, -7);
    }
  }
  return wear(f, { grime: 9 });
}

/** The deck: pale steel; on top a dark teal glass inset round the chamber, a seam, scuffs. */
function deck(f) {
  if (f.kind === 'under') return f.fill(STEEL.tone(14)).mottle(1, 6);
  f.fill(STEEL.tone(f.kind === 'top' ? 46 : 40));
  const pick = rng(f.seed ^ 0x61);
  if (f.kind === 'top') {
    // The glass inset: 3 texels in from the rim, a dark teal pane in two uneven sheets with a glint.
    const glass = { L: 26, a: -12, b: -8 };
    for (let q = 3; q < f.h - 3; q++) for (let p = 3; p < f.w - 3; p++) {
      const e = Math.min(p - 3, q - 3, f.w - 4 - p, f.h - 4 - q);
      f.put(p, q, glass, 1);
      if (e === 0) f.light(p, q, -8);
      else if ((p + q) % 11 === 0 && p < f.w / 2) f.light(p, q, 6);
    }
    const sp = Math.round(f.w * 0.62);
    f.seamV(sp, 3, f.h - 3, -10, 0);
    rivetRun(f, 1, 2, 0, 1, 6, pick, STEEL.tone(58));
    rivetRun(f, f.w - 2, 4, 0, 1, 5, pick, STEEL.tone(58));
  } else {
    if (f.w > 20) rivetRun(f, 4 + Math.floor(pick() * 5), 1, 1, 0, 3, pick, STEEL.tone(56));
  }
  return wear(f, { edge: 9, grime: 4, scratch: 6 });
}

/** The chamber: dark insulated steel. Front: a soot-dark recess round the crucible. Back: hatch shadow. Sides: plates. */
function chamber(f) {
  if (f.kind === 'under') return f.fill(STEEL.tone(10));
  f.fill(STEEL.tone(f.kind === 'top' ? 24 : 18));
  const pick = rng(f.seed ^ 0x71);
  if (f.kind === 'top') {
    const qa = Math.round(f.h * 0.75);
    f.seamH(qa, 0, f.w, -9, 2);
    rivetRun(f, 2, qa + 2, 1, 0, 4, pick, STEEL.tone(46));
    // Soot round the collar.
    for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) {
      const w = W(f, p, q);
      const d = Math.hypot(w.x - FAN[0], w.z - FAN[2]);
      if (d < 9) f.light(p, q, -(9 - d) * 0.9);
    }
  } else if (f.faces.includes('front')) {
    // The window recess: darker, sooted toward the top, a lit sill under it.
    for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) {
      const w = W(f, p, q);
      const inR = Math.hypot(w.x - RING.c[0], w.y - RING.c[1]);
      if (inR < 8) { f.put(p, q, STEEL.tone(10), 1); f.light(p, q, w.y > 22 ? -3 : 0); }
    }
  } else if (f.faces.includes('back')) {
    const split = Math.round(f.w * 0.4);
    f.tone((p) => (p < split ? 1.5 : -1));
    f.seamH(2, 0, f.w, -8, 2);
    rivetRun(f, 2, 4, 0, 1, 3, pick, STEEL.tone(46));
    for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) {
      const w = W(f, p, q);
      if (w.x >= -9 && w.x < 9 && w.y >= 14 && w.y < 15) f.light(p, q, -9); // the hatch's shadow under it
    }
  } else {
    const split = Math.round(f.w * (0.35 + pick() * 0.3));
    f.tone((p) => (p < split ? 1.5 : -1.5));
    f.seamV(split, 0, f.h, -10, 2);
    rivetRun(f, split + 2, 2, 0, 1, 3, pick, STEEL.tone(46));
  }
  return wear(f, { grime: 8, scratch: 5 });
}

/** The ceramic cheeks: pale mint insulators, two ribs across, a chip here and there, heat-browned near the front. */
function cheek(f) {
  if (f.kind === 'under') return f.fill(CERAMIC.tone(54));
  f.fill(CERAMIC.tone(f.kind === 'top' ? 86 : 80));
  const pick = rng(f.seed ^ 0x81);
  if (f.kind === 'side') {
    const r1 = 3 + Math.floor(pick() * 2);
    f.seamH(r1, 0, f.w, -10, 3);
    f.seamH(f.h - 5, 0, f.w, -9, 2);
    if (f.w > 10) f.seamV(Math.round(f.w * (0.45 + pick() * 0.15)), r1 + 1, f.h - 5, -8, 2);
    const scorch = blotch(f.seed ^ 0x83, 5);
    for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) {
      const w = W(f, p, q);
      if (w.z > 4 && scorch(p, q) > 0.45) f.put(p, q, COPPER.tone(62), 0.25);
    }
  }
  return wear(f, { mottle: 2, scratch: 4, grime: 6, edge: 5, scuff: 3 });
}

/** A coil segment: copper windings, a wire groove every 3 texels, ceramic spacer at one end, tarnish. */
function coil(f) {
  f.fill(COPPER.tone(f.kind === 'top' ? 52 : f.kind === 'under' ? 30 : 44));
  if (f.kind === 'side' || f.kind === 'mixed') {
    const along = f.w >= f.h;
    const n = along ? f.w : f.h;
    for (let i = 0; i < n; i++) {
      if (i % 3 !== 2) continue;
      for (let j = 0; j < (along ? f.h : f.w); j++) along ? f.light(i, j, -9) : f.light(j, i, -9);
    }
    // A ceramic spacer at the end of each segment, as the shipped coil has.
    if (n >= 8) for (let j = 0; j < (along ? f.h : f.w); j++) for (const i of [0, 1]) along ? f.put(i, j, CERAMIC.tone(80), 1) : f.put(j, i, CERAMIC.tone(80), 1);
  }
  const tarnish = blotch(f.seed ^ 0x85, 4);
  for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) if (tarnish(p, q) > 0.64) f.light(p, q, -6);
  return wear(f, { mottle: 3, scratch: 5, grime: 3, edge: 9, scuff: 6 });
}

/** The crucible: molten orange, a brighter pour line, a dark crust at the rim. Fullbright. */
function crucible(f) {
  f.fill(ORANGE);
  const crust = blotch(f.seed ^ 0x91, 3);
  return f.tone((p, q) => {
    const e = Math.min(p, q, f.w - 1 - p, f.h - 1 - q);
    let t = 6 - (q / Math.max(1, f.h - 1)) * 10;
    if (e === 0) t -= 14;
    if (crust(p, q) > 0.62) t -= 8;
    if (q === Math.floor(f.h * 0.4) && p > 1 && p < f.w - 2) t += 10;
    return t;
  });
}

/** The heat shutters: pale steel louvres, a handle with its shadow. */
function shutter(f) {
  if (f.kind !== 'side') return f.fill(STEEL.tone(f.kind === 'top' ? 48 : 20)).mottle(1, 5);
  f.fill(STEEL.tone(40));
  if (f.faces.includes('front') && f.w >= 4) {
    for (const q of [2, 5, 8]) for (let p = 0; p < f.w; p++) { f.light(p, q, -10); f.light(p, q - 1, 4); }
    const hp = 1;
    for (let q = 3; q < 7; q++) { f.put(hp, q, COPPER.tone(56), 1); f.light(hp + 1, q, -8); }
  }
  return wear(f, { scratch: 3, grime: 6, edge: 7 });
}

/** The collar: pale steel ring with a bolt circle; its top a dark grille the fan sits in. */
function collar(f) {
  f.fill(STEEL.tone(f.kind === 'top' ? 34 : 42));
  const pick = rng(f.seed ^ 0xa1);
  if (f.kind === 'side') {
    f.seamH(f.h - 1, 0, f.w, -6, 0);
    for (let p = 1 + Math.floor(pick() * 2); p < f.w - 1; p += 3 + Math.floor(pick() * 2)) f.rivet(p, 1, 2, 0.8, STEEL.tone(56));
  } else if (f.kind === 'top') {
    for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) {
      const w = W(f, p, q);
      const d = Math.hypot(w.x - FAN[0], w.z - FAN[2]);
      if (d < 5.2) { f.put(p, q, STEEL.tone(8), 1); if ((p + q) % 2 === 0 && d > 1.5) f.light(p, q, 4); }
      else if (d < 6.2) f.light(p, q, -6);
    }
  }
  return wear(f, { edge: 7, grime: 6, scratch: 3 });
}

/** The fan blades: dark steel, a lit leading edge, a copper hub painted at the crossing. */
function blade(f) {
  f.fill(STEEL.tone(f.kind === 'top' ? 34 : 24));
  if (f.kind === 'top') {
    for (let p = 0; p < f.w; p++) f.light(p, 0, 7);
    const c = Math.floor(f.w / 2);
    for (let p = c - 1; p <= c; p++) for (let q = 0; q < f.h; q++) f.put(p, q, COPPER.tone(56), 1);
  }
  return wear(f, { scratch: 0, grime: 3, edge: 6 });
}

/** The rear hatch: a lighter plate, its grille of slots, four fasteners in uneven places. */
function rearHatch(f) {
  if (f.kind !== 'side') return f.fill(STEEL.tone(f.kind === 'top' ? 44 : 16)).mottle(1, 5);
  f.fill(STEEL.tone(34));
  if (f.faces.includes('back') && f.w >= 12) {
    for (let p = 0; p < f.w; p++) f.light(p, 0, 7);
    for (let i = 0; i < 4; i++) for (let p = 3; p < f.w - 3; p++) { f.light(p, 2 + i * 2, -14); f.light(p, 3 + i * 2, 3); }
    for (const [p, q] of [[1, 1], [f.w - 2, 1], [1, f.h - 2], [f.w - 3, f.h - 2]]) f.rivet(p, q, 2, 0.9, STEEL.tone(54));
  }
  return wear(f, { scratch: 4, grime: 6, edge: 8 });
}

/** The power socket: copper housing, a dark contact slot in the middle. */
function socket(f) {
  f.fill(COPPER.tone(f.kind === 'top' ? 52 : 42));
  if (f.kind === 'side' && f.w >= 6) {
    for (let q = 1; q < f.h - 1; q++) for (let p = 2; p < f.w - 2; p++) { f.put(p, q, STEEL.tone(10), 1); if (q === 1) f.light(p, q, -4); }
    for (let p = 3; p < f.w - 3; p += 2) { f.put(p, 2, COPPER.tone(64), 1); f.light(p, 2, 6); }
  }
  return wear(f, { scratch: 3, grime: 4, edge: 8, scuff: 5 });
}

/** The instrument bezel: dark steel frame, lit brow. */
function bezel(f) {
  f.fill(STEEL.tone(f.kind === 'top' ? 34 : 20));
  if (f.kind === 'side') for (let p = 0; p < f.w; p++) f.light(p, 0, 7);
  return wear(f, { scratch: 3, grime: 4, edge: 7 });
}

/** The screen: dark teal glass, a cyan bar graph and a readout line. Fullbright. */
function screen(f) {
  f.fill({ L: 24, a: -14, b: -7 });
  if (!f.faces.includes('front') || f.w < 6) return f.mottle(1, 4);
  const heights = [1, 2, 3, 2, 3, 1];
  for (let p = 1; p < f.w - 1; p++) {
    const hgt = heights[(p - 1) % heights.length];
    for (let q = f.h - hgt; q < f.h; q++) { f.put(p, q, CYAN, 1); f.light(p, q, 14); }
  }
  f.put(f.w - 1, 0, ORANGE, 1);
  return f.tone((p, q) => (p + q < 3 ? 4 : 0));
}

/** The tier 2 capacitors: navy cans with copper cooling fins painted across, bolted top. */
function capacitor(f) {
  if (f.kind === 'under') return f.fill(STEEL.tone(10));
  f.fill(STEEL.tone(f.kind === 'top' ? 30 : 20));
  const pick = rng(f.seed ^ 0xb1);
  if (f.kind === 'side') {
    // Four copper fins, as the shipped tier 2 has, each lit on top with its shadow under it.
    for (const q0 of [1, 4, 7, 10]) for (let p = 0; p < f.w; p++) {
      if (q0 >= f.h) continue;
      f.put(p, q0, COPPER.tone(50), 1);
      f.light(p, q0, 6);
      if (q0 + 1 < f.h) f.light(p, q0 + 1, -9);
    }
    if (f.w > 6) f.rivet(f.w - 3, f.h - 2, 2, 0.9, STEEL.tone(46));
  } else if (f.kind === 'top') {
    rivetRun(f, 1, 1, 0, 1, 3, pick, STEEL.tone(50));
  }
  return wear(f, { scratch: 3, grime: 5, edge: 8 });
}

const BY_ISLAND = {
  Foot: (f) => wear(f.fill(STEEL.tone(f.kind === 'top' ? 20 : 15)), { edge: 9, scratch: 0, grime: 4 }),
  Plinth: plinth, Deck: deck, Chamber: chamber, Cheek: cheek, Coil: coil, CoilD: coil, HotCrucible: crucible, Shutter: shutter,
  ExhaustCollarA: collar, ExhaustCollarB: collar, Blade: blade, RearHatch: rearHatch, PowerSocket: socket,
  InstrumentBezel: bezel, InstrumentScreen: screen, TierTwoCapacitor: capacitor, TierTwoStrip: glow(CYAN), TierTwoBadge: glow(PURPLE),
};
const BY_MATERIAL = { default: (f) => wear(f.fill(STEEL.tone(24))) };
// Moving and tier 2 parts are assemblies of their own: they take shadow from the body but leave none on it.
function assemblyOf(n) {
  if (TIER2.test(n.name)) return 'tier2';
  for (let m = n; m; m = m.parent) if (ANIMATED.test(m.name)) return m.name;
  return 'body';
}

// ------------------------------------------------------------------ build, check, write
/** The written model without the tier 2 nodes. */
function prune(model) {
  const strip = (list) => list.filter((n) => !TIER2.test(n.name)).map((n) => (n.children ? { ...n, children: strip(n.children) } : n));
  return { ...model, nodes: strip(model.nodes) };
}
const countShapes = (model) => { let n = 0; const w = (l) => l.forEach((x) => { if (x.shape.type !== 'none') n++; if (x.children) w(x.children); }); w(model.nodes); return n; };

const problems = [];
const rig = buildModel();
const hidden = hiddenFaces(rig, { loose: /^(Furnace_Fan|Furnace_Shutters|TierTwo)/ });
const sheet = rig.unwrap({ gutter: 2, hidden, width: 128 });
const built = checkRig(NAME2, rig, sheet);
problems.push(...built.problems);
const model2 = built.model;
const model1 = prune(model2);
const hidden1 = new Map([...hidden].filter(([k]) => !TIER2.test(k)));
const poses = [
  { anim: CLIP, frame: 15, label: 'fan at 45 degrees' },
  { anim: CLIP, frame: 30, label: 'shutters out, fan at 90' },
];
const notes = [];
for (const [label, model, hid] of [[NAME, model1, hidden1], [NAME2, model2, hidden]]) {
  const joints = checkJoints(label, rig, model, { anchor: 'Plinth', poses });
  problems.push(...joints.problems, ...checkHidden(label, model, hid, poses).problems);
  const cell = checkCell(label, model, { cells: [1, 1, 1] });
  problems.push(...cell.problems);
  notes.push(...joints.notes, ...cell.notes);
  const size = sizeOf(model, { unitsPerBlock: 32 });
  notes.push(`${label}: ${countShapes(model)} shapes, ${size.units.map((v) => Math.round(v * 10) / 10).join(' x ')} units, ${size.blocks.join(' x ')} blocks.`);
}
const painted = paintRig(rig, { byIsland: BY_ISLAND, byMaterial: BY_MATERIAL, light: 0.6, assemblyOf });
for (const bad of clearBoxTexels(painted)) problems.push(`${NAME}, painted: ${bad} is see-through on a box face`);
const guide = rig.texture(MATERIALS);

console.log(`model kit ${KIT_VERSION}`);
console.log(report(NAME2, rig, sheet, built.nodes));
for (const note of notes) console.log(note);
if (problems.length) {
  console.error(`\n${problems.length} problem(s):\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
if (CHECK_ONLY) { console.log('\nChecks passed (nothing written).'); process.exit(0); }
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, `${NAME}.blockymodel`), JSON.stringify(model1, null, 2) + '\n');
fs.writeFileSync(path.join(OUT, `${NAME2}.blockymodel`), JSON.stringify(model2, null, 2) + '\n');
writePng(path.join(OUT, `${NAME}_guide.png`), sheet.width, sheet.height, guide);
writePng(path.join(OUT, `${NAME}_painted.png`), painted.width, painted.height, painted.rgba);
const map = drawUvMap(sheet, guide);
writePng(path.join(OUT, `${NAME}_uv_map.png`), map.width, map.height, map.rgba);
console.log(`\nWritten to ${path.relative(ROOT, OUT)} (both tiers share ${NAME}_painted.png).`);
