// Geometria świata: deterministyczna trygonometria (tylko + - * / sqrt — identyczna w każdej przeglądarce),
// wektory na kuli, siatka 0,5° i wyszukiwanie tras okrętów.
// Układ mapy: x = dł. geogr. + 180 ∈ [0, 360), y = 90 − szer. geogr. ∈ [0, 180].
import { GRID_RLE, GW, GH, GS } from './world.js';

export const PI = 3.141592653589793, TAU = 2 * PI, HPI = PI / 2, RAD = PI / 180, DEG = 180 / PI;
const SQ3 = Math.sqrt(3);

export function dsin(x) {
  x -= TAU * Math.round(x / TAU);
  if (x > HPI) x = PI - x; else if (x < -HPI) x = -PI - x;
  const q = x * x;
  return x * (1 + q * (-1 / 6 + q * (1 / 120 + q * (-1 / 5040 + q * (1 / 362880 + q * (-1 / 39916800 + q * (1 / 6227020800 + q * (-1 / 1307674368000 + q * (1 / 355687428096000)))))))));
}
export const dcos = (x) => dsin(x + HPI);
export function datan(x) {
  let s = 1; if (x < 0) { x = -x; s = -1; }
  let inv = false, off = 0;
  if (x > 1) { x = 1 / x; inv = true; }
  if (x > 0.2679491924311227) { x = (x * SQ3 - 1) / (x + SQ3); off = PI / 6; }
  const q = x * x;
  let r = x * (1 + q * (-1 / 3 + q * (1 / 5 + q * (-1 / 7 + q * (1 / 9 + q * (-1 / 11 + q * (1 / 13 + q * (-1 / 15 + q * (1 / 17 + q * (-1 / 19 + q * (1 / 21 + q * (-1 / 23))))))))))));
  r += off; if (inv) r = HPI - r;
  return s * r;
}
export function datan2(y, x) {
  if (x > 0) return datan(y / x);
  if (x < 0) return y >= 0 ? datan(y / x) + PI : datan(y / x) - PI;
  return y > 0 ? HPI : y < 0 ? -HPI : 0;
}
export const dasin = (z) => datan2(z, Math.sqrt(Math.max(0, 1 - z * z)));

/* ---------- kula ---------- */
export const wrap = (x) => ((x % 360) + 360) % 360;
export const ddx = (a, b) => ((((b - a) % 360) + 540) % 360) - 180;
export function vec(x, y) {
  const lon = (x - 180) * RAD, lat = (90 - y) * RAD, c = dcos(lat);
  return [c * dcos(lon), c * dsin(lon), dsin(lat)];
}
export function unvec(v) { // → [x, y]
  return [wrap(datan2(v[1], v[0]) * DEG + 180), 90 - dasin(Math.max(-1, Math.min(1, v[2]))) * DEG];
}
export const chord2 = (a, b) => { const dx = a[0] - b[0], dy = a[1] - b[1], dz = a[2] - b[2]; return dx * dx + dy * dy + dz * dz; };
// kwadrat cięciwy dla odległości kątowej w stopniach — do porównań zasięgu bez arcus sinusa
export const C2 = (deg) => { const s = 2 * dsin(deg * RAD / 2); return s * s; };
export const angDeg = (a, b) => 2 * dasin(Math.min(1, Math.sqrt(chord2(a, b)) / 2)) * DEG;
// krok o kąt `ang` (radiany) po wielkim kole z p w stronę t; zwraca null, gdy cel osiągnięty
export function gcStep(p, t, ang) {
  const d = 2 * dasin(Math.min(1, Math.sqrt(chord2(p, t)) / 2));
  if (d <= ang || d < 1e-9) return null;
  const dot = p[0] * t[0] + p[1] * t[1] + p[2] * t[2];
  let ux = t[0] - p[0] * dot, uy = t[1] - p[1] * dot, uz = t[2] - p[2] * dot;
  const n = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1; ux /= n; uy /= n; uz /= n;
  const c = dcos(ang), s = dsin(ang);
  const r = [p[0] * c + ux * s, p[1] * c + uy * s, p[2] * c + uz * s];
  const m = Math.sqrt(r[0] * r[0] + r[1] * r[1] + r[2] * r[2]); r[0] /= m; r[1] /= m; r[2] /= m;
  return r;
}

/* ---------- siatka ---------- */
// kody: 0 ocean, 1 lód, 2 ląd neutralny, 10+t ląd terytorium t, 20+t wody terytorialne t
export const G = new Uint8Array(GW * GH);
{
  let k = 0; const re = /(\D)(\d*)/g; let m;
  const code = (c) => (c === '~' ? 0 : c === '*' ? 1 : c === '#' ? 2 : c >= 'A' && c <= 'F' ? 10 + c.charCodeAt(0) - 65 : 20 + c.charCodeAt(0) - 97);
  while ((m = re.exec(GRID_RLE))) { const v = code(m[1]); const n = m[2] ? +m[2] : 1; G.fill(v, k, k + n); k += n; }
}
export { GW, GH, GS };
export const cellOf = (x, y) => { const i = Math.floor(wrap(x) / GS) % GW, j = Math.min(GH - 1, Math.max(0, Math.floor(y / GS))); return j * GW + i; };
export const cellX = (k) => ((k % GW) + 0.5) * GS, cellY = (k) => (Math.floor(k / GW) + 0.5) * GS;
export const codeAt = (x, y) => G[cellOf(x, y)];
export const landOf = (x, y) => { const c = codeAt(x, y); return c >= 10 && c < 20 ? c - 10 : -1; };
export const seaOf = (x, y) => { const c = codeAt(x, y); return c >= 20 ? c - 20 : -1; };
export const isWater = (c) => c === 0 || c >= 20;
export const waterAt = (x, y) => isWater(codeAt(x, y));
// listy kratek każdego terytorium
export const LANDC = [[], [], [], [], [], []], SEAC = [[], [], [], [], [], []];
for (let k = 0; k < G.length; k++) { const c = G[k]; if (c >= 10 && c < 16) LANDC[c - 10].push(k); else if (c >= 20) SEAC[c - 20].push(k); }

// wektory środków kratek (do heurystyki A*)
const RC = new Float64Array(GH), RS = new Float64Array(GH), CC = new Float64Array(GW), CS = new Float64Array(GW);
for (let j = 0; j < GH; j++) { const lat = (90 - (j + 0.5) * GS) * RAD; RC[j] = dcos(lat); RS[j] = dsin(lat); }
for (let i = 0; i < GW; i++) { const lon = ((i + 0.5) * GS - 180) * RAD; CC[i] = dcos(lon); CS[i] = dsin(lon); }
export const rowCos = (y) => RC[Math.min(GH - 1, Math.max(0, Math.floor(y / GS)))];

/* ---------- A* po wodzie ---------- */
const N = GW * GH;
const gS = new Float64Array(N), from = new Int32Array(N), stamp = new Int32Array(N), closed = new Int32Array(N);
let search = 0;
let hf = new Float64Array(1 << 16), hk = new Int32Array(1 << 16), hn = 0;
function hpush(f, k) {
  if (hn >= hf.length) { const f2 = new Float64Array(hf.length * 2), k2 = new Int32Array(hk.length * 2); f2.set(hf); k2.set(hk); hf = f2; hk = k2; }
  let i = hn++;
  while (i > 0) { const p = (i - 1) >> 1; if (hf[p] <= f) break; hf[i] = hf[p]; hk[i] = hk[p]; i = p; }
  hf[i] = f; hk[i] = k;
}
function hpop() {
  const top = hk[0]; const f = hf[--hn], k = hk[hn]; let i = 0;
  for (;;) { const l = 2 * i + 1; if (l >= hn) break; const r = l + 1; const c = r < hn && hf[r] < hf[l] ? r : l; if (hf[c] >= f) break; hf[i] = hf[c]; hk[i] = hk[c]; i = c; }
  hf[i] = f; hk[i] = k; return top;
}
// blocked(code) → true, gdy kratka zabroniona dla tego gracza (np. obce wody przed DEFCON 3)
export function nearestWater(x, y, blocked, R = 4) {
  const k0 = cellOf(x, y); if (isWater(G[k0]) && !(blocked && blocked(G[k0]))) return k0;
  const i0 = k0 % GW, j0 = Math.floor(k0 / GW); let best = -1, bd = 1e9;
  for (let dj = -R; dj <= R; dj++) for (let di = -R; di <= R; di++) {
    const j = j0 + dj; if (j < 0 || j >= GH) continue; const k = j * GW + ((i0 + di + GW) % GW);
    if (!isWater(G[k]) || (blocked && blocked(G[k]))) continue; const d = di * di + dj * dj; if (d < bd) { bd = d; best = k; }
  }
  return best;
}
const NB = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]];
export function findPath(x0, y0, x1, y1, blocked, maxExp = 150000) {
  const s = nearestWater(x0, y0, null, 2), g = nearestWater(x1, y1, blocked, 3);
  if (s < 0 || g < 0) return null;
  if (s === g) return [[wrap(x1), y1]];
  search++; hn = 0;
  const gi = g % GW, gj = Math.floor(g / GW), gx = RC[gj] * CC[gi], gy = RC[gj] * CS[gi], gz = RS[gj];
  const H = (k) => { const i = k % GW, j = (k - i) / GW; const dx = RC[j] * CC[i] - gx, dy = RC[j] * CS[i] - gy, dz = RS[j] - gz; return Math.sqrt(dx * dx + dy * dy + dz * dz) * DEG * 1.2; };
  stamp[s] = search; gS[s] = 0; from[s] = -1; hpush(H(s), s);
  let found = false, n = 0;
  while (hn && n++ < maxExp) {
    const c = hpop(); if (closed[c] === search) continue; closed[c] = search;
    if (c === g) { found = true; break; }
    const ci = c % GW, cj = (c - ci) / GW, gc = gS[c];
    for (let d = 0; d < 8; d++) {
      const dx = NB[d][0], dy = NB[d][1]; const nj = cj + dy; if (nj < 0 || nj >= GH) continue;
      const ni = (ci + dx + GW) % GW, nk = nj * GW + ni, code = G[nk];
      if (!isWater(code) || (blocked && nk !== s && blocked(code))) continue;
      if (dx && dy && (!isWater(G[cj * GW + ni]) || !isWater(G[nj * GW + ci]))) continue;
      const cw = GS * (RC[cj] + RC[nj]) / 2;
      const w = dx && dy ? Math.sqrt(cw * cw + GS * GS) : dx ? cw : GS;
      const ng = gc + w;
      if (stamp[nk] === search && gS[nk] <= ng) continue;
      stamp[nk] = search; gS[nk] = ng; from[nk] = c; hpush(ng + H(nk), nk);
    }
  }
  if (!found) return null;
  const cells = []; for (let c = g; c !== -1; c = from[c]) cells.push(c); cells.reverse();
  // wygładzanie: najdalszy widoczny punkt (odcinki do 25°)
  const pts = []; let a = 0;
  while (a < cells.length - 1) {
    let b = Math.min(cells.length - 1, a + 1);
    for (let t = cells.length - 1; t > a + 1; t--) { if (Math.abs(ddx(cellX(cells[a]), cellX(cells[t]))) > 25 || Math.abs(cellY(cells[a]) - cellY(cells[t])) > 25) continue; if (los(cells[a], cells[t], blocked)) { b = t; break; } }
    pts.push([cellX(cells[b]), cellY(cells[b])]); a = b;
  }
  const end = pts[pts.length - 1];
  if (g === cellOf(x1, y1) && waterAt(x1, y1)) { end[0] = wrap(x1); end[1] = y1; }
  return pts;
}
function los(a, b, blocked) {
  const ax = cellX(a), ay = cellY(a), dx = ddx(ax, cellX(b)), dy = cellY(b) - ay;
  const n = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / (GS * 0.25));
  for (let i = 1; i < n; i++) { const c = G[cellOf(ax + dx * i / n, ay + dy * i / n)]; if (!isWater(c) || (blocked && blocked(c))) return false; }
  return true;
}
