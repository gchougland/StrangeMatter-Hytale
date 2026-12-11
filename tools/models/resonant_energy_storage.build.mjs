// Resonant Energy Storage, remodel in the new machine style (docs/models/REMODEL_BRIEF.md).
//
//   node tools/models/resonant_energy_storage.build.mjs           write the model, guide and painted texture
//   node tools/models/resonant_energy_storage.build.mjs --check   build in memory and run the checks only
//
// Writes only to docs/models/ResonantEnergyStorage/ (never the shipped asset pack). An older repaint test of this
// machine in docs/texture-test/ is not used.
//
// Animated node names, kept from Common/Blocks/StrangeMatter/resonant_energy_storage_working.blockyanim:
//   TransferMeter49, TransferMeter50, TransferMeter51, TransferMeter52
//     shapeStretch y 0.5 to 1: the four glowing bars of the transfer meter on the front rise and fall. Each is a
//     fullbright box with rest stretch 1, hung straight from the root bone.
// The Working state swaps no texture. No Java refers to any node name of this model (grep of src/main/java and
// Server, 2026-12-10).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Rig, hiddenFaces, checkRig, checkJoints, checkHidden, checkCell, report, sizeOf, writePng, drawUvMap, paintRig, clearBoxTexels, rng, blotch, valueNoise, mixLab, KIT_VERSION } from './kit/index.mjs';
import { COPPER, STEEL, CERAMIC, CYAN, PURPLE, ORANGE, wear as baseWear, rivetRun, glow } from './machine-paint.mjs';

const wear = (f, o = {}) => baseWear(f, { mottle: 3.4, ...o });
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'docs/models/ResonantEnergyStorage');
const SHIPPED = path.join(ROOT, 'src/main/resources/Common/Blocks/StrangeMatter');
const CHECK_ONLY = process.argv.includes('--check');
const NAME = 'resonant_energy_storage';
const ANIMATED = ['TransferMeter49', 'TransferMeter50', 'TransferMeter51', 'TransferMeter52'];
// Hitbox SM_Resonant_Energy_Storage (0.04 .. 0.96, top 0.99 blocks), in units about the bottom centre of the cell.
const HITBOX = { min: [-14.72, 0, -14.72], max: [14.72, 31.68, 14.72] };
const MATERIALS = { default: '#8a8f9a', steel: '#3b4256', light: '#667192', copper: '#ac5d36', ceramic: '#cfe6e0', glow: '#52f1f5' };

// ------------------------------------------------------------------ the model
// A squat cabinet: four feet, a base, three tall storage cells side by side with a cyan window each, four corner
// columns, a heavy lid; a transfer meter in a housing on the front, standing on the base and set against the
// middle cell; copper ports on the back and both sides, run into the cells.
const CELL_X = [-9, 0, 9];
const METER_X = [-3.75, -1.25, 1.25, 3.75];
function buildModel() {
  const r = new Rig({ groups: ['Body', 'Cells', 'Small'], shading: 'standard', format: 'prop' });
  r.bone('Storage');
  const P = { parent: 'Storage' };
  const foot = { key: 'Foot', group: 'Small', mat: 'ceramic', paired: 'sides' };
  for (const [x, z, n] of [[-10.5, -10.5, 'Foot_BL'], [10.5, -10.5, 'Foot_BR'], [-10.5, 10.5, 'Foot_FL'], [10.5, 10.5, 'Foot_FR']]) r.box(n, { ...P, from: [x - 2.5, 0, z - 2.5], to: [x + 2.5, 4, z + 2.5], uv: foot });
  r.box('Base', { ...P, from: [-14, 3, -14], to: [14, 8, 14], uv: { group: 'Body', mat: 'steel' } });
  CELL_X.forEach((x, i) => {
    r.box(`Cell${i}`, { ...P, from: [x - 4, 7, -12], to: [x + 4, 28, 5], uv: { key: 'Cell', group: 'Cells', mat: 'steel', paired: 'sides' } });
    r.box(`CellWindow${i}`, { ...P, from: [x - 2.5, 17, 4.5], to: [x + 2.5, 26, 5.5], shading: 'fullbright', uv: { key: 'Window', group: 'Small', mat: 'glow', paired: 'sides' } });
  });
  for (const [x, z, n] of [[-12, -12, 'Column_BL'], [12, -12, 'Column_BR'], [-12, 12, 'Column_FL'], [12, 12, 'Column_FR']]) r.box(n, { ...P, from: [x - 1.5, 7, z - 1.5], to: [x + 1.5, 28, z + 1.5], uv: { key: 'Column', group: 'Body', mat: 'light', paired: 'sides' } });
  r.box('Lid', { ...P, from: [-14.5, 27, -14.5], to: [14.5, 31, 14.5], uv: { group: 'Body', mat: 'light' } });
  r.box('MeterHousing', { ...P, from: [-6, 7, 4], to: [6, 16, 13], uv: { group: 'Cells', mat: 'steel' } });
  ANIMATED.forEach((n, i) => r.box(n, { ...P, from: [METER_X[i] - 1, 9.5, 12.5], to: [METER_X[i] + 1, 13.5, 13.5], shading: 'fullbright', uv: { key: 'MeterBar', group: 'Small', mat: 'glow', paired: true } }));
  r.box('Port_Back', { ...P, from: [-3, 14, -14.5], to: [3, 20, -10.5], uv: { key: 'PortZ', group: 'Small', mat: 'copper', paired: 'sides' } });
  r.box('Port_Left', { ...P, from: [-14.5, 14, -4], to: [-10.5, 20, 4], uv: { key: 'PortX', group: 'Small', mat: 'copper', paired: 'sides' } });
  r.box('Port_Right', { ...P, from: [10.5, 14, -4], to: [14.5, 20, 4], uv: { key: 'PortX', group: 'Small', mat: 'copper', paired: 'sides' } });
  return r;
}

// ------------------------------------------------------------------ the paint
const each = (f, fn) => { for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) fn(p, q, f.world(p, q)); };
const front = (f) => f.faces.includes('front');

/** Feet: ceramic insulators with a dark steel shoe on top where they meet the base. */
function foot(f) {
  if (f.kind === 'under') return f.fill(STEEL.tone(10));
  f.fill(CERAMIC.tone(f.kind === 'top' ? 80 : 72));
  if (f.kind === 'side') { for (let p = 0; p < f.w; p++) f.put(p, 0, STEEL.tone(22), 1); f.seamH(2, 0, f.w, -9, 3); }
  return f.mottle(1.8, 4);
}

/** The base: steel housing, a lighter binding band round its top, plates, a vent and a serial plate. */
function base(f) {
  if (f.kind === 'under') {
    f.fill(STEEL.tone(10)).mottle(1, 6);
    // The bottom port, a copper square under the middle.
    each(f, (p, q, w) => { if (Math.abs(w.x) < 3.5 && Math.abs(w.z) < 3.5) f.put(p, q, COPPER.tone(34), 1); });
    return f;
  }
  if (f.kind === 'top') return wear(f.fill(STEEL.tone(30)), { edge: 9, grime: 7 });
  f.fill(STEEL.tone(22));
  for (let p = 0; p < f.w; p++) { f.put(p, 0, STEEL.tone(40), 1); f.light(p, 1, -7); }
  const pick = rng(f.seed ^ 0x51);
  const split = Math.round(f.w * (0.3 + pick() * 0.35));
  f.tone((p, q) => (q < 1 ? 0 : p < split ? 3 : -3));
  f.seamV(split, 2, f.h, -10, 2);
  if (front(f)) {
    for (let q = 2; q < 4; q++) for (let p = 2; p < 8; p++) { f.put(p, q, COPPER.tone(q === 2 ? 56 : 46), 1); if (q === 3 && p % 2) f.light(p, q, -9); }
    f.rivet(f.w - 4, 2, 2, 0.9, STEEL.tone(50));
  } else {
    for (let i = 0; i < 2; i++) for (let p = split + 3; p < split + 10; p++) { f.light(p, 2 + i * 2, -11); f.light(p, 3 + i * 2, 2); }
    rivetRun(f, 2, 2, 1, 0, 2, pick, STEEL.tone(46));
  }
  return wear(f, { grime: 9 });
}

/** The cells: dark navy sleeves; a ceramic band at foot and head, two copper bands, plates on the long sides. */
function cell(f) {
  if (f.kind !== 'side') return f.fill(STEEL.tone(14)).mottle(1, 5);
  f.fill(STEEL.tone(16));
  const pick = rng(f.seed ^ 0x61);
  each(f, (p, q, w) => {
    if (w.y > 25.9) f.put(p, q, CERAMIC.tone(w.y > 26.9 ? 80 : 72), 1); // the ceramic head, under the lid
    else if (w.y < 9) f.put(p, q, CERAMIC.tone(68), 1); // the ceramic foot
    else if ((w.y >= 10 && w.y < 11.5) || (w.y >= 24 && w.y < 25.5)) { f.put(p, q, COPPER.tone(w.y % 1 < 0.5 && (w.y < 11 ? w.y < 10.5 : w.y < 24.5) ? 56 : 44), 1); }
    if (Math.abs(w.y - 26) < 0.5 || Math.abs(w.y - 9) < 0.5) f.light(p, q, -7);
  });
  if (!front(f)) {
    // The long sides: two plates, a seam down between them, rivets clumped near the seam.
    const split = Math.round(f.w * (0.4 + pick() * 0.2));
    f.seamV(split, 3, f.h - 3, -8, 2);
    f.tone((p, q) => (q > 2 && q < f.h - 2 ? (p < split ? 2.5 : -2) : 0));
    rivetRun(f, split + 2, 5, 0, 1, 3, pick, STEEL.tone(40));
  } else {
    // Front and back: the window seat, a darker frame round where the window stands, a label under it.
    each(f, (p, q, w) => {
      const dx = Math.abs(w.x - CELL_X.reduce((a, b) => (Math.abs(b - w.x) < Math.abs(a - w.x) ? b : a)));
      if (dx < 3.5 && w.y >= 16 && w.y < 27 && !(dx < 2.5 && w.y >= 17 && w.y < 26)) f.light(p, q, w.y < 17 ? -9 : -5);
    });
  }
  return wear(f, { scratch: 4, grime: 6, edge: 5 });
}

/** The cell windows: cyan charge seen through three dark braces, brightest in the middle. */
function cellWindow(f) {
  glow(CYAN)(f);
  if (f.kind === 'side' && f.w >= 5) {
    for (const q of [2, 5]) for (let p = 0; p < f.w; p++) f.put(p, q, STEEL.tone(26), 0.85);
    const n = valueNoise(f.seed ^ 0x33, 2, 3);
    f.tone((p, q) => (n(p, q) - 0.5) * 8);
  }
  return f;
}

/** The corner columns: pale blue steel, a seam, a rivet near the top, a lit edge. */
function column(f) {
  f.fill(STEEL.tone(f.kind === 'top' ? 48 : 42));
  if (f.kind === 'side') {
    f.tone((p) => (p === 0 ? 3 : 0));
    f.rivet(0, 2, 2, 0.8, COPPER.tone(52));
    for (let p = 0; p < f.w; p++) { f.light(p, 10, -6); f.light(p, 11, 3); }
  }
  return wear(f, { scratch: 4, grime: 7, edge: 7 });
}

/** The lid: pale periwinkle steel, a copper port square on top, plates and bolts; a trim line round its sides. */
function lid(f) {
  if (f.kind === 'under') return f.fill(STEEL.tone(16)).mottle(1, 6);
  f.fill(STEEL.tone(f.kind === 'top' ? 50 : 44));
  const pick = rng(f.seed ^ 0x71);
  if (f.kind === 'top') {
    each(f, (p, q, w) => {
      const d = Math.max(Math.abs(w.x), Math.abs(w.z));
      if (d < 3.5) { f.put(p, q, COPPER.tone(54), 1); if (w.z < -2.5) f.light(p, q, 6); if (w.z > 2.5 || w.x > 2.5) f.light(p, q, -5); }
      else if (d < 4.4) f.light(p, q, -9);
    });
    const qa = Math.round(f.h * 0.32);
    f.seamH(qa, 0, f.w, -8, 2.5);
    f.tone((p, q) => (q < qa ? 2 : p < f.w * 0.6 ? 0 : -2.5));
    rivetRun(f, 2, 2, 1, 0, 3, pick, STEEL.tone(62));
    rivetRun(f, f.w - 4, qa + 3, 0, 1, 4, pick, STEEL.tone(62));
    rivetRun(f, 4, f.h - 4, 1, 0, 3, pick, STEEL.tone(62));
  } else {
    f.seamH(1, 0, f.w, -8, 3);
    if (f.w > 20) rivetRun(f, 3 + Math.floor(pick() * 5), 2, 1, 0, 3, pick, STEEL.tone(58));
  }
  return wear(f, { edge: 9, grime: 4, scratch: 6 });
}

/** The meter housing: dark steel; its front a deep recess behind the bars with a scale, a copper front port low. */
function meterHousing(f) {
  if (f.kind === 'under') return f.fill(STEEL.tone(10));
  f.fill(STEEL.tone(f.kind === 'top' ? 30 : 22));
  if (front(f)) {
    each(f, (p, q, w) => {
      if (Math.abs(w.x) < 5 && w.y >= 8.5 && w.y < 14.5) {
        f.put(p, q, STEEL.tone(8), 1); // the recess the bars stand in
        if (w.y >= 14) f.light(p, q, -4);
        if (Math.abs(w.x) > 4.4 && Math.floor(w.y) % 2 === 0) f.put(p, q, CYAN, 0.35); // scale ticks
      }
      if (Math.abs(w.x) < 5.5 && Math.abs(w.x) >= 5 && w.y >= 8 && w.y < 15) f.light(p, q, 5); // its lit rim
    });
    // The front port: a copper socket at the bottom right; a cyan lamp top left.
    for (let q = f.h - 2; q < f.h; q++) for (let p = f.w - 5; p < f.w - 1; p++) f.put(p, q, COPPER.tone(q === f.h - 2 ? 56 : 46), 1);
    f.put(1, 1, CYAN, 1); f.light(1, 1, 18);
    f.put(3, 1, ORANGE, 0.8); f.light(3, 1, 8);
  } else if (f.kind === 'side') {
    for (let i = 0; i < 3; i++) for (let p = 2; p < f.w - 2; p++) { f.light(p, 2 + i * 2, -10); f.light(p, 3 + i * 2, 2); }
  }
  return wear(f, { scratch: 4, grime: 5, edge: 8 });
}

/** The ports: copper blocks with a steel socket in their outer face, bolts at the corners. */
function port(f) {
  f.fill(COPPER.tone(f.kind === 'top' ? 54 : f.kind === 'under' ? 30 : 46));
  if (f.kind === 'side') {
    const tarnish = blotch(f.seed ^ 0x81, 3);
    each(f, (p, q) => { if (tarnish(p, q) > 0.62) f.put(p, q, COPPER.tone(30), 0.5); });
    if (f.w >= 6 && (f.faces.includes('front') || f.faces.includes('left'))) {
      // The outer face: a dark steel socket in the middle with a cyan contact.
      for (let q = 2; q < f.h - 2; q++) for (let p = 2; p < f.w - 2; p++) { f.put(p, q, STEEL.tone(14), 1); if (q === 2) f.light(p, q, -4); }
      f.put(Math.floor(f.w / 2) - 1, Math.floor(f.h / 2), CYAN, 0.7);
      f.rivet(0, 0, 2, 0.7, COPPER.tone(62));
      f.rivet(f.w - 2, f.h - 2, 2, 0.7, COPPER.tone(62));
    }
    for (let p = 0; p < f.w; p++) f.light(p, 0, 6);
  }
  return wear(f, { mottle: 3, scratch: 4, grime: 3, edge: 8 });
}

const BY_ISLAND = {
  Foot: foot, Base: base, Cell: cell, Window: cellWindow, Column: column, Lid: lid, MeterHousing: meterHousing,
  MeterBar: glow(CYAN), PortZ: port, PortX: port,
};
const BY_MATERIAL = { default: (f) => wear(f.fill(STEEL.tone(24))) };

// ------------------------------------------------------------------ build, check, write
const problems = [];
const rig = buildModel();
const hidden = hiddenFaces(rig, { loose: new RegExp(`^(${ANIMATED.join('|')})$`) });
const sheet = rig.unwrap({ gutter: 2, hidden, width: 128 });
const built = checkRig(NAME, rig, sheet);
problems.push(...built.problems);
// The shipped working clip, read only. It does not hold its last key, so it is sampled at its keys 15 and 45.
const clip = JSON.parse(fs.readFileSync(path.join(SHIPPED, `${NAME}_working.blockyanim`), 'utf8'));
const names = new Set(rig.nodes.keys());
for (const n of Object.keys(clip.nodeAnimations)) if (!names.has(n)) problems.push(`${NAME}: the working clip moves "${n}", which this model has no node for`);
const poses = [15, 45].map((frame) => ({ anim: clip, frame, label: `working f${frame}` }));
const joints = checkJoints(NAME, rig, built.model, { anchor: 'Base', poses });
problems.push(...joints.problems, ...checkHidden(NAME, built.model, hidden, poses).problems);
const cell_ = checkCell(NAME, built.model, { bounds: HITBOX, slack: 0 });
problems.push(...cell_.problems);
if (cell_.size.max[1] > HITBOX.max[1]) problems.push(`${NAME}: ${cell_.size.max[1]} tall, over the hitbox's ${HITBOX.max[1]}`);
const painted = paintRig(rig, { byIsland: BY_ISLAND, byMaterial: BY_MATERIAL, light: 0.6 });
for (const bad of clearBoxTexels(painted)) problems.push(`${NAME}, painted: ${bad} is see-through on a box face`);
const guide = rig.texture(MATERIALS);

console.log(`model kit ${KIT_VERSION}`);
console.log(report(NAME, rig, sheet, built.nodes));
for (const note of [...joints.notes, ...cell_.notes]) console.log(note);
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
