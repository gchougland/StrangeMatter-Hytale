// Research Machine, remodel and repaint TEST, the second after the Resonance Condenser.
//
//   node tools/models/research_machine.build.mjs           write the test model, guide and painted textures
//   node tools/models/research_machine.build.mjs --check   build in memory and run the checks only
//
// Writes only to docs/models/ResearchMachine/ (never the shipped asset pack). The shipped model has no clips and
// no Java refers to its node names, so names here are free.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Rig, hiddenFaces, checkRig, checkJoints, checkHidden, checkCell, report, sizeOf, writePng, drawUvMap, paintRig, clearBoxTexels, rng, blotch, valueNoise, KIT_VERSION } from './kit/index.mjs';
import { COPPER, STEEL, CERAMIC, CYAN, PURPLE, ORANGE, wear, rivetRun, glow } from './machine-paint.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'docs/models/ResearchMachine');
const CHECK_ONLY = process.argv.includes('--check');
const NAME = 'research_machine';

// ------------------------------------------------------------------ the model
// A lab desk: a heavy plinth on four feet, a thick desk plate, a console with painted keys and dials at the
// front, a chunky monitor with a glowing scope trace, a sample pedestal with a purple crystal behind it on the
// left, an aerial on the right. Everything runs a unit into what it stands on.
const DRAWER = { x0: -11, x1: 1, y0: 6, y1: 14 };
// The spikes: foot on the coil's top, rest turn [x, y, z] in degrees, plane size [width, height] in texels.
const SPIKES = [
  { name: 'Spike1', at: [-10, 30.5, -10], rot: [-6, 0, 9], size: [9, 20] },
  { name: 'Spike2', at: [-11, 30.5, -8.5], rot: [22, 25, 18], size: [6, 13] },
  { name: 'Spike3', at: [-8, 30.5, -10.5], rot: [-4, 30, -26], size: [6, 14] },
  { name: 'Spike4', at: [-8.5, 30.5, -7.5], rot: [30, -15, -14], size: [6, 10] },
  { name: 'Spike5', at: [-10.5, 30.5, -10.5], rot: [-4, 10, 22], size: [6, 10] },
];
// Spikes carry more texels than units (stretch 0.7, inside the 0.7 to 1.3 kept for painted parts), so their
// points narrow in more steps, as vanilla's void crystal planes do.
const SPIKE_STRETCH = 0.7;
const MATERIALS = { default: '#8a8f9a', steel: '#3b4256', light: '#667192', copper: '#ac5d36', glow: '#52f1f5', purple: '#8950d8' };

function buildModel() {
  const r = new Rig({ groups: ['Body', 'Desk', 'Small'], shading: 'standard', format: 'prop' });
  r.bone('Research');
  const P = { parent: 'Research' };
  const foot = { key: 'Foot', group: 'Small', mat: 'steel', paired: 'sides' };
  for (const [x, z, n] of [[-10, -9, 'Foot_BL'], [10, -9, 'Foot_BR'], [-10, 9, 'Foot_FL'], [10, 9, 'Foot_FR']]) r.box(n, { ...P, from: [x - 3, 0, z - 3], to: [x + 3, 6, z + 3], uv: foot });
  r.box('Plinth', { ...P, from: [-14, 4, -13], to: [14, 17, 13], uv: { group: 'Body', mat: 'steel' } });
  r.box('Drawer', { ...P, from: [DRAWER.x0, DRAWER.y0, 12], to: [DRAWER.x1, DRAWER.y1, 14], uv: { group: 'Small', mat: 'light', paired: 'sides' } });
  r.box('DeskPlate', { ...P, from: [-15, 16, -14], to: [15, 20, 15], uv: { group: 'Desk', mat: 'light' } });
  r.box('Console', { ...P, from: [-13, 19, 3], to: [13, 23, 13], uv: { group: 'Desk', mat: 'steel' } });
  r.box('Monitor', { ...P, from: [-11, 19, -6], to: [11, 36, 0], uv: { group: 'Desk', mat: 'steel' } });
  r.box('Screen', { ...P, from: [-9, 22, -1], to: [9, 34, 1], shading: 'fullbright', uv: { group: 'Small', mat: 'glow', paired: 'sides' } });
  r.box('Pedestal', { ...P, from: [-14, 19, -13], to: [-6, 30, -7], uv: { group: 'Small', mat: 'steel', paired: 'sides' } });
  r.box('Coil', { ...P, from: [-15, 29, -14], to: [-5, 32, -6], uv: { group: 'Small', mat: 'copper', paired: 'sides' } });
  // The crystal cluster, built the way vanilla's Anomaly_Shard_Void is: every spike is a joint of its own,
  // turned to point its own way, carrying two planes crossed at right angles round its long axis, each painted
  // as one clean triangle. Spikes of one size share an island.
  for (const sp of SPIKES) {
    r.bone(sp.name, { ...P, at: sp.at, rot: sp.rot });
    const uv = { key: `Spike${sp.size[0]}x${sp.size[1]}`, group: 'Small', mat: 'purple' };
    for (const [k, yaw] of [['A', 45], ['B', -45]]) r.quad(`${sp.name}${k}`, { parent: sp.name, pos: [0, 0, 0], rot: [0, yaw, 0], offset: [0, (sp.size[1] * SPIKE_STRETCH) / 2, 0], size: sp.size, stretch: [SPIKE_STRETCH, SPIKE_STRETCH, 1], normal: '+Z', shading: 'fullbright', transparent: true, joins: ['Coil'], uv });
  }
  r.box('Mast', { ...P, from: [9, 19, -12], to: [11, 40, -10], uv: { group: 'Small', mat: 'light', paired: 'sides' } });
  r.box('MastTip', { ...P, from: [8.5, 39, -12.5], to: [11.5, 42, -9.5], shading: 'fullbright', uv: { group: 'Small', mat: 'glow', paired: true } });
  return r;
}

// ------------------------------------------------------------------ the paint
const W = (f, p, q) => f.world(p, q);
const axes = (f) => ({ p: f.axisAlong('p').axis, q: f.axisAlong('q').axis });

/** The plinth: blue steel plates, bindings round the front corners, the drawer's shadow, a serial plate. */
function plinth(f) {
  if (f.kind !== 'side') return f.fill(STEEL.tone(10)).mottle(1, 6);
  f.fill(STEEL.tone(22));
  const pick = rng(f.seed ^ 0x51);
  const front = f.faces.includes('front');
  const split = Math.round(f.w * (0.35 + pick() * 0.25));
  if (!front) {
    f.tone((p) => (p < split ? 1.5 : -1.5));
    f.seamV(split, 0, f.h, -10, 2);
    rivetRun(f, split - 3, 2 + Math.floor(pick() * 3), 0, 1, 2, pick, STEEL.tone(46));
  }
  for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) {
    const w = W(f, p, q);
    if (w.z > 9.5 && Math.abs(w.x) > 10.5) {
      f.put(p, q, STEEL.tone(42), 1);
      if (Math.abs(Math.abs(w.x) - 10.5) < 0.6 || Math.abs(w.z - 9.5) < 0.6) f.light(p, q, -7);
    }
    if (front) {
      // The drawer stands 1 proud and throws a line of shadow round itself, deepest underneath.
      const inside = w.x >= DRAWER.x0 && w.x < DRAWER.x1 && w.y >= DRAWER.y0 && w.y < DRAWER.y1;
      const near = w.x >= DRAWER.x0 - 1 && w.x < DRAWER.x1 + 1 && w.y >= DRAWER.y0 - 1 && w.y < DRAWER.y1 + 1;
      if (inside) f.light(p, q, -10);
      else if (near) f.light(p, q, w.y < DRAWER.y0 ? -12 : -7);
    }
  }
  if (front) {
    // A copper serial plate right of the drawer, two rivets, and a vent of three slots under it.
    const sp = Math.round(f.w * 0.62);
    for (let q = 3; q < 6; q++) for (let p = sp; p < sp + 6; p++) {
      f.put(p, q, COPPER.tone(50), 1);
      if (q === 3) f.light(p, q, 7);
      if (q === 4 && p > sp && p < sp + 5 && p % 2 === 1) f.light(p, q, -10);
    }
    for (let p = sp; p < sp + 6; p++) f.light(p, 6, -6);
    for (let i = 0; i < 3; i++) for (let p = sp; p < sp + 6; p++) { f.light(p, 8 + i * 2, -12); f.light(p, 9 + i * 2, 2); }
    f.rivet(sp - 3, 2, 2, 0.9, STEEL.tone(50));
    f.rivet(sp - 3, f.h - 4, 2, 0.9, STEEL.tone(50));
  }
  return wear(f, { grime: 9 });
}

/** The drawer: lighter steel, lit along its top, a copper label holder and a pull with its shadow. */
function drawer(f) {
  if (f.kind !== 'side') return f.fill(STEEL.tone(12)).mottle(1, 5);
  f.fill(STEEL.tone(30));
  if (f.w < 8) return wear(f, { scratch: 0 });
  for (let p = 0; p < f.w; p++) { f.light(p, 0, 8); f.light(p, f.h - 1, -6); }
  for (let q = 1; q < f.h - 1; q++) { f.light(0, q, 4); f.light(f.w - 1, q, -5); }
  // Label holder with a pale card in it (a research note).
  for (let q = 1; q < 3; q++) for (let p = 3; p < 9; p++) f.put(p, q, q === 1 ? COPPER.tone(54) : CERAMIC.tone(78), 1);
  for (let p = 4; p < 8; p += 2) f.light(p, 2, -14);
  // The pull: a copper bar, lit on top, its shadow under it.
  for (let p = 3; p < 9; p++) { f.put(p, 5, COPPER.tone(56), 1); f.light(p, 5, 4); f.light(p, 6, -9); }
  return wear(f, { scratch: 4, grime: 5, edge: 6 });
}

/** The desk plate: worn pale steel; on top a seam behind the console, a scuffed writing area, rivets. */
function deskPlate(f) {
  if (f.kind === 'under') return f.fill(STEEL.tone(14)).mottle(1, 6);
  f.fill(STEEL.tone(f.kind === 'top' ? 36 : 30));
  const pick = rng(f.seed ^ 0x61);
  if (f.kind === 'top') {
    const qa = Math.round(f.h * 0.3);
    f.seamH(qa, 0, f.w, -9, 2.5);
    const pa = Math.round(f.w * 0.62);
    f.seamV(pa, 0, qa, -9, 2);
    f.tone((p, q) => (q < qa ? (p < pa ? 1.5 : -1) : 0));
    rivetRun(f, 2, qa + 2, 0, 1, 3, pick, STEEL.tone(54));
    rivetRun(f, f.w - 4, qa + 3, 0, 1, 3, pick, STEEL.tone(54));
  } else if (f.w > 20) rivetRun(f, 3 + Math.floor(pick() * 4), 1, 1, 0, 2, pick, STEEL.tone(50));
  return wear(f, { edge: 9, grime: 5, scratch: 6 });
}

/** The console: its top carries the keys and dials; its front a lit lip and a row of status lamps. */
function consoleRecipe(f) {
  f.fill(STEEL.tone(f.kind === 'top' ? 24 : 20));
  if (f.kind === 'top') {
    // Keys: a block of key caps 2 texels wide in rows, each lit on its upper edge, gaps in shadow. Off centre.
    const k0 = 7;
    for (let row = 0; row < 3; row++) for (let col = 0; col < 6; col++) {
      const p = k0 + col * 2 + (row % 2);
      const q = 2 + row * 2;
      const c = (row === 1 && col === 4) ? COPPER.tone(54) : STEEL.tone(40);
      f.put(p, q, c, 1);
      f.light(p, q, 6);
      f.light(p, q + 1, -6);
    }
    // A space bar.
    for (let p = k0 + 2; p < k0 + 10; p++) { f.put(p, 8, STEEL.tone(40), 1); f.light(p, 8, 4); }
    // Two big copper dials, left and right, with a dark pointer.
    for (const cx of [3, f.w - 4]) {
      f.disc(cx + 0.5, 4.5, 2.6, COPPER.tone(50), 1, true);
      f.light(cx - 1, 3, 8); f.light(cx, 3, 6); f.light(cx + 1, 6, -8); f.light(cx + 2, 5, -6);
      f.put(cx, 4, STEEL.tone(10), 1); f.put(cx + 1, 3, STEEL.tone(10), 1);
    }
    // A small cyan readout.
    for (let p = k0 + 3; p < k0 + 8; p++) { f.put(p, 0, CYAN, 0.8); f.light(p, 0, 10); }
  } else if (f.faces.includes('front') && f.w > 12) {
    for (let p = 0; p < f.w; p++) f.light(p, 0, 6);
    const lamps = [[4, CYAN], [7, CYAN], [10, ORANGE]];
    for (const [p, c] of lamps) { f.put(p, 2, c, 0.9); f.light(p, 2, 14); f.light(p, 3, -4); }
  }
  return wear(f, { scratch: 4, grime: 4, edge: 7 });
}

/** The monitor housing: dark steel, a lit brow, vents on its back and sides. */
function monitor(f) {
  f.fill(STEEL.tone(f.kind === 'top' ? 28 : 19));
  if (f.kind === 'side') {
    const pick = rng(f.seed ^ 0x91);
    if (f.faces.includes('front')) {
      for (let p = 0; p < f.w; p++) { f.light(p, 0, 8); f.light(p, 1, 3); }
      f.rivet(1, 1, 2, 0.8, STEEL.tone(46));
      f.rivet(f.w - 3, 1, 2, 0.8, STEEL.tone(46));
      // A shadow round the screen where it is set into the housing.
      for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) {
        const w = W(f, p, q);
        const near = w.x >= -10 && w.x < 10 && w.y >= 21 && w.y < 35;
        const inside = w.x >= -9 && w.x < 9 && w.y >= 22 && w.y < 34;
        if (near && !inside) f.light(p, q, w.y < 22 ? -10 : -6);
      }
    } else {
      // Vents: three to five slots, placed differently on each face.
      const n = 3 + Math.floor(pick() * 3);
      const p0 = 2 + Math.floor(pick() * Math.max(1, f.w - 10));
      for (let i = 0; i < n; i++) for (let p = p0; p < Math.min(f.w - 1, p0 + 7); p++) { f.light(p, 4 + i * 2, -12); f.light(p, 5 + i * 2, 3); }
    }
  }
  return wear(f, { scratch: 4, grime: 4, edge: 7 });
}

/** The screen: a dark teal glass with a scope trace, a grid and a header line; glows. */
function screen(f) {
  const bg = { L: 22, a: -14, b: -6 };
  f.fill(bg);
  if (!(f.faces.includes('front')) || f.w < 12) return f.mottle(1, 4);
  const grid = (p, q) => p % 4 === 2 || q % 4 === 2;
  for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) if (grid(p, q)) f.light(p, q, 5);
  // The trace: a wave that changes amplitude, two texels thick where it climbs.
  let prev = null;
  for (let p = 1; p < f.w - 1; p++) {
    const q = Math.round(f.h / 2 + 0.5 + Math.sin(p * 0.9) * (2 + (p % 7 < 3 ? 2 : 0.6)));
    const from = prev === null ? q : Math.min(prev, q);
    const to = prev === null ? q : Math.max(prev, q);
    for (let qq = from; qq <= to; qq++) { f.put(p, qq, CYAN, 1); f.light(p, qq, 18); }
    prev = q;
  }
  for (let p = 1; p < 6; p++) { f.put(p, 1, ORANGE, 1); f.light(p, 1, 8); }
  for (let p = f.w - 4; p < f.w - 1; p++) { f.put(p, 1, CYAN, 0.8); f.light(p, 1, 6); }
  // A faint glare across the upper left.
  return f.tone((p, q) => (p + q < 6 ? 4 : 0));
}

/** The pedestal: dark steel column with a seam band and a small lit edge. */
function pedestal(f) {
  f.fill(STEEL.tone(f.kind === 'top' ? 26 : 18));
  if (f.kind === 'side') { f.seamH(3, 0, f.w, -8, 2); f.rivet(1, 5, 2, 0.8, STEEL.tone(44)); }
  return wear(f, { scratch: 4, grime: 6, edge: 6 });
}

/** The induction coil: copper, bands of wire grooves, tarnish, worn bright on its top edge. */
function coil(f) {
  f.fill(COPPER.tone(f.kind === 'top' ? 50 : f.kind === 'under' ? 28 : 44));
  if (f.kind === 'side') {
    for (let p = 0; p < f.w; p++) f.light(p, 1, -6);
    const tarnish = blotch(f.seed ^ 0x81, 4);
    for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) if (tarnish(p, q) > 0.66) f.light(p, q, -6);
  } else if (f.kind === 'top') {
    for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) {
      const e = Math.min(p, q, f.w - 1 - p, f.h - 1 - q);
      f.light(p, q, e === 0 ? 8 : e === 1 ? 2 : -6);
    }
  }
  return wear(f, { mottle: 3, scratch: 5, grime: 3, edge: 10, scuff: 6 });
}

/**
 * One spike on a plane, as vanilla paints its void shards: a triangle from the full width at its foot to a point
 * at its top, its left half the lit facet and its right half the shadowed one, a bright line down each edge,
 * dark at the foot and brightest toward the point. Everything outside the triangle is cut away.
 */
function spike(f) {
  f.fill(PURPLE);
  const deep = { L: PURPLE.L - 26, a: PURPLE.a + 6, b: PURPLE.b - 14 };
  const pale = { L: Math.min(90, PURPLE.L + 26), a: PURPLE.a + 8, b: PURPLE.b + 2 };
  const c = f.w / 2;
  const tip = Math.round(f.w * 1.3); // rows over which the point narrows; below it the body runs straight
  for (let q = 0; q < f.h; q++) {
    const half = q < tip ? c * ((q + 0.9) / tip) : c - (q > f.h - 3 ? 0 : 0);
    for (let p = 0; p < f.w; p++) {
      const x = p + 0.5 - c;
      if (Math.abs(x) > half + 0.25) { f.cut(p, q); continue; }
      if (x > 0) f.put(p, q, deep, 0.55);
      const edge = Math.abs(x) > half - 0.75;
      if (edge) f.put(p, q, pale, x < 0 ? 0.8 : 0.45);
      f.light(p, q, 8 - (q / Math.max(1, f.h - 1)) * 18);
      // See-through: the body lets the machine show through, the edges and the point are nearly solid, the
      // shadowed facet a little clearer than the lit one. Every face carries "transparent": true for it.
      const down = q / Math.max(1, f.h - 1);
      f.alpha[q * f.w + p] = edge ? 235 : Math.round((x > 0 ? 140 : 165) + 50 * (1 - down) * (q < tip ? 1 : 0.4));
    }
  }
  return f;
}

/** The mast: pale steel with three copper bands. */
function mast(f) {
  f.fill(STEEL.tone(46));
  if (f.kind === 'side') for (const q of [4, 11, 18]) for (let p = 0; p < f.w; p++) { f.put(p, q, COPPER.tone(50), 1); f.light(p, q, 4); f.light(p, q + 1, -6); }
  return f.mottle(1.5, 4);
}

const BY_ISLAND = { Plinth: plinth, Drawer: drawer, DeskPlate: deskPlate, Console: consoleRecipe, Monitor: monitor, Screen: screen, Pedestal: pedestal, Coil: coil,  Mast: mast, MastTip: glow(CYAN), Foot: (f) => wear(f.fill(STEEL.tone(f.kind === 'top' ? 20 : 15)), { edge: 9, scratch: 0, grime: 4 }) };
const BY_MATERIAL = { purple: spike, default: (f) => wear(f.fill(STEEL.tone(24))) };

// ------------------------------------------------------------------ build, check, write
const problems = [];
const rig = buildModel();
const hidden = hiddenFaces(rig, { loose: /^$/ });
const sheet = rig.unwrap({ gutter: 2, hidden, width: 128 });
const built = checkRig(NAME, rig, sheet);
problems.push(...built.problems);
const joints = checkJoints(NAME, rig, built.model, { anchor: 'Plinth' });
problems.push(...joints.problems, ...checkHidden(NAME, built.model, hidden).problems);
const cell = checkCell(NAME, built.model, { cells: [1, 1, 1] });
problems.push(...cell.problems);
const painted = paintRig(rig, { byIsland: BY_ISLAND, byMaterial: BY_MATERIAL, light: 0.6 });
for (const bad of clearBoxTexels(painted)) problems.push(`${NAME}, painted: ${bad} is see-through on a box face`);
const guide = rig.texture(MATERIALS);

console.log(`model kit ${KIT_VERSION}`);
console.log(report(NAME, rig, sheet, built.nodes));
for (const note of [...joints.notes, ...cell.notes]) console.log(note);
const size = sizeOf(built.model, { unitsPerBlock: 32 });
console.log(`${NAME}: ${size.units.map((v) => Math.round(v)).join(' x ')} units, ${size.blocks.join(' x ')} blocks.`);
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
