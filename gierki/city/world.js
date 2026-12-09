// Stan świata (lustro bazy danych) + funkcje pomocnicze wspólne dla hosta i graczy.
import {
  N, NV, DX, DY, OPP, AX_X, AX_Y, SLOPE_DIRS, DCH, HOUSES, HALL_ACC, IND, RADIUS, DEFAULT_SET, DPM, DPY,
  START_YEAR, VEH, WAGON, KIND, COLORS, CARGO,
} from './data.js';

export const W = {
  H: new Uint8Array(NV * NV),    // wysokości wierzchołków
  G: new Uint8Array(N * N),      // grunt: 0 woda, 1 trawa, 2 las, 3 piasek, 4 skały, 5 pole uprawne, 6 trawa z drzewami
  obj: new Map(),                // indeks kafla → obiekt {t, o, ...}
  ind: {}, towns: {}, st: {}, veh: {}, co: {}, pres: {}, admins: {},
  news: [],
  meta: null,                    // {seed, born, set}
  clock: { d: 0, at: 0, p: 0 },
  host: null,                    // {u, hb}
  srvOff: 0,                     // przesunięcie zegara serwera
  uid: null,
  ver: { obj: 0, road: 0, rail: 0, water: 0, map: 0, ind: 0, st: 0, town: 0, veh: 0, co: 0, pres: 0, sub: 0, stData: 0, indStat: 0 },
  occ: new Map(),                // indeks kafla → id zakładu
  loaded: false,
};
export const G = { WATER: 0, GRASS: 1, FOREST: 2, SAND: 3, ROCK: 4, FARM: 5, TREES: 6 };

// ---------- współrzędne ----------
export const ti = (x, y) => y * N + x;
export const vi = (x, y) => y * NV + x;
export const tx = (i) => i % N, ty = (i) => (i / N) | 0;
export const K = (x, y) => x + '_' + y;
export const KI = (i) => (i % N) + '_' + ((i / N) | 0);
export const parseK = (k) => { const p = k.split('_'); return [+p[0], +p[1]]; };
export const kToI = (k) => { const [x, y] = parseK(k); return ti(x, y); };
export const inMap = (x, y) => x >= 0 && y >= 0 && x < N && y < N;
export const now = () => Date.now() + W.srvOff;
export const SET = () => ({ ...DEFAULT_SET, ...((W.meta && W.meta.set) || {}) });

// ---------- teren ----------
export const hv = (x, y) => W.H[y * NV + x];
export function corners(x, y) { const b = y * NV + x; return [W.H[b], W.H[b + 1], W.H[b + NV + 1], W.H[b + NV]]; }
export function slope(x, y) {
  const c = corners(x, y), lo = Math.min(c[0], c[1], c[2], c[3]), hi = Math.max(c[0], c[1], c[2], c[3]);
  let s = 0; for (let k = 0; k < 4; k++) if (c[k] > lo) s |= 1 << k;
  return { s, lo, hi, steep: hi - lo > 1, c };
}
export const tileTop = (x, y) => { const c = corners(x, y); return Math.max(c[0], c[1], c[2], c[3]); };
export const isWater = (x, y) => inMap(x, y) && W.G[y * N + x] === G.WATER;
export const isFlat = (x, y) => { const c = corners(x, y); return c[0] === c[1] && c[1] === c[2] && c[2] === c[3]; };
export const slopeDirs = (x, y) => { const s = slope(x, y); return s.steep ? 0 : (SLOPE_DIRS[s.s] ?? 0); };
// wysokość terenu w punkcie (współrzędne środków kafli; kafel x,y ma środek w (x,y))
export function hAt(fx, fy) {
  const u = Math.max(0, Math.min(N - 1e-6, fx + 0.5)), v = Math.max(0, Math.min(N - 1e-6, fy + 0.5));
  const x = Math.floor(u), y = Math.floor(v), a = u - x, b = v - y, c = corners(x, y);
  return c[0] * (1 - a) * (1 - b) + c[1] * a * (1 - b) + c[2] * a * b + c[3] * (1 - a) * b;
}

// ---------- zmiany stanu (host zapisuje je potem do bazy; renderer odświeża kafle) ----------
export const DIRTY = { obj: new Set(), hrows: new Set(), grows: new Set() };
export const hooks = { tile: null, map: null };
function bumpFor(o) {
  if (!o) return;
  if (roadMask(o)) W.ver.road++;
  if (railMask(o)) W.ver.rail++;
  if (o.b || (o.t === 'd' && o.k === 'ship') || (o.t === 's' && o.k === 'dock')) W.ver.water++;
  if (o.t === 's') W.ver.st++;
}
export function setObj(i, o, remote = false) {
  const old = W.obj.get(i);
  if (o) W.obj.set(i, o); else W.obj.delete(i);
  W.ver.obj++; bumpFor(old); bumpFor(o);
  if (!remote) DIRTY.obj.add(i);
  if (hooks.tile) hooks.tile(i);
}
export function setH(x, y, h, remote = false) {
  const k = y * NV + x; if (W.H[k] === h) return;
  W.H[k] = h; W.ver.map++;
  if (!remote) DIRTY.hrows.add(y);
  if (hooks.map) hooks.map(x, y, true);
}
export function setG(x, y, g, remote = false) {
  const k = y * N + x; if (W.G[k] === g) return;
  W.G[k] = g; W.ver.map++;
  if (g === 0 || W.G[k] === 0) W.ver.water++;
  if (!remote) DIRTY.grows.add(y);
  if (hooks.map) hooks.map(x, y, false);
}
// kodowanie wierszy mapy do zapisu w bazie
export const encH = (y) => { let s = ''; for (let x = 0; x < NV; x++) s += W.H[y * NV + x].toString(16); return s; };
export const encG = (y) => { let s = ''; for (let x = 0; x < N; x++) s += W.G[y * N + x]; return s; };
export function decH(y, s) { for (let x = 0; x < NV && x < s.length; x++) setH(x, y, parseInt(s[x], 16) || 0, true); }
export function decG(y, s) { for (let x = 0; x < N && x < s.length; x++) setG(x, y, +s[x] || 0, true); }

// ---------- obiekty ----------
export const objAt = (x, y) => (inMap(x, y) ? W.obj.get(y * N + x) : undefined);
export const indAt = (x, y) => W.occ.get(y * N + x);
export function rebuildOcc() {
  W.occ.clear();
  for (const [id, d] of Object.entries(W.ind)) {
    const T = IND[d.t]; if (!T) continue;
    for (let j = 0; j < T.h; j++) for (let i = 0; i < T.w; i++) W.occ.set(ti(d.x + i, d.y + j), id);
  }
}
export function roadMask(o) {
  if (!o) return 0;
  if (o.t === 'r') return o.m || 0;
  if (o.t === 's' && o.k === 'road') return o.a ? AX_Y : AX_X;
  if (o.t === 'd' && o.k === 'road') return 1 << o.d;
  if (o.t === 'x') return o.m === AX_X ? AX_Y : AX_X;
  return 0;
}
export function railMask(o) {
  if (!o) return 0;
  if (o.t === 'l') return o.m || 0;
  if (o.t === 's' && o.k === 'rail') return o.a ? AX_Y : AX_X;
  if (o.t === 'd' && o.k === 'rail') return 1 << o.d;
  if (o.t === 'x') return o.m;
  return 0;
}
export const roadLink = (x, y, d) => (roadMask(objAt(x, y)) >> d & 1) && (roadMask(objAt(x + DX[d], y + DY[d])) >> OPP(d) & 1);
export const railLink = (x, y, d) => (railMask(objAt(x, y)) >> d & 1) && (railMask(objAt(x + DX[d], y + DY[d])) >> OPP(d) & 1);
// woda żeglowna: woda bez przeszkód (mosty przepuszczają statki) albo zajezdnia statków
export function shipOk(x, y) {
  if (!isWater(x, y)) return false;
  const o = objAt(x, y); return !o || o.b || (o.t === 'd' && o.k === 'ship');
}
export const ownerOf = (x, y) => { const o = objAt(x, y); return o ? o.o : null; };

// ---------- czas gry ----------
export function hostAlive() { return !!(W.host && now() - (W.host.hb || 0) < 15000); }
export function gameNow() {
  const c = W.clock; if (!c) return 0;
  if (c.p || !hostAlive()) return c.d;
  const sp = SET().day; return c.d + Math.max(0, Math.min(1.05, (now() - (c.at || 0)) / sp));
}
export function dateOf(d) {
  d = Math.floor(d); return { y: START_YEAR + Math.floor(d / DPY), m: Math.floor(d / DPM) % 12, dd: (d % DPM) + 1, mi: Math.floor(d / DPM) };
}
export const yearOf = (d) => START_YEAR + Math.floor(d / DPY);

// ---------- firmy ----------
export const coColor = (u) => (u === 'town' ? '#c9b08a' : u === 'sys' ? '#8a8f94' : COLORS[((W.co[u] || {}).c ?? hashStr(u)) % COLORS.length]);
export const coName = (u) => (u === 'town' ? 'miasto' : u === 'sys' ? 'świat' : (W.co[u] || {}).n || 'firma ' + String(u).slice(0, 4));
export function hashStr(s) { let h = 7; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h; }
export const isAdmin = (u = W.uid) => !!(u && W.admins && W.admins[u]) || W.local === true;

// ---------- pojazdy ----------
export const model = (v) => VEH[v.m] || null;
export function capOf(v) {
  const M = model(v); if (!M) return {};
  if (M.k === 'rail') {
    const c = {}; if (v.wp) c.pass = v.wp * WAGON.p.cap; if (v.wm) c.mail = v.wm * WAGON.m.cap; if (v.wf && v.cg) c[v.cg] = v.wf * WAGON.f.cap;
    return c;
  }
  const c = {}; for (const [k, n] of Object.entries(M.cap)) { if (k === 'f') { if (v.cg) c[v.cg] = n; } else c[k] = n; }
  return c;
}
export function vehCostOf(mk, wp = 0, wm = 0, wf = 0) {
  const M = VEH[mk]; return M.cost + (M.k === 'rail' ? wp * WAGON.p.cost + wm * WAGON.m.cost + wf * WAGON.f.cost : 0);
}
export function runCostOf(v) {
  const M = model(v); if (!M) return 0;
  let r = M.run + (M.k === 'rail' ? (v.wp || 0) * WAGON.p.run + (v.wm || 0) * WAGON.m.run + (v.wf || 0) * WAGON.f.run : 0);
  if (ageYears(v) > M.life) r *= 1.5;
  return r;
}
export const ageYears = (v) => (gameNow() - (v.born || 0)) / DPY;
export function vehValue(v) {
  const M = model(v); if (!M) return 0;
  const f = Math.max(0.15, 1 - ageYears(v) / (M.life * 1.25));
  return Math.round((v.val || 0) * f);
}
export const vehName = (v, id) => (v && v.nm) || `${(model(v) || { n: '?' }).n} #${(v && v.no) || String(id || '').slice(-3)}`;

// ścieżka pojazdu: start "x_y" + kierunki → lista punktów (cache)
const pathCache = new Map();
export function pathPts(v, id) {
  const sig = v.p0 + '|' + (v.pd || '');
  const c = pathCache.get(id); if (c && c.sig === sig) return c.pts;
  const [x0, y0] = parseK(v.p0 || '0_0'); const pts = [[x0, y0]]; let x = x0, y = y0;
  for (const ch of v.pd || '') { const d = DCH.indexOf(ch); x += DX[d]; y += DY[d]; pts.push([x, y]); }
  pathCache.set(id, { sig, pts }); return pts;
}
export function forgetPath(id) { pathCache.delete(id); }
// pozycja pojazdu w chwili t (dni gry); back = ile pól za czołem (wagony)
export function vehPos(v, id, t, back = 0) {
  if (v.k === 'air') {
    const len = Math.hypot((v.bx - v.ax) || 0, (v.by - v.ay) || 0) || 1e-6;
    let d = v.st === 'go' ? Math.min(len, Math.max(0, (t - v.t0) * v.sp)) : len; d = Math.max(0, d - back);
    const f = d / len, x = v.ax + (v.bx - v.ax) * f, y = v.ay + (v.by - v.ay) * f;
    const edge = Math.min(d, len - d), alt = v.st === 'go' ? Math.min(1, edge / 6) * 6 : 0;
    return { x, y, ux: (v.bx - v.ax) / len, uy: (v.by - v.ay) / len, z: hAt(x, y) + alt, air: alt };
  }
  const pts = pathPts(v, id), L = pts.length - 1;
  let d = v.st === 'go' || v.st === 'dp' ? (t - v.t0) * v.sp : L;
  d = Math.max(-6, Math.min(L, d) - back);
  let i, f, ax, ay, bx, by;
  if (L <= 0 || d < 0) {                       // przed początkiem trasy: wagony stoją w linii za lokomotywą
    const [sx, sy] = pts[0], [nx, ny] = L > 0 ? pts[1] : [sx + (v.hx ?? 1), sy + (v.hy ?? 0)];
    const ux = nx - sx, uy = ny - sy, x = sx + ux * Math.max(-6, d), y = sy + uy * Math.max(-6, d);
    return { x, y, ux, uy, z: zOn(x, y) };
  }
  i = Math.min(L - 1, Math.floor(d)); f = d - i; [ax, ay] = pts[i]; [bx, by] = pts[i + 1];
  const x = ax + (bx - ax) * f, y = ay + (by - ay) * f;
  return { x, y, ux: bx - ax, uy: by - ay, z: zOn(x, y) };
}
function zOn(x, y) {
  const o = objAt(Math.round(x), Math.round(y));
  if (o && o.b) return 0.9;
  const s = isWater(Math.round(x), Math.round(y)) ? 0 : hAt(x, y);
  return o && (o.t === 's' || o.t === 'd') ? tileTop(Math.round(x), Math.round(y)) : s;
}

// ---------- indeksy: stacje, zasięg, akceptacja ----------
let IX = null, IXver = '';
const ixSig = () => `${W.ver.obj}|${W.ver.ind}|${W.ver.st}|${W.ver.town}`;
export function idx() {
  const sig = ixSig(); if (IX && IXver === sig) return IX;
  IXver = sig;
  const stTiles = {}, houses = [], townHouses = {}, halls = {};
  for (const [i, o] of W.obj) {
    if (o.t === 's') (stTiles[o.s] = stTiles[o.s] || []).push(i);
    else if (o.t === 'h') { houses.push(i); (townHouses[o.w] = townHouses[o.w] || []).push(i); }
    else if (o.t === 'c') halls[o.w] = i;
  }
  // zasięg stacji
  const catchSet = {}, houseSt = new Map(), indSt = {}, stInd = {}, stTown = {}, acc = {};
  for (const sid of Object.keys(stTiles)) {
    const set = new Set();
    for (const i of stTiles[sid]) {
      const o = W.obj.get(i), R = RADIUS[o.k] || 3, x = tx(i), y = ty(i);
      for (let j = -R; j <= R; j++) for (let k = -R; k <= R; k++) { const nx = x + k, ny = y + j; if (inMap(nx, ny)) set.add(ny * N + nx); }
    }
    catchSet[sid] = set;
    const a = {}, towns = {}, inds = new Set();
    for (const i of set) {
      const o = W.obj.get(i);
      if (o && o.t === 'h') {
        const H = HOUSES[o.k] || HOUSES[0];
        for (const [c, n] of Object.entries(H.acc)) a[c] = (a[c] || 0) + n;
        (houseSt.get(i) || houseSt.set(i, []).get(i)).push(sid);
        towns[o.w] = (towns[o.w] || 0) + H.pop + 1;
      } else if (o && o.t === 'c') {
        for (const [c, n] of Object.entries(HALL_ACC)) a[c] = (a[c] || 0) + n;
        towns[o.w] = (towns[o.w] || 0) + 1e6;
      } else if (o && o.t === 'q') { a.pass = (a.pass || 0) + 3; a.mail = (a.mail || 0) + 3; }
      const ind = W.occ.get(i);
      if (ind && !inds.has(ind)) { inds.add(ind); const T = IND[(W.ind[ind] || {}).t]; if (T && T.inp) for (const c of Object.keys(T.inp)) a[c] = (a[c] || 0) + 8; }
    }
    acc[sid] = a;
    stInd[sid] = [...inds];
    for (const id of inds) (indSt[id] = indSt[id] || []).push(sid);
    const best = Object.entries(towns).sort((p, q) => q[1] - p[1])[0];
    stTown[sid] = best ? best[0] : null;
  }
  const townSt = {};
  for (const [sid, tw] of Object.entries(stTown)) if (tw) (townSt[tw] = townSt[tw] || []).push(sid);
  IX = { stTiles, catchSet, houseSt, indSt, stInd, stTown, townSt, acc, houses, townHouses, halls };
  return IX;
}
export const accepts = (sid, c) => ((idx().acc[sid] || {})[c] || 0) >= 8;
export const acceptList = (sid) => Object.entries(idx().acc[sid] || {}).filter(([, n]) => n >= 8).map(([c]) => c);
// co stacja może zabrać: ładunki z zakładów w zasięgu + pasażerowie/poczta z domów
export function supplyList(sid) {
  const I = idx(), s = new Set();
  for (const id of I.stInd[sid] || []) { const T = IND[(W.ind[id] || {}).t]; if (!T) continue; for (const c of Object.keys(T.out || {})) s.add(c); for (const v of Object.values(T.inp || {})) if (v && typeof v === 'object') for (const c of Object.keys(v)) s.add(c); }
  for (const i of I.catchSet[sid] || []) { const o = W.obj.get(i); if (o && o.t === 'h' && (HOUSES[o.k] || {}).pop) { s.add('pass'); s.add('mail'); break; } }
  return [...s];
}
// ładunki, które zakład wypuszcza (pierwotne + przetworzone)
export function indOutputs(t) {
  const T = IND[t]; if (!T) return [];
  if (T.out) return Object.keys(T.out);
  const s = new Set(); for (const v of Object.values(T.inp || {})) if (v && typeof v === 'object') for (const c of Object.keys(v)) s.add(c);
  return [...s];
}
export const stTilesOf = (sid) => idx().stTiles[sid] || [];
export function stFacilities(sid) {
  let f = 0; for (const i of stTilesOf(sid)) { const k = (W.obj.get(i) || {}).k; f |= k === 'road' ? 1 : k === 'rail' ? 2 : k === 'dock' ? 4 : k === 'air' ? 8 : 0; }
  return f;
}
export const KIND_BIT = { road: 1, rail: 2, ship: 4, air: 8 };
export function nearestTown(x, y, maxD = 1e9) {
  let best = null, bd = maxD * maxD;
  for (const [id, T] of Object.entries(W.towns)) { const d = (T.x - x) ** 2 + (T.y - y) ** 2; if (d < bd) { bd = d; best = id; } }
  return best;
}
export function townPop(tw) {
  let p = 0; for (const i of idx().townHouses[tw] || []) p += (HOUSES[(W.obj.get(i) || {}).k] || HOUSES[0]).pop;
  return p;
}
export const money = (n) => (n < 0 ? '−' : '') + Math.round(Math.abs(n)).toLocaleString('pl-PL') + ' $';
export const fmt = (n) => Math.round(n).toLocaleString('pl-PL');
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const cargoName = (c) => (CARGO[c] || { n: c }).n;
export { COLORS, KIND };
