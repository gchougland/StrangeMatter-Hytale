// Repaints an existing block model texture in Hytale's painted style, keeping its colours and layout.
//
//   node tools/textures/repaint-machine.mjs <model.blockymodel> <texture.png> <out.png> [--strength 0.6]
//
// The machines were painted as flat colour per face. This keeps every texel's colour (the mod's look) and adds,
// in L* only, what vanilla paints: light from above, a lit top edge and a dark foot on sides, contact shadow
// where parts close a face in, soft world-space mottling and grime that run across corners, and scuffed edges
// broken up by noise. Shadows lean cool and highlights warm (kit shade()). Glowing texels (bright, saturated)
// and fullbright shapes are left as they are. Nothing is random per texel.
//
// Block models are engine-shaded ("standard"), so the light is painted at reduced strength (--strength).
import fs from 'node:fs';
import { pose, qrot, decodePng, encodePng, rgb2lab, lab2rgb, shade, valueNoise, blotch } from '../models/kit/index.mjs';

const args = process.argv.slice(2);
const [modelPath, texPath, outPath] = args;
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? Number(args[i + 1]) : def;
};
const STRENGTH = opt('strength', 0.6);
if (!outPath) throw new Error('usage: repaint-machine.mjs <model> <texture> <out> [--strength n]');

const model = JSON.parse(fs.readFileSync(modelPath, 'utf8').replace(/^﻿/, ''));
const img = decodePng(fs.readFileSync(texPath));
const { width: W, height: H } = img;
const src = img.pixels ?? img.data ?? img.rgba;

// ------------------------------------------------------------------ geometry
const FACE = {
  front: { N: [0, 0, 1], R: [1, 0, 0], D: [0, -1, 0], w: 'x', h: 'y' },
  back: { N: [0, 0, -1], R: [-1, 0, 0], D: [0, -1, 0], w: 'x', h: 'y' },
  right: { N: [1, 0, 0], R: [0, 0, -1], D: [0, -1, 0], w: 'z', h: 'y' },
  left: { N: [-1, 0, 0], R: [0, 0, 1], D: [0, -1, 0], w: 'z', h: 'y' },
  top: { N: [0, 1, 0], R: [1, 0, 0], D: [0, 0, 1], w: 'x', h: 'z' },
  bottom: { N: [0, -1, 0], R: [1, 0, 0], D: [0, 0, -1], w: 'x', h: 'z' },
};
const DIR = { 0: [1, 0], 90: [0, 1], 180: [-1, 0], 270: [0, -1] };
// The sheet directions of a face's own right (U) and down (V), from its layout (inverse of the kit's faceLayout).
function uv(layout) {
  const mx = !!layout.mirror?.x;
  const my = !!layout.mirror?.y;
  const a = ((layout.angle || 0) % 360 + 360) % 360;
  const U = DIR[mx ? (a + 180) % 360 : a];
  const V = mx !== my ? [U[1], -U[0]] : [-U[1], U[0]];
  return { U, V };
}

const recs = pose(model).filter((r) => r.node.shape?.type === 'box' && r.half && r.node.shape.visible !== false);
const boxes = recs.map((r) => ({
  r,
  c: r.centre,
  ax: [qrot(r.rot, { x: 1, y: 0, z: 0 }), qrot(r.rot, { x: 0, y: 1, z: 0 }), qrot(r.rot, { x: 0, y: 0, z: 1 })],
  h: [r.half.x, r.half.y, r.half.z],
}));
const inside = (b, p, grow = 0) => {
  const d = { x: p.x - b.c.x, y: p.y - b.c.y, z: p.z - b.c.z };
  for (let k = 0; k < 3; k++) if (Math.abs(d.x * b.ax[k].x + d.y * b.ax[k].y + d.z * b.ax[k].z) > b.h[k] + grow) return false;
  return true;
};
const hit = (self, p) => boxes.some((b) => b !== self && inside(b, p));
let minY = Infinity;
let maxY = -Infinity;
for (const r of recs) { minY = Math.min(minY, r.min.y); maxY = Math.max(maxY, r.max.y); }

// ------------------------------------------------------------------ fields, all smooth (world space)
const MOTTLE = opt('mottle', 1);
const mottle = blotch('mottle', 6);
const streak = valueNoise('streak', 2.5, 11);
const wear = blotch('wear', 5);
const grime = blotch('grime', 8);
const tint = blotch('tint', 10);
const scuff = valueNoise('scuff', 3);
// A face is painted in the plane it lies in, so a pattern on two faces that meet at a corner shares the axis
// along that corner and runs on round it.
const plane = (n, p) => {
  const ax = Math.abs(n.x);
  const ay = Math.abs(n.y);
  const az = Math.abs(n.z);
  if (ay >= ax && ay >= az) return [p.x + 37, p.z + 59];
  if (ax >= az) return [p.z + 71, -p.y];
  return [p.x + 37, -p.y];
};
const cSum = new Float32Array(W * H); // chroma factor offsets

// Per texel of the sheet: summed light offset, colour-variation offset, and how many faces wrote it.
const dSum = new Float32Array(W * H);
const nSum = new Float32Array(W * H);
const keep = new Uint8Array(W * H); // fullbright: leave alone

for (const b of boxes) {
  const r = b.r;
  const shape = r.node.shape;
  const size = shape.settings.size;
  const st = shape.stretch || { x: 1, y: 1, z: 1 };
  const full = shape.shadingMode === 'fullbright';
  for (const [face, layout] of Object.entries(shape.textureLayout || {})) {
    const F = FACE[face];
    if (!F || !layout || layout.hidden) continue;
    const fw = size[F.w];
    const fh = size[F.h];
    if (!fw || !fh) continue;
    const { U, V } = uv(layout);
    const ox = layout.offset.x;
    const oy = layout.offset.y;
    const half = [size.x / 2, size.y / 2, size.z / 2];
    const depth = Math.abs(F.N[0]) * half[0] + Math.abs(F.N[1]) * half[1] + Math.abs(F.N[2]) * half[2];
    const local = (i, j, lift = 0) => ({
      x: (F.R[0] * (i - fw / 2) + F.D[0] * (j - fh / 2) + F.N[0] * (depth + lift)) * st.x,
      y: (F.R[1] * (i - fw / 2) + F.D[1] * (j - fh / 2) + F.N[1] * (depth + lift)) * st.y,
      z: (F.R[2] * (i - fw / 2) + F.D[2] * (j - fh / 2) + F.N[2] * (depth + lift)) * st.z,
    });
    const at = (i, j, lift = 0) => {
      const p = qrot(r.rot, local(i, j, lift));
      return { x: r.centre.x + p.x, y: r.centre.y + p.y, z: r.centre.z + p.z };
    };
    const nrm = qrot(r.rot, { x: F.N[0] * Math.sign(st.x || 1), y: F.N[1] * Math.sign(st.y || 1), z: F.N[2] * Math.sign(st.z || 1) });
    const facing = nrm.y; // +1 up, 0 side, -1 down
    const side = Math.abs(facing) < 0.5;
    // How high each texel is on its face, -1..1, for side faces.
    const ys = [at(0, 0).y, at(fw, 0).y, at(0, fh).y, at(fw, fh).y];
    const yMid = (Math.max(...ys) + Math.min(...ys)) / 2;
    const ySpan = (Math.max(...ys) - Math.min(...ys)) / 2;
    // Which texel row is the face's top (for edge rows), in face coordinates.
    const topRowIsJ0 = at(fw / 2, 0).y >= at(fw / 2, fh).y;

    for (let j = 0; j < fh; j++) for (let i = 0; i < fw; i++) {
      const sx = Math.floor(ox + U[0] * (i + 0.5) + V[0] * (j + 0.5));
      const sy = Math.floor(oy + U[1] * (i + 0.5) + V[1] * (j + 0.5));
      if (sx < 0 || sy < 0 || sx >= W || sy >= H) continue;
      const idx = sy * W + sx;
      if (full) { keep[idx] = 1; continue; }
      const p = at(i + 0.5, j + 0.5);
      let dL = facing >= 0 ? 3 * facing : 6.5 * facing;
      if (side && ySpan > 0.5) dL += 3.3 * ((p.y - yMid) / ySpan);
      // Edge rows on sides: lit along the top, darker at the foot. Left and right stay neutral (no frame).
      if (side && fh > 2) {
        const row = topRowIsJ0 ? j : fh - 1 - j;
        if (row === 0) dL += 3.6;
        else if (row === 1 && fh > 5) dL += 1.2;
        else if (row === fh - 1) dL -= 2.2;
        else if (row === fh - 2 && fh > 5) dL -= 0.7;
      }
      // Contact shadow: probe outward and sideways for other parts.
      const n = nrm;
      if (hit(b, { x: p.x + n.x * 0.6, y: p.y + n.y * 0.6, z: p.z + n.z * 0.6 })) dL -= 8;
      else {
        let got = 0;
        let all = 0;
        const e1 = at(i + 1.5, j + 0.5);
        const e2 = at(i + 0.5, j + 1.5);
        const t1 = { x: e1.x - p.x, y: e1.y - p.y, z: e1.z - p.z };
        const t2 = { x: e2.x - p.x, y: e2.y - p.y, z: e2.z - p.z };
        for (const [d, rr, wgt] of [[1.5, 2, 1.2], [4, 4, 0.8]]) for (const [a, c] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const q = { x: p.x + n.x * d + (t1.x * a + t2.x * c) * rr, y: p.y + n.y * d + (t1.y * a + t2.y * c) * rr, z: p.z + n.z * d + (t1.z * a + t2.z * c) * rr };
          all += wgt;
          if (hit(b, q)) got += wgt;
        }
        dL -= 14 * (got / all) ** 0.9;
      }
      dL *= STRENGTH;
      // Material, not light: soft mottling, grime gathering low on the machine, scuffed top edges.
      const [pa, pb] = plane(nrm, p);
      let m = (mottle(pa, pb) - 0.5) * 14;
      if (side) m += (streak(pa, pb) - 0.5) * 7; // brushed, run down the sides
      const w = wear(pa + 400, pb);
      if (w > 0.66) m += (w - 0.66) * 30; // worn, lighter patches
      const low = 1 - (p.y - minY) / Math.max(1, maxY - minY);
      m -= Math.max(0, grime(pa + 800, pb) - 0.5) * 22 * (0.3 + low); // grime gathers low
      dL += m * MOTTLE;
      cSum[idx] += (tint(pa + 1200, pb) - 0.5) * 0.35;
      if (side) {
        const row = topRowIsJ0 ? j : fh - 1 - j;
        if (row === 0 && scuff(p.x + p.z, p.y) > 0.55) dL += 3;
      } else if (facing > 0.5 && (i === 0 || j === 0 || i === fw - 1 || j === fh - 1) && scuff(p.x * 1.3, p.z * 1.3) > 0.6) dL += 2.5;
      dSum[idx] += dL;
      nSum[idx] += 1;
    }
  }
}

// ------------------------------------------------------------------ compose
const out = new Uint8Array(src);
let changed = 0;
let glow = 0;
for (let k = 0; k < W * H; k++) {
  if (!nSum[k] || keep[k]) continue;
  const o = k * 4;
  if (src[o + 3] === 0) continue;
  const c = rgb2lab(src[o], src[o + 1], src[o + 2]);
  const chroma = Math.hypot(c.a, c.b);
  if (chroma > 30 && c.L > 70) { glow++; continue; } // glowing crystal, screen, energy: unlit
  const d = dSum[k] / nSum[k];
  const cf = 1 + cSum[k] / nSum[k];
  const lab = shade({ L: c.L, a: c.a * cf, b: c.b * cf }, d);
  lab.L = Math.max(4, Math.min(96, lab.L)); // never pure black or white
  const [R, G, B] = lab2rgb(lab.L, lab.a, lab.b);
  out[o] = R; out[o + 1] = G; out[o + 2] = B;
  changed++;
}
if (process.env.DEBUG_COVERAGE) {
  let opaque = 0; let unwritten = 0; const hist = {};
  const mask = new Uint8Array(W * H * 4);
  for (let k = 0; k < W * H; k++) {
    if (!src[k * 4 + 3]) continue;
    opaque++;
    const n = nSum[k] + (keep[k] ? 100 : 0);
    hist[Math.min(n, 100)] = (hist[Math.min(n, 100)] || 0) + 1;
    if (!nSum[k] && !keep[k]) { unwritten++; mask[k * 4] = 255; mask[k * 4 + 3] = 255; } else { mask[k * 4 + 1] = 90; mask[k * 4 + 3] = 255; }
  }
  fs.writeFileSync(outPath.replace(/\.png$/, '_coverage.png'), encodePng(W, H, mask));
  console.error(JSON.stringify({ opaque, unwritten, hist }));
}
fs.writeFileSync(outPath, encodePng(W, H, out));
console.log(JSON.stringify({ model: modelPath, texture: texPath, out: outPath, size: [W, H], boxes: boxes.length, texelsRepainted: changed, glowKept: glow, strength: STRENGTH }));
