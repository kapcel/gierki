// Generator świata 256×256: wysokości, morze, rzeki, grunty, miasta, zakłady (wszystko z jednego ziarna).
import { N, NV, MAXH, IND, DX, DY, HOUSES } from './data.js';
import { W, G, ti, vi, inMap, corners, slope, objAt, indAt, setObj, setG, rebuildOcc } from './world.js';
import { townName, foundTown, growStep } from './town.js';

export function rng(seed) {
  let a = seed >>> 0 || 1;
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function makeNoise(R) {
  const P = 512, g = new Float32Array(P * P); for (let i = 0; i < g.length; i++) g[i] = R();
  const at = (x, y) => g[(((y % P) + P) % P) * P + (((x % P) + P) % P)];
  const sm = (t) => t * t * (3 - 2 * t);
  const v = (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), fx = sm(x - xi), fy = sm(y - yi); const a = at(xi, yi), b = at(xi + 1, yi), c = at(xi, yi + 1), d = at(xi + 1, yi + 1); return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy; };
  return (x, y, oct = 5, f = 1) => { let s = 0, amp = 1, tot = 0; for (let o = 0; o < oct; o++) { s += v(x * f + o * 31.7, y * f - o * 17.3) * amp; tot += amp; amp *= 0.5; f *= 2; } return s / tot; };
}
// wygładzenie: sąsiednie wierzchołki (8 kierunków) różnią się najwyżej o 1
function chamfer(H) {
  const at = (x, y) => H[y * NV + x];
  for (let y = 0; y < NV; y++) for (let x = 0; x < NV; x++) {
    let h = at(x, y);
    if (x > 0) h = Math.min(h, at(x - 1, y) + 1);
    if (y > 0) { h = Math.min(h, at(x, y - 1) + 1); if (x > 0) h = Math.min(h, at(x - 1, y - 1) + 1); if (x < NV - 1) h = Math.min(h, at(x + 1, y - 1) + 1); }
    H[y * NV + x] = h;
  }
  for (let y = NV - 1; y >= 0; y--) for (let x = NV - 1; x >= 0; x--) {
    let h = at(x, y);
    if (x < NV - 1) h = Math.min(h, at(x + 1, y) + 1);
    if (y < NV - 1) { h = Math.min(h, at(x, y + 1) + 1); if (x < NV - 1) h = Math.min(h, at(x + 1, y + 1) + 1); if (x > 0) h = Math.min(h, at(x - 1, y + 1) + 1); }
    H[y * NV + x] = h;
  }
}
// zmiana wysokości wierzchołka z dopasowaniem sąsiadów (bez obiektów — tylko przy tworzeniu świata)
export function genSetV(x, y, h) {
  const H = W.H; const q = [[x, y]]; H[vi(x, y)] = h;
  while (q.length) {
    const [cx, cy] = q.pop(), ch = H[vi(cx, cy)];
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const nx = cx + i, ny = cy + j; if ((!i && !j) || nx < 0 || ny < 0 || nx >= NV || ny >= NV) continue;
      const k = vi(nx, ny);
      if (H[k] > ch + 1) { H[k] = ch + 1; q.push([nx, ny]); } else if (H[k] < ch - 1) { H[k] = ch - 1; q.push([nx, ny]); }
    }
  }
}
function flattenTiles(x0, y0, x1, y1, h) {
  for (let y = y0; y <= y1 + 1; y++) for (let x = x0; x <= x1 + 1; x++) if (x >= 0 && y >= 0 && x < NV && y < NV) genSetV(x, y, h);
}
function fixWater() {
  // woda tylko tam, gdzie wszystkie narożniki są na poziomie 0
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    if (W.G[ti(x, y)] !== G.WATER) continue;
    const c = corners(x, y); if (c[0] || c[1] || c[2] || c[3]) W.G[ti(x, y)] = G.SAND;
  }
}

// opt: { water: 0..1 udział wody, hills: 0.5..1.5, towns, ind: mnożnik zakładów, rivers }
export function generate(seed, opt = {}) {
  const o = { water: 0.28, hills: 1, towns: 20, ind: 1, rivers: 7, ...opt };
  const R = rng(seed), noise = makeNoise(R), moist = makeNoise(R), rough = makeNoise(R);
  W.obj.clear(); W.ind = {}; W.towns = {}; W.st = {}; W.veh = {};
  // 1. surowe wysokości wierzchołków
  const raw = new Float32Array(NV * NV);
  for (let y = 0; y < NV; y++) for (let x = 0; x < NV; x++) {
    const base = noise(x / 110, y / 110, 5);
    const ridge = 1 - Math.abs(rough(x / 70, y / 70, 4) * 2 - 1);
    raw[y * NV + x] = base * 0.78 + ridge * 0.22 * base;
  }
  const sorted = Float32Array.from(raw).sort();
  const sea = sorted[Math.floor(sorted.length * o.water)], top = sorted[sorted.length - 1];
  const H = W.H;
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] <= sea) { H[i] = 0; continue; }
    const t = (raw[i] - sea) / (top - sea);
    H[i] = Math.max(0, Math.min(MAXH, Math.floor(Math.pow(t, 1.35) * MAXH * o.hills * 1.15)));
  }
  chamfer(H);
  // 2. woda: kafle o środku poniżej poziomu morza i płaskie na wysokości 0
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const c = corners(x, y), r = (raw[y * NV + x] + raw[y * NV + x + 1] + raw[(y + 1) * NV + x] + raw[(y + 1) * NV + x + 1]) / 4;
    W.G[ti(x, y)] = !c[0] && !c[1] && !c[2] && !c[3] && r <= sea ? G.WATER : G.GRASS;
  }
  // 3. rzeki: od wzniesień do morza najniższą drogą (Dijkstra po wysokości)
  for (let rv = 0; rv < o.rivers; rv++) {
    let sx = -1, sy = -1;
    for (let k = 0; k < 300; k++) { const x = 8 + Math.floor(R() * (N - 16)), y = 8 + Math.floor(R() * (N - 16)); if (corners(x, y)[0] >= 5) { sx = x; sy = y; break; } }
    if (sx < 0) continue;
    const dist = new Float32Array(N * N).fill(1e9), prev = new Int32Array(N * N).fill(-1), done = new Uint8Array(N * N);
    const heap = [[0, ti(sx, sy)]]; dist[ti(sx, sy)] = 0; let goal = -1;
    const push = (d, i) => { heap.push([d, i]); let c = heap.length - 1; while (c > 0) { const p = (c - 1) >> 1; if (heap[p][0] <= heap[c][0]) break; [heap[p], heap[c]] = [heap[c], heap[p]]; c = p; } };
    const pop = () => { const t = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let c = 0; for (;;) { const a = 2 * c + 1, b = a + 1; let m = c; if (a < heap.length && heap[a][0] < heap[m][0]) m = a; if (b < heap.length && heap[b][0] < heap[m][0]) m = b; if (m === c) break; [heap[m], heap[c]] = [heap[c], heap[m]]; c = m; } } return t; };
    while (heap.length) {
      const [d, i] = pop(); if (done[i]) continue; done[i] = 1;
      if (W.G[i] === G.WATER && i !== ti(sx, sy)) { goal = i; break; }
      const x = i % N, y = (i / N) | 0;
      for (let k = 0; k < 4; k++) {
        const nx = x + DX[k], ny = y + DY[k]; if (!inMap(nx, ny)) continue;
        const ni = ti(nx, ny), c = corners(nx, ny), h = (c[0] + c[1] + c[2] + c[3]) / 4;
        const nd = d + 1 + h * h * 1.5 + moist(nx / 9, ny / 9, 2) * 3;
        if (nd < dist[ni]) { dist[ni] = nd; prev[ni] = i; push(nd, ni); }
      }
    }
    if (goal < 0) continue;
    const path = []; for (let i = prev[goal]; i >= 0; i = prev[i]) path.push(i);
    if (path.length < 25) continue;
    path.forEach((i, n) => {
      const x = i % N, y = (i / N) | 0;
      for (const [vx, vy] of [[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]]) H[vi(vx, vy)] = 0;
      W.G[i] = G.WATER;
      if (n > path.length * 0.6 && R() < 0.5) { const nx = x + (R() < 0.5 ? 1 : 0), ny = y + (R() < 0.5 ? 1 : 0); if (inMap(nx, ny)) { for (const [vx, vy] of [[nx, ny], [nx + 1, ny], [nx, ny + 1], [nx + 1, ny + 1]]) H[vi(vx, vy)] = 0; W.G[ti(nx, ny)] = G.WATER; } }
    });
    chamfer(H);
  }
  fixWater();
  // 4. grunty: lasy, piasek, skały
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = ti(x, y); if (W.G[i] === G.WATER) continue;
    const c = corners(x, y), h = (c[0] + c[1] + c[2] + c[3]) / 4, m = moist(x / 40, y / 40, 4), r = R();
    let nearW = false; for (let k = 0; k < 4 && !nearW; k++) nearW = W.G[ti(Math.max(0, Math.min(N - 1, x + DX[k])), Math.max(0, Math.min(N - 1, y + DY[k])))] === G.WATER;
    let g = G.GRASS;
    if (h >= MAXH * 0.72 || (h >= MAXH * 0.5 && rough(x / 12, y / 12, 2) > 0.66)) g = G.ROCK;
    else if (nearW && h < 1 && r < 0.75) g = G.SAND;
    else if (m > 0.57) g = G.FOREST;
    else if (m > 0.5 || r < 0.04) g = G.TREES;
    else if (m < 0.3 && h < 3 && rough(x / 20, y / 20, 2) > 0.55) g = G.SAND;
    W.G[i] = g;
  }
  // 5. miasta
  const used = new Set(), towns = [];
  const okTown = (x, y) => {
    if (x < 8 || y < 8 || x > N - 9 || y > N - 9) return false;
    let lo = 99, hi = -1, water = 0;
    for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) { const c = corners(x + i, y + j); lo = Math.min(lo, ...c); hi = Math.max(hi, ...c); if (W.G[ti(x + i, y + j)] === G.WATER) water++; }
    return water === 0 && hi - lo <= 2 && hi < 10;
  };
  for (let tries = 0; tries < 6000 && towns.length < o.towns; tries++) {
    const x = Math.floor(R() * N), y = Math.floor(R() * N);
    if (!okTown(x, y) || towns.some((T) => Math.hypot(T.x - x, T.y - y) < 24)) continue;
    const c = corners(x, y); flattenTiles(x - 2, y - 2, x + 2, y + 2, Math.max(...c));
    const id = 't' + towns.length;
    W.towns[id] = { n: townName(R, used), x, y, pop: 0, hc: 0, mat: 0, gr: 0, r: {}, born: 0 };
    towns.push({ id, x, y });
  }
  fixWater();
  for (const T of towns) {
    const ctx = { roads: [], specials: {} };
    foundTown(T.id, T.x, T.y, ctx);
    const size = R(); const steps = size < 0.4 ? 90 : size < 0.8 ? 180 : size < 0.95 ? 340 : 600;
    for (let s = 0; s < steps; s++) growStep(T.id, R, true, ctx);
  }
  // 6. zakłady
  const inds = [];
  const types = Object.keys(IND);
  let seq = 0;
  for (const t of types) {
    const T = IND[t], want = Math.max(1, Math.round(T.count * o.ind));
    let placed = 0;
    for (let tries = 0; tries < 3000 && placed < want; tries++) {
      const x = 3 + Math.floor(R() * (N - 6 - T.w)), y = 3 + Math.floor(R() * (N - 6 - T.h));
      if (!indSiteOk(t, x, y, inds)) continue;
      const c = []; for (let j = 0; j <= T.h; j++) for (let i = 0; i <= T.w; i++) c.push(W.H[vi(x + i, y + j)]);
      c.sort((a, b) => a - b); const h = Math.max(1, c[c.length >> 1]);
      flattenTiles(x, y, x + T.w - 1, y + T.h - 1, h);
      for (let j = 0; j < T.h; j++) for (let i = 0; i < T.w; i++) W.G[ti(x + i, y + j)] = t === 'forest' ? G.FOREST : G.GRASS;
      const id = 'i' + (seq++);
      W.ind[id] = newIndustry(t, x, y, R);
      inds.push({ x, y, w: T.w, h: T.h });
      placed++;
    }
  }
  fixWater();
  rebuildOcc();
  for (const id of Object.keys(W.ind)) nameIndustry(id);
  for (const [id, d] of Object.entries(W.ind)) if (IND[d.t].fields) plantFields(d, R);
  // 7. przelicz populację miast
  for (const id of Object.keys(W.towns)) { W.towns[id].pop = 0; W.towns[id].hc = 0; }
  for (const [, ob] of W.obj) if (ob.t === 'h' && W.towns[ob.w]) { W.towns[ob.w].pop += HOUSES[ob.k].pop; W.towns[ob.w].hc++; }
  return { towns: towns.length, inds: Object.keys(W.ind).length };
}

export function indSiteOk(t, x, y, others) {
  const T = IND[t];
  if (x < 2 || y < 2 || x + T.w > N - 2 || y + T.h > N - 2) return false;
  let forest = 0, lo = 99, hi = -1;
  for (let j = -1; j <= T.h; j++) for (let i = -1; i <= T.w; i++) {
    const nx = x + i, ny = y + j, inside = i >= 0 && j >= 0 && i < T.w && j < T.h;
    if (!inMap(nx, ny)) return false;
    if (inside) {
      if (W.G[ti(nx, ny)] === G.WATER || objAt(nx, ny) || indAt(nx, ny)) return false;
      const g = W.G[ti(nx, ny)]; if (g === G.FOREST || g === G.TREES) forest++;
      const c = corners(nx, ny); lo = Math.min(lo, ...c); hi = Math.max(hi, ...c);
    } else if (objAt(nx, ny) || indAt(nx, ny)) return false;
  }
  if (hi - lo > 2) return false;
  if (T.ter === 'forest' && forest < T.w * T.h * 0.5) return false;
  if (T.ter === 'flat' && (hi > 7 || hi - lo > 1)) return false;
  if (T.ter === 'low' && hi > 4) return false;
  for (const tw of Object.values(W.towns)) if (Math.hypot(tw.x - x, tw.y - y) < 9) return false;
  for (const p of others || Object.values(W.ind).map((d) => ({ x: d.x, y: d.y, w: IND[d.t].w, h: IND[d.t].h }))) {
    if (x < p.x + p.w + 7 && x + T.w + 7 > p.x && y < p.y + p.h + 7 && y + T.h + 7 > p.y) return false;
  }
  return true;
}
export function newIndustry(t, x, y, R, born = 0) {
  const T = IND[t], p = {};
  for (const [c, n] of Object.entries(T.out || {})) p[c] = Math.round(n * (0.7 + R() * 0.6));
  return { t, x, y, n: IND[t].n, p, base: { ...p }, s: {}, cm: {}, ct: {}, lm: {}, lt: {}, born, pw: 0, nt: 0 };
}
export function nameIndustry(id) {
  const d = W.ind[id]; let best = null, bd = 1e9;
  for (const T of Object.values(W.towns)) { const dd = Math.hypot(T.x - d.x, T.y - d.y); if (dd < bd) { bd = dd; best = T; } }
  const base = IND[d.t].n + (best ? ' ' + best.n : '');
  const taken = new Set(Object.entries(W.ind).filter(([k]) => k !== id).map(([, v]) => v.n));
  let n = base; for (let k = 2; taken.has(n); k++) n = base + ' ' + (['II', 'III', 'IV', 'V', 'VI'][k - 2] || k);
  d.n = n;
}
export function plantFields(d, R) {
  const T = IND[d.t];
  for (let j = -3; j < T.h + 3; j++) for (let i = -3; i < T.w + 3; i++) {
    const x = d.x + i, y = d.y + j; if (!inMap(x, y) || objAt(x, y) || indAt(x, y)) continue;
    const g = W.G[ti(x, y)]; if (g === G.WATER || g === G.ROCK || slope(x, y).steep) continue;
    if (R() < 0.8) W.G[ti(x, y)] = G.FARM;
  }
}
export { setG, setObj };
