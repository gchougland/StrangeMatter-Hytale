// Laboratory Bench, remodel and repaint for review (docs/models/REMODEL_BRIEF.md).
//
//   node tools/models/laboratory_bench.build.mjs           write the test model, guide and painted textures
//   node tools/models/laboratory_bench.build.mjs --check   build in memory and run the checks only
//
// Writes only to docs/models/LaboratoryBench/ (never the shipped asset pack). The bench has no clips (its item
// states CraftCompleted and CraftCompletedInstant name no model or animation) and no Java refers to its node
// names, so names here are free.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Rig, hiddenFaces, checkRig, checkJoints, checkHidden, checkCell, report, sizeOf, writePng, drawUvMap, paintRig, clearBoxTexels, rng, blotch, KIT_VERSION } from './kit/index.mjs';
import { COPPER, STEEL, CERAMIC, CYAN, PURPLE, ORANGE, wear, rivetRun, glow } from './machine-paint.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'docs/models/LaboratoryBench');
const CHECK_ONLY = process.argv.includes('--check');
const NAME = 'laboratory_bench';
const MATERIALS = { default: '#8a8f9a', steel: '#3b4256', light: '#667192', copper: '#ac5d36', ceramic: '#cfe6e0', glow: '#52f1f5', dark: '#1f2a2c' };

// ------------------------------------------------------------------ the model
// A lab workbench: four navy legs on steel feet with copper bindings, a supply shelf low down, a thick worktop
// with a pale ceramic top, a drawer at the front, a power pack with a cyan lamp under the top. On the top: a
// monitor on a rear instrument rail, an experiment mat with a circuit painted on it, a glowing sample vial in a
// copper socket and a tool cup with two probes. Every part runs a unit into what it stands on.
const LEGS = [[-12, -11, 'BL'], [12, -11, 'BR'], [-12, 11, 'FL'], [12, 11, 'FR']];
function buildModel() {
  const r = new Rig({ groups: ['Body', 'Top', 'Small'], shading: 'standard', format: 'prop' });
  r.bone('Bench');
  const P = { parent: 'Bench' };
  for (const [x, z, n] of LEGS) {
    r.box(`Foot_${n}`, { ...P, from: [x - 3, 0, z - 3], to: [x + 3, 4, z + 3], uv: { key: 'Foot', group: 'Small', mat: 'steel', paired: 'sides' } });
    r.box(`Leg_${n}`, { ...P, from: [x - 2, 3, z - 2], to: [x + 2, 22, z + 2], uv: { key: 'Leg', group: 'Body', mat: 'steel', paired: 'sides' } });
  }
  r.box('SupplyShelf', { ...P, from: [-13, 6, -12], to: [13, 10, 12], joins: LEGS.map(([, , n]) => `Leg_${n}`), uv: { group: 'Body', mat: 'light' } });
  r.box('Worktop', { ...P, from: [-16, 21, -15], to: [16, 26, 15], uv: { group: 'Top', mat: 'ceramic' } });
  r.box('Drawer', { ...P, from: [-9, 16, 9], to: [3, 22, 14], uv: { group: 'Small', mat: 'light', paired: 'sides' } });
  r.box('PowerPack', { ...P, from: [2, 9, -8], to: [12, 19, 4], uv: { group: 'Small', mat: 'steel' } });
  r.box('PowerLamp', { ...P, from: [4, 11, 3], to: [10, 17, 5], shading: 'fullbright', uv: { group: 'Small', mat: 'glow', paired: 'sides' } });
  // On the worktop.
  r.box('InstrumentRail', { ...P, from: [-15, 30, -15], to: [15, 34, -10], uv: { group: 'Top', mat: 'light' } });
  for (const [x, n] of [[-12, 'L'], [12, 'R']]) r.box(`RailPost_${n}`, { ...P, from: [x - 2, 25, -14], to: [x + 2, 31, -11], uv: { key: 'RailPost', group: 'Small', mat: 'steel', paired: 'sides' } });
  r.box('Monitor', { ...P, from: [-13, 26, -12], to: [1, 37, -7], uv: { group: 'Top', mat: 'steel' } });
  r.box('MonitorScreen', { ...P, from: [-11, 28, -8], to: [-1, 35, -6], shading: 'fullbright', uv: { group: 'Small', mat: 'glow', paired: 'sides' } });
  r.box('ExperimentMat', { ...P, from: [-13, 25, -4], to: [3, 27, 11], uv: { group: 'Top', mat: 'dark' } });
  r.box('VialSocket', { ...P, from: [6, 25, -9], to: [12, 29, -3], uv: { group: 'Small', mat: 'copper', paired: 'sides' } });
  r.box('SampleVial', { ...P, from: [7, 28, -8], to: [11, 35, -4], shading: 'fullbright', uv: { group: 'Small', mat: 'glow', paired: 'sides' } });
  r.box('VialCap', { ...P, from: [6, 34, -9], to: [12, 36, -3], uv: { group: 'Small', mat: 'ceramic', paired: 'sides' } });
  r.box('ToolCup', { ...P, from: [7, 25, 4], to: [13, 31, 10], uv: { group: 'Small', mat: 'steel', paired: 'sides' } });
  // Two probes leaning out of the cup, each a bone at its foot inside the cup.
  for (const [x, lean, n] of [[9, 12, 'A'], [11, -14, 'B']]) {
    r.bone(`Probe${n}`, { ...P, at: [x, 28, 7], rot: [n === 'A' ? 6 : -5, 0, lean] });
    r.box(`ProbeHandle${n}`, { parent: `Probe${n}`, size: [2, 10, 2], offset: [0, 4, 0], joins: ['ToolCup'], uv: { key: 'Probe', group: 'Small', mat: 'copper', paired: 'sides' } });
  }
  return r;
}

// ------------------------------------------------------------------ the paint
const W = (f, p, q) => f.world(p, q);
const isFace = (f, n) => f.faces.includes(n);
const deepTeal = { L: 20, a: -13, b: -7 };
const matRubber = { L: 22, a: -8, b: -4 };

/** Plates: splits a side face into two or three plates of slightly different tone, with a groove between. */
function plates(f, tag) {
  if (f.kind !== 'side' || f.w < 9) return f;
  const pick = rng(f.seed ^ tag);
  const a = Math.round(f.w * (0.3 + pick() * 0.15));
  const b = f.w > 20 ? Math.round(f.w * (0.68 + pick() * 0.12)) : f.w;
  const t = [3 - pick() * 2, -2 - pick() * 2, 2 + pick() * 2];
  f.tone((p) => (p < a ? t[0] : p < b ? t[1] : t[2]));
  f.seamV(a, 1, f.h, -9, 2);
  if (b < f.w) f.seamV(b, 1, f.h, -9, 2);
  return f;
}

/** Legs: navy steel with a copper binding low down and a lit corner; rivet on the binding. */
function leg(f) {
  f.fill(STEEL.tone(f.kind === 'top' ? 24 : 17));
  if (f.kind !== 'side') return f;
  for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) {
    const w = W(f, p, q);
    if (w.y >= 5 && w.y < 7.5) { f.put(p, q, COPPER.tone(48), 1); if (w.y >= 7) f.light(p, q, -6); }
    if (w.y >= 18 && w.y < 19) f.light(p, q, -8);
    f.light(p, q, (w.y - 12) * 0.6 + (p === 0 ? 4 : p === f.w - 1 ? -4 : 0));
  }
  return wear(f, { scratch: 3, grime: 9, edge: 4, mottle: 3.5 });
}

/** The feet: dark steel pads. */
const foot = (f) => wear(f.fill(STEEL.tone(f.kind === 'top' ? 20 : 13)), { edge: 9, scratch: 0, grime: 7, mottle: 3.5 });

/** The supply shelf: lighter steel, with a few supply boxes and a coil of copper wire painted on top. */
function shelf(f) {
  f.fill(STEEL.tone(f.kind === 'top' ? 34 : f.kind === 'under' ? 16 : 30));
  if (f.kind === 'top') {
    // A stack of ceramic tiles, a copper wire coil, a dark box: each lit on one edge and shadowed on the other.
    const items = [[3, 4, 6, 5, CERAMIC.tone(74)], [16, 12, 5, 5, STEEL.tone(20)]];
    for (const [p0, q0, w, h, c] of items) {
      for (let q = q0; q < q0 + h; q++) for (let p = p0; p < p0 + w; p++) f.put(p, q, c, 1);
      for (let p = p0; p < p0 + w; p++) { f.light(p, q0, 6); f.light(p, q0 + h, -10); }
      for (let q = q0; q < q0 + h; q++) f.light(p0 + w, q, -8);
    }
    f.disc(18.5, 5.5, 3, COPPER.tone(52), 1, true);
    f.disc(18.5, 5.5, 1.2, STEEL.tone(30), 1, true);
    f.light(17, 3, 8); f.light(20, 8, -8);
  } else if (f.kind === 'side') { plates(f, 0x11); for (let p = 0; p < f.w; p++) f.light(p, 0, 6); }
  return wear(f, { scratch: 4, grime: 8, edge: 5, mottle: 3.5 });
}

/** The worktop: pale ceramic top with tile seams, stains and a scorch; navy-steel edge with rivet clumps. */
function worktop(f) {
  if (f.kind === 'under') return f.fill(STEEL.tone(14)).mottle(1, 6);
  if (f.kind === 'side') {
    f.fill(STEEL.tone(26));
    plates(f, 0x21);
    const pick = rng(f.seed ^ 0x3d);
    for (let p = 0; p < f.w; p++) { f.light(p, f.h - 1, -5); }
    rivetRun(f, 2 + Math.floor(pick() * 3), 2, 1, 0, 2, pick, STEEL.tone(42));
    rivetRun(f, f.w - 9, 2, 1, 0, 2, pick, STEEL.tone(42));
    if (isFace(f, 'front')) for (let p = 20; p < 26; p++) { f.put(p, 2, COPPER.tone(52), 1); f.light(p, 2, 4); f.light(p, 3, -6); }
    return wear(f, { edge: 9, grime: 6, scratch: 4, mottle: 3.5 });
  }
  f.fill(CERAMIC.tone(80));
  const stain = blotch(f.seed ^ 0x19, 6);
  for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) {
    const w = W(f, p, q);
    // Two tile seams, not centred, and a steel rim round the edge.
    if (Math.abs(w.x - 4.5) < 0.5 || Math.abs(w.z + 0.5) < 0.5) f.light(p, q, -7);
    const e = Math.min(p, q, f.w - 1 - p, f.h - 1 - q);
    if (e === 0) f.put(p, q, STEEL.tone(46), 1);
    if (stain(p, q) > 0.7) f.light(p, q, -5);
    // A scorch ring by the vial and a copper stain under the probes.
    const d = Math.hypot(w.x - 3.5, w.z - 13);
    if (d < 1.6) f.light(p, q, -10);
    if (Math.hypot(w.x - 13.5, w.z - 12.5) < 1.2) f.put(p, q, COPPER.tone(64), 0.4);
  }
  return wear(f, { edge: 5, grime: 3, scratch: 4, mottle: 1.6 });
}

/** The drawer: lighter steel, lit along its top, a label card and a copper pull. */
function drawer(f) {
  if (f.kind !== 'side') return f.fill(STEEL.tone(14)).mottle(1, 5);
  f.fill(STEEL.tone(32));
  if (f.w < 10) return wear(f, { scratch: 0 });
  for (let p = 0; p < f.w; p++) { f.light(p, 0, 8); f.light(p, f.h - 1, -7); }
  for (let q = 1; q < 3; q++) for (let p = 2; p < 7; p++) f.put(p, q, q === 1 ? COPPER.tone(54) : CERAMIC.tone(78), 1);
  for (let p = 3; p < 6; p += 2) f.light(p, 2, -14);
  for (let p = 4; p < 10; p++) { f.put(p, 4, COPPER.tone(56), 1); f.light(p, 4, 4); f.light(p, 5, -9); }
  return wear(f, { scratch: 4, grime: 5, edge: 6 });
}

/** The power pack: dark steel with vents, a seam, copper terminals on top and a hazard stripe on the front. */
function powerPack(f) {
  f.fill(STEEL.tone(f.kind === 'top' ? 26 : 20));
  plates(f, 0x31);
  const pick = rng(f.seed ^ 0x6b);
  if (f.kind === 'top') {
    for (const p0 of [2, 6]) { f.disc(p0 + 0.5, 3.5, 1.4, COPPER.tone(54), 1, true); f.light(p0, 3, 8); f.light(p0 + 1, 5, -8); }
  } else if (isFace(f, 'front')) {
    for (let p = 0; p < f.w; p++) f.light(p, 0, 7);
    for (let p = 1; p < f.w - 1; p++) if ((p >> 1) % 2 === 0) f.put(p, f.h - 2, ORANGE, 0.55);
  } else if (f.kind === 'side') {
    const n = 3;
    const p0 = 2 + Math.floor(pick() * Math.max(1, f.w - 9));
    for (let i = 0; i < n; i++) for (let p = p0; p < Math.min(f.w - 1, p0 + 6); p++) { f.light(p, 2 + i * 2, -12); f.light(p, 3 + i * 2, 3); }
    f.rivet(1, f.h - 3, 2, 0.8, STEEL.tone(42));
  }
  return wear(f, { scratch: 4, grime: 8, edge: 6, mottle: 3.5 });
}

/** The rail: lighter steel with two copper clamps where the monitor hangs. */
function rail(f) {
  f.fill(STEEL.tone(f.kind === 'top' ? 42 : 34));
  plates(f, 0x51);
  if (f.kind === 'side' && f.w > 20) {
    for (const p0 of [4, 21]) for (let q = 0; q < f.h; q++) for (let p = p0; p < p0 + 2; p++) { f.put(p, q, COPPER.tone(50), 1); }
    for (const p0 of [4, 21]) for (let q = 0; q < f.h; q++) f.light(p0 + 2, q, -7);
  }
  return wear(f, { scratch: 4, grime: 3, edge: 7 });
}

/** The monitor housing: dark steel, a lit brow, a shadow round the screen, vents on its back. */
function monitor(f) {
  f.fill(STEEL.tone(f.kind === 'top' ? 30 : 19));
  if (f.kind === 'side' && !isFace(f, 'front')) plates(f, 0x41);
  if (f.kind === 'side') {
    if (isFace(f, 'front')) {
      for (let p = 0; p < f.w; p++) { f.light(p, 0, 9); f.light(p, 1, 4); }
      for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) {
        const w = W(f, p, q);
        const near = w.x >= -12 && w.x < 0 && w.y >= 27 && w.y < 36;
        const inside = w.x >= -11 && w.x < -1 && w.y >= 28 && w.y < 35;
        if (near && !inside) f.light(p, q, w.y < 28 ? -10 : -6);
      }
      f.put(f.w - 2, f.h - 2, ORANGE, 0.9); f.light(f.w - 2, f.h - 2, 10);
    } else if (f.w > 8) {
      const pick = rng(f.seed ^ 0x83);
      const p0 = 2 + Math.floor(pick() * Math.max(1, f.w - 9));
      for (let i = 0; i < 3; i++) for (let p = p0; p < p0 + 6; p++) { f.light(p, 3 + i * 2, -12); f.light(p, 4 + i * 2, 3); }
    }
  }
  return wear(f, { scratch: 4, grime: 6, edge: 7, mottle: 3.5 });
}

/** The monitor screen: dark teal glass with a scanned shard outline, a header and a reading. Glows. */
function screen(f) {
  f.fill(deepTeal);
  if (!isFace(f, 'front') || f.w < 8) return f.mottle(1, 4);
  for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) if (p % 3 === 2 && q % 3 === 2) f.light(p, q, 5);
  // A shard: a pointed outline in cyan with a purple core, left of centre.
  const shard = [[3, 1], [2, 2], [4, 2], [2, 3], [4, 3], [2, 4], [4, 4], [3, 5]];
  for (const [p, q] of shard) { f.put(p, q, CYAN, 1); f.light(p, q, 16); }
  for (const q of [2, 3, 4]) { f.put(3, q, PURPLE, 1); f.light(3, q, 10); }
  // A read-out of bars on the right and an orange header mark.
  for (const [p, hgt] of [[6, 2], [8, 4]]) for (let k = 0; k < hgt; k++) { f.put(p, f.h - 2 - k, CYAN, 0.9); f.light(p, f.h - 2 - k, 10); }
  f.put(f.w - 2, 1, ORANGE, 0.9); f.light(f.w - 2, 1, 6);
  return f;
}

/** The experiment mat: dark rubber, a copper circuit board in its middle with traces and a chip, lit edges. */
function mat(f) {
  f.fill(matRubber);
  if (f.kind !== 'top') return wear(f, { scratch: 0, grime: 2, edge: 4 });
  // The board.
  const b = { p0: 3, q0: 3, p1: f.w - 4, q1: f.h - 4 };
  for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) {
    const e = Math.min(p, q, f.w - 1 - p, f.h - 1 - q);
    if (e === 0) f.light(p, q, 5);
    const onBoard = p >= b.p0 && p < b.p1 && q >= b.q0 && q < b.q1;
    if (onBoard) {
      f.put(p, q, { L: 30, a: -16, b: 6 }, 1); // green-teal circuit board
      if (q === b.q0) f.light(p, q, 6);
      if (q === b.q1 - 1 || p === b.p1 - 1) f.light(p, q, -6);
    }
    if (q === b.q1 && p > b.p0 && p <= b.p1) f.light(p, q, -10); // the board's shadow
  }
  // Copper traces and pads, a dark chip, an orange component.
  for (let p = b.p0 + 1; p < b.p0 + 5; p++) f.put(p, b.q0 + 2, COPPER.tone(56), 1);
  for (let q = b.q0 + 2; q < b.q1 - 2; q++) f.put(b.p0 + 1, q, COPPER.tone(56), 1);
  for (let p = b.p0 + 8; p < b.p1 - 1; p++) f.put(p, b.q1 - 3, COPPER.tone(52), 1);
  for (let q = b.q0 + 1; q < b.q0 + 4; q++) f.put(b.p1 - 2, q, COPPER.tone(52), 1);
  for (let q = b.q0 + 4; q < b.q0 + 8; q++) for (let p = b.p0 + 4; p < b.p0 + 8; p++) f.put(p, q, STEEL.tone(14), 1);
  for (let p = b.p0 + 4; p < b.p0 + 8; p++) f.light(p, b.q0 + 4, 6);
  f.put(b.p1 - 3, b.q0 + 2, ORANGE, 1); f.light(b.p1 - 3, b.q0 + 2, 6);
  return wear(f, { scratch: 0, grime: 2, edge: 0, mottle: 1.6 });
}

/** The vial socket: copper with a dark ring groove and tarnish. */
function vialSocket(f) {
  f.fill(COPPER.tone(f.kind === 'top' ? 52 : 44));
  if (f.kind === 'side') for (let p = 0; p < f.w; p++) { f.light(p, 1, -9); f.light(p, 2, 3); }
  return wear(f, { mottle: 3, scratch: 0, grime: 3, edge: 8 });
}

/** The sample vial: glowing cyan liquid with a paler meniscus near the top and darker bands below. */
function vial(f) {
  glow(CYAN)(f);
  if (f.kind !== 'side') return f;
  for (let p = 0; p < f.w; p++) { f.light(p, 1, 10); f.put(p, 0, { L: 60, a: -20, b: -8 }, 0.6); f.light(p, f.h - 2, -8); }
  for (let q = 3; q < f.h - 2; q += 2) f.light(1, q, 8); // bubbles
  return f;
}

/** The vial cap: pale ceramic with a groove. */
function cap(f) {
  f.fill(CERAMIC.tone(f.kind === 'under' ? 60 : 78));
  if (f.kind === 'side') for (let p = 0; p < f.w; p++) f.light(p, 1, -8);
  return f.mottle(1.5, 5);
}

/** The tool cup: steel with a copper band and a lit rim. */
function cup(f) {
  f.fill(STEEL.tone(f.kind === 'top' ? 14 : 28));
  if (f.kind === 'side') for (let p = 0; p < f.w; p++) { f.light(p, 0, 8); f.put(p, 3, COPPER.tone(50), 1); f.light(p, 4, -6); }
  if (f.kind === 'top') for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) if (Math.min(p, q, f.w - 1 - p, f.h - 1 - q) === 0) f.put(p, q, STEEL.tone(40), 1);
  return wear(f, { scratch: 0, grime: 4, edge: 0 });
}

/** The probes: copper handles with a dark grip band and a pale steel tip. */
function probe(f) {
  f.fill(COPPER.tone(f.kind === 'top' ? 60 : 50));
  if (f.kind === 'side') for (let p = 0; p < f.w; p++) { f.put(p, 0, STEEL.tone(56), 1); f.put(p, 1, STEEL.tone(50), 1); f.put(p, 5, STEEL.tone(16), 1); f.put(p, 6, STEEL.tone(16), 1); }
  return f.mottle(1.5, 4);
}

const postRecipe = (f) => wear(f.fill(STEEL.tone(f.kind === 'top' ? 26 : 20)), { scratch: 0, grime: 4, edge: 6 });

const BY_ISLAND = {
  Foot: foot, Leg: leg, SupplyShelf: shelf, Worktop: worktop, Drawer: drawer, PowerPack: powerPack, PowerLamp: glow(CYAN),
  InstrumentRail: rail, RailPost: postRecipe, Monitor: monitor, MonitorScreen: screen, ExperimentMat: mat,
  VialSocket: vialSocket, SampleVial: vial, VialCap: cap, ToolCup: cup, Probe: probe,
};
const BY_MATERIAL = { default: (f) => wear(f.fill(STEEL.tone(24))) };

// ------------------------------------------------------------------ build, check, write
const problems = [];
const rig = buildModel();
const hidden = hiddenFaces(rig, { loose: /^$/ });
const sheet = rig.unwrap({ gutter: 2, hidden, width: 128 });
const built = checkRig(NAME, rig, sheet);
problems.push(...built.problems);
const joints = checkJoints(NAME, rig, built.model, { anchor: 'Worktop' });
problems.push(...joints.problems, ...checkHidden(NAME, built.model, hidden).problems);
// The hitbox (SM_Laboratory_Bench) runs z 1/32 .. 31/32 of the cell and 1.17 blocks tall.
const cell = checkCell(NAME, built.model, { bounds: { min: [-16, 0, -15], max: [16, 37.56, 15] } });
problems.push(...cell.problems);
const painted = paintRig(rig, { byIsland: BY_ISLAND, byMaterial: BY_MATERIAL, light: 0.6 });
for (const bad of clearBoxTexels(painted)) problems.push(`${NAME}, painted: ${bad} is see-through on a box face`);
const guide = rig.texture(MATERIALS);

console.log(`model kit ${KIT_VERSION}`);
console.log(report(NAME, rig, sheet, built.nodes));
for (const note of [...joints.notes, ...cell.notes]) console.log(note);
const size = sizeOf(built.model, { unitsPerBlock: 32 });
console.log(`${NAME}: ${size.units.map((v) => Math.round(v * 10) / 10).join(' x ')} units, ${size.blocks.join(' x ')} blocks.`);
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
