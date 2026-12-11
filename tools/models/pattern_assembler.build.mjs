// Pattern Assembler, all three tiers, remodel and repaint for review (docs/models/REMODEL_BRIEF.md).
//
//   node tools/models/pattern_assembler.build.mjs           write the three test models, guide and painted textures
//   node tools/models/pattern_assembler.build.mjs --check   build in memory and run the checks only
//
// Writes only to docs/models/PatternAssembler/ (never the shipped asset pack).
//
// ANIMATED NODE NAMES (pattern_assembler_working.blockyanim, played by every tier's Working state). Kept:
//   Assembler_Carriage   shapeless; slides along X by -7 and +7 under the crossbeam. Carries the carriage block,
//                        its cyan lamp, the ceramic insulator and Assembler_Tool.
//   Assembler_Tool       shapeless, child of the carriage; dips 2 units down in Y. Carries the copper tool head
//                        and its purple glowing tip.
// No Java refers to node names; the item picks a tier's model by block state (Tier2, Tier3 and their Working
// states), so the other names are free.
//
// One rig function builds every tier; tier 2 adds two auxiliary coils with purple lamps under the crossbeam,
// tier 3 adds a control rack with a screen behind the plate and a beacon on the beam, as the shipped tiers do.
// The three models share ONE texture sheet, laid out on tier 3, as the shipped ones share automation.png.
// The ports stay where the shipped model has them: the power socket at the back, a service hatch on each end.
//
// The model spans two cells in +X: the origin is the bottom centre of the first cell, as in the shipped model and
// the item's hitbox (SM_Pattern_Assembler: 2 x 1.5 x 1 blocks from that cell's corner).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Rig, hiddenFaces, checkRig, checkJoints, checkHidden, checkCell, report, sizeOf, writePng, drawUvMap, paintRig, clearBoxTexels, rng, blotch, valueNoise, readJson, KIT_VERSION } from './kit/index.mjs';
import { COPPER, STEEL, CERAMIC, CYAN, PURPLE, ORANGE, wear, rivetRun, glow } from './machine-paint.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'docs/models/PatternAssembler');
const CLIP = path.join(ROOT, 'src/main/resources/Common/Blocks/StrangeMatter/Automation/pattern_assembler_working.blockyanim'); // read only
const CHECK_ONLY = process.argv.includes('--check');
const NAME = 'pattern_assembler';
const TIERS = [{ tier: 1, file: 'pattern_assembler' }, { tier: 2, file: 'pattern_assembler_tier2' }, { tier: 3, file: 'pattern_assembler_tier3' }];
const ANIMATED = /^Assembler_/;
const MATERIALS = { default: '#8a8f9a', steel: '#3b4256', light: '#667192', copper: '#ac5d36', ceramic: '#cfe6e0', glow: '#52f1f5', purple: '#8950d8' };

// ------------------------------------------------------------------ the model
// A long assembly bench: a navy plinth on four feet with a pale ceramic deck, a glowing pattern plate in the
// middle, a gantry of two copper-banded pillars and a crossbeam, and the tool carriage hanging from the beam.
// A console with a screen on the left of the deck, a parts tray on the right. Every part runs a unit into what it
// stands on.
function buildModel(tier) {
  const r = new Rig({ groups: ['Body', 'Gantry', 'Small'], shading: 'standard', format: 'prop' });
  r.bone('Assembler');
  const P = { parent: 'Assembler' };
  const foot = { key: 'Foot', group: 'Small', mat: 'steel', paired: 'sides' };
  for (const [x, z, n] of [[-10, -9, 'Foot_BL'], [-10, 9, 'Foot_FL'], [42, -9, 'Foot_BR'], [42, 9, 'Foot_FR']]) r.box(n, { ...P, from: [x - 3, 0, z - 3], to: [x + 3, 5, z + 3], uv: foot });
  r.box('Plinth', { ...P, from: [-14, 4, -13], to: [46, 15, 13], uv: { group: 'Body', mat: 'steel' } });
  r.box('Deck', { ...P, from: [-15, 14, -14], to: [47, 18, 14], uv: { group: 'Body', mat: 'ceramic' } });
  // Ports: the service hatches on both ends, the power socket at the back (centred where the two cells meet).
  r.box('Hatch_L', { ...P, from: [-15, 6, -8], to: [-13, 12, 8], uv: { key: 'Hatch', group: 'Small', mat: 'light', paired: 'sides' } });
  r.box('Hatch_R', { ...P, from: [45, 6, -8], to: [47, 12, 8], uv: { key: 'Hatch', group: 'Small', mat: 'light', paired: 'sides' } });
  r.box('PowerSocket', { ...P, from: [12, 5, -15], to: [20, 11, -12], uv: { group: 'Small', mat: 'copper', paired: 'sides' } });
  r.box('FrontLamps', { ...P, from: [8, 7, 12], to: [24, 10, 14], shading: 'fullbright', uv: { group: 'Small', mat: 'glow', paired: 'sides' } });
  r.box('PatternPlate', { ...P, from: [3, 17, -7], to: [29, 19, 11], shading: 'fullbright', uv: { group: 'Body', mat: 'glow' } });
  r.box('Console', { ...P, from: [-12, 17, 3], to: [0, 27, 12], uv: { group: 'Small', mat: 'steel' } });
  r.box('ConsoleScreen', { ...P, from: [-10, 19, 11], to: [-2, 26, 13], shading: 'fullbright', uv: { group: 'Small', mat: 'glow', paired: 'sides' } });
  r.box('PartsTray', { ...P, from: [34, 17, -1], to: [46, 21, 12], uv: { group: 'Small', mat: 'steel' } });
  // The gantry.
  r.box('Pillar_L', { ...P, from: [-12, 17, -11], to: [-6, 39, -4], uv: { key: 'Pillar', group: 'Gantry', mat: 'steel', paired: 'sides' } });
  r.box('Pillar_R', { ...P, from: [38, 17, -11], to: [44, 39, -4], uv: { key: 'Pillar', group: 'Gantry', mat: 'steel', paired: 'sides' } });
  r.box('Crossbeam', { ...P, from: [-13, 38, -12], to: [45, 43, 0], uv: { group: 'Gantry', mat: 'light' } });
  // The moving carriage (names kept for the clip).
  r.bone('Assembler_Carriage', { ...P, at: [16, 36, -5] });
  const C = { parent: 'Assembler_Carriage' };
  r.box('Carriage', { ...C, from: [10, 33, -10], to: [22, 39, -1], uv: { group: 'Small', mat: 'steel' } });
  r.box('CarriageLamp', { ...C, from: [13, 35, -2], to: [19, 37, 0], shading: 'fullbright', uv: { group: 'Small', mat: 'glow', paired: 'sides' } });
  r.box('ToolCeramic', { ...C, from: [13, 30, -8], to: [19, 34, -2], uv: { group: 'Small', mat: 'ceramic', paired: 'sides' } });
  r.bone('Assembler_Tool', { ...C, at: [16, 31, -4] });
  const T = { parent: 'Assembler_Tool' };
  r.box('ToolHead', { ...T, from: [14, 25, -7], to: [18, 33, -3], uv: { group: 'Small', mat: 'copper', paired: 'sides' } });
  r.box('ToolTip', { ...T, from: [15, 22, -6], to: [17, 26, -4], shading: 'fullbright', uv: { group: 'Small', mat: 'purple', paired: 'sides' } });
  if (tier >= 2) {
    // Tier 2: two auxiliary coils hung under the beam inside the pillars, each with a purple power lamp.
    for (const [x, s] of [[-5, 'L'], [31, 'R']]) {
      r.box(`AuxCoil_${s}`, { ...P, from: [x, 31, -11], to: [x + 6, 39, -4], uv: { key: 'AuxCoil', group: 'Gantry', mat: 'copper', paired: 'sides' } });
      r.box(`TierLamp_${s}`, { ...P, from: [x + 1, 33, -5], to: [x + 5, 38, -3], shading: 'fullbright', uv: { key: 'TierLamp', group: 'Small', mat: 'purple', paired: 'sides' } });
    }
  }
  if (tier >= 3) {
    // Tier 3: a control rack with a big screen behind the plate, and a beacon on the beam.
    r.box('ControlRack', { ...P, from: [7, 17, -13], to: [25, 31, -8], uv: { group: 'Small', mat: 'steel' } });
    r.box('RackScreen', { ...P, from: [9, 20, -9], to: [23, 29, -7], shading: 'fullbright', uv: { group: 'Small', mat: 'glow', paired: 'sides' } });
    r.box('Beacon', { ...P, from: [27, 42, -10], to: [31, 45, -6], uv: { group: 'Small', mat: 'light', paired: 'sides' } });
    r.box('BeaconLamp', { ...P, from: [28, 44, -9], to: [30, 48, -7], shading: 'fullbright', uv: { group: 'Small', mat: 'glow', paired: true } });
  }
  return r;
}

// ------------------------------------------------------------------ the paint
const W = (f, p, q) => f.world(p, q);
const isFace = (f, n) => f.faces.includes(n);
const deepTeal = { L: 20, a: -13, b: -7 };

/** The plinth: navy plates of unequal width, rivet clumps, an ID plate round the front lamps, grime low down. */
function plinth(f) {
  if (f.kind !== 'side') return f.fill(STEEL.tone(10)).mottle(1, 6);
  f.fill(STEEL.tone(21));
  const pick = rng(f.seed ^ 0x2b);
  const front = isFace(f, 'front');
  const back = isFace(f, 'back');
  if (f.w > 40) {
    // Plates: two seams, never evenly spaced, and a slightly different tone each.
    const s1 = Math.round(f.w * (0.18 + pick() * 0.08));
    const s2 = Math.round(f.w * (0.66 + pick() * 0.1));
    f.tone((p) => (p < s1 ? 1.5 : p < s2 ? -0.5 : 2));
    f.seamV(s1, 1, f.h, -10, 2);
    f.seamV(s2, 1, f.h, -10, 2);
    rivetRun(f, s1 + 2, 2, 0, 1, 2, pick, STEEL.tone(38));
    rivetRun(f, s2 - 4, 3, 0, 1, 2, pick, STEEL.tone(38));
    rivetRun(f, 3 + Math.floor(pick() * 4), f.h - 3, 1, 0, 3, pick, STEEL.tone(36));
  }
  for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) {
    const w = W(f, p, q);
    if (front) {
      // A copper-edged ID plate behind the three lamps, standing in its own shadow.
      const inPlate = w.x >= 6 && w.x < 26 && w.y >= 5.5 && w.y < 12;
      if (inPlate) {
        f.put(p, q, STEEL.tone(30), 1);
        if (w.y >= 11 || w.x < 7 || w.x >= 25) f.put(p, q, COPPER.tone(46), 1);
        if (w.y < 6.5) f.light(p, q, -8);
      }
      // A small orange status pip right of the plate.
      if (w.x >= 29 && w.x < 31 && w.y >= 9 && w.y < 10) { f.put(p, q, ORANGE, 0.9); f.light(p, q, 10); }
    }
    if (back) {
      // The socket's mounting plate: a darker patch round the socket.
      if (w.x >= 10 && w.x < 22 && w.y >= 4 && w.y < 13) f.light(p, q, w.y < 5 ? -10 : -5);
      // A warning stripe of copper above it.
      if (w.x >= 11 && w.x < 21 && w.y >= 12.5 && w.y < 13.5 && Math.floor(w.x) % 3 !== 0) f.put(p, q, COPPER.tone(52), 1);
    }
    if (!front && !back && f.w < 30) {
      // The ends: a dark frame round the service hatch.
      if (Math.abs(w.z) < 9 && w.y >= 5 && w.y < 13) f.light(p, q, -6);
    }
  }
  return wear(f, { grime: 9, scratch: 5 });
}

/** The deck: pale ceramic on top, worn and stained, a groove round the plate; light steel along its sides. */
function deck(f) {
  if (f.kind === 'under') return f.fill(STEEL.tone(14)).mottle(1, 6);
  if (f.kind === 'side') {
    f.fill(STEEL.tone(44));
    const pick = rng(f.seed ^ 0x47);
    if (f.w > 40) rivetRun(f, 4 + Math.floor(pick() * 6), 1, 1, 0, 3, pick, STEEL.tone(58));
    if (f.w > 40) rivetRun(f, f.w - 14, 2, 1, 0, 2, pick, STEEL.tone(58));
    return wear(f, { edge: 8, grime: 4, scratch: 4 });
  }
  f.fill(CERAMIC.tone(80));
  const stain = blotch(f.seed ^ 0x13, 7);
  for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) {
    const w = W(f, p, q);
    // A groove one texel out from the pattern plate and the tray, and a tile seam between the stations.
    const ring = (w.x >= 2 && w.x < 30 && w.z >= -8 && w.z < 12) && !(w.x >= 3 && w.x < 29 && w.z >= -7 && w.z < 11);
    if (ring) f.light(p, q, -9);
    if (Math.abs(w.x - 32.5) < 0.5 && w.z > -12) f.light(p, q, -7);
    if (Math.abs(w.x + 1.5) < 0.5 && w.z > -12) f.light(p, q, -6);
    // Faint scorch and oil stains near the plate, a copper-tinted ring where a part stood.
    if (stain(p, q) > 0.68) f.light(p, q, -5);
    const d = Math.hypot(w.x - 33.5, w.z + 9.5);
    if (d > 2.2 && d < 3.2) f.put(p, q, COPPER.tone(66), 0.35);
  }
  return wear(f, { edge: 6, grime: 4, scratch: 4, mottle: 1.6 });
}

/** The service hatches: light steel with three louvres and a lit top, two rivets in one corner. */
function hatch(f) {
  f.fill(STEEL.tone(34));
  if (f.kind !== 'side' || f.w < 8) return wear(f, { scratch: 0, grime: 3 });
  for (let i = 0; i < 3; i++) for (let p = 3; p < f.w - 3; p++) { f.light(p, 1 + i * 2, -12); f.light(p, 2 + i * 2, 4); }
  f.rivet(1, f.h - 2, 2, 0.8, STEEL.tone(52));
  f.rivet(f.w - 3, 0, 2, 0.8, STEEL.tone(52));
  return wear(f, { scratch: 3, grime: 4, edge: 6 });
}

/** The power socket: a copper block with two dark contact slots and a lit rim. */
function socket(f) {
  f.fill(COPPER.tone(f.kind === 'top' ? 52 : 44));
  if (f.kind === 'side' && f.w >= 8) {
    for (const p0 of [1, 5]) for (let q = 2; q < 4; q++) for (let p = p0; p < p0 + 2; p++) { f.put(p, q, STEEL.tone(10), 1); }
    for (let p = 0; p < f.w; p++) f.light(p, 0, 6);
  }
  return wear(f, { mottle: 3, scratch: 3, grime: 3, edge: 8 });
}

/** The front lamps: one cyan strip broken into three lamps by dark gaps. */
function frontLamps(f) {
  glow(CYAN)(f);
  if (f.w >= 12) for (let q = 0; q < f.h; q++) for (const p of [5, 10]) { f.put(p, q, deepTeal, 1); }
  return f;
}

/** The pattern plate: dark teal glass with a cyan grid and a pattern drawn on it, purple traces round its rim. */
function plate(f) {
  if (f.kind !== 'top') {
    f.fill(PURPLE);
    return f.tone((p, q) => (q === 0 ? 8 : -4));
  }
  f.fill(deepTeal);
  for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) {
    const rim = Math.min(p, q, f.w - 1 - p, f.h - 1 - q);
    if (rim === 0) { f.put(p, q, PURPLE, 1); f.light(p, q, 6); continue; }
    if (rim === 1) { f.light(p, q, -4); continue; }
    if ((p - 2) % 6 === 0 || (q - 2) % 6 === 0) { f.put(p, q, CYAN, 0.35); f.light(p, q, 3); }
  }
  // The pattern being assembled: a stepped cyan outline, off centre to the left.
  const cx = Math.round(f.w * 0.42);
  const cy = Math.round(f.h * 0.5);
  for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) {
    const d = Math.abs(p - cx) + Math.abs(q - cy);
    if (d === 5 || d === 6) { f.put(p, q, CYAN, 0.95); f.light(p, q, 14); }
    if (d === 2 && (p + q) % 2 === 0) { f.put(p, q, CYAN, 0.8); f.light(p, q, 10); }
  }
  // A short orange marker in one corner, a cyan read-out in another.
  for (let p = 3; p < 7; p++) { f.put(p, 3, ORANGE, 0.9); f.light(p, 3, 6); }
  for (let p = f.w - 8; p < f.w - 3; p++) { f.put(p, f.h - 4, CYAN, 0.9); f.light(p, f.h - 4, 10); }
  return f.tone((p, q) => (p + q < 7 ? 3 : 0));
}

/** The console: dark steel housing; keys and two dials on top, vents on its sides, a lit brow on its front. */
function consoleRecipe(f) {
  f.fill(STEEL.tone(f.kind === 'top' ? 26 : 19));
  if (f.kind === 'top') {
    for (let row = 0; row < 2; row++) for (let col = 0; col < 4; col++) {
      const p = 2 + col * 2 + row;
      const q = 2 + row * 2;
      f.put(p, q, (row === 0 && col === 2) ? COPPER.tone(54) : STEEL.tone(40), 1);
      f.light(p, q, 6); f.light(p, q + 1, -6);
    }
    f.disc(f.w - 3.5, 3.5, 2.2, COPPER.tone(50), 1, true);
    f.light(f.w - 5, 2, 8); f.light(f.w - 3, 5, -8); f.put(f.w - 4, 3, STEEL.tone(10), 1);
    f.put(3, f.h - 2, ORANGE, 0.9); f.light(3, f.h - 2, 10);
  } else if (isFace(f, 'front')) {
    for (let p = 0; p < f.w; p++) { f.light(p, 0, 8); f.light(p, 1, 3); }
    f.rivet(f.w - 2, f.h - 3, 2, 0.8, STEEL.tone(46));
  } else if (f.kind === 'side') {
    for (let i = 0; i < 3; i++) for (let p = 2; p < f.w - 2; p++) { f.light(p, 3 + i * 2, -11); f.light(p, 4 + i * 2, 3); }
  }
  return wear(f, { scratch: 4, grime: 5, edge: 7 });
}

/** A screen: dark teal glass with a pattern read-out; glows. `big` for the tier-3 rack's screen. */
function screenRecipe(f) {
  f.fill(deepTeal);
  if (!isFace(f, 'front') || f.w < 8) return f.mottle(1, 4);
  for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) if (p % 3 === 1 && q % 3 === 1) f.light(p, q, 5);
  if (f.w < 12) {
    // The console screen: a small blueprint diamond and a header line.
    const cx = Math.floor(f.w / 2);
    const cy = Math.floor(f.h / 2) + 1;
    for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) {
      const d = Math.abs(p - cx) + Math.abs(q - cy);
      if (d === 2) { f.put(p, q, CYAN, 1); f.light(p, q, 16); }
      if (d === 0) { f.put(p, q, PURPLE, 1); f.light(p, q, 12); }
    }
    for (let p = 1; p < 4; p++) { f.put(p, 0, CYAN, 0.8); f.light(p, 0, 8); }
    return f;
  }
  // The rack screen: a bar chart of the queued jobs and a progress line.
  const bars = [4, 6, 3, 5, 2];
  bars.forEach((hgt, i) => { for (let k = 0; k < hgt; k++) { const p = 2 + i * 2; const q = f.h - 2 - k; f.put(p, q, i === 1 ? PURPLE : CYAN, 1); f.light(p, q, 12); } });
  for (let p = 1; p < f.w - 1; p++) { f.put(p, 1, p < f.w * 0.6 ? CYAN : deepTeal, 1); if (p < f.w * 0.6) f.light(p, 1, 10); }
  for (let p = f.w - 3; p < f.w - 1; p++) { f.put(p, f.h - 3, ORANGE, 1); f.light(p, f.h - 3, 8); }
  return f;
}

/** The parts tray: two compartments, copper parts lying in them, lit front lip. */
function tray(f) {
  f.fill(STEEL.tone(f.kind === 'top' ? 22 : 24));
  if (f.kind === 'top') {
    for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) {
      const e = Math.min(p, q, f.w - 1 - p, f.h - 1 - q);
      if (e === 0) f.put(p, q, STEEL.tone(40), 1);
      else if (e === 1) f.light(p, q, -8);
      if (p === Math.floor(f.w / 2)) f.put(p, q, STEEL.tone(38), 1);
    }
    // Parts: copper blocks with a lit corner and a shadow, two left, one right, a ceramic one.
    const parts = [[2, 3, COPPER.tone(54)], [3, 7, COPPER.tone(50)], [8, 4, COPPER.tone(56)], [8, 9, CERAMIC.tone(76)]];
    for (const [p0, q0, c] of parts) {
      for (let q = q0; q < q0 + 2; q++) for (let p = p0; p < p0 + 2; p++) if (p < f.w - 1 && q < f.h - 1) f.put(p, q, c, 1);
      f.light(p0, q0, 8); f.light(p0 + 2, q0 + 1, -9); f.light(p0 + 1, q0 + 2, -9);
    }
  } else if (f.kind === 'side') {
    for (let p = 0; p < f.w; p++) f.light(p, 0, 8);
    if (isFace(f, 'front')) for (let p = 2; p < 6; p++) f.put(p, 2, CERAMIC.tone(76), 1);
  }
  return wear(f, { scratch: 4, grime: 5, edge: 6 });
}

/** The pillars: dark navy with three copper bands at uneven heights, a pale guide rail down the inner front. */
function pillar(f) {
  f.fill(STEEL.tone(f.kind === 'top' ? 26 : 17));
  if (f.kind !== 'side') return wear(f, { scratch: 0, grime: 3 });
  for (const q of [4, 9, 15]) for (let p = 0; p < f.w; p++) {
    f.put(p, q, COPPER.tone(48), 1);
    f.light(p, q, 5);
    f.light(p, q + 1, -7);
  }
  if (isFace(f, 'front')) for (let q = 2; q < f.h - 2; q++) if (q !== 4 && q !== 9 && q !== 15) { f.put(2, q, STEEL.tone(50), 1); f.light(2, q, 4); f.light(3, q, -6); }
  return wear(f, { scratch: 4, grime: 6, edge: 6 });
}

/** The crossbeam: lighter steel plates, rivet clumps, a slide rail painted along its underside. */
function crossbeam(f) {
  f.fill(STEEL.tone(f.kind === 'top' ? 40 : f.kind === 'under' ? 22 : 30));
  const pick = rng(f.seed ^ 0x77);
  if (f.kind === 'under') {
    for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) {
      const w = W(f, p, q);
      if (w.z > -6.5 && w.z < -4.5 && w.x > -6 && w.x < 38) { f.put(p, q, STEEL.tone(48), 1); f.light(p, q, w.z > -5.5 ? -4 : 4); }
    }
    return f.mottle(1, 6);
  }
  if (f.kind === 'side' && f.w > 40) {
    const s = Math.round(f.w * (0.4 + pick() * 0.12));
    f.seamV(s, 0, f.h, -10, 2);
    f.tone((p) => (p < s ? 1 : -1));
    rivetRun(f, 2, 1, 1, 0, 2, pick, STEEL.tone(52));
    rivetRun(f, s + 3, f.h - 2, 1, 0, 2, pick, STEEL.tone(52));
    rivetRun(f, f.w - 9, 1, 1, 0, 2, pick, STEEL.tone(52));
    if (isFace(f, 'front')) for (let p = Math.round(f.w * 0.15); p < Math.round(f.w * 0.15) + 8; p++) { f.put(p, 2, COPPER.tone(52), 1); f.light(p, 2, 4); }
  } else if (f.kind === 'top') {
    const s = Math.round(f.w * 0.55);
    f.seamV(s, 0, f.h, -8, 2);
  }
  return wear(f, { scratch: 5, grime: 4, edge: 8 });
}

/** The carriage: dark steel block, a lit brow, vents on its ends. */
function carriage(f) {
  f.fill(STEEL.tone(f.kind === 'top' ? 28 : 22));
  if (f.kind === 'side') {
    if (isFace(f, 'front')) { for (let p = 0; p < f.w; p++) f.light(p, 0, 8); f.rivet(1, f.h - 3, 2, 0.8, STEEL.tone(48)); f.rivet(f.w - 3, f.h - 3, 2, 0.8, STEEL.tone(48)); }
    else for (let i = 0; i < 2; i++) for (let p = 2; p < f.w - 2; p++) { f.light(p, 2 + i * 2, -11); f.light(p, 3 + i * 2, 3); }
  }
  return wear(f, { scratch: 3, grime: 3, edge: 7 });
}

/** Ceramic insulator: pale mint with two grooves round it. */
function ceramic(f) {
  f.fill(CERAMIC.tone(f.kind === 'under' ? 60 : 78));
  if (f.kind === 'side') for (const q of [1, 3]) for (let p = 0; p < f.w; p++) { f.light(p, q, -10); f.light(p, q + 1, 3); }
  return f.mottle(1.5, 5);
}

/** The tool head: copper with a dark band and tarnish. */
function toolHead(f) {
  f.fill(COPPER.tone(f.kind === 'top' ? 52 : 46));
  if (f.kind === 'side') for (let p = 0; p < f.w; p++) { f.put(p, 3, STEEL.tone(20), 1); f.light(p, 2, 4); }
  return wear(f, { mottle: 3, scratch: 0, grime: 4, edge: 8 });
}

/** Auxiliary coil (tier 2): copper windings in grooves, a ceramic insulator band at the top, tarnish. */
function auxCoil(f) {
  f.fill(COPPER.tone(f.kind === 'top' ? 50 : 44));
  if (f.kind === 'side') {
    for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) {
      if (q < 2) { f.put(p, q, CERAMIC.tone(q === 0 ? 80 : 70), 1); continue; }
      if (q % 2 === 1) f.light(p, q, -8);
    }
    const tarnish = blotch(f.seed ^ 0x31, 4);
    for (let q = 2; q < f.h; q++) for (let p = 0; p < f.w; p++) if (tarnish(p, q) > 0.68) f.light(p, q, -6);
  }
  return wear(f, { mottle: 3, scratch: 0, grime: 3, edge: 0, scuff: 5 });
}

/** The tier-3 rack: dark steel with vents on its back and sides and a seam. */
function rack(f) {
  f.fill(STEEL.tone(f.kind === 'top' ? 28 : 20));
  if (f.kind === 'side' && !isFace(f, 'front')) {
    const pick = rng(f.seed ^ 0x5d);
    const n = 3 + Math.floor(pick() * 2);
    const p0 = 2 + Math.floor(pick() * Math.max(1, f.w - 10));
    for (let i = 0; i < n; i++) for (let p = p0; p < Math.min(f.w - 1, p0 + 7); p++) { f.light(p, 3 + i * 2, -12); f.light(p, 4 + i * 2, 3); }
    if (f.w > 12) { f.seamV(Math.round(f.w * 0.7), 0, f.h, -9, 2); rivetRun(f, 1, 2, 0, 1, 3, pick, STEEL.tone(46)); }
  } else if (isFace(f, 'front')) for (let p = 0; p < f.w; p++) { f.light(p, 0, 8); f.light(p, 1, 3); }
  return wear(f, { scratch: 4, grime: 4, edge: 7 });
}

const footRecipe = (f) => wear(f.fill(STEEL.tone(f.kind === 'top' ? 20 : 14)), { edge: 9, scratch: 0, grime: 4 });
const beacon = (f) => wear(f.fill(STEEL.tone(f.kind === 'top' ? 44 : 36)), { scratch: 0, grime: 2, edge: 8 });

const BY_ISLAND = {
  Foot: footRecipe, Plinth: plinth, Deck: deck, Hatch: hatch, PowerSocket: socket, FrontLamps: frontLamps, PatternPlate: plate,
  Console: consoleRecipe, ConsoleScreen: screenRecipe, PartsTray: tray, Pillar: pillar, Crossbeam: crossbeam,
  Carriage: carriage, CarriageLamp: glow(CYAN), ToolCeramic: ceramic, ToolHead: toolHead, ToolTip: glow(PURPLE),
  AuxCoil: auxCoil, TierLamp: glow(PURPLE), ControlRack: rack, RackScreen: screenRecipe, Beacon: beacon, BeaconLamp: glow(CYAN),
};
const BY_MATERIAL = { default: (f) => wear(f.fill(STEEL.tone(24))) };

// ------------------------------------------------------------------ build, check, write
const problems = [];
const rigs = TIERS.map((t) => buildModel(t.tier));
const top = rigs[rigs.length - 1];
// A face is left undrawn only when it is covered in EVERY tier that has its part, so all three tiers can share
// tier 3's sheet without a hole where a tier-2 or tier-3 part used to cover it.
const perTier = rigs.map((r) => hiddenFaces(r, { loose: ANIMATED }));
const hidden = new Map();
for (const name of top.nodes.keys()) {
  let set = null;
  rigs.forEach((r, i) => {
    if (!r.nodes.has(name)) return;
    const h = perTier[i].get(name) || new Set();
    set = set === null ? new Set(h) : new Set([...set].filter((f) => h.has(f)));
  });
  if (set && set.size) hidden.set(name, set);
}
const sheet = top.unwrap({ gutter: 2, hidden, width: 256 });
for (const r of rigs.slice(0, -1)) { r.islands = top.islands; r.sheet = sheet; r.hidden = hidden; }

const clip = readJson(CLIP);
for (const name of Object.keys(clip.nodeAnimations)) for (const r of rigs) if (!r.nodes.has(name)) problems.push(`clip node ${name} has no node in a tier`);
const poses = [22, 36, 72, 90].map((frame) => ({ anim: clip, frame, label: `working frame ${frame}` }));
const built = [];
rigs.forEach((r, i) => {
  const label = TIERS[i].file;
  const b = checkRig(label, r, sheet);
  problems.push(...b.problems);
  const joints = checkJoints(label, r, b.model, { anchor: 'Plinth', poses });
  problems.push(...joints.problems, ...checkHidden(label, b.model, hidden, poses).problems);
  const cell = checkCell(label, b.model, { bounds: { min: [-16, 0, -16], max: [48, 48, 16] } });
  problems.push(...cell.problems);
  built.push({ ...b, notes: [...joints.notes, ...cell.notes] });
});
const painted = paintRig(top, { byIsland: BY_ISLAND, byMaterial: BY_MATERIAL, light: 0.6 });
for (const bad of clearBoxTexels(painted)) problems.push(`${NAME}, painted: ${bad} is see-through on a box face`);
const guide = top.texture(MATERIALS);

console.log(`model kit ${KIT_VERSION}`);
rigs.forEach((r, i) => {
  console.log(report(TIERS[i].file, r, sheet, built[i].nodes));
  for (const note of built[i].notes) console.log(note);
  const size = sizeOf(built[i].model, { unitsPerBlock: 32 });
  console.log(`${TIERS[i].file}: ${size.units.map((v) => Math.round(v)).join(' x ')} units, ${size.blocks.join(' x ')} blocks.`);
});
if (problems.length) {
  console.error(`\n${problems.length} problem(s):\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
if (CHECK_ONLY) { console.log('\nChecks passed (nothing written).'); process.exit(0); }
fs.mkdirSync(OUT, { recursive: true });
TIERS.forEach((t, i) => fs.writeFileSync(path.join(OUT, `${t.file}.blockymodel`), JSON.stringify(built[i].model, null, 2) + '\n'));
writePng(path.join(OUT, `${NAME}_guide.png`), sheet.width, sheet.height, guide);
writePng(path.join(OUT, `${NAME}_painted.png`), painted.width, painted.height, painted.rgba);
const map = drawUvMap(sheet, guide);
writePng(path.join(OUT, `${NAME}_uv_map.png`), map.width, map.height, map.rgba);
console.log(`\nWritten to ${path.relative(ROOT, OUT)}.`);
