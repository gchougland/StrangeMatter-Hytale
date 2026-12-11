// Resonant Burner, remodel in the new chunky style (brief: docs/models/REMODEL_BRIEF.md).
//
//   node tools/models/resonant_burner.build.mjs           write the model, its gadget dock, guides and painted textures
//   node tools/models/resonant_burner.build.mjs --check   build in memory and run the checks only
//
// Writes only to docs/models/ResonantBurner/ (never the shipped asset pack).
//
// Animated node names, kept from resonant_burner_working.blockyanim (the clip moves them by name):
//   plasma_window__SMWorking24   the glowing furnace window; the clip pulses its shapeStretch in x and y. A front
//                                slab, unturned, stretch 1 at rest, so the pulse grows and shrinks it about its centre.
//   flue_fins__SMWorking30..33   four cooling fins round the flue; the clip bobs each up and down 0.17 units out of
//                                step. Boxes, unturned, threaded on the flue.
// No Java refers to any node name of this model (grep of src/main/java, 2026-12-10).
//
// The gadget dock: resonant_burner_gadget_dock.blockymodel is not used by any item or Java. The asset script
// tools/assets/build_gadget_energy_set.py builds it and merges the same parts into the burner under a shapeless
// node GadgetDock; the standalone file is kept as a copy. So the dock is rebuilt here once (addDock) and used
// both under GadgetDock in the burner and in a standalone dock model. Java (GadgetDockDisplays.spawn) puts the
// docked gadget at x 19.7, z 3 units, its base at y 16.5: the posts' tops stay at 16.5 and nothing stands above.
// As shipped, the dock stands outside the cell and the hitbox (to x 24): that is kept, and the cell check is
// given bounds that allow it.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Rig, hiddenFaces, checkRig, checkJoints, checkHidden, checkCell, report, sizeOf, writePng, drawUvMap, paintRig, clearBoxTexels, rng, blotch, valueNoise, KIT_VERSION } from './kit/index.mjs';
import { COPPER, STEEL, CERAMIC, CYAN, ORANGE, wear, rivetRun, glow } from './machine-paint.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'docs/models/ResonantBurner');
const CLIP = path.join(ROOT, 'src/main/resources/Common/Blocks/StrangeMatter/resonant_burner_working.blockyanim');
const CHECK_ONLY = process.argv.includes('--check');
const NAME = 'resonant_burner';
const DOCK_NAME = 'resonant_burner_gadget_dock';

const WINDOW = 'plasma_window__SMWorking24';
const FINS = ['flue_fins__SMWorking30', 'flue_fins__SMWorking31', 'flue_fins__SMWorking32', 'flue_fins__SMWorking33'];
const FIN_Y = [34, 36.5, 39, 41.5]; // bottoms; each fin is 1 thick, as shipped, so the flue shows between them (gaps 1.5)
const ANIMATED = /SMWorking/;
const MATERIALS = { default: '#8a8f9a', steel: '#3b4256', light: '#667192', copper: '#ac5d36', ceramic: '#cfe6e0', glow: '#52f1f5', orange: '#ff9a3c' };

// ------------------------------------------------------------------ the model
// Block model: 32 units a block, origin at the bottom centre of the cell, front +Z. Hitbox of the body:
// x -15.5..14.5, z -13.5..14, y 0..43. Every part runs a unit into what it stands on.

/** The side cradle: a bracket out of the plinth, a tray, two ceramic posts (copper contacts painted on their tops), a cyan lamp. */
function addDock(r, parent) {
  const P = { parent };
  r.box('DockBracket', { ...P, from: [12, 9, -5], to: [17, 15, 5], uv: { key: 'DockBracket', group: 'Small', mat: 'steel', paired: 'sides' } });
  r.box('DockTray', { ...P, from: [16, 9.5, -6], to: [23, 12.5, 6], uv: { key: 'DockTray', group: 'Small', mat: 'steel' } });
  for (const [n, z0] of [['DockInsulatorA', -5.5], ['DockInsulatorB', 2.5]]) r.box(n, { ...P, from: [17, 11.5, z0], to: [22, 16.5, z0 + 3], uv: { key: 'DockPost', group: 'Small', mat: 'ceramic', paired: 'sides' } });
  r.box('DockIndicator', { ...P, from: [22, 10, -2.5], to: [24, 12, 2.5], shading: 'fullbright', uv: { key: 'DockLamp', group: 'Small', mat: 'glow', paired: true } });
}

function buildModel() {
  const r = new Rig({ groups: ['Body', 'Top', 'Small'], shading: 'standard', format: 'prop' });
  r.bone('Burner');
  const P = { parent: 'Burner' };
  const foot = { key: 'Foot', group: 'Small', mat: 'steel', paired: 'sides' };
  for (const [x, z, n] of [[-9.5, -8.5, "Foot_BL"], [9.5, -8.5, "Foot_BR"], [-9.5, 8.5, "Foot_FL"], [9.5, 8.5, "Foot_FR"]]) r.box(n, { ...P, from: [x - 3, 0, z - 3], to: [x + 3, 5, z + 3], uv: foot });
  r.box('Plinth', { ...P, from: [-13, 4, -12], to: [13, 18, 12], uv: { group: 'Body', mat: 'steel' } });
  r.box('Rim', { ...P, from: [-14, 17, -13], to: [14, 20, 13], uv: { group: 'Body', mat: 'light' } });
  r.box('Firebox', { ...P, from: [-10, 19, -9], to: [10, 30, 9], uv: { group: 'Body', mat: 'steel' } });
  r.box('MouthFrame', { ...P, from: [-7, 20, 8], to: [7, 30, 11], uv: { group: 'Small', mat: 'copper', paired: 'sides' } });
  r.box(WINDOW, { ...P, from: [-4, 21, 10], to: [4, 28, 12], shading: 'fullbright', uv: { key: 'Window', group: 'Small', mat: 'orange', paired: 'sides' } });
  r.box('HotPlate', { ...P, from: [-12, 29, -11], to: [12, 33, 10], uv: { group: 'Top', mat: 'light' } });
  r.box('Flue', { ...P, from: [5, 32, -10], to: [11, 43, -4], uv: { group: 'Top', mat: 'steel', paired: 'sides' } });
  for (let i = 0; i < 4; i++) r.box(FINS[i], { ...P, from: [3, FIN_Y[i], -12], to: [13, FIN_Y[i] + 1, -2], uv: { key: 'Fin', group: 'Top', mat: 'light', paired: 'sides' } });
  r.box('Hopper', { ...P, from: [-13.5, 19, -10], to: [-5.5, 35, 0], uv: { group: 'Top', mat: 'steel', paired: 'sides' } });
  r.box('HopperRim', { ...P, from: [-14.5, 33, -11], to: [-4.5, 37, 1], uv: { group: 'Top', mat: 'copper', paired: 'sides' } });
  r.bone('GadgetDock', { ...P, at: [0, 0, 0] });
  addDock(r, 'GadgetDock');
  return r;
}

function buildDock() {
  const r = new Rig({ groups: ['Small'], shading: 'standard', format: 'prop' });
  r.bone('GadgetDock', { at: [0, 0, 0] });
  addDock(r, 'GadgetDock');
  return r;
}

// ------------------------------------------------------------------ the paint
const W = (f, p, q) => f.world(p, q);

/** Paint a rectangle in model space on a face, by a test on world coordinates. */
function decal(f, test, fn) {
  for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) { const w = W(f, p, q); if (w && test(w)) fn(p, q, w); }
}

/** The plinth: blue steel, a louvred service hatch off centre on the front, light bindings at the front corners, an ash door at the back. */
function plinth(f) {
  if (f.kind !== 'side') return f.fill(STEEL.tone(10)).mottle(1, 6);
  f.fill(STEEL.tone(21));
  const pick = rng(f.seed ^ 0x51);
  const front = f.faces.includes('front');
  const split = Math.round(f.w * (0.3 + pick() * 0.3));
  if (!front) {
    f.tone((p) => (p < split ? 1.5 : -1.5));
    f.seamV(split, 0, f.h, -10, 2);
    rivetRun(f, split - 3, 2 + Math.floor(pick() * 3), 0, 1, 3, pick, STEEL.tone(46));
  }
  // Bindings round the front corners, lighter steel, painted in model space so they run round them.
  decal(f, (w) => w.z > 9.5 && Math.abs(w.x) > 10.5, (p, q, w) => {
    f.put(p, q, STEEL.tone(44), 1);
    if (Math.abs(Math.abs(w.x) - 10.5) < 0.6 || Math.abs(w.z - 9.5) < 0.6) f.light(p, q, -8);
  });
  if (front) {
    // The service hatch: left of centre, a dark gap all round, louvres across it (lit lip over a dark slot).
    const x0 = -9, x1 = 3, y0 = 6, y1 = 16;
    decal(f, (w) => w.x >= x0 && w.x < x1 && w.y >= y0 && w.y < y1, (p, q, w) => {
      const edge = w.x < x0 + 1 || w.x >= x1 - 1 || w.y < y0 + 1 || w.y >= y1 - 1;
      if (edge) { f.light(p, q, -13); return; }
      f.put(p, q, STEEL.tone(27), 1);
      const row = Math.floor(w.y - y0 - 1) % 3;
      if (w.x > x0 + 1 && w.x < x1 - 2) f.light(p, q, row === 0 ? -12 : row === 2 ? 5 : 0);
    });
    // A copper heat-warning plate right of it, with a dark chevron, and two rivets.
    decal(f, (w) => w.x >= 5 && w.x < 10 && w.y >= 11 && w.y < 15, (p, q, w) => {
      f.put(p, q, COPPER.tone(50), 1);
      if (w.y >= 14) f.light(p, q, 7);
      const cx = Math.abs(w.x - 7.5);
      if (Math.abs((w.y - 11.5) - (2.5 - cx)) < 0.6) f.light(p, q, -14);
    });
    decal(f, (w) => w.x >= 5 && w.x < 10 && w.y >= 10 && w.y < 11, (p, q) => f.light(p, q, -6));
    rivetRun(f, Math.round(f.w * 0.7), f.h - 5, 1, 0, 2, pick, STEEL.tone(48));
  }
  return wear(f, { grime: 9 });
}

/** The rim: thick pale steel, its top an uneven plate seam and scuffs, clumps of rivets along its sides. */
function rim(f) {
  if (f.kind === 'under') return f.fill(STEEL.tone(14)).mottle(1, 6);
  f.fill(STEEL.tone(f.kind === 'top' ? 36 : 31));
  const pick = rng(f.seed ^ 0x61);
  if (f.kind === 'top') {
    const pa = Math.round(f.w * (0.6 + pick() * 0.1));
    f.seamV(pa, 0, f.h, -9, 2);
    f.tone((p) => (p < pa ? 1 : -1.5));
    rivetRun(f, 2, 2, 0, 1, 3, pick, STEEL.tone(54));
    rivetRun(f, f.w - 4, f.h - 12, 0, 1, 3, pick, STEEL.tone(54));
  } else if (f.w > 20) rivetRun(f, 3 + Math.floor(pick() * 5), 1, 1, 0, 3, pick, STEEL.tone(50));
  return wear(f, { edge: 9, grime: 5, scratch: 6 });
}

/** The firebox: dark steel, heat-blued and sooty above the mouth, a door seam and a vent on each side. */
function firebox(f) {
  if (f.kind !== 'side') return f.fill(STEEL.tone(14)).mottle(1, 5);
  f.fill(STEEL.tone(18));
  const pick = rng(f.seed ^ 0x71);
  const front = f.faces.includes('front');
  if (front) {
    // Soot rising from the mouth's top corners, darkest near the frame.
    decal(f, (w) => w.y > 26 && Math.abs(w.x) < 9, (p, q, w) => f.light(p, q, -4 - Math.max(0, 6 - Math.abs(Math.abs(w.x) - 6)) * 0.8));
    f.rivet(1, 1, 2, 0.8, STEEL.tone(44));
    f.rivet(f.w - 3, f.h - 4, 2, 0.8, STEEL.tone(44));
  } else {
    // Vent slots, placed differently on each face, and a plate seam.
    const n = 3 + Math.floor(pick() * 2);
    const p0 = 2 + Math.floor(pick() * Math.max(1, f.w - 11));
    for (let i = 0; i < n; i++) for (let p = p0; p < Math.min(f.w - 1, p0 + 8); p++) { f.light(p, 3 + i * 2, -12); f.light(p, 4 + i * 2, 3); }
    const s = Math.round(f.w * (0.62 + pick() * 0.15));
    f.seamV(s, 0, f.h, -8, 2);
    // A warm heat tint low on the faces nearest the fire.
    const heat = valueNoise(f.seed ^ 0x17, 5);
    for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) if (heat(p, q) > 0.7 && q > f.h / 2) f.put(p, q, COPPER.tone(30), 0.25);
  }
  return wear(f, { scratch: 4, grime: 6, edge: 6 });
}

/** The mouth frame: a copper arch round the window, chamfered at its top corners (painted), worn bright on its lip. */
function mouthFrame(f) {
  f.fill(COPPER.tone(f.kind === 'top' ? 50 : f.kind === 'under' ? 28 : 44));
  if (f.faces.includes('front')) {
    // The arch: the top two corners are painted back to the firebox's sooty steel, a step at a time.
    decal(f, (w) => (Math.abs(w.x) - 4.5) + (w.y - 27.5) > 2.1, (p, q) => f.put(p, q, STEEL.tone(16), 1));
    // A dark groove where the window sits in it, deepest under the window.
    decal(f, (w) => Math.abs(w.x) < 5 && w.y >= 20 && w.y < 29 && !(Math.abs(w.x) < 4 && w.y >= 21 && w.y < 28), (p, q, w) => f.light(p, q, w.y < 21 ? -12 : -7));
    // A keystone: a lighter copper block at the top centre, lit on top.
    decal(f, (w) => Math.abs(w.x) < 1.5 && w.y >= 29, (p, q) => { f.put(p, q, COPPER.tone(58), 1); f.light(p, q, 5); });
    // Bolts at the foot of the arch.
    for (const x of [-6.5, 5.5]) decal(f, (w) => Math.abs(w.x - x) < 0.6 && Math.abs(w.y - 21.5) < 0.6, (p, q) => f.rivet(p, q, 2, 0.9, COPPER.tone(62)));
  } else if (f.kind === 'side') {
    const tarnish = blotch(f.seed ^ 0x81, 4);
    for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) if (tarnish(p, q) > 0.66) f.light(p, q, -6);
  }
  return wear(f, { mottle: 3, scratch: 5, grime: 3, edge: 10, scuff: 6 });
}

/** The plasma window: orange fire behind three dark grille bars, a white-hot core low down; fullbright. */
function plasmaWindow(f) {
  f.fill(ORANGE);
  if (!f.faces.includes('front') || f.w < 8) return f.tone((p, q) => 4 - q * 0.8);
  const core = { L: Math.min(92, ORANGE.L + 14), a: ORANGE.a - 18, b: ORANGE.b - 6 };
  const deep = { L: ORANGE.L - 22, a: ORANGE.a + 10, b: ORANGE.b - 6 };
  for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) {
    const d = Math.hypot((p + 0.5 - f.w / 2) / (f.w / 2), (q + 0.5 - f.h * 0.68) / (f.h * 0.6));
    if (d < 0.45) f.put(p, q, core, 1);
    else if (d > 1.05) f.put(p, q, deep, 0.8);
    f.light(p, q, 6 - d * 8);
  }
  // Licks of flame: taller columns between the bars.
  const lick = valueNoise(f.seed ^ 0x21, 2, 3);
  for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) if (lick(p, q) > 0.62 && q < f.h * 0.6) f.put(p, q, core, 0.6);
  // The grille: three bars, dark steel, lit on their left edges.
  for (const bp of [2, 5, 7]) if (bp < f.w) for (let q = 0; q < f.h; q++) { f.put(bp - 1, q, STEEL.tone(14), 1); f.light(bp - 1, q, -10); }
  return f;
}

/** The hot plate: pale steel; on top a heat-browned cooking ring before the flue, a T of seams, rivets. */
function hotPlate(f) {
  if (f.kind === 'under') return f.fill(STEEL.tone(14)).mottle(1, 6);
  f.fill(STEEL.tone(f.kind === 'top' ? 38 : 30));
  const pick = rng(f.seed ^ 0x91);
  if (f.kind === 'top') {
    // A ring burner: a copper-browned disc with a darker inner ring, off centre to the front right.
    decal(f, (w) => Math.hypot(w.x - 3, w.z - 4) < 5.5, (p, q, w) => {
      const d = Math.hypot(w.x - 3, w.z - 4);
      f.put(p, q, COPPER.tone(d < 2.5 ? 30 : 38), 0.55);
      if (Math.abs(d - 4) < 0.7) f.light(p, q, -10);
      if (Math.abs(d - 5) < 0.5) f.light(p, q, 5);
    });
    const qa = Math.round(f.h * 0.38);
    f.seamH(qa, 0, f.w, -9, 2.5);
    const pa = Math.round(f.w * 0.42);
    f.seamV(pa, qa, f.h, -9, 2);
    rivetRun(f, 2, qa + 3, 1, 0, 2, pick, STEEL.tone(54));
    rivetRun(f, f.w - 9, 2, 1, 0, 2, pick, STEEL.tone(54));
  } else if (f.w > 16) rivetRun(f, 2 + Math.floor(pick() * 5), 1, 1, 0, 3, pick, STEEL.tone(50));
  return wear(f, { edge: 9, grime: 4, scratch: 6 });
}

/** The flue: soot-dark steel, a seam down it, soot streaks running down from the top. */
function flue(f) {
  if (f.kind !== 'side') return f.fill(STEEL.tone(f.kind === 'top' ? 8 : 12)).mottle(1, 4);
  f.fill(STEEL.tone(16));
  f.seamV(Math.floor(f.w / 2), 0, f.h, -6, 2);
  const streak = valueNoise(f.seed ^ 0x33, 2, 6);
  for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) if (streak(p, q) > 0.55) f.light(p, q, -5 * (1 - q / f.h));
  return wear(f, { scratch: 0, grime: 5, edge: 5 });
}

/** The fins: pale steel plates, lit along their edges, a darker band where they clamp the flue. */
function fin(f) {
  f.fill(STEEL.tone(f.kind === 'top' ? 40 : f.kind === 'under' ? 18 : 32));
  if (f.kind === 'top') {
    for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) {
      const e = Math.min(p, q, f.w - 1 - p, f.h - 1 - q);
      if (e >= 2 && e <= 3) f.light(p, q, -6); // the clamp ring round the flue
    }
    f.rivet(1, 1, 2, 0.8, STEEL.tone(58));
    f.rivet(f.w - 3, f.h - 4, 2, 0.8, STEEL.tone(58));
  }
  return wear(f, { scratch: 4, grime: 3, edge: 8 });
}

/** The hopper: steel chute, a seam band and a plate change. */
function hopper(f) {
  if (f.kind !== 'side') return f.fill(STEEL.tone(14)).mottle(1, 5);
  f.fill(STEEL.tone(20));
  const pick = rng(f.seed ^ 0xa1);
  f.seamH(Math.round(f.h * 0.45), 0, f.w, -9, 2);
  f.tone((p, q) => (q > f.h * 0.45 ? -1.5 : 1));
  rivetRun(f, 1 + Math.floor(pick() * 2), Math.round(f.h * 0.45) + 2, 1, 0, 2, pick, STEEL.tone(46));
  return wear(f, { grime: 8, edge: 5 });
}

/** The hopper's copper collar: on top the dark mouth full of fuel with a few embers; tarnished sides. */
function hopperRim(f) {
  f.fill(COPPER.tone(f.kind === 'top' ? 50 : f.kind === 'under' ? 28 : 44));
  if (f.kind === 'top') {
    const coal = valueNoise(f.seed ^ 0x55, 2);
    for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) {
      const e = Math.min(p, q, f.w - 1 - p, f.h - 1 - q);
      if (e === 0) f.light(p, q, 8);
      else if (e >= 2) {
        f.put(p, q, STEEL.tone(9), 1);
        if (e === 2) f.light(p, q, -4);
        if (coal(p, q) > 0.6) f.put(p, q, STEEL.tone(20), 1); // lumps catching light
        if (coal(p, q) > 0.82) f.put(p, q, ORANGE, 0.7); // an ember
      }
    }
  } else if (f.kind === 'side') {
    for (let p = 0; p < f.w; p++) f.light(p, f.h - 1, -6);
    const tarnish = blotch(f.seed ^ 0x81, 4);
    for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) if (tarnish(p, q) > 0.64) f.light(p, q, -6);
  }
  return wear(f, { mottle: 3, scratch: 5, grime: 3, edge: 10, scuff: 6 });
}

const foot = (f) => wear(f.fill(STEEL.tone(f.kind === 'top' ? 20 : 15)), { edge: 9, scratch: 0, grime: 4 });

/** Dock bracket: dark steel arm with a bolt pair. */
function dockBracket(f) {
  f.fill(STEEL.tone(f.kind === 'top' ? 26 : 18));
  if (f.kind === 'side' && f.w >= 6) { f.rivet(1, 1, 2, 0.8, STEEL.tone(46)); f.rivet(f.w - 3, 1, 2, 0.8, STEEL.tone(46)); f.seamH(f.h - 2, 0, f.w, -6, 0); }
  return wear(f, { scratch: 0, grime: 5, edge: 7 });
}

/** Dock tray: navy steel; on top a dark recessed bed between the posts, lit lip; a seam on its sides. */
function dockTray(f) {
  if (f.kind === 'under') return f.fill(STEEL.tone(10)).mottle(1, 5);
  f.fill(STEEL.tone(f.kind === 'top' ? 30 : 24));
  if (f.kind === 'top') {
    decal(f, (w) => w.x >= 17.5 && w.x < 22 && Math.abs(w.z) < 2.5, (p, q, w) => { f.put(p, q, STEEL.tone(12), 1); if (w.x < 18.5) f.light(p, q, -4); });
  } else if (f.w > 8) {
    f.seamH(1, 0, f.w, -6, 3);
    f.rivet(2, 1, 2, 0.8, STEEL.tone(48));
  }
  return wear(f, { scratch: 4, grime: 4, edge: 8 });
}

/** Dock posts: mint ceramic insulators, two ribs, a copper contact cap on top that runs a little down the sides. */
function dockPost(f) {
  f.fill(CERAMIC.tone(f.kind === 'top' ? 86 : 78));
  if (f.kind === 'top') {
    f.fill(COPPER.tone(54));
    for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) { const e = Math.min(p, q, f.w - 1 - p, f.h - 1 - q); f.light(p, q, e === 0 ? 7 : -2); }
    return f.mottle(1.5, 3);
  }
  if (f.kind === 'side') {
    for (let p = 0; p < f.w; p++) { f.put(p, 0, COPPER.tone(52), 1); f.light(p, 0, 4); f.light(p, 1, -6); }
    f.seamH(3, 0, f.w, -10, 3);
  }
  return f.mottle(1.5, 4);
}

const BY_ISLAND = {
  Foot: foot, Plinth: plinth, Rim: rim, Firebox: firebox, MouthFrame: mouthFrame, Window: plasmaWindow, HotPlate: hotPlate,
  Flue: flue, Fin: fin, Hopper: hopper, HopperRim: hopperRim,
  DockBracket: dockBracket, DockTray: dockTray, DockPost: dockPost, DockLamp: glow(CYAN),
};
const BY_MATERIAL = { default: (f) => wear(f.fill(STEEL.tone(24))) };

// ------------------------------------------------------------------ build, check, write
function build(label, rig, { anchor, bounds, loose, width }) {
  const problems = [];
  const hidden = hiddenFaces(rig, { loose });
  const sheet = rig.unwrap({ gutter: 2, hidden, width });
  const built = checkRig(label, rig, sheet);
  problems.push(...built.problems);
  const joints = checkJoints(label, rig, built.model, { anchor });
  problems.push(...joints.problems, ...checkHidden(label, built.model, hidden).problems);
  const cell = checkCell(label, built.model, { bounds });
  problems.push(...cell.problems);
  const painted = paintRig(rig, { byIsland: BY_ISLAND, byMaterial: BY_MATERIAL, light: 0.6 });
  for (const bad of clearBoxTexels(painted)) problems.push(`${label}, painted: ${bad} is see-through on a box face`);
  const guide = rig.texture(MATERIALS);
  console.log(report(label, rig, sheet, built.nodes));
  for (const note of [...joints.notes, ...cell.notes]) console.log(note);
  const size = sizeOf(built.model, { unitsPerBlock: 32 });
  console.log(`${label}: ${size.units.map((v) => Math.round(v * 10) / 10).join(' x ')} units, from [${size.min.map((v) => Math.round(v * 10) / 10)}] to [${size.max.map((v) => Math.round(v * 10) / 10)}].`);
  return { problems, sheet, built, painted, guide };
}

console.log(`model kit ${KIT_VERSION}`);
const burner = build(NAME, buildModel(), { anchor: 'Plinth', loose: ANIMATED, width: 128, bounds: { min: [-16, 0, -16], max: [24.5, 43, 16] } });
const dock = build(DOCK_NAME, buildDock(), { anchor: 'DockBracket', loose: /^$/, width: 64, bounds: { min: [11, 8, -7], max: [24.5, 17, 7] } });
const problems = [...burner.problems, ...dock.problems];

// The working clip must find a node for every name it moves.
const clip = JSON.parse(fs.readFileSync(CLIP, 'utf8'));
const names = new Set();
(function walk(ns) { for (const n of ns) { names.add(n.name); walk(n.children || []); } })(burner.built.model.nodes);
for (const k of Object.keys(clip.nodeAnimations)) if (!names.has(k)) problems.push(`${NAME}: the working clip moves "${k}", which no node is called`);
console.log(`clip nodes kept: ${Object.keys(clip.nodeAnimations).join(', ')}`);

if (problems.length) {
  console.error(`\n${problems.length} problem(s):\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
if (CHECK_ONLY) { console.log('\nChecks passed (nothing written).'); process.exit(0); }
fs.mkdirSync(OUT, { recursive: true });
for (const [n, b] of [[NAME, burner], [DOCK_NAME, dock]]) {
  fs.writeFileSync(path.join(OUT, `${n}.blockymodel`), JSON.stringify(b.built.model, null, 2) + '\n');
  writePng(path.join(OUT, `${n}_guide.png`), b.sheet.width, b.sheet.height, b.guide);
  writePng(path.join(OUT, `${n}_painted.png`), b.painted.width, b.painted.height, b.painted.rgba);
  const map = drawUvMap(b.sheet, b.guide);
  writePng(path.join(OUT, `${n}_uv_map.png`), map.width, map.height, map.rgba);
}
console.log(`\nWritten to ${path.relative(ROOT, OUT)}.`);
