// Remakes a machine's block model texture in Hytale's painted style, on its existing model and layout.
//
//   node tools/textures/remake-machine.mjs <model.blockymodel> <texture.png> <out.png> [--light 0.7]
//
// Each face is classified by its current colour (glow, copper, ceramic, steel, navy panel), then painted fresh
// from that colour: the material spread over a wide range of lightness the way vanilla's metals are (the Goblin
// Augment Compressor's metals span 25 to 40 L* from shadow to highlight; ours spanned about 10), with soft
// mottling, brushed streaks on steel, scratches in clusters, worn and lit top edges, scuffs broken up along the
// side edges, an off-centre seam with a clump of rivets on large panels, and grime gathering low. Faces that
// already carry a design (screens, emblems, grilles: a busy face) keep their texels and are only relit. Glowing
// texels and fullbright shapes are left as they are. Then light from above and contact shadow, as the repaint
// script does. Nothing is random per texel; shadows lean cool and highlights warm (kit shade()).
import fs from 'node:fs';
import { pose, qrot, decodePng, encodePng, rgb2lab, lab2rgb, shade, valueNoise, blotch, cells } from '../models/kit/index.mjs';

const args = process.argv.slice(2);
const [modelPath, texPath, outPath] = args;
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? Number(args[i + 1]) : def;
};
const LIGHT = opt('light', 0.7);
const DETAIL = opt('detail', 1.4);
if (!outPath) throw new Error('usage: remake-machine.mjs <model> <texture> <out> [--light n]');

const model = JSON.parse(fs.readFileSync(modelPath, 'utf8').replace(/^﻿/, ''));
const img = decodePng(fs.readFileSync(texPath));
const { width: W, height: H, rgba: src } = img;
const labAt = (k) => rgb2lab(src[k * 4], src[k * 4 + 1], src[k * 4 + 2]);

// ------------------------------------------------------------------ geometry (as in repaint-machine.mjs)
const FACE = {
  front: { N: [0, 0, 1], R: [1, 0, 0], D: [0, -1, 0], w: 'x', h: 'y' },
  back: { N: [0, 0, -1], R: [-1, 0, 0], D: [0, -1, 0], w: 'x', h: 'y' },
  right: { N: [1, 0, 0], R: [0, 0, -1], D: [0, -1, 0], w: 'z', h: 'y' },
  left: { N: [-1, 0, 0], R: [0, 0, 1], D: [0, -1, 0], w: 'z', h: 'y' },
  top: { N: [0, 1, 0], R: [1, 0, 0], D: [0, 0, 1], w: 'x', h: 'z' },
  bottom: { N: [0, -1, 0], R: [1, 0, 0], D: [0, 0, -1], w: 'x', h: 'z' },
};
const DIR = { 0: [1, 0], 90: [0, 1], 180: [-1, 0], 270: [0, -1] };
function uv(layout) {
  const mx = !!layout.mirror?.x;
  const my = !!layout.mirror?.y;
  const a = (((layout.angle || 0) % 360) + 360) % 360;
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
const inside = (b, p) => {
  const d = { x: p.x - b.c.x, y: p.y - b.c.y, z: p.z - b.c.z };
  for (let k = 0; k < 3; k++) if (Math.abs(d.x * b.ax[k].x + d.y * b.ax[k].y + d.z * b.ax[k].z) > b.h[k]) return false;
  return true;
};
const hit = (self, p) => boxes.some((b) => b !== self && inside(b, p));
let minY = Infinity;
let maxY = -Infinity;
for (const r of recs) { minY = Math.min(minY, r.min.y); maxY = Math.max(maxY, r.max.y); }

// ------------------------------------------------------------------ materials
const isGlow = (c) => Math.hypot(c.a, c.b) > 30 && c.L > 70;
function classify(med) {
  const C = Math.hypot(med.a, med.b);
  const hue = (Math.atan2(med.b, med.a) * 180) / Math.PI;
  if (isGlow(med)) return 'glow';
  if (C > 24 && hue > 20 && hue < 90) return 'copper';
  if (med.L > 72 && C < 16) return 'ceramic';
  if (med.L >= 42) return 'steel';
  return 'navy';
}
// How far each material is spread, in L*, and how it wears.
const MAT = {
  navy: { mottle: 7, streak: 0, scratch: 5, edge: 6, scuff: 4, grime: 9 },
  steel: { mottle: 7, streak: 6, scratch: 6, edge: 8, scuff: 6, grime: 10 },
  copper: { mottle: 9, streak: 0, scratch: 5, edge: 9, scuff: 5, grime: 12 },
  ceramic: { mottle: 4, streak: 0, scratch: 0, edge: 3, scuff: 2, grime: 5 },
};
const mottle = blotch('mottle', 6);
const fine = valueNoise('fine', 2.5);
const streak = valueNoise('streak', 2, 10);
const wear = blotch('wear', 5);
const grime = blotch('grime', 8);
const scuff = valueNoise('scuff', 2.5);
const pits = blotch('pits', 3);
const tint = blotch('tint', 7);
const hueN = blotch('hue', 9);
const plane = (n, p) => {
  const ax = Math.abs(n.x);
  const ay = Math.abs(n.y);
  const az = Math.abs(n.z);
  if (ay >= ax && ay >= az) return [p.x + 37, p.z + 59];
  if (ax >= az) return [p.z + 71, -p.y];
  return [p.x + 37, -p.y];
};

// Per sheet texel: the base colour to paint (Lab sum), the lightness offset, how many faces wrote it.
const baseL = new Float32Array(W * H);
const baseA = new Float32Array(W * H);
const baseB = new Float32Array(W * H);
const dSum = new Float32Array(W * H);
const nSum = new Float32Array(W * H);
const keep = new Uint8Array(W * H);
const tally = {};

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
    const sheet = (i, j) => {
      const sx = Math.floor(layout.offset.x + U[0] * (i + 0.5) + V[0] * (j + 0.5));
      const sy = Math.floor(layout.offset.y + U[1] * (i + 0.5) + V[1] * (j + 0.5));
      return sx < 0 || sy < 0 || sx >= W || sy >= H ? -1 : sy * W + sx;
    };
    if (full) {
      for (let j = 0; j < fh; j++) for (let i = 0; i < fw; i++) { const k = sheet(i, j); if (k >= 0) keep[k] = 1; }
      continue;
    }
    const half = [size.x / 2, size.y / 2, size.z / 2];
    const depth = Math.abs(F.N[0]) * half[0] + Math.abs(F.N[1]) * half[1] + Math.abs(F.N[2]) * half[2];
    const at = (i, j) => {
      const l = {
        x: (F.R[0] * (i - fw / 2) + F.D[0] * (j - fh / 2) + F.N[0] * depth) * st.x,
        y: (F.R[1] * (i - fw / 2) + F.D[1] * (j - fh / 2) + F.N[1] * depth) * st.y,
        z: (F.R[2] * (i - fw / 2) + F.D[2] * (j - fh / 2) + F.N[2] * depth) * st.z,
      };
      const p = qrot(r.rot, l);
      return { x: r.centre.x + p.x, y: r.centre.y + p.y, z: r.centre.z + p.z };
    };
    const nrm = qrot(r.rot, { x: F.N[0] * Math.sign(st.x || 1), y: F.N[1] * Math.sign(st.y || 1), z: F.N[2] * Math.sign(st.z || 1) });
    const facing = nrm.y;
    const side = Math.abs(facing) < 0.5;
    const ys = [at(0, 0).y, at(fw, 0).y, at(0, fh).y, at(fw, fh).y];
    const yMid = (Math.max(...ys) + Math.min(...ys)) / 2;
    const ySpan = (Math.max(...ys) - Math.min(...ys)) / 2;
    const topIsJ0 = at(fw / 2, 0).y >= at(fw / 2, fh).y;

    // The face's current colour: median, and how busy it is (a design to keep).
    const Ls = [];
    const As = [];
    const Bs = [];
    let glowTexels = 0;
    for (let j = 0; j < fh; j++) for (let i = 0; i < fw; i++) {
      const k = sheet(i, j);
      if (k < 0 || !src[k * 4 + 3]) continue;
      const c = labAt(k);
      if (isGlow(c)) glowTexels++;
      Ls.push(c.L); As.push(c.a); Bs.push(c.b);
    }
    if (!Ls.length) continue;
    const med = (xs) => [...xs].sort((p, q) => p - q)[xs.length >> 1];
    const median = { L: med(Ls), a: med(As), b: med(Bs) };
    const inner = [];
    for (let j = 1; j < fh - 1; j++) for (let i = 1; i < fw - 1; i++) { const k = sheet(i, j); if (k >= 0 && src[k * 4 + 3]) inner.push(labAt(k).L); }
    const mean = inner.reduce((t, v) => t + v, 0) / Math.max(1, inner.length);
    const std = Math.sqrt(inner.reduce((t, v) => t + (v - mean) ** 2, 0) / Math.max(1, inner.length));
    let mat = classify(median);
    const busy = std > 7 || glowTexels > Ls.length * 0.15;
    if (busy && mat !== 'glow') mat = 'design';
    tally[mat] = (tally[mat] || 0) + 1;
    const M = MAT[mat];
    const big = fw >= 12 && fh >= 10;
    const faceSeed = `${r.node.name}:${face}`;
    const seamAt = big ? Math.round((side ? fw : fw) * (0.3 + 0.4 * cells(faceSeed, 1)(0, 0))) : -1;
    const rivetStart = big ? Math.round(fh * (0.15 + 0.5 * cells(faceSeed + 'r', 1)(0, 0))) : -1;
    const scratchCell = cells(faceSeed + 's', 5);

    for (let j = 0; j < fh; j++) for (let i = 0; i < fw; i++) {
      const k = sheet(i, j);
      if (k < 0 || !src[k * 4 + 3]) continue;
      const p = at(i + 0.5, j + 0.5);
      // ---- light (as the repaint script)
      let light = facing >= 0 ? 3 * facing : 6.5 * facing;
      if (side && ySpan > 0.5) light += 3.3 * ((p.y - yMid) / ySpan);
      const row = topIsJ0 ? j : fh - 1 - j;
      if (side && fh > 2) {
        if (row === 0) light += 3.6;
        else if (row === 1 && fh > 5) light += 1.2;
        else if (row === fh - 1) light -= 2.2;
        else if (row === fh - 2 && fh > 5) light -= 0.7;
      }
      const n = nrm;
      if (hit(b, { x: p.x + n.x * 0.6, y: p.y + n.y * 0.6, z: p.z + n.z * 0.6 })) light -= 8;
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
        light -= 14 * (got / all) ** 0.9;
      }
      let d = light * LIGHT;
      let base;
      if (mat === 'glow' || mat === 'design') {
        base = labAt(k); // keep the design, relight it
        if (mat === 'glow') { keep[k] = keep[k] || isGlow(base) ? 1 : 0; d *= 0.5; }
      } else {
        base = median;
        const [pa, pb] = plane(nrm, p);
        let m = (mottle(pa, pb) - 0.5) * 2 * M.mottle + (fine(pa + 50, pb) - 0.5) * 3;
        if (M.streak && side) m += (streak(pa, pb) - 0.5) * 2 * M.streak;
        const w = wear(pa + 400, pb);
        if (w > 0.62) m += (w - 0.62) * 2.6 * M.edge; // worn, lighter patches
        if (mat === 'copper' && pits(pa + 900, pb) > 0.68) m -= 5; // dents and tarnish
        // Edges: the top lit and worn, the sides scuffed here and there, never a frame all round.
        if (side) {
          if (row === 0) m += M.edge * 0.6;
          if ((i === 0 || i === fw - 1) && scuff(pa, pb) > 0.58) m += M.scuff;
        } else if (facing > 0.5 && (i === 0 || j === 0 || i === fw - 1 || j === fh - 1) && scuff(pa * 1.3, pb * 1.3) > 0.5) m += M.edge * 0.6;
        // Scratches: short diagonal strokes in some cells.
        if (M.scratch && fw >= 5 && fh >= 5) {
          const cx = Math.floor(i / 5);
          const cy = Math.floor(j / 5);
          const s = scratchCell(i, j);
          if (s > 0.72) {
            const ox = i - cx * 5;
            const oy = j - cy * 5;
            const dir = s > 0.86 ? 1 : -1;
            if ((dir > 0 ? ox === oy : ox === 4 - oy) && ox >= 1 && ox <= 3) m += M.scratch;
          }
        }
        // Large panels: one off-centre seam with a clump of rivets beside it.
        if (big && mat !== 'ceramic') {
          if (i === seamAt) m -= 10;
          else if (i === seamAt + 1) m += 3;
          if ((i === seamAt - 2 || i === seamAt + 3) && j >= rivetStart && j < rivetStart + 7 && (j - rivetStart) % 3 === 0) m += 9;
          if ((i === seamAt - 2 || i === seamAt + 3) && j >= rivetStart && j < rivetStart + 7 && (j - rivetStart) % 3 === 1) m -= 5;
        }
        const low = 1 - (p.y - minY) / Math.max(1, maxY - minY);
        m -= Math.max(0, grime(pa + 800, pb) - 0.48) * 2 * M.grime * (0.3 + low);
        d += m * DETAIL;
        // Colour moves a little across a surface too: saturation and hue, in soft patches.
        const cf = 1 + (tint(pa + 1200, pb) - 0.5) * 0.4;
        const hr = (hueN(pa + 1500, pb) - 0.5) * 0.25;
        const a2 = (median.a * Math.cos(hr) - median.b * Math.sin(hr)) * cf;
        const b2 = (median.a * Math.sin(hr) + median.b * Math.cos(hr)) * cf;
        base = { L: median.L, a: a2, b: b2 };
      }
      baseL[k] += base.L; baseA[k] += base.a; baseB[k] += base.b;
      dSum[k] += d;
      nSum[k] += 1;
    }
  }
}

// ------------------------------------------------------------------ compose, then fill the padding round each rectangle
const out = new Uint8Array(src);
const written = new Uint8Array(W * H);
for (let k = 0; k < W * H; k++) {
  if (!nSum[k] || !src[k * 4 + 3]) continue;
  written[k] = 1;
  if (keep[k]) continue;
  const n = nSum[k];
  const lab = shade({ L: baseL[k] / n, a: baseA[k] / n, b: baseB[k] / n }, dSum[k] / n);
  lab.L = Math.max(5, Math.min(95, lab.L));
  const [R, G, B] = lab2rgb(lab.L, lab.a, lab.b);
  out[k * 4] = R; out[k * 4 + 1] = G; out[k * 4 + 2] = B;
}
for (let pass = 0; pass < 2; pass++) {
  const next = new Uint8Array(written);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const k = y * W + x;
    if (written[k] || !src[k * 4 + 3]) continue;
    for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
      const q = (y + dy) * W + (x + dx);
      if (x + dx < 0 || y + dy < 0 || x + dx >= W || y + dy >= H || !written[q]) continue;
      out[k * 4] = out[q * 4]; out[k * 4 + 1] = out[q * 4 + 1]; out[k * 4 + 2] = out[q * 4 + 2];
      next[k] = 1;
      break;
    }
  }
  written.set(next);
}
fs.writeFileSync(outPath, encodePng(W, H, out));
console.log(JSON.stringify({ out: outPath, faces: tally, light: LIGHT }));
