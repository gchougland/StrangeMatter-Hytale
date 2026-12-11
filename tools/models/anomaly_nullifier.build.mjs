// Anomaly Nullifier, remodel in the new style (docs/models/REMODEL_BRIEF.md).
//
//   node tools/models/anomaly_nullifier.build.mjs           write the model, guide and painted textures
//   node tools/models/anomaly_nullifier.build.mjs --check   build in memory and run the checks only
//
// Writes only to docs/models/AnomalyNullifier/ (never the shipped asset pack).
//
// Animated node names, kept from anomaly_nullifier_working.blockyanim (no Java refers to any node name):
//   Nullifier_Rotor  a shapeless joint at the ring's centre (0, 18.5, 0); the clip turns it a full circle round Y.
//                    The six glowing shoes of the ring hang from it.
//   Nullifier_Core   a shapeless joint at the core's centre (0, 20, 0); the clip lifts it 0.38 and back.
//                    The diamond and its two crystal spikes hang from it.
// Both hover on purpose, as in the shipped model: the joint check lists them as standing clear.
//
// The block has two textures: the idle one (glows dark, as shipped) and the Working state's (glows lit). This
// script paints both on one layout: anomaly_nullifier_painted.png and anomaly_nullifier_working_painted.png.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Rig, hiddenFaces, checkRig, checkJoints, checkHidden, checkCell, report, sizeOf, writePng, drawUvMap, paintRig, clearBoxTexels, rng, blotch, KIT_VERSION } from './kit/index.mjs';
import { COPPER, STEEL, CERAMIC, CYAN, PURPLE, ORANGE, wear, rivetRun, glow } from './machine-paint.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'docs/models/AnomalyNullifier');
const CHECK_ONLY = process.argv.includes('--check');
const NAME = 'anomaly_nullifier';

// ------------------------------------------------------------------ the model
// A square armoured base on four feet; three pylons at 120 degrees (one at the back, two at the front corners),
// each a column with a glowing conductor down its inner face and a head with an emitter lens pointing at the
// middle; a ring of glowing shoes turning round a hovering purple core; a focus mount under the core; an
// instrument housing tipped back on the front. Everything that stands runs a unit into what it stands on.
const PYLON_R = 10.5;
const PYLONS = [{ k: 0, yaw: -120 }, { k: 1, yaw: 0 }, { k: 2, yaw: 120 }]; // k as in the shipped names
const RING_Y = 18.5;
const RING_R = 5;
const CORE_Y = 20;
const SPIKE_STRETCH = 0.7;
const SPIKES = [
  { name: 'core_spike_up', at: [0, CORE_Y + 1.5, 0], rot: [0, 0, 5], size: [6, 10] },
  { name: 'core_spike_down', at: [0, CORE_Y - 1.5, 0], rot: [180, 20, -4], size: [5, 8] },
];
const MATERIALS = { default: '#8a8f9a', steel: '#3b4256', light: '#667192', copper: '#ac5d36', ceramic: '#cfe6e0', glow: '#52f1f5', purple: '#8950d8' };

function buildModel() {
  const r = new Rig({ groups: ['Body', 'Pylons', 'Small'], shading: 'standard', format: 'prop' });
  r.bone('Nullifier');
  const P = { parent: 'Nullifier' };
  const foot = { key: 'Foot', group: 'Small', mat: 'steel', paired: 'sides' };
  for (const [x, z, n] of [[-10.5, -10.5, 'foot_BL'], [10.5, -10.5, 'foot_BR'], [-10.5, 10.5, 'foot_FL'], [10.5, 10.5, 'foot_FR']]) r.box(n, { ...P, from: [x - 3, 0, z - 3], to: [x + 3, 4, z + 3], uv: foot });
  r.box('armoured_base', { ...P, from: [-14, 3, -14], to: [14, 9, 14], uv: { group: 'Body', mat: 'steel' } });
  r.box('front_instrument_housing', { ...P, at: [0, 7.5, 13], rot: [-12, 0, 0], size: [14, 7, 4], uv: { group: 'Small', mat: 'steel' } });
  r.box('lower_focus_mount', { ...P, at: [0, 9.5, 0], rot: [0, 22.5, 0], size: [8, 3, 8], uv: { group: 'Small', mat: 'copper', paired: 'sides' } });
  r.box('lower_focus_tip', { ...P, at: [0, 11, 0], rot: [0, 22.5, 0], size: [4, 2, 4], shading: 'fullbright', uv: { group: 'Small', mat: 'purple', paired: 'sides' } });
  for (const { k, yaw } of PYLONS) {
    // The pylon's own frame: +Z points at the middle of the machine.
    const a = (yaw * Math.PI) / 180;
    const bone = `pylon_${k}`;
    r.bone(bone, { ...P, at: [-PYLON_R * Math.sin(a), 0, -PYLON_R * Math.cos(a)], rot: [0, yaw, 0] });
    const B = { parent: bone };
    r.box(`pylon_column_${k}`, { ...B, pos: [0, 15, 0], size: [6, 14, 6], uv: { key: 'Column', group: 'Pylons', mat: 'steel' } });
    r.box(`inward_conductor_${k}`, { ...B, pos: [0, 15, 2.5], size: [2, 10, 2], shading: 'fullbright', uv: { key: 'Conductor', group: 'Small', mat: 'glow', paired: 'sides' } });
    r.box(`emitter_head_${k}`, { ...B, pos: [0, 24, 0], size: [8, 6, 8], uv: { key: 'Head', group: 'Pylons', mat: 'light' } });
    r.box(`emitter_lens_${k}`, { ...B, pos: [0, 24, 4.5], size: [4, 3, 2], shading: 'fullbright', uv: { key: 'Lens', group: 'Small', mat: 'glow', paired: 'sides' } });
  }
  // The rotor: six glowing shoes on a ring, each turned to face the middle. They stand clear of everything.
  r.bone('Nullifier_Rotor', { ...P, at: [0, RING_Y, 0] });
  for (let i = 0; i < 6; i++) {
    const yaw = i * 60;
    const a = (yaw * Math.PI) / 180;
    r.box(`rotor_shoe_${i}`, { parent: 'Nullifier_Rotor', pos: [RING_R * Math.sin(a), 0, RING_R * Math.cos(a)], rot: [0, yaw, 0], size: [4, 3, 3], shading: 'fullbright', uv: { key: 'Shoe', group: 'Small', mat: 'glow', paired: 'sides' } });
  }
  // The core: a diamond standing on its corner, a crystal spike up and a shorter one down, built as Gibson
  // approved on the research machine (each spike a joint of its own with two quads crossed at +/-45 degrees).
  r.bone('Nullifier_Core', { ...P, at: [0, CORE_Y, 0] });
  r.box('core_diamond', { parent: 'Nullifier_Core', pos: [0, 0, 0], rot: [35, 45, 0], size: [4, 4, 4], shading: 'fullbright', uv: { key: 'Diamond', group: 'Small', mat: 'purple', paired: true } });
  for (const sp of SPIKES) {
    r.bone(sp.name, { parent: 'Nullifier_Core', at: sp.at, rot: sp.rot });
    const uv = { key: `Spike${sp.size[0]}x${sp.size[1]}`, group: 'Small', mat: 'crystal' };
    for (const [k, yaw] of [['A', 45], ['B', -45]]) r.quad(`${sp.name}${k}`, { parent: sp.name, pos: [0, 0, 0], rot: [0, yaw, 0], offset: [0, (sp.size[1] * SPIKE_STRETCH) / 2, 0], size: sp.size, stretch: [SPIKE_STRETCH, SPIKE_STRETCH, 1], normal: '+Z', shading: 'fullbright', transparent: true, joins: ['core_diamond'], uv });
  }
  return r;
}

// ------------------------------------------------------------------ the paint
let LIT = false; // false: the idle texture (glows dark); true: the Working state's
const W = (f, p, q) => f.world(p, q);
// A glow that is switched off: the colour's own hue, dark and dull, like unlit glass.
const dimmed = (c) => ({ L: 24 + c.L * 0.12, a: c.a * 0.3, b: c.b * 0.3 - 4 });
const lamp = (c) => (LIT ? c : dimmed(c));
const glowOrDark = (c) => (f) => (LIT ? glow(c)(f) : glow(dimmed(c))(f).mottle(1, 4));

/** The base: blue steel plates; on top an inset deck with glowing traces; vents and rivets painted on the sides. */
function base(f) {
  if (f.kind === 'under') return f.fill(STEEL.tone(10)).mottle(1, 6);
  const pick = rng(f.seed ^ 0x51);
  if (f.kind === 'top') {
    f.fill(STEEL.tone(34));
    // The inset deck: two texels in from the lip, a dark groove round it, its own plate darker.
    for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) {
      const e = Math.min(p, q, f.w - 1 - p, f.h - 1 - q);
      if (e === 2) f.light(p, q, -12);
      else if (e > 2) f.put(p, q, STEEL.tone(18), 1);
    }
    // Traces: a cross from the middle to each side, broken where the pylons stand, and a square round the focus.
    const c = f.w / 2;
    for (let q = 4; q < f.h - 4; q++) for (let p = 4; p < f.w - 4; p++) {
      const dx = Math.abs(p + 0.5 - c);
      const dz = Math.abs(q + 0.5 - c);
      const onCross = (Math.abs(p + 0.5 - c) < 0.6 && q > c + 5) || (Math.abs(q + 0.5 - (c - 1)) < 0.6 && dx > 5 && dx < 10);
      const onSquare = Math.max(dx, dz) > 6.4 && Math.max(dx, dz) < 7.4;
      if (onCross || onSquare) { f.put(p, q, lamp(CYAN), 0.9); f.light(p, q, LIT ? 12 : 4); }
    }
    // Uneven deck plates.
    f.seamV(Math.round(f.w * 0.36), 3, f.h - 3, -6, 1);
    return wear(f, { edge: 9, grime: 6, scratch: 5 });
  }
  f.fill(STEEL.tone(22));
  // The lip: a lighter band along the top, lit, a shadow under it.
  for (let p = 0; p < f.w; p++) { for (let q = 0; q < 2; q++) f.put(p, q, STEEL.tone(36), 1); f.light(p, 2, -9); }
  const front = f.faces.includes('front');
  if (!front) {
    // A vent of three slots off centre, and a clump of rivets.
    const p0 = 5 + Math.floor(pick() * 6);
    for (let p = p0; p < p0 + 10; p++) for (const q of [3, 5]) { f.light(p, q, -13); f.light(p, q + 1, 2); }
    rivetRun(f, p0 + 13, 3, 1, 0, 2, pick, STEEL.tone(48));
    f.seamV(p0 - 2, 2, f.h, -8, 1);
  } else {
    rivetRun(f, 1, 3, 1, 0, 2, pick, STEEL.tone(48));
    rivetRun(f, f.w - 6, 4, 1, 0, 2, pick, STEEL.tone(48));
  }
  return wear(f, { grime: 9 });
}

const foot = (f) => wear(f.fill(STEEL.tone(f.kind === 'top' ? 20 : 14)), { edge: 9, scratch: 0, grime: 4 });

/** The instrument housing: a dial in a dark bezel, a copper toggle plate, a status lamp. */
function housing(f) {
  f.fill(STEEL.tone(f.kind === 'top' ? 32 : 24));
  if (f.faces.includes('front') && f.w >= 12) {
    for (let p = 0; p < f.w; p++) f.light(p, 0, 7);
    const cx = 6.5;
    const cy = 3.5;
    f.disc(cx, cy, 3.2, STEEL.tone(8), 1, true);
    f.disc(cx, cy, 2.4, CERAMIC.tone(78), 1, true);
    f.put(6, 2, STEEL.tone(10), 1); f.put(7, 3, STEEL.tone(10), 1); // the pointer
    f.put(5, 4, lamp(ORANGE), 1);
    // A copper toggle plate on the right with its lever and shadow.
    for (let q = 2; q < 5; q++) for (let p = 10; p < 13; p++) { f.put(p, q, COPPER.tone(46), 1); if (q === 2) f.light(p, q, 6); }
    f.put(11, 2, STEEL.tone(44), 1); f.put(11, 3, STEEL.tone(44), 1); f.light(11, 4, -8);
    // The status lamp on the left.
    f.put(1, 2, lamp(CYAN), 1); f.light(1, 2, LIT ? 20 : 4); f.put(1, 4, lamp(ORANGE), 0.9);
  } else if (f.kind === 'top') {
    f.seamH(1, 0, f.w, -7, 2);
  }
  return wear(f, { scratch: 4, grime: 4, edge: 8 });
}

/** The pylon column: dark steel, three copper induction bands, a pale binding on the back. */
function column(f) {
  if (f.kind !== 'side') return f.fill(STEEL.tone(f.kind === 'top' ? 26 : 12)).mottle(1, 5);
  f.fill(STEEL.tone(18));
  const pick = rng(f.seed ^ 0x77);
  for (const q0 of [3, 9]) {
    if (q0 >= f.h - 1) continue;
    for (let p = 0; p < f.w; p++) {
      f.put(p, q0, COPPER.tone(50), 1); f.put(p, q0 + 1, COPPER.tone(42), 1);
      f.light(p, q0, 5); f.light(p, q0 + 2, -8);
    }
  }
  if (f.faces.includes('back')) for (let q = 1; q < f.h - 1; q++) { f.put(2, q, STEEL.tone(44), 1); f.put(3, q, STEEL.tone(40), 1); f.light(4, q, -6); }
  else f.rivet(1 + Math.floor(pick() * 2), 4, 2, 0.8, STEEL.tone(44));
  return wear(f, { scratch: 4, grime: 6, edge: 6 });
}

/** The emitter head: pale steel shoulder with a seam band, copper cap plate on top, a dark collar round the lens. */
function head(f) {
  if (f.kind === 'under') return f.fill(STEEL.tone(14)).mottle(1, 5);
  if (f.kind === 'top') {
    f.fill(COPPER.tone(48));
    for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) {
      const e = Math.min(p, q, f.w - 1 - p, f.h - 1 - q);
      f.light(p, q, e === 0 ? 7 : e === 1 ? 2 : -3);
      if (e >= 2 && p > 1 && q > 2) f.put(p, q, STEEL.tone(e === 2 ? 22 : 30), 1); // a steel cap plate, off centre
    }
    return wear(f, { mottle: 3, scratch: 4, grime: 3, edge: 8 });
  }
  f.fill(STEEL.tone(30));
  f.seamH(f.h - 2, 0, f.w, -8, 1);
  const pick = rng(f.seed ^ 0x93);
  if (f.faces.includes('front')) {
    // A dark collar where the lens comes out, deepest below it.
    for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) {
      const w = W(f, p, q);
      const rimX = Math.abs(p + 0.5 - f.w / 2);
      if (rimX < 3 && q >= 0 && q < 5) f.light(p, q, q >= 4 ? -12 : -7);
    }
  } else if (f.faces.includes('back')) { f.seamV(f.w - 3, 0, f.h - 2, -8, 1); f.rivet(1, 1, 2, 0.8, STEEL.tone(50)); }
  else f.rivet(f.w - 3, 1, 2, 0.8, STEEL.tone(48));
  return wear(f, { scratch: 4, grime: 4, edge: 8 });
}

/** The focus mount: a copper coil block with a wire groove. */
function focusMount(f) {
  f.fill(COPPER.tone(f.kind === 'top' ? 50 : f.kind === 'under' ? 28 : 42));
  if (f.kind === 'side') { for (let p = 0; p < f.w; p++) f.light(p, 1, -7); }
  const tarnish = blotch(f.seed ^ 0x81, 4);
  for (let q = 0; q < f.h; q++) for (let p = 0; p < f.w; p++) if (tarnish(p, q) > 0.66) f.light(p, q, -6);
  return wear(f, { mottle: 3, scratch: 0, grime: 3, edge: 9 });
}

/** A rotor shoe: a glowing cyan pad, darker copper clamps at both ends. */
function shoe(f) {
  glowOrDark(CYAN)(f);
  if (f.kind === 'side' && f.w >= 4) for (let q = 0; q < f.h; q++) for (const p of [0, f.w - 1]) f.put(p, q, COPPER.tone(LIT ? 50 : 36), 1);
  return f;
}

/** The diamond: purple, lit facets on top, a darker heart. */
function diamond(f) {
  f.fill(lamp(PURPLE));
  return f.tone((p, q) => (q === 0 || p === 0 ? 10 : q === f.h - 1 ? -8 : 2));
}

/** One crystal spike, painted as on the research machine: a pointed outline, a lit and a shadowed facet. */
function spike(f) {
  const base = lamp(PURPLE);
  f.fill(base);
  const deep = { L: base.L - (LIT ? 26 : 10), a: base.a + 4, b: base.b - 10 };
  const pale = { L: Math.min(90, base.L + (LIT ? 26 : 14)), a: base.a + 6, b: base.b + 2 };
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

const BY_ISLAND = { armoured_base: base, Foot: foot, front_instrument_housing: housing, Column: column, Head: head, lower_focus_mount: focusMount, Shoe: shoe, Diamond: diamond, Conductor: (f) => glowOrDark(CYAN)(f), Lens: (f) => glowOrDark(CYAN)(f), lower_focus_tip: (f) => glowOrDark(PURPLE)(f) };
const BY_MATERIAL = { crystal: spike, default: (f) => wear(f.fill(STEEL.tone(24))) };

// ------------------------------------------------------------------ build, check, write
const problems = [];
const rig = buildModel();
const hidden = hiddenFaces(rig, { loose: /^(Nullifier_Rotor|Nullifier_Core|rotor_|core_)/ });
const sheet = rig.unwrap({ gutter: 2, hidden, width: 128 });
const built = checkRig(NAME, rig, sheet);
problems.push(...built.problems);
const accepted = {};
for (let i = 0; i < 6; i++) accepted[`rotor_shoe_${i}`] = 'the rotor ring hovers and turns, as shipped';
accepted.core_diamond = 'the core hovers and bobs, as shipped';
const joints = checkJoints(NAME, rig, built.model, { anchor: 'armoured_base', accepted });
problems.push(...joints.problems, ...checkHidden(NAME, built.model, hidden).problems);
const cell = checkCell(NAME, built.model, { cells: [1, 1, 1] });
problems.push(...cell.problems);
LIT = false;
const idle = paintRig(rig, { byIsland: BY_ISLAND, byMaterial: BY_MATERIAL, light: 0.6 });
LIT = true;
const working = paintRig(rig, { byIsland: BY_ISLAND, byMaterial: BY_MATERIAL, light: 0.6 });
for (const [label, painted] of [['idle', idle], ['working', working]]) for (const bad of clearBoxTexels(painted)) problems.push(`${NAME}, ${label}: ${bad} is see-through on a box face`);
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
writePng(path.join(OUT, `${NAME}_painted.png`), idle.width, idle.height, idle.rgba);
writePng(path.join(OUT, `${NAME}_working_painted.png`), working.width, working.height, working.rgba);
const map = drawUvMap(sheet, guide);
writePng(path.join(OUT, `${NAME}_uv_map.png`), map.width, map.height, map.rgba);
console.log(`\nWritten to ${path.relative(ROOT, OUT)}.`);
