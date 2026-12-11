// Resonance Condenser, remodel and repaint TEST. Brief: docs/models/ResonanceCondenser/BRIEF.md
//
//   node tools/models/resonance_condenser.build.mjs           write the test model, guide and painted textures
//   node tools/models/resonance_condenser.build.mjs --check   build in memory and run the checks only
//
// Writes only to docs/models/ResonanceCondenser/ (never the shipped asset pack). The working hum animation
// (resonance_condenser_working.blockyanim) drives ten nodes by name; those names are kept here.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Rig, hiddenFaces, checkRig, checkJoints, checkHidden, checkCell, report, sizeOf, writePng, drawUvMap, paintRig, clearBoxTexels, ramp, rng, valueNoise, blotch, cells, hexLab, rgb2lab, KIT_VERSION } from './kit/index.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'docs/models/ResonanceCondenser');
const CHECK_ONLY = process.argv.includes('--check');
const NAME = 'resonance_condenser';

// ------------------------------------------------------------------ colours
// Measured from vanilla's Goblin Augment Compressor texture (game 0.8.0, 2026-12-10), with
//   node tools/models/kit/paint/measure.mjs --ramp 30:75 | 250:310 Goblin_Augment_Compressor_Texture.png
// Its copper runs from a deep red-brown in shadow to near yellow where it is worn; its blue steel from near black
// to a pale periwinkle. The shipped condenser's copper and steel spanned about 10 L* each; these span 40 to 60.
const fromHex = (stops) => ramp(stops.map(([L, h]) => { const c = hexLab(h); return [L, c.a, c.b]; }));
const COPPER = fromHex([[8, '#281107'], [12, '#33190a'], [16, '#4a1610'], [20, '#5c1717'], [24, '#65231c'], [28, '#702d20'], [32, '#723e23'], [36, '#874028'], [40, '#934a2b'], [44, '#9f5331'], [48, '#ac5d36'], [52, '#b4693d'], [56, '#bc7646'], [60, '#c4814e'], [64, '#ce8d55'], [68, '#d59a58'], [74, '#dea86a']]);
const STEEL = fromHex([[6, '#10121b'], [8, '#151722'], [12, '#1c1f2d'], [16, '#242736'], [20, '#2b3041'], [24, '#33394b'], [28, '#3b4256'], [32, '#444b62'], [36, '#4c546e'], [40, '#545e7a'], [44, '#5d6786'], [48, '#667192'], [52, '#707b9d'], [56, '#7287af'], [60, '#7b91bb'], [66, '#8aa0c6']]);
// The insulators keep the mod's pale mint ceramic (#daefea), given a ramp of its own hue.
const mint = hexLab('#daefea');
const CERAMIC = ramp([30, 42, 54, 66, 76, 84, 90].map((L) => [L, mint.a * (0.6 + L / 200), mint.b * (0.6 + L / 200)]));
const CYAN = hexLab('#52f1f5');
const PURPLE = hexLab('#8950d8');
const ORANGE = hexLab('#ff9a3c');

// ------------------------------------------------------------------ the model
// Block model: 32 units a block, origin at the bottom centre of the cell (-16..16 in x and z), front +Z.
// About 26 chunky boxes. Every part runs a unit into what it stands on, so nothing rests edge to edge.
const COILS = [
  { x: -8.5, window: 'capacitor_window__SMWorking17', windings: ['induction_winding__SMWorking18', 'induction_winding__SMWorking19', 'induction_winding__SMWorking20', 'induction_winding__SMWorking21'], side: 'L' },
  { x: 8.5, window: 'capacitor_window__SMWorking25', windings: ['induction_winding__SMWorking26', 'induction_winding__SMWorking27', 'induction_winding__SMWorking28', 'induction_winding__SMWorking29'], side: 'R' },
];
const WIND_Y = [21.5, 26, 30.5, 35]; // the bottom of each winding, 2 units tall, the cyan window showing between them
const MATERIALS = { default: '#8a8f9a', steel: '#3b4256', light: '#667192', copper: '#ac5d36', ceramic: '#cfe6e0', glow: '#52f1f5', purple: '#8950d8' };

function buildModel() {
  const r = new Rig({ groups: ['Body', 'Coils', 'Small'], shading: 'standard', format: 'prop' });
  r.bone('Condenser');
  const foot = { key: 'Foot', group: 'Small', mat: 'steel', paired: 'sides' };
  for (const [x, z, n] of [[-10, -9, 'Foot_BL'], [10, -9, 'Foot_BR'], [-10, 9, 'Foot_FL'], [10, 9, 'Foot_FR']]) r.box(n, { parent: 'Condenser', from: [x - 3, 0, z - 3], to: [x + 3, 6, z + 3], uv: foot });
  r.box('Plinth', { parent: 'Condenser', from: [-14, 4, -13], to: [14, 15, 13], uv: { group: 'Body', mat: 'steel' } });
  r.box('TopPlate', { parent: 'Condenser', from: [-15, 14, -14], to: [15, 18, 14], uv: { group: 'Body', mat: 'light' } });
  r.box('Instrument', { parent: 'Condenser', from: [-5, 17, 8], to: [5, 26, 13], uv: { group: 'Small', mat: 'steel' } });
  for (const c of COILS) {
    const s = c.side;
    r.box(`${s}_Collar`, { parent: 'Condenser', from: [c.x - 5, 17, -5], to: [c.x + 5, 21, 5], uv: { key: 'Collar', group: 'Coils', mat: 'light', paired: 'sides' } });
    // An octagonal vessel: two crossed boxes.
    r.box(`${s}_VesselA`, { parent: 'Condenser', from: [c.x - 4, 20, -3], to: [c.x + 4, 39, 3], uv: { key: 'VesselA', group: 'Coils', mat: 'steel', paired: 'sides' } });
    r.box(`${s}_VesselB`, { parent: 'Condenser', from: [c.x - 3, 20, -4], to: [c.x + 3, 39, 4], uv: { key: 'VesselB', group: 'Coils', mat: 'steel', paired: 'sides' } });
    r.box(c.window, { parent: 'Condenser', from: [c.x - 2.5, 22, 3.5], to: [c.x + 2.5, 36, 4.5], shading: 'fullbright', uv: { key: 'Window', group: 'Small', mat: 'glow', paired: 'sides' } });
    for (let i = 0; i < 4; i++) r.box(c.windings[i], { parent: 'Condenser', from: [c.x - 5.5, WIND_Y[i], -5.5], to: [c.x + 5.5, WIND_Y[i] + 2, 5.5], uv: { key: 'Winding', group: 'Coils', mat: 'copper', paired: 'sides' } });
    r.box(`${s}_Terminal`, { parent: 'Condenser', from: [c.x - 2.5, 38, -2.5], to: [c.x + 2.5, 44, 2.5], uv: { key: 'Terminal', group: 'Small', mat: 'ceramic', paired: 'sides' } });
  }
  r.box('bus_bridge', { parent: 'Condenser', from: [-8, 41, -1.5], to: [8, 43, 1.5], shading: 'fullbright', uv: { key: 'Bus', group: 'Small', mat: 'purple', paired: 'sides' } });
  return r;
}

// ------------------------------------------------------------------ the paint
// Recipes lay down material and lightness offsets; paintRig adds the light from above (half, for 'standard').
// Hand-made, not machine-made: plates of different sizes, rivets in clumps with gaps, scratches and grime that
// differ from face to face, marks that run round corners (painted in model space with f.world).
const W = (f, p, q) => f.world(p, q);
const axes = (f) => ({ p: f.axisAlong('p').axis, q: f.axisAlong('q').axis });

/** Shared wear: soft blotches, a few scratches in some cells, grime gathering low, a lit and worn top edge. */
function wear(f, { mottle = 2.4, scratch = 5, grime = 7, edge = 7, scuff = 4, seedTag = '' } = {}) {
  f.mottle(mottle, 7);
  const s = f.seed ^ 0x3c1;
  const scratchCell = cells(s, 6, 5);
  const dirt = blotch(s ^ 0x77, 6);
  const sc = valueNoise(s ^ 0x99, 3);
  for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) {
    const w = W(f, p, q);
    const low = w ? Math.max(0, 1 - (w.y - 4) / 30) : 0.5;
    const g = dirt(p, q);
    if (g > 0.55) f.light(p, q, -(g - 0.55) * grime * 3 * (0.4 + low));
    // A scratch: a short diagonal stroke in some 6 x 5 cells.
    if (scratch && f.w >= 6 && f.h >= 5) {
      const v = scratchCell(p, q);
      const cp = p % 6;
      const cq = q % 5;
      if (v > 0.74 && cp >= 1 && cp <= 4 && (v > 0.87 ? cp - 1 === cq : 4 - cp === cq)) f.light(p, q, scratch);
    }
  }
  if (f.kind === 'side') {
    for (let p = 0; p < f.w; p++) {
      f.light(p, 0, edge * (sc(p, 0) > 0.35 ? 1 : 0.4)); // worn top edge, broken along its length
      if (f.h > 4 && sc(p, 3) > 0.62) f.light(p, 1, edge * 0.4);
    }
    for (let q = 1; q < f.h; q++) for (const p of [0, f.w - 1]) if (sc(p * 3, q) > 0.6) f.light(p, q, scuff); // scuffed corners, here and there
  } else if (f.kind === 'top') {
    for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) {
      const e = Math.min(p, q, f.w - 1 - p, f.h - 1 - q);
      if (e === 0 && sc(p, q) > 0.3) f.light(p, q, edge * 0.8);
    }
  }
  return f;
}

/** Rivets in clumps: n rivets along a line, irregularly spaced, some missing. */
function rivetRun(f, p0, q0, dp, dq, n, pick, metal) {
  let p = p0;
  let q = q0;
  for (let i = 0; i < n; i++) {
    if (pick() > 0.15) f.rivet(Math.round(p), Math.round(q), 2, 0.9, metal);
    const step = 3 + Math.floor(pick() * 3);
    p += dp * step;
    q += dq * step;
  }
}

/** The plinth: blue steel plates, a service hatch off centre on the front, bindings round the front corners. */
function plinth(f) {
  if (f.kind !== 'side') return f.fill(STEEL.tone(10)).mottle(1, 6); // underside
  f.fill(STEEL.tone(22));
  const pick = rng(f.seed ^ 0x51);
  const a = axes(f);
  const front = f.faces.includes('front');
  // Plates: an uneven split, different on every face, the seam running the full height. Not on the front,
  // which carries the hatch.
  const split = Math.round(f.w * (0.35 + pick() * 0.25));
  if (!front) {
    f.tone((p) => (p < split ? 1.5 : -1.5));
    f.seamV(split, 0, f.h, -10, 2);
  }
  // Bindings: lighter steel straps round the two front corners, painted in model space so they run round them.
  for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) {
    const w = W(f, p, q);
    const strap = w.z > 9.5 && Math.abs(w.x) > 10.5;
    if (strap) {
      f.put(p, q, STEEL.tone(42), 1);
      if (Math.abs(Math.abs(w.x) - 10.5) < 0.6 || Math.abs(w.z - 9.5) < 0.6) f.light(p, q, -7); // its edge, in shadow
    }
  }
  if (front) {
    // The service hatch: a door set a little left of centre, parted from the plinth by a dark gap all round,
    // its own plate a shade lighter and lit along its top. A copper nameplate and a handle sit on it.
    const x0 = 5;
    const x1 = 19;
    const y0 = 2;
    const y1 = f.h - 1;
    for (let q = y0; q < y1; q++) for (let p = x0; p < x1; p++) {
      const gap = p === x0 || p === x1 - 1 || q === y0 || q === y1 - 1;
      if (gap) f.light(p, q, -13);
      else { f.put(p, q, STEEL.tone(27), 1); if (q === y0 + 1) f.light(p, q, 5); if (q === y1 - 2) f.light(p, q, -3); }
    }
    // Nameplate: copper, lit on its top edge, a dark line under it.
    for (let q = y0 + 2; q < y0 + 5; q++) for (let p = x0 + 2; p < x0 + 9; p++) {
      f.put(p, q, COPPER.tone(52), 1);
      if (q === y0 + 2) f.light(p, q, 7);
      if (q === y0 + 4) f.light(p, q, -5);
      if (q === y0 + 3 && p > x0 + 2 && p < x0 + 8 && p % 2 === 0) f.light(p, q, -10); // engraved letters
    }
    for (let p = x0 + 2; p < x0 + 9; p++) f.light(p, y0 + 5, -6);
    // Handle: a copper bar standing off the door, lit on its left, its shadow on the right.
    const hp = x1 - 3;
    for (let q = y0 + 2; q < y1 - 2; q++) { f.put(hp, q, COPPER.tone(58), 1); f.light(hp, q, 3); f.light(hp + 1, q, -9); }
    f.rivet(x1 + 2, 2, 2, 0.9, STEEL.tone(50));
    f.rivet(x1 + 2, 6, 2, 0.9, STEEL.tone(50));
  } else {
    rivetRun(f, split - 3, 2 + Math.floor(pick() * 3), 0, 1, 2, pick, STEEL.tone(46));
  }
  return wear(f, { grime: 9 });
}

/** The top plate: thick, lighter steel; on top, uneven plates meeting in a T, scuffed where things stand. */
function topPlate(f) {
  if (f.kind === 'under') return f.fill(STEEL.tone(14)).mottle(1, 6);
  f.fill(STEEL.tone(f.kind === 'top' ? 34 : 30));
  const pick = rng(f.seed ^ 0x61);
  if (f.kind === 'top') {
    // A seam across the plate behind the instrument, and one from it to the back, off centre: a T.
    const qa = Math.round(f.h * 0.42);
    const pa = Math.round(f.w * (0.55 + pick() * 0.1));
    f.seamH(qa, 0, f.w, -9, 2.5);
    f.seamV(pa, 0, qa, -9, 2);
    f.tone((p, q) => (q < qa ? (p < pa ? 1 : -1.5) : 0.8));
    rivetRun(f, 2, qa + 2, 1, 0, 3, pick, STEEL.tone(52));
    rivetRun(f, f.w - 10, qa - 4, 1, 0, 2, pick, STEEL.tone(52));
  } else {
    if (f.w > 20) rivetRun(f, 3 + Math.floor(pick() * 4), 1, 1, 0, 2, pick, STEEL.tone(50));
  }
  return wear(f, { edge: 9, grime: 5 });
}

/** The feet: dark, heavy, worn bright on top. */
const foot = (f) => wear(f.fill(STEEL.tone(f.kind === 'top' ? 20 : 15)), { edge: 9, scratch: 0, grime: 4 });

/** The collar: pale steel ring with a bolt circle. */
function collar(f) {
  f.fill(STEEL.tone(f.kind === 'top' ? 50 : 44));
  if (f.kind === 'side') {
    f.seamH(f.h - 2, 0, f.w, -6, 0);
    const pick = rng(f.seed ^ 0x71);
    for (let p = 1 + Math.floor(pick() * 2); p < f.w - 2; p += 4 + Math.floor(pick() * 2)) f.rivet(p, 1, 2, 0.8, STEEL.tone(58));
  }
  return wear(f, { edge: 6, scratch: 4, grime: 5 });
}

/** The vessel: dark blue steel housing, vertical panel lines, a soft sheen down one side. */
function vessel(f) {
  if (f.kind !== 'side') return f.fill(STEEL.tone(16)).mottle(1, 5);
  f.fill(STEEL.tone(17));
  if (f.w >= 6) f.seamV(Math.floor(f.w / 2) - 1, 0, f.h, -6, 2);
  f.tone((p) => (p === 1 ? 4 : p === f.w - 1 ? -2 : 0)); // a sheen along one corner
  return wear(f, { mottle: 2, scratch: 4, grime: 5, edge: 5 });
}

/** The windings: copper bands. Deep red-brown in their shadows, near yellow where worn, a wire groove round them. */
function winding(f) {
  f.fill(COPPER.tone(f.kind === 'top' ? 50 : f.kind === 'under' ? 30 : 44));
  if (f.kind === 'side') {
    f.light(0, 0, 0);
    for (let p = 0; p < f.w; p++) { f.light(p, 1, -7); f.light(p, 2, -3); } // the wire groove under the lit lip
    const tarnish = blotch(f.seed ^ 0x81, 4);
    for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) if (tarnish(p, q) > 0.66) f.light(p, q, -6);
  }
  if (f.kind === 'top') {
    // The top of a band is a ring: lit and worn, darker toward the vessel it wraps.
    for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) {
      const e = Math.min(p, q, f.w - 1 - p, f.h - 1 - q);
      f.light(p, q, e === 0 ? 8 : e === 1 ? 3 : -4);
    }
  }
  return wear(f, { mottle: 3, scratch: 6, grime: 4, edge: 10, scuff: 6 });
}

/** The ceramic terminal: an insulator with two ribs. */
function terminal(f) {
  f.fill(CERAMIC.tone(f.kind === 'top' ? 86 : 80));
  if (f.kind === 'side') {
    f.seamH(2, 0, f.w, -10, 3);
    f.seamH(4, 0, f.w, -8, 2);
  }
  return f.mottle(1.5, 4);
}

/** The instrument: a steel box; its front a dark dial with a cyan scale and an orange needle, its top a brow. */
function instrument(f) {
  f.fill(STEEL.tone(f.kind === 'top' ? 30 : 22));
  if (f.faces.includes('front') && f.w >= 8) {
    // A gauge: a pale round face in a dark rim, dark ticks round its upper half, an orange needle, and a cyan
    // lamp beside it. Big, plain shapes that read from across a room.
    const cx = f.w / 2;
    const cy = 4.5;
    const R = 3.6;
    f.disc(cx, cy, R + 0.9, STEEL.tone(8), 1, true);
    f.disc(cx, cy, R, CERAMIC.tone(80), 1, true);
    for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) {
      const d = Math.hypot(p + 0.5 - cx, q + 0.5 - cy);
      if (d < R && q < cy - 0.5 && d > R - 1.2 && (p % 2 === 0)) f.light(p, q, -38); // ticks
      if (d < R && q + 0.5 > cy + 1) f.light(p, q, -6); // the face's lower half in the rim's shadow
    }
    for (const [p, q] of [[Math.floor(cx), Math.floor(cy)], [Math.floor(cx) + 1, Math.floor(cy) - 1], [Math.floor(cx) + 2, Math.floor(cy) - 2]]) { f.put(p, q, ORANGE, 1); f.light(p, q, 4); }
    f.put(f.w - 2, f.h - 2, CYAN, 1); f.light(f.w - 2, f.h - 2, 24);
    f.put(1, f.h - 2, ORANGE, 0.8); f.light(1, f.h - 2, 8);
  }
  return wear(f, { scratch: 4, grime: 4, edge: 8 });
}

/** Glow: a bright core fading to the edges, no light from above (the parts are fullbright). */
const glow = (c) => (f) => {
  f.fill(c);
  const across = f.w <= f.h ? 'p' : 'q';
  const n = across === 'p' ? f.w : f.h;
  return f.tone((p, q) => {
    const t = (across === 'p' ? p : q) + 0.5;
    const d = Math.abs(t - n / 2) / (n / 2); // 0 middle .. 1 edge
    return 10 - 18 * d * d;
  });
};

const BY_ISLAND = { Plinth: plinth, TopPlate: topPlate, Foot: foot, Collar: collar, VesselA: vessel, VesselB: vessel, Winding: winding, Terminal: terminal, Instrument: instrument, Window: glow(CYAN), Bus: glow(PURPLE) };
const BY_MATERIAL = { default: (f) => wear(f.fill(STEEL.tone(24))) };

// ------------------------------------------------------------------ build, check, write
const problems = [];
const rig = buildModel();
const hidden = hiddenFaces(rig, { loose: /SMWorking/ });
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
