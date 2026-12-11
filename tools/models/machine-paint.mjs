// Shared paint for the StrangeMatter machine remodel tests: measured ramps and wear recipes.
import { ramp, rng, valueNoise, blotch, cells, hexLab } from './kit/index.mjs';
// ------------------------------------------------------------------ colours
// Measured from vanilla's Goblin Augment Compressor texture (game 0.8.0, 2026-12-10), with
//   node tools/models/kit/paint/measure.mjs --ramp 30:75 | 250:310 Goblin_Augment_Compressor_Texture.png
// Its copper runs from a deep red-brown in shadow to near yellow where it is worn; its blue steel from near black
// to a pale periwinkle. The shipped condenser's copper and steel spanned about 10 L* each; these span 40 to 60.
export const fromHex = (stops) => ramp(stops.map(([L, h]) => { const c = hexLab(h); return [L, c.a, c.b]; }));
export const COPPER = fromHex([[8, '#281107'], [12, '#33190a'], [16, '#4a1610'], [20, '#5c1717'], [24, '#65231c'], [28, '#702d20'], [32, '#723e23'], [36, '#874028'], [40, '#934a2b'], [44, '#9f5331'], [48, '#ac5d36'], [52, '#b4693d'], [56, '#bc7646'], [60, '#c4814e'], [64, '#ce8d55'], [68, '#d59a58'], [74, '#dea86a']]);
export const STEEL = fromHex([[6, '#10121b'], [8, '#151722'], [12, '#1c1f2d'], [16, '#242736'], [20, '#2b3041'], [24, '#33394b'], [28, '#3b4256'], [32, '#444b62'], [36, '#4c546e'], [40, '#545e7a'], [44, '#5d6786'], [48, '#667192'], [52, '#707b9d'], [56, '#7287af'], [60, '#7b91bb'], [66, '#8aa0c6']]);
// The insulators keep the mod's pale mint ceramic (#daefea), given a ramp of its own hue.
export const mint = hexLab('#daefea');
export const CERAMIC = ramp([30, 42, 54, 66, 76, 84, 90].map((L) => [L, mint.a * (0.6 + L / 200), mint.b * (0.6 + L / 200)]));
export const CYAN = hexLab('#52f1f5');
export const PURPLE = hexLab('#8950d8');
export const ORANGE = hexLab('#ff9a3c');

// ------------------------------------------------------------------ the model
// Block model: 32 units a block, origin at the bottom centre of the cell (-16..16 in x and z), front +Z.
const W = (f, p, q) => f.world(p, q);
const axes = (f) => ({ p: f.axisAlong('p').axis, q: f.axisAlong('q').axis });

/** Shared wear: soft blotches, a few scratches in some cells, grime gathering low, a lit and worn top edge. */
export function wear(f, { mottle = 2.4, scratch = 5, grime = 7, edge = 7, scuff = 4, seedTag = '' } = {}) {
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
export function rivetRun(f, p0, q0, dp, dq, n, pick, metal) {
  let p = p0;
  let q = q0;
  for (let i = 0; i < n; i++) {
    if (pick() > 0.15) f.rivet(Math.round(p), Math.round(q), 2, 0.9, metal);
    const step = 3 + Math.floor(pick() * 3);
    p += dp * step;
    q += dq * step;
  }
}
/** Glow: a bright core fading to the edges, no light from above (the parts are fullbright). */
export const glow = (c) => (f) => {
  f.fill(c);
  const across = f.w <= f.h ? 'p' : 'q';
  const n = across === 'p' ? f.w : f.h;
  return f.tone((p, q) => {
    const t = (across === 'p' ? p : q) + 0.5;
    const d = Math.abs(t - n / 2) / (n / 2); // 0 middle .. 1 edge
    return 10 - 18 * d * d;
  });
};

