// Reality Forge, remodel in the new machine style (docs/models/REMODEL_BRIEF.md).
//
//   node tools/models/reality_forge.build.mjs           write the model, guide, idle and working paint
//   node tools/models/reality_forge.build.mjs --check   build in memory and run the checks only
//
// Writes only to docs/models/RealityForge/ (never the shipped asset pack).
//
// Animated node names, kept from Common/Blocks/StrangeMatter/reality_forge_working.blockyanim. Each is a box hung
// straight from the root bone (siblings, as in the shipped flat tree, so the same position track moves each once):
//   hammer_ram      position y: up 2, then down 2.2 (the strike), back to rest. The ram slides in the keystone.
//   hammer_head     position y: the same track. The steel head on the ram.
//   hammer_die      position y: the same track. The glowing cyan die under the head; strikes the anvil.
//   molten_reality  shapeStretch y 0.9 to 1.15: the purple melt in the crucible swells. Rest stretch 1.
//   ember_bed       shapeStretch y 0.9 to 1.15: the coal bed under the crucible breathes. Rest stretch 1.
// No Java refers to any node name of this model (grep of src/main/java for the shipped names, 2026-12-10).
// The Working state also swaps the texture (reality_forge_working.png): in the shipped pair only the ember bed and
// its coals change, from dull to glowing. This script writes a matching reality_forge_working_painted.png.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Rig, hiddenFaces, checkRig, checkJoints, checkHidden, checkCell, report, sizeOf, writePng, drawUvMap, paintRig, clearBoxTexels, rng, blotch, valueNoise, cells, hexLab, mixLab, KIT_VERSION } from './kit/index.mjs';
import { COPPER, STEEL, CERAMIC, CYAN, PURPLE, ORANGE, wear as baseWear, rivetRun, glow } from './machine-paint.mjs';
// The shared wear, with a little more brushwork: the first draft measured innerStd 3.8 against a 4 to 7 aim.
const wear = (f, o = {}) => baseWear(f, { mottle: 4.2, ...o });

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'docs/models/RealityForge');
const SHIPPED = path.join(ROOT, 'src/main/resources/Common/Blocks/StrangeMatter');
const CHECK_ONLY = process.argv.includes('--check');
const NAME = 'reality_forge';
const ANIMATED = ['hammer_ram', 'hammer_head', 'hammer_die', 'molten_reality', 'ember_bed'];
// Hitbox SM_Reality_Forge, in units about the bottom centre of the cell.
const HITBOX = { min: [-15.5, 0, -14.5], max: [15.5, 43.5, 15.5] };
const MATERIALS = { default: '#8a8f9a', steel: '#3b4256', light: '#667192', copper: '#ac5d36', ceramic: '#cfe6e0', glow: '#52f1f5', purple: '#8950d8', orange: '#ff9a3c' };

// ------------------------------------------------------------------ the model
// A furnace: four feet, a heavy foundation, a hearth of two piers and a back wall with a lintel across the front,
// a coal bed and a crucible inside, an anvil on the front ledge, a drop hammer hung from the keystone over it, a
// hood and a chimney off to the left. Copper coils on the outside of each pier carry a glowing cyan conductor.
function buildModel() {
  const r = new Rig({ groups: ['Body', 'Hearth', 'Small'], shading: 'standard', format: 'prop' });
  r.bone('Forge');
  const P = { parent: 'Forge' };
  const foot = { key: 'Foot', group: 'Small', mat: 'steel', paired: 'sides' };
  for (const [x, z, n] of [[-11.5, -10.5, 'Foot_BL'], [11.5, -10.5, 'Foot_BR'], [-11.5, 10.5, 'Foot_FL'], [11.5, 10.5, 'Foot_FR']]) r.box(n, { ...P, from: [x - 3, 0, z - 3], to: [x + 3, 4, z + 3], uv: foot });
  r.box('Foundation', { ...P, from: [-15, 3, -14.5], to: [15, 9, 14.5], uv: { group: 'Body', mat: 'steel' } });
  r.box('HearthFloor', { ...P, from: [-9, 8, -10], to: [9, 12, 8], uv: { group: 'Hearth', mat: 'ceramic' } });
  r.box('BackWall', { ...P, from: [-13, 8, -14], to: [13, 31, -9], uv: { group: 'Body', mat: 'steel' } });
  for (const s of [-1, 1]) {
    const L = s < 0 ? 'L' : 'R';
    const x = (a, b) => (s < 0 ? [a, b] : [-b, -a]);
    const [px0, px1] = x(-14, -8);
    r.box(`${L}_Pier`, { ...P, from: [px0, 8, -12], to: [px1, 31, 9], uv: { key: 'Pier', group: 'Body', mat: 'steel', paired: 'sides' } });
    const [cx0, cx1] = x(-15, -11);
    r.box(`${L}_Coil`, { ...P, from: [cx0, 11, -10], to: [cx1, 27, 5], uv: { key: 'Coil', group: 'Hearth', mat: 'copper', paired: 'sides' } });
    const [gx0, gx1] = x(-15.5, -13.5);
    r.box(`${L}_Conductor`, { ...P, from: [gx0, 13, -8], to: [gx1, 25, -6], shading: 'fullbright', uv: { key: 'Conductor', group: 'Small', mat: 'glow', paired: 'sides' } });
  }
  r.box('Lintel', { ...P, from: [-10, 25, 2.5], to: [10, 31, 9.5], uv: { group: 'Hearth', mat: 'steel' } });
  r.box('Keystone', { ...P, from: [-5, 26, 4], to: [5, 32, 11], uv: { group: 'Small', mat: 'light' } });
  r.box('Badge', { ...P, from: [-2, 27.5, 10.5], to: [2, 30.5, 11.5], shading: 'fullbright', uv: { group: 'Small', mat: 'purple', paired: true } });
  // Inside the hearth. The coal bed sinks into the floor; the crucible stands in it.
  r.box('ember_bed', { ...P, from: [-8, 11.5, -9], to: [8, 12.5, 6], shading: 'fullbright', uv: { key: 'Ember', group: 'Hearth', mat: 'orange' } });
  r.box('Crucible', { ...P, from: [-5, 12, -8], to: [5, 18, 2], uv: { group: 'Hearth', mat: 'ceramic', paired: 'sides' } });
  r.box('molten_reality', { ...P, from: [-4, 17.5, -7], to: [4, 18.5, 1], shading: 'fullbright', uv: { key: 'Molten', group: 'Small', mat: 'purple' } });
  // The anvil on the front ledge, its horn to the left (painted on the long top).
  r.box('AnvilWaist', { ...P, from: [-5, 8, 7], to: [3, 14, 13], uv: { group: 'Small', mat: 'steel', paired: 'sides' } });
  r.box('AnvilTop', { ...P, from: [-11, 13, 6], to: [7, 17, 14], uv: { group: 'Hearth', mat: 'light' } });
  r.box('AnvilEdge', { ...P, from: [-7, 14, 13.5], to: [5, 15, 14.5], shading: 'fullbright', uv: { group: 'Small', mat: 'glow', paired: true } });
  // The drop hammer. The ram runs 1.3 or more into the keystone over the whole stroke; the keystone's foot (y 26) stays above the head's top even at the top of the stroke (25.5), so their front faces never share a plane; the die clears the anvil by
  // 2.5 at rest and 0.3 at the bottom of the strike.
  r.box('hammer_ram', { ...P, from: [-2, 22.5, 6], to: [2, 29.5, 10], uv: { key: 'Ram', group: 'Small', mat: 'light', paired: 'sides' } });
  r.box('hammer_head', { ...P, from: [-4, 20.5, 5], to: [4, 23.5, 11], uv: { key: 'Head', group: 'Small', mat: 'steel', paired: 'sides' } });
  r.box('hammer_die', { ...P, from: [-3, 19.5, 5.5], to: [3, 21.5, 10.5], shading: 'fullbright', uv: { key: 'Die', group: 'Small', mat: 'glow', paired: 'sides' } });
  // Hood and chimney.
  r.box('Hood', { ...P, from: [-15, 30, -13.5], to: [15, 35, 10.5], uv: { group: 'Body', mat: 'light' } });
  r.box('Chimney', { ...P, from: [-9, 34, -11], to: [-1, 41, -3], uv: { group: 'Small', mat: 'steel', paired: 'sides' } });
  r.box('ChimneyCap', { ...P, from: [-11, 40, -13], to: [1, 43, -1], uv: { group: 'Small', mat: 'light' } });
  // A pressure gauge on the right pier's front.
  r.box('Gauge', { ...P, from: [9, 20, 8], to: [13, 26, 12], uv: { group: 'Small', mat: 'steel' } });
  return r;
}

// ------------------------------------------------------------------ the paint
let WORKING = false; // the Working state's texture: the coal bed glows
const each = (f, fn) => { for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) fn(p, q, f.world(p, q)); };
const front = (f) => f.faces.includes('front');
const back = (f) => f.faces.includes('back');
const SOOT = { L: 14, a: 2, b: 0 };

/** A hatch set into a face: a dark gap round it, its own plate a shade lighter, lit along its top. */
function hatch(f, x0, y0, w, h, tone = 27) {
  for (let q = y0; q < y0 + h; q++) for (let p = x0; p < x0 + w; p++) {
    const gap = p === x0 || p === x0 + w - 1 || q === y0 || q === y0 + h - 1;
    if (gap) f.light(p, q, -13);
    else { f.put(p, q, STEEL.tone(tone), 1); if (q === y0 + 1) f.light(p, q, 5); if (q === y0 + h - 2) f.light(p, q, -3); }
  }
}

/** The foundation: heavy steel; an ash drawer with grate slots and a copper pull on its front, plates elsewhere. */
function foundation(f) {
  if (f.kind === 'under') return f.fill(STEEL.tone(10)).mottle(1, 6);
  if (f.kind === 'top') {
    f.fill(STEEL.tone(30));
    const pick = rng(f.seed ^ 0x13);
    each(f, (p, q, w) => { if (w.z > 9 && w.z < 10) f.light(p, q, -8); }); // the ledge seam in front of the hearth
    rivetRun(f, 2, f.h - 4, 1, 0, 3, pick, STEEL.tone(50));
    rivetRun(f, f.w - 9, f.h - 4, 1, 0, 2, pick, STEEL.tone(50));
    return wear(f, { edge: 9, grime: 6 });
  }
  f.fill(STEEL.tone(22));
  const pick = rng(f.seed ^ 0x51);
  if (front(f)) {
    // The ash drawer, a little right of centre: grate slots glowing faintly with the fire behind, a copper pull.
    const x0 = Math.round(f.w / 2) - 7;
    hatch(f, x0, 0, 15, f.h, 25);
    for (let p = x0 + 2; p < x0 + 13; p += 2) { f.put(p, 1, mixLab(SOOT, ORANGE, WORKING ? 0.55 : 0.25), 1); f.light(p, 2, -8); }
    for (let p = x0 + 5; p < x0 + 10; p++) { f.put(p, 3, COPPER.tone(56), 1); f.light(p, 3, 4); f.light(p, 4, -8); }
    f.rivet(2, 1, 2, 0.9, STEEL.tone(48));
    f.rivet(f.w - 4, 2, 2, 0.9, STEEL.tone(48));
    f.rivet(f.w - 7, 2, 2, 0.9, STEEL.tone(48));
  } else {
    const split = Math.round(f.w * (0.3 + pick() * 0.3));
    f.tone((p) => (p < split ? 3 : -3));
    f.seamV(split, 0, f.h, -10, 2);
    rivetRun(f, split + 2, 1, 1, 0, 2, pick, STEEL.tone(46));
    // A serial plate on the back, off to one side.
    if (back(f)) for (let q = 1; q < 4; q++) for (let p = 4; p < 10; p++) { f.put(p, q, COPPER.tone(48), 1); if (q === 1) f.light(p, q, 6); if (q === 2 && p % 2) f.light(p, q, -9); }
  }
  return wear(f, { grime: 9 });
}

/** Firebrick: pale ceramic bricks in courses, the joints dark, sooted toward the fire. */
function firebrick(f, { soot = 0.5, course = 4 } = {}) {
  f.fill(CERAMIC.tone(58));
  const pick = rng(f.seed ^ 0x2b);
  const lap = 3 + Math.floor(pick() * 3);
  for (let q = 0; q < f.h; q++) {
    const row = Math.floor(q / course);
    if (q % course === course - 1) for (let p = 0; p < f.w; p++) f.light(p, q, -12);
    const shift = row % 2 ? lap : 0;
    for (let p = 0; p < f.w; p++) if ((p + shift) % 7 === 6 && q % course !== course - 1) f.light(p, q, -10);
  }
  const s = blotch(f.seed ^ 0x3d, 5);
  each(f, (p, q) => { const g = s(p, q); if (g > 0.35) f.put(p, q, SOOT, Math.min(0.85, (g - 0.35) * 2.2 * soot + soot * 0.3)); });
  return f.mottle(2, 5);
}

/** The hearth floor: firebrick, heavily sooted, a lit lip at the front edge. */
function hearthFloor(f) {
  if (f.kind === 'under') return f.fill(STEEL.tone(10));
  firebrick(f, { soot: f.kind === 'top' ? 0.9 : 0.6, course: 3 });
  if (f.kind === 'side') for (let p = 0; p < f.w; p++) f.light(p, 0, 6);
  return f;
}

/** The back wall: inside, sooted firebrick; behind, steel with the rear clean-out hatch and its latch. */
function backWall(f) {
  if (f.kind === 'under') return f.fill(STEEL.tone(10));
  if (f.kind === 'top') return wear(f.fill(STEEL.tone(26)), { edge: 6 });
  if (front(f)) {
    // The front face is inside the hearth; only its middle shows, between the piers.
    firebrick(f, { soot: 0.8 });
    each(f, (p, q, w) => { if (w.y < 18) f.light(p, q, WORKING ? 6 : 0); });
    return f;
  }
  f.fill(STEEL.tone(21));
  if (back(f)) {
    // Insulation plates behind: two uneven plates, a seam between; the clean-out hatch low, off centre.
    const split = Math.round(f.w * 0.64);
    f.tone((p) => (p < split ? 3 : -3));
    f.seamV(split, 0, f.h, -10, 2);
    const x0 = 5;
    const y0 = f.h - 12;
    hatch(f, x0, y0, 14, 9, 26);
    for (let p = x0 + 5; p < x0 + 9; p++) { f.put(p, y0 + 4, COPPER.tone(56), 1); f.light(p, y0 + 4, 4); f.light(p, y0 + 5, -8); }
    for (let i = 0; i < 3; i++) for (let p = x0 + 2; p < x0 + 12; p++) { if (i === 1) continue; f.light(p, y0 + 2 + i * 4, -9); }
    const pick = rng(f.seed ^ 0x41);
    rivetRun(f, split + 3, 2, 0, 1, 3, pick, STEEL.tone(46));
    rivetRun(f, 2, 2, 1, 0, 3, pick, STEEL.tone(46));
  }
  return wear(f, { grime: 8 });
}

/** The piers: blue steel outside, a fire-lining stripe down the inner face, bindings at the front corner. */
function pier(f) {
  if (f.kind !== 'side') return wear(f.fill(STEEL.tone(f.kind === 'top' ? 28 : 10)), { edge: 6 });
  f.fill(STEEL.tone(22));
  const pick = rng(f.seed ^ 0x61);
  if (front(f)) {
    // Front edge of the pier: a lighter steel binding plate, three rivets clumped low and a copper band.
    f.tone((p) => (p === 0 ? 4 : p === f.w - 1 ? -3 : 0));
    for (const q of [5, 6, 7]) f.rivet(1 + (q % 2), q * 2 - 2, 2, 0.8, STEEL.tone(48));
    for (let p = 0; p < f.w; p++) { f.put(p, 3, COPPER.tone(50), 1); f.light(p, 3, 5); f.light(p, 4, -7); }
  } else {
    // Sides: the inner face shows as a lining where it looks into the hearth (z > -9), plates elsewhere.
    const split = Math.round(f.w * (0.4 + pick() * 0.2));
    const band = 6 + Math.floor(pick() * 5);
    f.tone((p, q) => (p < split ? (q < band ? 3 : 0) : -2.5));
    f.seamV(split, 0, f.h, -9, 2);
    f.seamH(band, 0, split, -9, 2);
    each(f, (p, q, w) => {
      if (Math.abs(w.x) < 8.6 && w.z > -9.5) f.put(p, q, mixLab(CERAMIC.tone(50), SOOT, 0.55), 1);
    });
    rivetRun(f, split + 2, 3 + Math.floor(pick() * 3), 0, 1, 3, pick, STEEL.tone(46));
  }
  return wear(f, { grime: 8 });
}

/** The coils: copper windings in three bands with a groove between turns, tarnish, bright worn lips. */
function coil(f) {
  f.fill(COPPER.tone(f.kind === 'top' ? 52 : f.kind === 'under' ? 30 : 44));
  if (f.kind === 'side') {
    // Three copper windings on a dark steel former: bands 4 high, steel showing between them, wire grooves.
    const BANDS = [[12, 16], [17.5, 21.5], [23, 27]];
    each(f, (p, q, w) => {
      const b = BANDS.find(([y0, y1]) => w.y >= y0 && w.y < y1);
      if (!b) { f.put(p, q, STEEL.tone(16), 1); if (w.y > 26.9 || w.y < 11.1) f.light(p, q, 4); return; }
      const fromTop = b[1] - w.y;
      if (fromTop < 1) f.light(p, q, 8); // the band's lit top turn
      else if (w.y - b[0] < 1) f.light(p, q, -8); // its underside in shadow
      else if (Math.floor(fromTop) % 2 === 0) f.light(p, q, -4); // a wire groove
    });
    const tarnish = blotch(f.seed ^ 0x81, 4);
    each(f, (p, q, w) => { if (tarnish(p, q) > 0.64 && BANDS.some(([y0, y1]) => w.y >= y0 && w.y < y1)) f.put(p, q, COPPER.tone(32), 0.5); });
  }
  return wear(f, { mottle: 3, scratch: 5, grime: 3, edge: 9, scuff: 6 });
}

/** The lintel: across the hearth mouth, a painted arch: steel plates with copper bindings rising to the keystone. */
function lintel(f) {
  if (f.kind !== 'side') return wear(f.fill(STEEL.tone(f.kind === 'top' ? 28 : 12)), { edge: 6 });
  f.fill(STEEL.tone(24));
  if (front(f)) {
    // The arch: the lower edge in deep shadow where it opens, curving up toward the middle, a copper strap above.
    each(f, (p, q, w) => {
      const archY = 25 + 3.2 * (1 - (Math.abs(w.x) / 10) ** 2) * 0 + (Math.abs(w.x) < 6 ? 1.5 : 0) + 3 * Math.max(0, 1 - Math.abs(w.x) / 9);
      if (w.y < archY - 2.8) f.put(p, q, SOOT, 0.7);
      else if (w.y < archY - 1.8) f.light(p, q, -8);
      const strap = Math.abs(w.y - (26.5 + Math.abs(w.x) * 0.38)) < 0.6;
      if (strap) { f.put(p, q, COPPER.tone(52), 1); f.light(p, q, 3); }
    });
  }
  return wear(f, { grime: 6, edge: 8 });
}

/** The keystone: pale steel, a copper band at its foot, the badge's shadow under it, rivets. */
function keystone(f) {
  f.fill(STEEL.tone(f.kind === 'top' ? 40 : 34));
  if (f.kind === 'side') {
    for (let p = 0; p < f.w; p++) { f.put(p, f.h - 2, COPPER.tone(50), 1); f.light(p, f.h - 2, 4); f.light(p, f.h - 1, -8); }
    if (front(f)) {
      f.rivet(1, 1, 2, 0.9, STEEL.tone(56));
      f.rivet(f.w - 3, 1, 2, 0.9, STEEL.tone(56));
      each(f, (p, q, w) => { if (Math.abs(w.x) < 2.6 && w.y > 26.9 && w.y < 27.6) f.light(p, q, -10); }); // under the badge
    }
  }
  return wear(f, { scratch: 4, grime: 4, edge: 8 });
}

/** The coal bed: glowing in the working texture, dull red-brown when idle; lumps of charcoal on its top. */
function emberBed(f) {
  const hot = WORKING ? ORANGE : { L: 26, a: 22, b: 18 };
  f.fill(hot);
  const lumps = cells(f.seed ^ 0x91, 3, 3);
  const glowN = valueNoise(f.seed ^ 0x93, 4);
  each(f, (p, q) => {
    const v = lumps(p, q);
    if (f.kind === 'top' && v > 0.45) { f.put(p, q, { L: WORKING ? 22 : 14, a: 4, b: 2 }, 0.9); if (p % 3 === 0 || q % 3 === 0) f.light(p, q, WORKING ? 10 : 4); }
    f.light(p, q, (glowN(p, q) - 0.5) * (WORKING ? 14 : 8));
  });
  return f;
}

/** The crucible: ceramic pot, a copper rim band round its top, soot creeping up from the coals. */
function crucible(f) {
  if (f.kind === 'under') return f.fill(SOOT);
  f.fill(CERAMIC.tone(f.kind === 'top' ? 74 : 66));
  if (f.kind === 'side') {
    for (let p = 0; p < f.w; p++) for (const q of [0, 1]) { f.put(p, q, COPPER.tone(q ? 46 : 56), 1); }
    for (let p = 0; p < f.w; p++) f.light(p, 2, -8);
    const s = valueNoise(f.seed ^ 0x55, 3);
    each(f, (p, q) => { const up = (q - 2) / (f.h - 2); const t = Math.max(0, up * 0.9 - 0.25 + (s(p, q) - 0.5) * 0.5); if (q > 2) f.put(p, q, SOOT, Math.min(0.85, t)); });
    f.seamV(Math.floor(f.w / 2) + 1, 3, f.h, -7, 1);
  } else if (f.kind === 'top') {
    for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) {
      const e = Math.min(p, q, f.w - 1 - p, f.h - 1 - q);
      if (e === 0) f.put(p, q, COPPER.tone(58), 1);
      else f.put(p, q, PURPLE, 0.35);
    }
  }
  return f.mottle(1.6, 4);
}

/** The melt: a purple swirl with brighter streaks. */
function molten(f) {
  f.fill(PURPLE);
  const n = valueNoise(f.seed ^ 0x71, 3);
  f.tone((p, q) => (n(p, q) - 0.5) * 16 + (WORKING ? 6 : 2));
  if (f.kind === 'top') each(f, (p, q) => { if ((p + 2 * q) % 7 === 0 && n(p, q) > 0.45) f.light(p, q, 12); });
  return f;
}

/** The anvil top: worn pale steel, the horn tapering darker at the left end, a polished striking face. */
function anvilTop(f) {
  if (f.kind === 'under') return f.fill(STEEL.tone(12)).mottle(1, 5);
  f.fill(STEEL.tone(f.kind === 'top' ? 46 : 36));
  each(f, (p, q, w) => {
    // The horn: the left 6 units, its body narrowing to a point in shadow, painted round the corner.
    if (w.x < -5) {
      const t = (-5 - w.x) / 6;
      const across = f.kind === 'top' ? Math.abs(w.z - 10) / 4 : f.kind === 'side' ? (17 - w.y) / 4 : 0;
      if (across > 1 - t * 0.75) f.put(p, q, STEEL.tone(18), 1);
      else f.light(p, q, -t * 6);
    }
    if (f.kind === 'top' && w.x > -4 && w.x < 4 && w.z > 6.5 && w.z < 10.5) f.light(p, q, 5); // the striking face, polished
    if (f.kind === 'top' && w.x > 4.4 && w.x < 5.6 && w.z > 8 && w.z < 12) f.light(p, q, -14); // the hardy hole
  });
  if (f.kind === 'side') for (let p = 0; p < f.w; p++) f.light(p, f.h - 1, -6);
  return wear(f, { scratch: 7, grime: 3, edge: 10, scuff: 6 });
}

/** The anvil waist and the hammer's ram: dark steel with a seam and a lit edge. */
function darkPart(tone, band) {
  return (f) => {
    f.fill(STEEL.tone(f.kind === 'top' ? tone + 8 : tone));
    if (f.kind === 'side' && f.w >= 4) {
      f.seamV(Math.floor(f.w / 2) - 1, 0, f.h, -6, 2);
      if (band != null) for (let p = 0; p < f.w; p++) { f.put(p, band, COPPER.tone(52), 1); f.light(p, band, 4); f.light(p, band + 1, -7); }
    }
    return wear(f, { scratch: 4, grime: 5, edge: 6 });
  };
}

/** The hammer head: heavy steel, a copper band, lit along its top. */
function head(f) {
  f.fill(STEEL.tone(f.kind === 'top' ? 34 : 26));
  if (f.kind === 'side') {
    for (let p = 0; p < f.w; p++) { f.put(p, 1, COPPER.tone(50), 1); f.light(p, 1, 4); }
    if (front(f)) { f.rivet(0, 0, 2, 0.8, STEEL.tone(52)); f.rivet(f.w - 2, 0, 2, 0.8, STEEL.tone(52)); }
  }
  return wear(f, { scratch: 3, grime: 3, edge: 8 });
}

/** The hood: pale steel; on top uneven plates and rivets in clumps; vents along its front; a lit brow. */
function hood(f) {
  if (f.kind === 'under') return f.fill(mixLab(STEEL.tone(14), SOOT, 0.4)).mottle(1, 6);
  f.fill(STEEL.tone(f.kind === 'top' ? 36 : 30));
  const pick = rng(f.seed ^ 0x77);
  if (f.kind === 'top') {
    const qa = Math.round(f.h * 0.55);
    const pa = Math.round(f.w * 0.7);
    f.seamH(qa, 0, f.w, -9, 2.5);
    f.seamV(pa, qa, f.h, -9, 2);
    f.tone((p, q) => (q > qa ? (p < pa ? 3 : -2.5) : 1));
    rivetRun(f, 18, 2, 1, 0, 3, pick, STEEL.tone(54));
    rivetRun(f, 3, qa + 2, 1, 0, 3, pick, STEEL.tone(54));
  } else {
    for (let p = 0; p < f.w; p++) f.light(p, f.h - 1, -6);
    const sp = Math.round(f.w * (0.3 + pick() * 0.4));
    f.tone((p) => (p < sp ? 2.5 : -2));
    f.seamV(sp, 0, f.h, -8, 2);
    if (front(f)) {
      // Vent slots, two runs of different length, off centre; a little warm light in them.
      for (const [p0, n] of [[3, 4], [f.w - 14, 6]]) for (let i = 0; i < n; i++) {
        const p = p0 + i * 2;
        f.put(p, 2, mixLab(SOOT, ORANGE, WORKING ? 0.4 : 0.12), 1);
        f.light(p, 1, -6);
      }
    } else rivetRun(f, 3 + Math.floor(pick() * 5), 1, 1, 0, 3, pick, STEEL.tone(50));
  }
  return wear(f, { edge: 9, grime: 5, scratch: 5 });
}

/** The chimney: dark steel, soot streaks down from the cap, a copper collar at its foot. */
function chimney(f) {
  f.fill(STEEL.tone(f.kind === 'top' ? 20 : 19));
  if (f.kind === 'side') {
    for (let p = 0; p < f.w; p++) for (const q of [f.h - 3, f.h - 2]) { f.put(p, q, COPPER.tone(q === f.h - 3 ? 54 : 44), 1); }
    const streak = valueNoise(f.seed ^ 0x37, 2, 6);
    each(f, (p, q) => { if (q < f.h - 3 && streak(p, q) > 0.6) f.put(p, q, SOOT, 0.5); });
    f.seamV(2, 0, f.h - 3, -6, 2);
  }
  return wear(f, { scratch: 3, grime: 4, edge: 4 });
}

/** The cap: pale steel ring; on top, the flue opening, dark with a faint glow deep in it. */
function cap(f) {
  if (f.kind === 'under') return f.fill(STEEL.tone(12));
  f.fill(STEEL.tone(f.kind === 'top' ? 38 : 32));
  if (f.kind === 'top') {
    for (let q = 2; q < f.h - 2; q++) for (let p = 2; p < f.w - 2; p++) {
      f.put(p, q, SOOT, 1);
      const e = Math.min(p - 2, q - 2, f.w - 3 - p, f.h - 3 - q);
      if (e === 0) f.light(p, q, q === 2 ? -6 : 3);
      if (e >= 3) f.put(p, q, mixLab(SOOT, ORANGE, WORKING ? 0.45 : 0.15), 1);
    }
  } else {
    f.seamH(0, 0, f.w, 6, 0);
    const pick = rng(f.seed ^ 0x99);
    rivetRun(f, 1 + Math.floor(pick() * 3), 1, 1, 0, 3, pick, STEEL.tone(52));
  }
  return wear(f, { scratch: 3, grime: 3, edge: 8 });
}

/** The gauge: a steel box with a pale dial, an orange needle and a cyan lamp on its front. */
function gauge(f) {
  f.fill(STEEL.tone(f.kind === 'top' ? 30 : 22));
  if (front(f)) {
    const cx = f.w / 2;
    const cy = 2.6;
    f.disc(cx, cy, 2.5, STEEL.tone(8), 1, true);
    f.disc(cx, cy, 1.9, CERAMIC.tone(80), 1, true);
    f.put(Math.floor(cx), 2, ORANGE, 1);
    f.put(Math.floor(cx) + 1, 1, ORANGE, 1);
    f.put(1, f.h - 1, CYAN, 1); f.light(1, f.h - 1, 20);
    f.put(3, f.h - 1, ORANGE, 0.8); f.light(3, f.h - 1, 8);
  }
  return wear(f, { scratch: 0, grime: 4, edge: 7 });
}

const foot = (f) => { f.fill(STEEL.tone(f.kind === 'top' ? 20 : 15)); if (f.kind === 'side') { f.rivet(1, 1, 2, 0.9, STEEL.tone(40)); f.seamH(f.h - 2, 0, f.w, -6, 0); } return wear(f, { edge: 9, scratch: 0, grime: 4 }); };
const BY_ISLAND = {
  Foot: foot, Foundation: foundation, HearthFloor: hearthFloor, BackWall: backWall, Pier: pier, Coil: coil, Conductor: glow(CYAN),
  Lintel: lintel, Keystone: keystone, Badge: glow(PURPLE), Ember: emberBed, Crucible: crucible, Molten: molten,
  AnvilWaist: darkPart(18, null), AnvilTop: anvilTop, AnvilEdge: glow(CYAN), Ram: darkPart(34, 2), Head: head, Die: glow(CYAN),
  Hood: hood, Chimney: chimney, ChimneyCap: cap, Gauge: gauge,
};
const BY_MATERIAL = { default: (f) => wear(f.fill(STEEL.tone(24))) };

// ------------------------------------------------------------------ build, check, write
const problems = [];
const rig = buildModel();
const hidden = hiddenFaces(rig, { loose: new RegExp(`^(${ANIMATED.join('|')})$`) });
const sheet = rig.unwrap({ gutter: 2, hidden, width: 256 });
const built = checkRig(NAME, rig, sheet);
problems.push(...built.problems);
// The shipped working clip, read only, sampled at its keys: hammer up (14), struck (40), melt swollen (22), shrunk (55).
const clip = JSON.parse(fs.readFileSync(path.join(SHIPPED, `${NAME}_working.blockyanim`), 'utf8'));
const names = new Set(rig.nodes.keys());
for (const n of Object.keys(clip.nodeAnimations)) if (!names.has(n)) problems.push(`${NAME}: the working clip moves "${n}", which this model has no node for`);
const poses = [14, 22, 40, 55, 74].map((frame) => ({ anim: clip, frame, label: `working f${frame}` }));
const joints = checkJoints(NAME, rig, built.model, { anchor: 'Foundation', poses });
problems.push(...joints.problems, ...checkHidden(NAME, built.model, hidden, poses).problems);
const cell = checkCell(NAME, built.model, { bounds: HITBOX, slack: 0 });
problems.push(...cell.problems);
if (cell.size.max[1] > HITBOX.max[1]) problems.push(`${NAME}: ${cell.size.max[1]} tall, over the hitbox's ${HITBOX.max[1]}`);
const painted = paintRig(rig, { byIsland: BY_ISLAND, byMaterial: BY_MATERIAL, light: 0.6 });
WORKING = true;
const working = paintRig(rig, { byIsland: BY_ISLAND, byMaterial: BY_MATERIAL, light: 0.6 });
for (const bad of [...clearBoxTexels(painted), ...clearBoxTexels(working)]) problems.push(`${NAME}, painted: ${bad} is see-through on a box face`);
const guide = rig.texture(MATERIALS);

console.log(`model kit ${KIT_VERSION}`);
console.log(report(NAME, rig, sheet, built.nodes));
for (const note of [...joints.notes, ...cell.notes]) console.log(note);
if (joints.loose?.length) console.log('loose contacts:', joints.loose);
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
writePng(path.join(OUT, `${NAME}_working_painted.png`), working.width, working.height, working.rgba);
const map = drawUvMap(sheet, guide);
writePng(path.join(OUT, `${NAME}_uv_map.png`), map.width, map.height, map.rgba);
console.log(`\nWritten to ${path.relative(ROOT, OUT)}.`);
