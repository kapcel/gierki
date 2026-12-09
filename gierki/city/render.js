// Grafika izometryczna w stylu OpenTTD: teren ze zboczami, budynki, zakłady, pojazdy, nakładki.
import { N, NV, TW, TH, HZ, MAXH, SNOW, DX, DY, AX_X, AX_Y, IND, HOUSES, CARGO, VEH } from './data.js';
import {
  W, G, ti, tx, ty, inMap, corners, slope, hAt, objAt, indAt, roadMask, railMask, isWater, tileTop, gameNow, vehPos,
  coColor, capOf, hooks, kToI, parseK,
} from './world.js';

export const ZL = [0.25, 0.375, 0.5, 0.75, 1, 1.5, 2];
export const cam = { x: 0, y: 0, zi: 4 };
export const zoom = () => ZL[cam.zi];
export const view = { ov: {}, follow: null, night: true, names: true, frame: 0, fps: 0 };
const hw = TW / 2, hh = TH / 2;
let cv = null, g = null, T = 0, night = 0, lod = false, tiny = false;
const lights = [];

// ---------- pomocnicze ----------
const hash = (x, y) => { const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n); };
const smooth = (x, y, s) => { const fx = x / s, fy = y / s, ix = Math.floor(fx), iy = Math.floor(fy), u = fx - ix, v = fy - iy, a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1), su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v); return (a + (b - a) * su) * (1 - sv) + (c + (d - c) * su) * sv; };
export const P = (fx, fy, h) => ({ x: (fx - fy) * hw, y: (fx + fy) * hh - h * HZ });
const PS = (fx, fy) => P(fx, fy, hAt(fx, fy));
function poly(pts, fill, stroke, lw = 1) {
  g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]); g.closePath();
  if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); }
}
const shCache = new Map();
export function shade(hex, f) {
  const k = hex + f; let v = shCache.get(k); if (v) return v;
  const n = parseInt(hex.slice(1), 16), c = (s) => Math.max(0, Math.min(255, ((n >> s) & 255) * f)) | 0;
  v = `rgb(${c(16)},${c(8)},${c(0)})`; shCache.set(k, v); return v;
}
function box(p, m, h, col) {
  const b = [[p.x, p.y - hh + m / 2], [p.x + hw - m, p.y], [p.x, p.y + hh - m / 2], [p.x - hw + m, p.y]], t = b.map((q) => [q[0], q[1] - h]);
  if (!tiny) poly(b.map((q) => [q[0] + h * 0.3, q[1] + h * 0.1]), 'rgba(0,0,0,.2)');
  poly([b[3], b[2], t[2], t[3]], shade(col, 0.75), tiny ? null : '#0003');
  poly([b[2], b[1], t[1], t[2]], shade(col, 0.55), tiny ? null : '#0003');
  poly(t, shade(col, 1.08), tiny ? null : '#0003');
  return { b, t };
}
// mniejszy prostopadłościan przesunięty w obrębie kafla (u,v ∈ −0.5..0.5, sx/sy = rozmiar w polach)
function sbox(x, y, hb, u, v, sx, sy, h, col) {
  const c = [[u - sx / 2, v - sy / 2], [u + sx / 2, v - sy / 2], [u + sx / 2, v + sy / 2], [u - sx / 2, v + sy / 2]].map(([a, b]) => P(x + a, y + b, hb));
  const bb = c.map((q) => [q.x, q.y]), tt = bb.map((q) => [q[0], q[1] - h]);
  if (!tiny) poly(bb.map((q) => [q[0] + h * 0.3, q[1] + h * 0.1]), 'rgba(0,0,0,.18)');
  poly([bb[3], bb[2], tt[2], tt[3]], shade(col, 0.75), tiny ? null : '#0003');
  poly([bb[2], bb[1], tt[1], tt[2]], shade(col, 0.55), tiny ? null : '#0003');
  poly(tt, shade(col, 1.08), tiny ? null : '#0003');
  return { b: bb, t: tt };
}
const fp = (a, b, h, u, v) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u + h * v];
function windows(a, b, h, rows, cols, seed, col) {
  if (lod) return;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const u0 = (c + 0.25) / cols, u1 = (c + 0.75) / cols, v0 = 0.1 + (r + 0.2) / rows * 0.8, v1 = 0.1 + (r + 0.65) / rows * 0.8;
    const lit = night > 0.25 && hash(seed + r * 5, c + seed * 3) > 0.4;
    poly([fp(a, b, h, u0, v0), fp(a, b, h, u1, v0), fp(a, b, h, u1, v1), fp(a, b, h, u0, v1)], lit ? '#ffd86b' : (col || '#a9cfe0'));
  }
}
function roofHip(t, rc, peak) {
  const A = [(t[0][0] + t[2][0]) / 2, (t[0][1] + t[2][1]) / 2 - peak];
  poly([t[0], t[3], A], shade(rc, 0.95)); poly([t[1], t[0], A], shade(rc, 0.75)); poly([t[3], t[2], A], shade(rc, 0.85)); poly([t[2], t[1], A], shade(rc, 0.6));
  return A[1];
}
function cyl(cx, cy, r, h, col) {
  g.fillStyle = shade(col, 0.7); g.fillRect(cx - r, cy - h, r * 2, h);
  g.beginPath(); g.ellipse(cx, cy, r, r * 0.5, 0, 0, Math.PI); g.fill();
  g.fillStyle = shade(col, 0.92); g.fillRect(cx - r, cy - h, r * 0.8, h);
  g.fillStyle = shade(col, 1.1); g.beginPath(); g.ellipse(cx, cy - h, r, r * 0.5, 0, 0, 6.3); g.fill();
}
function smoke(cx, cy, k0, dark) {
  if (lod) return;
  for (let k = 0; k < 4; k++) { const a = (((T * 0.35 + k / 4 + k0) % 1) + 1) % 1; g.fillStyle = dark ? `rgba(90,90,90,${(1 - a) * 0.5})` : `rgba(225,225,225,${(1 - a) * 0.55})`; g.beginPath(); g.arc(cx + a * 14, cy - a * 30, 3 + a * 7, 0, 6.3); g.fill(); }
}
function chimney(cx, cy, dark, glow, active = true) {
  g.fillStyle = '#6d6a68'; g.fillRect(cx - 3, cy - 22, 6, 22); g.fillStyle = '#4a4846'; g.fillRect(cx - 3, cy - 22, 6, 3);
  if (glow && night > 0.2) lights.push([cx, cy - 22, 16]);
  if (active) smoke(cx, cy - 24, Math.abs(cx * 0.07) % 1, dark);
}
function heap(p, col, s = 1) {
  poly([[p.x - 16 * s, p.y + 6 * s], [p.x + 16 * s, p.y + 6 * s], [p.x + 2 * s, p.y - 10 * s]], shade(col, 0.85));
  poly([[p.x + 2 * s, p.y - 10 * s], [p.x + 16 * s, p.y + 6 * s], [p.x + 8 * s, p.y + 8 * s]], shade(col, 0.6));
}
function tree(px, py, s, kind) {
  if (!lod) { g.fillStyle = 'rgba(0,0,0,.18)'; g.beginPath(); g.ellipse(px + 3, py + 1, 8 * s, 3 * s, 0, 0, 6.3); g.fill(); }
  g.fillStyle = '#6b4a2f'; g.fillRect(px - 1.5 * s, py - 6 * s, 3 * s, 6 * s);
  if (kind >= 1) { const sn = kind === 2; for (let k = 0; k < 3; k++) { const w = (9 - k * 2) * s, by = py - (5 + k * 7) * s; poly([[px - w, by], [px + w, by], [px, by - 10 * s]], sn ? (k % 2 ? '#e8eef2' : '#cfdce4') : (k % 2 ? '#2f6b3a' : '#3b7d45')); } }
  else { g.fillStyle = '#3f8a3f'; g.beginPath(); g.arc(px, py - 12 * s, 8 * s, 0, 6.3); g.fill(); if (!lod) { g.fillStyle = '#58a652'; g.beginPath(); g.arc(px - 2 * s, py - 15 * s, 5 * s, 0, 6.3); g.fill(); } }
}

// ---------- kolory terenu ----------
const groundCol = new Array(N * N);
function computeGround(x, y) {
  const i = y * N + x, gr = W.G[i], c = corners(x, y), r = hash(x, y), lo = Math.min(...c), hi = Math.max(...c), avg = (c[0] + c[1] + c[2] + c[3]) / 4;
  const dx = (c[1] + c[2] - c[0] - c[3]) / 2, dy = (c[2] + c[3] - c[0] - c[1]) / 2, f = 1 + 0.11 * dx + 0.05 * dy;
  let h, s, l;
  if (gr === G.WATER) { const near = [0, 1, 2, 3].some((d) => inMap(x + DX[d], y + DY[d]) && !isWater(x + DX[d], y + DY[d])); h = 204; s = 55; l = near ? 44 : 37 + r * 3; return (groundCol[i] = `hsl(${h},${s}%,${l}%)`); }
  if (lo >= SNOW || (hi >= SNOW + 1 && r > 0.4)) { h = 205; s = 18; l = 86 + r * 6; }
  else if (gr === G.FOREST) { h = 100 + r * 12; s = 34; l = 26 + r * 5; }
  else if (gr === G.SAND) { h = 44 + r * 6; s = 46; l = 64 + r * 6; }
  else if (gr === G.ROCK) { h = 32; s = 7; l = 47 + r * 8; }
  else if (gr === G.FARM) { h = 34 + r * 8; s = 42; l = 38 + r * 5; }
  else { const r2 = smooth(x, y, 9); h = 82 + r2 * 18 + r * 3 - avg * 1.2; s = 36 + r2 * 10; l = 36 + r * 2.5 + r2 * 6 + avg * 0.5; }
  return (groundCol[i] = `hsl(${h | 0},${s | 0}%,${Math.max(8, Math.min(96, l * f)) | 0}%)`);
}
const gcol = (x, y) => groundCol[y * N + x] || computeGround(x, y);

// ---------- unieważnianie (zmiany mapy) ----------
const CH = 16, NCH = N / CH;
const chunks = new Map();
let frameNo = 0;
function dirtyChunkOf(x, y) { for (const zi of [0, 1, 2]) { const c = chunks.get(zi + ':' + ((x / CH) | 0) + ':' + ((y / CH) | 0)); if (c) c.dirty = true; } }
hooks.tile = (i) => { const x = tx(i), y = ty(i); for (let d = -1; d <= 1; d++) { dirtyChunkOf(Math.max(0, Math.min(N - 1, x + d)), y); dirtyChunkOf(x, Math.max(0, Math.min(N - 1, y + d))); } };
// zmiana wierzchołka (vertex=true) dotyka 4 kafli wokół; zmiana gruntu — kafla i sąsiadów (linia brzegu)
hooks.map = (x, y, vertex) => {
  const list = vertex ? [[x - 1, y - 1], [x, y - 1], [x - 1, y], [x, y]] : [[x, y]];
  for (const [a, b] of list) for (const [cx, cy] of [[a, b], [a - 1, b], [a + 1, b], [a, b - 1], [a, b + 1]]) if (inMap(cx, cy)) { groundCol[cy * N + cx] = undefined; dirtyChunkOf(cx, cy); }
};

// ---------- kafel ----------
function tileBase(x, y) {
  const c = corners(x, y), px = (x - y) * hw, py = (x + y) * hh;
  return [[px, py - hh - c[0] * HZ], [px + hw, py - c[1] * HZ], [px, py + hh - c[2] * HZ], [px - hw, py - c[3] * HZ]];
}
function drawGround(x, y) {
  const q = tileBase(x, y), i = y * N + x, gr = W.G[i];
  poly(q, gcol(x, y), !lod && cam.zi >= 5 ? 'rgba(0,0,0,.05)' : null);
  if (gr === G.WATER) {
    if (!lod && Math.sin(T * 1.6 + x * 0.9 + y * 0.6) > 0.8) { const p = P(x, y, 0); g.strokeStyle = '#ffffff55'; g.lineWidth = 1; g.beginPath(); g.moveTo(p.x - 6, p.y - 1); g.lineTo(p.x + 6, p.y - 1); g.stroke(); }
    if (!tiny) for (const [d, a, b] of [[0, 1, 2], [1, 2, 3], [2, 3, 0], [3, 0, 1]]) if (inMap(x + DX[d], y + DY[d]) && !isWater(x + DX[d], y + DY[d])) { g.strokeStyle = 'rgba(255,255,255,.45)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(q[a][0], q[a][1]); g.lineTo(q[b][0], q[b][1]); g.stroke(); }
  } else if (gr === G.FARM && !tiny) {
    const col = ['#d9c04a', '#8fbf4a', '#c9a044'][(hash(x >> 2, y >> 2) * 3) | 0];
    g.strokeStyle = col; g.lineWidth = lod ? 2 : 1.6;
    for (let k = 1; k < 6; k++) { const u = k / 6, a = fp(q[3], q[0], 0, u, 0), b = fp(q[2], q[1], 0, u, 0); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); }
  } else if (gr === G.ROCK && !lod) {
    const p = PS(x, y); g.fillStyle = '#8a8f94'; for (let k = 0; k < 3; k++) { const r = hash(x + k, y * 3 + k); g.beginPath(); g.ellipse(p.x - 14 + r * 26, p.y - 4 + hash(y + k, x) * 8, 4 + r * 3, 2 + r * 2, 0, 0, 6.3); g.fill(); }
  }
  // krawędź mapy
  if (x === N - 1 || y === N - 1) {
    const bot = 2 * HZ + 6;
    if (x === N - 1) poly([q[1], q[2], [q[2][0], (x + y + 1) * hh + bot], [q[1][0], (x + y) * hh + bot]], '#5a4330');
    if (y === N - 1) poly([q[2], q[3], [q[3][0], (x + y) * hh + bot], [q[2][0], (x + y + 1) * hh + bot]], '#6e5440');
  }
}
function drawTrees(x, y) {
  const gr = W.G[y * N + x]; if (gr !== G.FOREST && gr !== G.TREES) return;
  const h = hAt(x, y), snow = h >= SNOW - 0.5, high = h >= SNOW - 3;
  const pts = gr === G.FOREST ? [[-0.22, -0.12], [0.2, -0.18], [-0.05, 0.18], [0.24, 0.2]] : [[0.05 * hash(x, y), 0]];
  for (let k = 0; k < (lod ? Math.min(2, pts.length) : pts.length); k++) {
    const [u, v] = pts[k], p = P(x + u, y + v, hAt(x + u, y + v)), r = hash(x + k, y - k);
    tree(p.x, p.y, 0.75 + r * 0.45, snow ? 2 : high || r > 0.6 ? 1 : 0);
  }
}
// ---------- drogi i tory ----------
function segs(x, y, mask, lift) {
  const c = P(x, y, hAt(x, y) + lift), out = [];
  for (let d = 0; d < 4; d++) if (mask >> d & 1) { const fx = x + DX[d] * 0.5, fy = y + DY[d] * 0.5; out.push([P(fx, fy, (lift ? 0 : hAt(fx, fy)) + lift), d]); }
  return { c, out };
}
function road(x, y, mask, lift = 0, town = false) {
  const { c, out } = segs(x, y, mask, lift);
  const line = () => { g.beginPath(); if (!out.length) { g.moveTo(c.x - 4, c.y); g.lineTo(c.x + 4, c.y); } for (const [q] of out) { g.moveTo(c.x, c.y); g.lineTo(q.x, q.y); } };
  g.lineCap = 'butt'; g.strokeStyle = '#4b4f55'; g.lineWidth = 14; line(); g.stroke();
  g.fillStyle = '#4b4f55'; g.beginPath(); g.ellipse(c.x, c.y, 7, 4, 0, 0, 6.3); g.fill();
  if (lod) return;
  g.strokeStyle = '#e9d36a'; g.lineWidth = 1.2; g.setLineDash([4, 4]); line(); g.stroke(); g.setLineDash([]);
  if (town && !lift && hash(x, y + 77) > 0.85) { g.strokeStyle = '#333'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(c.x - 12, c.y + 2); g.lineTo(c.x - 12, c.y - 16); g.stroke(); g.fillStyle = '#ffe9a0'; g.fillRect(c.x - 14, c.y - 18, 4, 3); if (night > 0.2) lights.push([c.x - 12, c.y - 16, 22]); }
}
function rail(x, y, mask, lift = 0) {
  const { c, out } = segs(x, y, mask, lift);
  g.lineCap = 'butt';
  g.strokeStyle = '#7f7563'; g.lineWidth = 13; g.beginPath(); for (const [q] of out) { g.moveTo(c.x, c.y); g.lineTo(q.x, q.y); } g.stroke();
  g.fillStyle = '#7f7563'; g.beginPath(); g.ellipse(c.x, c.y, 6.5, 3.5, 0, 0, 6.3); g.fill();
  if (!tiny) { g.strokeStyle = '#5a4630'; g.lineWidth = 10; g.setLineDash([2, 4]); g.beginPath(); for (const [q] of out) { g.moveTo(c.x, c.y); g.lineTo(q.x, q.y); } g.stroke(); g.setLineDash([]); }
  for (const s of [-1, 1]) {
    g.beginPath();
    for (const [, d] of out) {
      const ox = -DY[d] * 0.1 * s, oy = DX[d] * 0.1 * s, fx = x + DX[d] * 0.5 + ox, fy = y + DY[d] * 0.5 + oy;
      const a = P(x + ox, y + oy, (lift ? 0 : hAt(x + ox, y + oy)) + lift), b = P(fx, fy, (lift ? 0 : hAt(fx, fy)) + lift);
      g.moveTo(a.x, a.y); g.lineTo(b.x, b.y);
    }
    g.lineWidth = 2.2; g.strokeStyle = '#4a4a4a'; g.stroke(); if (!lod) { g.lineWidth = 1; g.strokeStyle = '#dcdcdc'; g.stroke(); }
  }
}
function bridgePillars(x, y, o) {
  const p = P(x, y, 0), L = 0.9 * HZ;
  g.fillStyle = '#6b6258'; g.fillRect(p.x - 3, p.y - L, 6, L + 6); g.fillStyle = '#4f4840'; g.fillRect(p.x, p.y - L, 3, L + 6);
  const ax = o.m === AX_X;
  poly([[p.x, p.y - hh + 6 - L], [p.x + hw - 12, p.y - L], [p.x, p.y + hh - 6 - L], [p.x - hw + 12, p.y - L]], '#8a7f72');
  if (o.t === 'r') road(x, y, o.m, 0.9); else rail(x, y, o.m, 0.9);
  g.strokeStyle = '#c9c0b0'; g.lineWidth = 1.5;
  for (const s of [-1, 1]) { const a = ax ? P(x - 0.5, y + 0.36 * s, 0.9) : P(x + 0.36 * s, y - 0.5, 0.9), b = ax ? P(x + 0.5, y + 0.36 * s, 0.9) : P(x + 0.36 * s, y + 0.5, 0.9); g.beginPath(); g.moveTo(a.x, a.y - 5); g.lineTo(b.x, b.y - 5); g.stroke(); }
}
function foundation(x, y, hb) {
  const q = tileBase(x, y), px = (x - y) * hw, py = (x + y) * hh;
  const top = [[px, py - hh - hb * HZ], [px + hw, py - hb * HZ], [px, py + hh - hb * HZ], [px - hw, py - hb * HZ]];
  poly([q[3], q[2], top[2], top[3]], '#8a7660'); poly([q[2], q[1], top[1], top[2]], '#6e5c48');
  poly(top, gcol(x, y));
}
// ---------- budynki miejskie ----------
const HOUSE_COL = ['#e8c9a0', '#e0a368', '#c9d6a3', '#d98f8f', '#d8c8b0'], ROOF_COL = ['#a8402f', '#6b4a3a', '#3f5a78', '#7a3a2a'];
function house(p, x, y, k) {
  const r = hash(x, y);
  switch (k) {
    case 0: { const h = 14 + (r > 0.6 ? 8 : 0), { t } = box(p, 12, h, HOUSE_COL[(r * 5) | 0]); const top = roofHip(t, ROOF_COL[(hash(y, x) * 4) | 0], 11); windows(t[3], t[2], h, 1, 2, x + y); windows(t[2], t[1], h, 1, 2, x * y); return top; }
    case 1: { const h = 20, col = HOUSE_COL[(r * 5) | 0], { t } = box(p, 6, h, col); const top = roofHip(t, ROOF_COL[(r * 4) | 0], 8); windows(t[3], t[2], h, 2, 4, x + y); windows(t[2], t[1], h, 2, 2, x * y); return top; }
    case 2: { const h = 36 + ((r * 10) | 0), col = ['#c98b6b', '#b5a48a', '#d9c6a5', '#a3b5bd'][(r * 4) | 0], { t } = box(p, 7, h, col); poly(t.map((q) => [p.x + (q[0] - p.x) * 0.82, q[1] + (((t[0][1] + t[2][1]) / 2) - q[1]) * 0.18]), shade(col, 0.8)); windows(t[3], t[2], h, 4, 3, x + y); windows(t[2], t[1], h, 4, 3, x * y + 7); return t[0][1]; }
    case 3: { const h = 52 + ((r * 14) | 0), col = ['#8fa3b5', '#9fb0a0', '#b0a8c0'][(r * 3) | 0], { t } = box(p, 8, h, col); windows(t[3], t[2], h, 6, 4, x + y, '#bcd8e6'); windows(t[2], t[1], h, 6, 3, x * y + 3, '#a8c8d8'); return t[0][1]; }
    case 4: { const h = 86 + ((r * 34) | 0), col = ['#5f86a8', '#7d8fa3', '#4f6f7f'][(r * 3) | 0], { t } = box(p, 9, h, col); windows(t[3], t[2], h, 10, 3, x + y, '#9cc6dc'); windows(t[2], t[1], h, 10, 3, x * y + 3, '#86b2c8'); const cx = (t[0][0] + t[2][0]) / 2, cy = (t[0][1] + t[2][1]) / 2; g.strokeStyle = '#ccc'; g.lineWidth = 1; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx, cy - 14); g.stroke(); if ((T * 2 | 0) % 2) { g.fillStyle = '#ff4040'; g.fillRect(cx - 1, cy - 16, 2, 2); } return cy - 16; }
    case 5: { const h = 18, { t } = box(p, 6, h, '#6aa9cf'); for (let s = 0; s < 6; s++) poly([fp(t[2], t[1], h, s / 6, 0.45), fp(t[2], t[1], h, (s + 1) / 6, 0.45), fp(t[2], t[1], h, (s + 1) / 6, 0.62), fp(t[2], t[1], h, s / 6, 0.62)], s % 2 ? '#f4efe2' : '#c94c4c'); windows(t[3], t[2], h, 1, 3, x + y); if (night > 0.3) lights.push([p.x + 8, p.y - 4, 14]); return t[0][1]; }
    case 6: { g.fillStyle = '#555'; for (const s of [-1, 1]) g.fillRect(p.x + s * 12 - 1, p.y - 18, 2, 18); const roof = [[p.x, p.y - hh - 16], [p.x + hw - 8, p.y - 18], [p.x, p.y + hh - 22], [p.x - hw + 8, p.y - 18]]; poly(roof, '#e84a2a'); for (const s of [-1, 1]) sbox(x, y, hAt(x, y), s * 0.15, 0.1, 0.08, 0.08, 8, '#ddd'); if (night > 0.2) lights.push([p.x, p.y - 12, 20]); return p.y - 30; }
    case 7: { const { t } = box(p, 10, 22, '#d8d0c0'); const top = roofHip(t, '#5a4a3a', 10); const s = sbox(x, y, hAt(x, y) + 0, -0.22, -0.22, 0.22, 0.22, 46, '#cfc6b4'); const cx = (s.t[0][0] + s.t[2][0]) / 2, cy = (s.t[0][1] + s.t[2][1]) / 2; poly([[cx - 6, cy], [cx + 6, cy], [cx, cy - 20]], '#4a5a6a'); g.fillStyle = '#ffd34a'; g.fillRect(cx - 0.5, cy - 26, 1, 6); return Math.min(top, cy - 26); }
  }
  return p.y - 20;
}
function townhall(p, x, y) {
  const { t } = box(p, 6, 26, '#e6dcc3'); windows(t[3], t[2], 26, 2, 4, x + y);
  const cx = (t[0][0] + t[2][0]) / 2, cy = (t[0][1] + t[2][1]) / 2, tb = box({ x: cx, y: cy + 2 }, 22, 22, '#d8ccb0').t, top = roofHip(tb, '#3f6e5a', 14);
  g.fillStyle = '#fff'; g.beginPath(); g.arc(cx - 3, cy - 12, 3, 0, 6.3); g.fill();
  return top;
}
function hqB(p, x, y, o) {
  const col = coColor(o), h = 58, { t } = box(p, 6, h, '#d8d4cc');
  windows(t[3], t[2], h, 6, 3, x + y, '#8fb6c9'); windows(t[2], t[1], h, 6, 3, x * y, '#7aa0b3');
  poly(t, col); poly([fp(t[3], t[2], h, 0.2, 0.02), fp(t[3], t[2], h, 0.8, 0.02), fp(t[3], t[2], h, 0.8, 0.14), fp(t[3], t[2], h, 0.2, 0.14)], col);
  return t[0][1];
}
function flag(px, topY, owner) { g.strokeStyle = '#ddd'; g.lineWidth = 1; g.beginPath(); g.moveTo(px, topY); g.lineTo(px, topY - 12); g.stroke(); poly([[px, topY - 12], [px + 8, topY - 9], [px, topY - 6]], coColor(owner)); }
// ---------- stacje, zajezdnie ----------
function stationTile(x, y, o, hb) {
  const p = P(x, y, hb), oc = coColor(o.o);
  if (o.k === 'road') {
    road(x, y, o.a ? AX_Y : AX_X);
    const s = o.a ? 1 : -1, sh = sbox(x, y, hb, o.a ? 0.36 : 0, o.a ? 0 : 0.36, o.a ? 0.18 : 0.7, o.a ? 0.7 : 0.18, 11, '#9fc5d8');
    poly(sh.t, shade(oc, 1));
    const sg = P(x + (o.a ? -0.38 : 0.3), y + (o.a ? 0.3 : -0.38), hb); g.fillStyle = '#555'; g.fillRect(sg.x, sg.y - 18, 1.5, 18); g.fillStyle = oc; g.fillRect(sg.x - 3, sg.y - 22, 8, 6);
    return p.y - 24;
  }
  if (o.k === 'rail') {
    poly(tileBase(x, y), '#b9b2a0');
    rail(x, y, o.a ? AX_Y : AX_X);
    const ax = !o.a;
    for (const s of [-1, 1]) sbox(x, y, hb, ax ? 0 : 0.37 * s, ax ? 0.37 * s : 0, ax ? 1 : 0.2, ax ? 0.2 : 1, 4, '#ddd5c0');
    if (lod && tiny) return p.y - 10;
    const roof = (ax ? [[x - 0.45, y - 0.42], [x + 0.45, y - 0.42], [x + 0.45, y + 0.42], [x - 0.45, y + 0.42]] : [[x - 0.42, y - 0.45], [x + 0.42, y - 0.45], [x + 0.42, y + 0.45], [x - 0.42, y + 0.45]]).map(([a, b]) => { const s = P(a, b, hb); return [s.x, s.y - 22]; });
    g.strokeStyle = '#555'; g.lineWidth = 1.5; for (const r of roof) { g.beginPath(); g.moveTo(r[0], r[1]); g.lineTo(r[0], r[1] + 17); g.stroke(); }
    poly(roof, shade(oc, 0.85), '#0005');
    if (night > 0.2) lights.push([p.x, p.y - 18, 20]);
    return p.y - 24;
  }
  if (o.k === 'dock') {
    poly(tileBase(x, y), '#8b6a43');
    const w = P(x + DX[o.d] * 0.75, y + DY[o.d] * 0.75, 0.2);
    g.strokeStyle = '#6a4f30'; g.lineWidth = 6; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(w.x, w.y); g.stroke();
    const cx = p.x - 8, cy = p.y - 2;
    g.strokeStyle = '#e0a12a'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx, cy - 30); g.lineTo(cx + 22, cy - 26); g.stroke();
    g.strokeStyle = '#333'; g.lineWidth = 1; g.beginPath(); g.moveTo(cx + 20, cy - 26); g.lineTo(cx + 20, cy - 14 + Math.sin(T) * 4); g.stroke();
    sbox(x, y, hb, 0.15, 0.15, 0.3, 0.3, 8, '#c0392b'); sbox(x, y, hb, -0.05, 0.25, 0.25, 0.25, 8, oc);
    return cy - 32;
  }
  if (o.k === 'air') {
    const part = o.p || 0;
    poly(tileBase(x, y), part < 3 ? '#6a6e72' : '#9a9e94');
    if (part < 3) { const a = P(x - 0.5, y, hb), b = P(x + 0.5, y, hb); g.strokeStyle = '#fff'; g.lineWidth = 2; g.setLineDash([6, 6]); g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); g.setLineDash([]); if (night > 0.2) lights.push([a.x, a.y, 6]); return p.y; }
    if (part === 5) { const s = sbox(x, y, hb, 0, 0, 0.3, 0.3, 34, '#d8d4cc'); const cx = (s.t[0][0] + s.t[2][0]) / 2, cy = (s.t[0][1] + s.t[2][1]) / 2; sbox(x, y, hb + 34 / HZ, 0, 0, 0.42, 0.42, 8, '#6ab0d8'); if (night > 0.2) lights.push([cx, cy - 10, 18]); return cy - 12; }
    if (part === 6 || part === 7) { const s = sbox(x, y, hb, 0, 0, 0.86, 0.7, 18, '#e4e0d6'); windows(s.t[3], s.t[2], 18, 1, 5, x + y, '#7ab0d0'); poly(s.t, shade(oc, 0.9)); return s.t[0][1]; }
    if (part === 8) { const s = sbox(x, y, hb, 0, 0, 0.9, 0.8, 22, '#a8acb0'); poly([fp(s.t[3], s.t[2], 22, 0.15, 0.2), fp(s.t[3], s.t[2], 22, 0.85, 0.2), fp(s.t[3], s.t[2], 22, 0.85, 1), fp(s.t[3], s.t[2], 22, 0.15, 1)], '#4a4e52'); poly(s.t, shade(oc, 0.8)); return s.t[0][1]; }
    return p.y;
  }
  return p.y;
}
function depot(x, y, o, hb) {
  const p = P(x, y, hb), oc = coColor(o.o);
  if (o.k === 'ship') { const s = sbox(x, y, 0.3, 0, 0, 0.8, 0.8, 16, '#8a8e94'); poly(s.t, shade(oc, 0.85)); return s.t[0][1]; }
  if (o.k === 'road') road(x, y, 1 << o.d); else rail(x, y, 1 << o.d);
  const { t } = box(p, 10, 20, '#c8bca8');
  poly(t, shade(oc, 0.9));
  const face = [[3, 2], [2, 1], [1, 0], [0, 3]][o.d] || [2, 1];      // ściana z bramą w stronę wyjazdu
  const a = t[face[0]], b = t[face[1]];
  if (o.d < 2) poly([fp(a, b, 20, 0.25, 0.35), fp(a, b, 20, 0.75, 0.35), fp(a, b, 20, 0.75, 1), fp(a, b, 20, 0.25, 1)], '#3a3026');
  return t[0][1];
}
// ---------- zakłady ----------
function industryTile(x, y, d, hb) {
  const T0 = IND[d.t], i = x - d.x, j = y - d.y, p = P(x, y, hb), active = Object.values(d.lm || {}).some((v) => v > 0) || Object.values(d.s || {}).some((v) => v > 0) || !!T0.out;
  const col = T0.col;
  poly(tileBase(x, y), d.t === 'forest' ? '#3a5a2a' : d.t === 'farm' ? '#8a6a3a' : '#7a7468');
  switch (d.t) {
    case 'coal': case 'ore': {
      const dark = d.t === 'coal' ? '#2a2a2e' : '#8a4e33';
      if (i === 0 && j === 0) { const { t } = box(p, 10, 10, d.t === 'coal' ? '#4a4a4a' : '#6e5a48'); const cx = p.x, cy = p.y - 10; g.strokeStyle = '#3b2f25'; g.lineWidth = 2; g.beginPath(); g.moveTo(cx - 8, cy + 2); g.lineTo(cx, cy - 26); g.lineTo(cx + 8, cy + 2); g.moveTo(cx - 4, cy - 10); g.lineTo(cx + 4, cy - 10); g.stroke(); g.beginPath(); g.arc(cx, cy - 28, 5, 0, 6.3); g.stroke(); const a = T * 2; g.beginPath(); g.moveTo(cx - Math.cos(a) * 5, cy - 28 - Math.sin(a) * 5); g.lineTo(cx + Math.cos(a) * 5, cy - 28 + Math.sin(a) * 5); g.stroke(); return cy - 34; }
      if (i === 1 && j === 0) { const { t } = box(p, 8, 18, '#8a7a6a'); roofHip(t, '#5a4a3a', 6); chimney(p.x + 6, p.y - 6, true, false, active); return t[0][1] - 20; }
      heap(p, dark, 1 + 0.2 * hash(x, y)); if (!lod && i === 1) { g.strokeStyle = '#555'; g.lineWidth = 3; g.beginPath(); g.moveTo(p.x - 18, p.y - 2); g.lineTo(p.x + 6, p.y - 22); g.stroke(); }
      return p.y - 14;
    }
    case 'forest': {
      const r = hash(x, y);
      if (i === 1 && j === 1) { const { t } = box(p, 16, 12, '#8b5a2b'); roofHip(t, '#5a3a1a', 6); for (let k = 0; k < 6; k++) { const cx = p.x + 10 + (k % 3) * 5, cy = p.y + 6 - (k > 2 ? 5 : 0); g.fillStyle = '#8b5a2b'; g.beginPath(); g.arc(cx, cy, 3, 0, 6.3); g.fill(); g.fillStyle = '#d9b27c'; g.beginPath(); g.arc(cx, cy, 1.4, 0, 6.3); g.fill(); } return t[0][1]; }
      for (const [u, v] of [[-0.25, -0.1], [0.15, -0.25], [0.2, 0.15], [-0.1, 0.25]]) { const q = P(x + u, y + v, hb); tree(q.x, q.y, 0.85 + r * 0.3, 1); }
      return p.y - 28;
    }
    case 'farm': {
      if (i === 0 && j === 0) { const { t } = box(p, 10, 16, '#b23b2e'); roofHip(t, '#5a2a22', 10); return t[0][1] - 10; }
      if (i === 1 && j === 0) { cyl(p.x - 4, p.y + 2, 6, 26, '#c8ccd0'); cyl(p.x + 9, p.y + 6, 5, 20, '#b8bcc0'); return p.y - 30; }
      poly([[p.x, p.y - hh + 4], [p.x + hw - 6, p.y], [p.x, p.y + hh - 4], [p.x - hw + 6, p.y]], '#a08050', '#e8e0c8');
      if (!lod) for (let k = 0; k < 3; k++) { const ax = p.x - 12 + hash(x + k, y) * 24 + Math.sin(T * 0.5 + k) * 2, ay = p.y - 3 + hash(y, x + k) * 8; g.fillStyle = (i + k) % 2 ? '#f2f2f2' : '#6a4a30'; g.beginPath(); g.ellipse(ax, ay, 4, 2.4, 0, 0, 6.3); g.fill(); g.fillRect(ax + 3, ay - 3, 2, 2); }
      return p.y - 8;
    }
    case 'oil': {
      g.fillStyle = '#3a3348'; g.fillRect(p.x - 2, p.y - 12, 4, 12);
      const a = Math.sin(T * 2 + i + j * 2) * 0.35;
      g.save(); g.translate(p.x, p.y - 14); g.rotate(a); g.fillStyle = '#d24b4b'; g.fillRect(-14, -3, 28, 5); g.fillStyle = '#333'; g.fillRect(10, -6, 6, 10); g.restore();
      g.fillStyle = '#555'; g.fillRect(p.x - 14, p.y - 8 + a * 10, 2, 10);
      if (i === 1 && j === 1) cyl(p.x + 10, p.y + 6, 6, 12, '#8a8494');
      return p.y - 22;
    }
    case 'power': {
      if (i === 0 && j === 0) { const cx = p.x, cy = p.y + 6, h = 40; g.fillStyle = '#9aa0a6'; g.beginPath(); g.moveTo(cx - 16, cy); g.quadraticCurveTo(cx - 7, cy - h / 2, cx - 11, cy - h); g.lineTo(cx + 11, cy - h); g.quadraticCurveTo(cx + 7, cy - h / 2, cx + 16, cy); g.closePath(); g.fill(); g.fillStyle = '#c5cace'; g.beginPath(); g.moveTo(cx - 16, cy); g.quadraticCurveTo(cx - 7, cy - h / 2, cx - 11, cy - h); g.lineTo(cx - 3, cy - h); g.quadraticCurveTo(cx - 2, cy - h / 2, cx - 5, cy); g.closePath(); g.fill(); g.fillStyle = '#6c7176'; g.beginPath(); g.ellipse(cx, cy - h, 11, 3.5, 0, 0, 6.3); g.fill(); if (active && !lod) for (let k = 0; k < 3; k++) { const a = (T * 0.25 + k / 3) % 1; g.fillStyle = `rgba(240,240,240,${(1 - a) * 0.6})`; g.beginPath(); g.arc(cx + a * 10, cy - h - 4 - a * 26, 6 + a * 9, 0, 6.3); g.fill(); } return cy - h - 10; }
      if (i === 1 && j === 0) { const { t } = box(p, 6, 22, '#7d6b5a'); windows(t[3], t[2], 22, 1, 3, x + y); chimney(p.x + 8, p.y - 10, true, true, (d.lci || {}).coal > 0); return t[0][1] - 24; }
      if (i === 0 && j === 1) { heap(p, '#2a2a2e', 1.1); return p.y - 12; }
      g.strokeStyle = '#888'; g.lineWidth = 1.5; for (let k = -1; k <= 1; k++) { g.beginPath(); g.moveTo(p.x + k * 10, p.y + 4); g.lineTo(p.x + k * 10, p.y - 24); g.stroke(); } g.beginPath(); g.moveTo(p.x - 14, p.y - 20); g.lineTo(p.x + 14, p.y - 20); g.stroke();
      return p.y - 26;
    }
    case 'steel': {
      if (i === 1 && j === 0) { const { t } = box(p, 4, 30, '#7b8794'); poly([fp(t[2], t[1], 30, 0.2, 0.6), fp(t[2], t[1], 30, 0.8, 0.6), fp(t[2], t[1], 30, 0.8, 1), fp(t[2], t[1], 30, 0.2, 1)], active ? '#e8742c' : '#5a4a3a'); if (active && night > 0.2) lights.push([p.x + 8, p.y - 6, 18]); chimney(p.x - 6, p.y - 22, true, true, active); chimney(p.x + 8, p.y - 26, true, true, active); return t[0][1] - 26; }
      if (j === 0) { const { t } = box(p, 6, 24, '#6b7480'); windows(t[3], t[2], 24, 1, 3, x + y); return t[0][1]; }
      heap(p, i === 0 ? '#8a4e33' : '#2a2a2e', 0.9); return p.y - 12;
    }
    case 'saw': {
      if (i === 0 && j === 0) { const { t } = box(p, 6, 16, '#a67c52'); roofHip(t, '#7a5638', 8); return t[0][1] - 8; }
      for (let k = 0; k < 6; k++) { const cx = p.x - 8 + (k % 3) * 6, cy = p.y + 2 - (k > 2 ? 5 : 0); g.fillStyle = '#8b5a2b'; g.beginPath(); g.arc(cx, cy, 3, 0, 6.3); g.fill(); g.fillStyle = '#d9b27c'; g.beginPath(); g.arc(cx, cy, 1.4, 0, 6.3); g.fill(); }
      if (i === 1) sbox(x, y, hb, 0.2, 0.1, 0.3, 0.4, 6, '#e0c090');
      return p.y - 10;
    }
    case 'ref': {
      if (i === 1 && j === 0) { g.strokeStyle = '#9aa0a6'; g.lineWidth = 4; g.beginPath(); g.moveTo(p.x - 6, p.y + 2); g.lineTo(p.x - 6, p.y - 40); g.moveTo(p.x + 6, p.y + 4); g.lineTo(p.x + 6, p.y - 30); g.stroke(); if (active) { g.fillStyle = `rgba(255,${150 + Math.sin(T * 9) * 60 | 0},40,.9)`; g.beginPath(); g.ellipse(p.x - 6, p.y - 44, 3, 6, 0, 0, 6.3); g.fill(); if (night > 0.2) lights.push([p.x - 6, p.y - 44, 20]); } return p.y - 50; }
      cyl(p.x - 6, p.y + 2, 9, 14 + 6 * hash(x, y), '#d8d4cc'); cyl(p.x + 10, p.y + 8, 7, 12, '#c8c4bc'); return p.y - 22;
    }
    case 'food': {
      if (i === 0 && j === 0) { const { t } = box(p, 8, 18, '#e6e1d3'); windows(t[3], t[2], 18, 1, 3, x + y); poly([fp(t[3], t[2], 18, 0.1, 0.1), fp(t[3], t[2], 18, 0.9, 0.1), fp(t[3], t[2], 18, 0.9, 0.35), fp(t[3], t[2], 18, 0.1, 0.35)], '#3d8b4a'); return t[0][1]; }
      if (i === 1 && j === 0) { cyl(p.x - 4, p.y, 6, 22, '#d5d9de'); cyl(p.x + 9, p.y + 5, 6, 22, '#c8ccd0'); return p.y - 26; }
      const { t } = box(p, 10, 12, '#d8d0c0'); chimney(p.x + 6, p.y - 8, false, false, active); return t[0][1] - 20;
    }
    case 'fact': {
      const { t } = box(p, 4, 22, '#b8555c');
      if (!lod) for (let k = 0; k < 3; k++) poly([fp(t[3], t[0], 0, k / 3, 0), fp(t[3], t[0], 0, (k + 0.5) / 3, 0), [fp(t[3], t[0], 0, (k + 0.5) / 3, 0)[0], fp(t[3], t[0], 0, (k + 0.5) / 3, 0)[1] - 8]], '#8a3a40');
      windows(t[3], t[2], 22, 1, 3, x + y);
      if (i === 1 && j === 0) { chimney(p.x - 6, p.y - 16, false, false, active); chimney(p.x + 6, p.y - 20, false, false, active); }
      return t[0][1] - (i === 1 && j === 0 ? 24 : 0);
    }
  }
  box(p, 8, 14, col); return p.y - 14;
}
// ---------- kafel z obiektem ----------
function drawTile(x, y) {
  drawGround(x, y);
  const i = y * N + x, o = W.obj.get(i), ind = W.occ.get(i);
  if (ind) { const d = W.ind[ind]; if (d) { const hb = tileTop(x, y); if (slope(x, y).s) foundation(x, y, hb); industryTile(x, y, d, hb); } return; }
  if (!o) { drawTrees(x, y); return; }
  if (o.b) { bridgePillars(x, y, o); return; }
  const hb = tileTop(x, y);
  switch (o.t) {
    case 'r': road(x, y, o.m, 0, o.o === 'town'); return;
    case 'l': rail(x, y, o.m); return;
    case 'x': road(x, y, roadMask(o)); rail(x, y, o.m); if (!lod) { const closed = (T * 0.4 + x * 0.3) % 5 < 1; for (const s of [-1, 1]) { const q = P(x + 0.42 * s, y - 0.42 * s, hb); g.fillStyle = '#eee'; g.fillRect(q.x - 1, q.y - 12, 2, 12); if (closed) { g.fillStyle = (T * 4 | 0) % 2 ? '#f33' : '#600'; g.fillRect(q.x - 2, q.y - 14, 4, 3); } } } return;
  }
  if (slope(x, y).s && o.t !== 's') foundation(x, y, hb);
  else if (slope(x, y).s && o.t === 's' && o.k === 'dock') foundation(x, y, hb);
  const p = P(x, y, hb); let top;
  switch (o.t) {
    case 'h': top = house(p, x, y, o.k || 0); break;
    case 'c': top = townhall(p, x, y); break;
    case 'q': top = hqB(p, x, y, o.o); flag(p.x, top, o.o); break;
    case 's': top = stationTile(x, y, o, hb); break;
    case 'd': top = depot(x, y, o, hb); if (!lod) flag(p.x + 6, top, o.o); break;
    default: box(p, 8, 10, '#888');
  }
}

// ---------- pojazdy ----------
function carBox(fx, fy, ux, uy, L, Wd, h, col, z, glass) {
  const vx = -uy, vy = ux, hl = L / 2, h2 = Wd / 2;
  const c = [[fx + ux * hl + vx * h2, fy + uy * hl + vy * h2], [fx + ux * hl - vx * h2, fy + uy * hl - vy * h2], [fx - ux * hl - vx * h2, fy - uy * hl - vy * h2], [fx - ux * hl + vx * h2, fy - uy * hl + vy * h2]];
  const s = c.map((q) => { const p = P(q[0], q[1], z); return [p.x, p.y]; }), top = s.map((q) => [q[0], q[1] - h]);
  if (!tiny) poly(s.map((q) => [q[0] + 2, q[1] + 1]), 'rgba(0,0,0,.22)');
  for (let i = 0; i < 4; i++) { const a = c[i], b = c[(i + 1) % 4], mx = (a[0] + b[0]) / 2 - fx, my = (a[1] + b[1]) / 2 - fy; if (mx + my > 1e-4) poly([s[i], s[(i + 1) % 4], top[(i + 1) % 4], top[i]], shade(col, mx > my ? 0.6 : 0.8)); }
  poly(top, shade(col, 1.08));
  if (glass && !lod) { const gg = c.map((q, i) => (i < 2 ? q : [q[0] * 0.45 + c[3 - i][0] * 0.55, q[1] * 0.45 + c[3 - i][1] * 0.55])).map((q) => { const p = P(q[0], q[1], z); return [p.x, p.y - h - 0.5]; }); poly(gg, glass); }
  return top;
}
const LOCO_COL = { steam: '#2f3640', diesel: '#c8a028', electric: '#3a7a4a', express: '#e9e9ee' };
function drawVeh(c) {
  const L = Math.hypot(c.ux, c.uy) || 1, ux = c.ux / L, uy = c.uy / L;
  const side = c.kind === 'road' ? 0.16 : 0, fx = c.x - uy * side, fy = c.y + ux * side, z = c.z, oc = coColor(c.o);
  switch (c.type) {
    case 'bus': carBox(fx, fy, ux, uy, 0.62, 0.25, 8, oc, z); carBox(fx, fy, ux, uy, 0.58, 0.22, 3, '#bfe3f0', z + 8 / HZ); break;
    case 'mail': carBox(fx, fy, ux, uy, 0.42, 0.22, 7, '#d23b2b', z, '#f2d34a'); break;
    case 'truck': carBox(fx + ux * 0.17, fy + uy * 0.17, ux, uy, 0.16, 0.24, 8, oc, z, '#bfe3f0'); carBox(fx - ux * 0.07, fy - uy * 0.07, ux, uy, 0.34, 0.26, 4, '#6c5f50', z); if (c.cargo) carBox(fx - ux * 0.07, fy - uy * 0.07, ux, uy, 0.28, 0.2, 3, c.cargo, z + 4 / HZ); break;
    case 'loco': carBox(fx, fy, ux, uy, 0.62, 0.3, 10, LOCO_COL[c.look] || '#333', z); carBox(fx, fy, ux, uy, 0.62, 0.31, 2, oc, z + 10 / HZ); if (c.look === 'steam' && !lod) { const q = P(fx + ux * 0.2, fy + uy * 0.2, z); g.fillStyle = '#222'; g.fillRect(q.x - 2, q.y - 18, 4, 7); for (let k = 0; k < 3; k++) { const a = (T * 0.9 + k / 3) % 1; g.fillStyle = `rgba(230,230,230,${(1 - a) * 0.6})`; g.beginPath(); g.arc(q.x - a * 10, q.y - 19 - a * 18, 2 + a * 5, 0, 6.3); g.fill(); } } break;
    case 'wp': carBox(fx, fy, ux, uy, 0.62, 0.28, 9, '#3f6fa0', z, '#bfe3f0'); break;
    case 'wm': carBox(fx, fy, ux, uy, 0.62, 0.28, 9, '#a8322a', z); break;
    case 'wf': carBox(fx, fy, ux, uy, 0.62, 0.28, 5, '#6c5f50', z); if (c.cargo) carBox(fx, fy, ux, uy, 0.52, 0.22, 3, c.cargo, z + 5 / HZ); break;
    case 'ship': carBox(fx, fy, ux, uy, 0.8, 0.36, 5, '#55606e', z); carBox(fx - ux * 0.15, fy - uy * 0.15, ux, uy, 0.22, 0.22, 8, '#f0f0f0', z + 5 / HZ); if (c.cargo) carBox(fx + ux * 0.15, fy + uy * 0.15, ux, uy, 0.34, 0.26, 4, c.cargo, z + 5 / HZ); carBox(fx, fy, ux, uy, 0.8, 0.37, 1, oc, z + 4 / HZ); break;
    case 'ferry': carBox(fx, fy, ux, uy, 0.8, 0.36, 6, '#f0f0f0', z); carBox(fx, fy, ux, uy, 0.5, 0.28, 6, '#bfe3f0', z + 6 / HZ); carBox(fx, fy, ux, uy, 0.8, 0.37, 1.5, oc, z + 3 / HZ); break;
    case 'plane': {
      const ground = P(c.x, c.y, hAt(c.x, c.y)); if (c.air > 0.3) { g.fillStyle = 'rgba(0,0,0,.2)'; g.beginPath(); g.ellipse(ground.x, ground.y, 12, 5, 0, 0, 6.3); g.fill(); }
      const p = P(c.x, c.y, z), a = Math.atan2((ux + uy) * hh, (ux - uy) * hw), s = c.big ? 1.4 : 1;
      g.save(); g.translate(p.x, p.y); g.rotate(a);
      g.fillStyle = '#eef'; g.fillRect(-14 * s, -2.5 * s, 28 * s, 5 * s);
      poly([[-2 * s, -2], [4 * s, -2], [-4 * s, -16 * s], [-9 * s, -16 * s]], '#d8dce4'); poly([[-2 * s, 2], [4 * s, 2], [-4 * s, 16 * s], [-9 * s, 16 * s]], '#c8ccd4');
      poly([[-14 * s, -1], [-10 * s, -1], [-15 * s, -7 * s], [-17 * s, -7 * s]], oc); g.fillStyle = oc; g.fillRect(-14 * s, -1, 24 * s, 2);
      g.restore();
      if (night > 0.2) lights.push([p.x, p.y, 10]);
      break;
    }
  }
  if (night > 0.2 && c.head && c.type !== 'plane') { const q = P(fx + ux * 0.35, fy + uy * 0.35, z); lights.push([q.x, q.y - 4, 10]); }
  if (view.ov.selVeh === c.id && c.head) { const q = P(fx, fy, z); g.strokeStyle = '#ffd34a'; g.lineWidth = 2; g.beginPath(); g.ellipse(q.x, q.y - 4, 18, 9, 0, 0, 6.3); g.stroke(); }
}
function collectVehicles(t) {
  const buckets = new Map(), air = [];
  for (const [id, v] of Object.entries(W.veh)) {
    const M = VEH[v.m]; if (!M || v.st === 'stop') continue;
    const ld = v.ld || {}, fc = Object.keys(ld).find((c) => CARGO[c] && CARGO[c].cl === 'f' && ld[c].n > 0);
    const cargo = fc ? CARGO[fc].c : null;
    const cars = [];
    if (M.k === 'rail') { cars.push({ type: 'loco', back: 0, look: M.look }); let n = 1; for (const [w, k] of [['wp', 'wp'], ['wm', 'wm'], ['wf', 'wf']]) for (let q = 0; q < (v[w] || 0); q++) cars.push({ type: k, back: 0.72 * n++ }); }
    else if (M.k === 'air') cars.push({ type: 'plane', back: 0, big: M.cap.pass > 120 });
    else if (M.k === 'ship') cars.push({ type: M.cap.pass ? 'ferry' : 'ship', back: 0 });
    else cars.push({ type: M.cap.pass ? 'bus' : M.cap.mail ? 'mail' : 'truck', back: 0 });
    for (const c of cars) {
      const p = vehPos(v, id, t, c.back);
      const car = { ...c, ...p, o: v.o, kind: M.k, cargo, id, head: c.back === 0 };
      if (view.follow === id && c.back === 0) view.followPos = p;
      if (M.k === 'air') { air.push(car); continue; }
      const k = Math.round(p.x) + Math.round(p.y); let b = buckets.get(k); if (!b) buckets.set(k, (b = [])); b.push(car);
    }
  }
  return { buckets, air };
}

// ---------- klatka ----------
export function initRender(canvas) { cv = canvas; g = cv.getContext('2d'); }
function visibleRange() {
  const z = zoom(), w = cv.width, h = cv.height;
  const toT = (sx, sy, hh0) => { const wx = (sx - cam.x) / z, wy = (sy - cam.y) / z + hh0 * HZ; return [(wy / hh + wx / hw) / 2, (wy / hh - wx / hw) / 2]; };
  const pts = [toT(0, 0, 0), toT(w, 0, 0), toT(0, h, 0), toT(w, h, 0), toT(0, h, MAXH), toT(w, h, MAXH)];
  return {
    x0: Math.max(0, Math.floor(Math.min(...pts.map((p) => p[0]))) - 2), x1: Math.min(N - 1, Math.ceil(Math.max(...pts.map((p) => p[0]))) + 2),
    y0: Math.max(0, Math.floor(Math.min(...pts.map((p) => p[1]))) - 2), y1: Math.min(N - 1, Math.ceil(Math.max(...pts.map((p) => p[1]))) + 2),
    sMin: Math.floor(Math.min(...pts.map((p) => p[0] + p[1]))) - 3, sMax: Math.ceil(Math.max(...pts.map((p) => p[0] + p[1]))) + 4,
    dMin: Math.floor(Math.min(...pts.map((p) => p[0] - p[1]))) - 3, dMax: Math.ceil(Math.max(...pts.map((p) => p[0] - p[1]))) + 3,
  };
}
function chunkBox(cx, cy) {
  const x0 = cx * CH, y0 = cy * CH, x1 = x0 + CH - 1, y1 = y0 + CH - 1;
  return { minX: (x0 - y1) * hw - hw - 4, maxX: (x1 - y0) * hw + hw + 4, minY: (x0 + y0) * hh - hh - MAXH * HZ - 130, maxY: (x1 + y1) * hh + hh + 3 * HZ + 10 };
}
function renderChunk(cx, cy, zi) {
  const z = ZL[zi], b = chunkBox(cx, cy), key = zi + ':' + cx + ':' + cy;
  let e = chunks.get(key);
  if (!e) { e = { c: document.createElement('canvas'), dirty: true }; e.c.width = Math.ceil((b.maxX - b.minX) * z); e.c.height = Math.ceil((b.maxY - b.minY) * z); chunks.set(key, e); }
  const g0 = g; g = e.c.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, e.c.width, e.c.height);
  g.setTransform(z, 0, 0, z, -b.minX * z, -b.minY * z);
  const x0 = cx * CH, y0 = cy * CH;
  for (let s = 0; s <= 2 * (CH - 1); s++) for (let i = Math.max(0, s - CH + 1); i <= Math.min(CH - 1, s); i++) drawTile(x0 + i, y0 + s - i);
  g = g0; e.dirty = false; e.b = b;
  return e;
}
export function frame() {
  if (!cv) return;
  view.frame++; frameNo++;
  if (cv.width !== innerWidth || cv.height !== innerHeight) { cv.width = innerWidth; cv.height = innerHeight; }
  T = performance.now() / 1000;
  night = view.night ? Math.max(0, Math.min(1, -Math.sin(Date.now() / 360000 * 6.2832) * 1.4)) * 0.9 : 0;
  const z = zoom(); lod = z < 0.75; tiny = z < 0.5;
  lights.length = 0;
  const t = gameNow();
  view.followPos = null;
  const { buckets, air } = collectVehicles(t);
  if (view.follow && view.followPos) centerOnF(view.followPos.x, view.followPos.y, view.followPos.z);
  g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#0c1a20'; g.fillRect(0, 0, cv.width, cv.height);
  const r = visibleRange();
  if (z <= 0.5) {
    // daleki zoom: gotowe obrazy fragmentów mapy
    const cx0 = Math.floor(r.x0 / CH), cx1 = Math.floor(r.x1 / CH), cy0 = Math.floor(r.y0 / CH), cy1 = Math.floor(r.y1 / CH);
    const list = []; for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) list.push([cx, cy]);
    list.sort((a, b) => a[0] + a[1] - b[0] - b[1]);
    let budget = 6;
    for (const [cx, cy] of list) {
      const b = chunkBox(cx, cy), sx = b.minX * z + cam.x, sy = b.minY * z + cam.y, sw = (b.maxX - b.minX) * z, sh = (b.maxY - b.minY) * z;
      if (sx > cv.width || sy > cv.height || sx + sw < 0 || sy + sh < 0) continue;
      const key = cam.zi + ':' + cx + ':' + cy; let e = chunks.get(key);
      if ((!e || e.dirty) && budget > 0) { budget--; e = renderChunk(cx, cy, cam.zi); }
      if (e && e.b) { e.used = frameNo; g.drawImage(e.c, Math.round(sx), Math.round(sy)); }
    }
    if (chunks.size > 110) { const arr = [...chunks.entries()].sort((a, b) => (a[1].used || 0) - (b[1].used || 0)); for (let k = 0; k < arr.length - 90; k++) chunks.delete(arr[k][0]); }
    g.setTransform(z, 0, 0, z, cam.x, cam.y);
    for (const [, b] of [...buckets.entries()].sort((a, b) => a[0] - b[0])) for (const c of b) drawVeh(c);
  } else {
    g.setTransform(z, 0, 0, z, cam.x, cam.y);
    for (let s = Math.max(0, r.sMin); s <= Math.min(2 * N - 2, r.sMax); s++) {
      const xa = Math.max(r.x0, s - r.y1, Math.ceil((s + r.dMin) / 2)), xb = Math.min(r.x1, s - r.y0, Math.floor((s + r.dMax) / 2));
      for (let x = xa; x <= xb; x++) drawTile(x, s - x);
      const b = buckets.get(s); if (b) for (const c of b) drawVeh(c);
    }
  }
  for (const c of air) drawVeh(c);
  drawOverlay();
  g.setTransform(1, 0, 0, 1, 0, 0);
  if (night > 0.02) { g.fillStyle = `rgba(8,16,48,${night * 0.42})`; g.fillRect(0, 0, cv.width, cv.height); }
  if (lights.length) {
    g.setTransform(z, 0, 0, z, cam.x, cam.y); g.globalCompositeOperation = 'lighter';
    for (const [lx, ly, rr] of lights) { g.fillStyle = `rgba(255,200,90,${0.18 * night})`; g.beginPath(); g.arc(lx, ly, rr, 0, 6.3); g.fill(); g.fillStyle = `rgba(255,220,140,${0.25 * night})`; g.beginPath(); g.arc(lx, ly, rr * 0.45, 0, 6.3); g.fill(); }
    g.globalCompositeOperation = 'source-over';
  }
  drawLabels(r);
}

// ---------- nakładki ----------
function tileHi(x, y, fill, stroke) { poly(tileBase(x, y), fill, stroke, 1.5 / zoom()); }
function drawOverlay() {
  const ov = view.ov;
  if (ov.catch) {
    for (const i of ov.catch.tiles) tileHi(tx(i), ty(i), ov.catch.col || 'rgba(120,200,255,.16)');
  }
  if (ov.route && ov.route.length) {
    g.lineWidth = 3 / zoom(); g.strokeStyle = '#f0b24a'; g.setLineDash([10, 7]); g.beginPath();
    ov.route.forEach(([x, y], k) => { const p = P(x, y, hAt(x, y)); if (k) g.lineTo(p.x, p.y - 10); else g.moveTo(p.x, p.y - 10); });
    if (ov.route.length > 2 || ov.loop) { const [x, y] = ov.route[0], p = P(x, y, hAt(x, y)); g.lineTo(p.x, p.y - 10); }
    g.stroke(); g.setLineDash([]);
    ov.route.forEach(([x, y], k) => { const p = P(x, y, hAt(x, y)); g.fillStyle = '#f0b24a'; g.beginPath(); g.arc(p.x, p.y - 10, 10, 0, 6.3); g.fill(); g.fillStyle = '#1b1408'; g.font = 'bold 11px sans-serif'; g.textAlign = 'center'; g.fillText(k + 1, p.x, p.y - 6); });
  }
  if (ov.preview) {
    const pv = ov.preview, blk = new Set(pv.blocked || []);
    for (const i of pv.tiles || []) if (!blk.has(i)) tileHi(tx(i), ty(i), pv.ok ? 'rgba(125,255,160,.42)' : 'rgba(255,190,90,.42)', '#fff');
    for (const i of blk) { const x = tx(i), y = ty(i), q = P(x, y, hAt(x, y)); tileHi(x, y, 'rgba(255,40,40,.55)', '#fff'); g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.moveTo(q.x - 9, q.y - 5); g.lineTo(q.x + 9, q.y + 5); g.moveTo(q.x + 9, q.y - 5); g.lineTo(q.x - 9, q.y + 5); g.stroke(); }
  }
  if (ov.hover && inMap(ov.hover.x, ov.hover.y)) {
    const { x, y } = ov.hover;
    if (ov.hoverArea) { const a = ov.hoverArea; for (let j = 0; j < a.h; j++) for (let i = 0; i < a.w; i++) if (inMap(x + i, y + j)) tileHi(x + i, y + j, ov.hoverOk === false ? '#ff6a6a55' : '#7dffa055', '#fff'); }
    else tileHi(x, y, ov.hoverOk === false ? '#ff6a6a55' : ov.hoverOk ? '#7dffa055' : 'rgba(255,255,255,.12)', '#ffffffaa');
  }
  if (ov.vtx) { const { x, y } = ov.vtx, p = P(x - 0.5, y - 0.5, W.H[y * NV + x]); g.fillStyle = '#ffd34a'; g.strokeStyle = '#000'; g.lineWidth = 1; g.beginPath(); g.arc(p.x, p.y, 5, 0, 6.3); g.fill(); g.stroke(); }
}
function label(sx, sy, txt, bg, fg, font = 'bold 13px sans-serif') {
  g.font = font; g.textAlign = 'center'; const w = g.measureText(txt).width + 12;
  g.fillStyle = bg; g.beginPath(); if (g.roundRect) g.roundRect(sx - w / 2, sy - 13, w, 18, 5); else g.rect(sx - w / 2, sy - 13, w, 18); g.fill();
  g.fillStyle = fg; g.fillText(txt, sx, sy);
}
function drawLabels(r) {
  if (!view.names) return;
  const z = zoom(); g.setTransform(1, 0, 0, 1, 0, 0);
  const scr = (fx, fy, h) => { const p = P(fx, fy, h); return [p.x * z + cam.x, p.y * z + cam.y]; };
  for (const [, Tn] of Object.entries(W.towns)) {
    const [sx, sy] = scr(Tn.x, Tn.y, hAt(Tn.x, Tn.y)); const yy = sy - 70 * Math.min(1, z);
    if (sx < -120 || sx > cv.width + 120 || yy < -40 || yy > cv.height + 60) continue;
    g.font = 'bold 14px sans-serif'; g.textAlign = 'center';
    const t2 = Math.round(Tn.pop || 0).toLocaleString('pl-PL'), w = Math.max(g.measureText(Tn.n).width, 60) + 18;
    g.fillStyle = '#0c2129dd'; g.beginPath(); if (g.roundRect) g.roundRect(sx - w / 2, yy - 18, w, 34, 7); else g.rect(sx - w / 2, yy - 18, w, 34); g.fill();
    g.fillStyle = '#f0b24a'; g.fillText(Tn.n, sx, yy - 2); g.font = '11px sans-serif'; g.fillStyle = '#cfe'; g.fillText(t2 + ' mieszk.', sx, yy + 11);
  }
  if (z >= 0.5) for (const [sid, S] of Object.entries(W.st)) {
    const [sx, sy] = scr(S.x, S.y, hAt(S.x, S.y)); const yy = sy - 34 * z;
    if (sx < -80 || sx > cv.width + 80 || yy < -20 || yy > cv.height + 20) continue;
    label(sx, yy, S.n, coColor(S.o) + 'e6', '#081418', '11px sans-serif');
  }
  if (z >= 0.75) for (const d of Object.values(W.ind)) {
    const T0 = IND[d.t]; if (!T0) continue;
    const [sx, sy] = scr(d.x + T0.w / 2 - 0.5, d.y + T0.h / 2 - 0.5, hAt(d.x, d.y)); const yy = sy - 46 * z;
    if (sx < -100 || sx > cv.width + 100 || yy < -20 || yy > cv.height + 20) continue;
    label(sx, yy, `${T0.ic} ${d.n}`, '#1d2a2ecc', '#e8f4f0', '11px sans-serif');
  }
}

// ---------- kamera i wskazywanie ----------
export function centerOn(x, y) { const z = zoom(), p = P(x, y, hAt(Math.max(0, Math.min(N - 1, x)), Math.max(0, Math.min(N - 1, y)))); cam.x = innerWidth / 2 - p.x * z; cam.y = innerHeight / 2 - p.y * z; }
function centerOnF(x, y, h) { const z = zoom(), p = P(x, y, h); cam.x = innerWidth / 2 - p.x * z; cam.y = innerHeight / 2 - p.y * z; }
export function zoomAt(sx, sy, dir) {
  const old = zoom(); cam.zi = Math.max(0, Math.min(ZL.length - 1, cam.zi + dir)); const z = zoom();
  cam.x = sx - (sx - cam.x) * z / old; cam.y = sy - (sy - cam.y) * z / old;
}
function inQuad(px, py, q) {
  let s = 0; for (let i = 0; i < 4; i++) { const a = q[i], b = q[(i + 1) % 4], c = (b[0] - a[0]) * (py - a[1]) - (b[1] - a[1]) * (px - a[0]); if (c !== 0) { if (s === 0) s = Math.sign(c); else if (Math.sign(c) !== s) return false; } }
  return true;
}
export function pickTile(sx, sy) {
  const z = zoom(), wx = (sx - cam.x) / z, wy = (sy - cam.y) / z;
  for (let h = MAXH; h >= 0; h--) {
    const yy = wy + h * HZ, fx = (yy / hh + wx / hw) / 2, fy = (yy / hh - wx / hw) / 2, bx = Math.round(fx), by = Math.round(fy);
    let best = null;
    for (let j = 1; j >= -1; j--) for (let i = 1; i >= -1; i--) { const x = bx + i, y = by + j; if (!inMap(x, y)) continue; if (inQuad(wx, wy, tileBase(x, y)) && (!best || x + y > best.x + best.y)) best = { x, y }; }
    if (best) return best;
  }
  const fx = (wy / hh + wx / hw) / 2, fy = (wy / hh - wx / hw) / 2; return { x: Math.round(fx), y: Math.round(fy) };
}
export function pickVertex(sx, sy) {
  const t = pickTile(sx, sy); if (!inMap(t.x, t.y)) return null;
  const z = zoom(), wx = (sx - cam.x) / z, wy = (sy - cam.y) / z, q = tileBase(t.x, t.y), V = [[0, 0], [1, 0], [1, 1], [0, 1]];
  let best = 0, bd = 1e9; q.forEach((p, k) => { const d = (p[0] - wx) ** 2 + (p[1] - wy) ** 2; if (d < bd) { bd = d; best = k; } });
  return { x: t.x + V[best][0], y: t.y + V[best][1] };
}
export function vehAt(sx, sy) {
  const z = zoom(), t = gameNow(); let best = null, bd = 18 * 18;
  for (const [id, v] of Object.entries(W.veh)) {
    if (v.st === 'stop') continue; const p = vehPos(v, id, t), q = P(p.x, p.y, p.z), dx = q.x * z + cam.x - sx, dy = (q.y - 4) * z + cam.y - sy, d = dx * dx + dy * dy;
    if (d < bd) { bd = d; best = id; }
  }
  return best;
}
export function invalidateAll() { chunks.clear(); groundCol.fill(undefined); }
export { hash };
