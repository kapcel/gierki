// Rozwój miast: nowe ulice, domy, ulepszanie zabudowy. Używa go generator świata i symulacja hosta.
import { N, DX, DY, OPP, HOUSES, TOWN_ROOTS, TOWN_PRE, TOWN_FIXED } from './data.js';
import { W, G, objAt, indAt, inMap, isWater, slope, slopeDirs, setObj, setG, ti } from './world.js';

export function townName(R, used) {
  for (let k = 0; k < 200; k++) {
    let n;
    if (R() < 0.3) n = TOWN_FIXED[Math.floor(R() * TOWN_FIXED.length)];
    else { const p = TOWN_PRE[Math.floor(R() * TOWN_PRE.length)], r = TOWN_ROOTS[Math.floor(R() * TOWN_ROOTS.length)]; n = (p ? p + ' ' : '') + r; }
    if (!used.has(n)) { used.add(n); return n; }
  }
  const n = 'Osada ' + (used.size + 1); used.add(n); return n;
}

const clearGround = (x, y) => { const g = W.G[ti(x, y)]; if (g === G.FOREST || g === G.TREES || g === G.FARM || g === G.ROCK) setG(x, y, G.GRASS); };
function addRoadBit(x, y, d) {
  const o = objAt(x, y); if (!o || o.t !== 'r' || o.o !== 'town') return;
  if (!(slopeDirs(x, y) >> d & 1)) return;
  if (!(o.m >> d & 1)) setObj(ti(x, y), { ...o, m: o.m | (1 << d) });
}
// nowa ulica na (x,y), dochodząca od strony kierunku fromDir (czyli z kafla x−dx, y−dy)
export function placeTownRoad(tid, x, y, fromDir, ctx) {
  if (!inMap(x, y) || isWater(x, y) || objAt(x, y) || indAt(x, y)) return false;
  const allowed = slopeDirs(x, y), back = OPP(fromDir);
  if (!(allowed >> back & 1)) return false;
  let m = 1 << back;
  for (let d = 0; d < 4; d++) {
    if (d === back || !(allowed >> d & 1)) continue;
    const n = objAt(x + DX[d], y + DY[d]);
    if (n && n.t === 'r' && n.o === 'town' && (slopeDirs(x + DX[d], y + DY[d]) >> OPP(d) & 1)) m |= 1 << d;
  }
  clearGround(x, y);
  setObj(ti(x, y), { t: 'r', o: 'town', w: tid, m });
  addRoadBit(x - DX[fromDir], y - DY[fromDir], fromDir);
  for (let d = 0; d < 4; d++) if (m >> d & 1 && d !== back) addRoadBit(x + DX[d], y + DY[d], OPP(d));
  if (ctx) ctx.roads.push(ti(x, y));
  return true;
}
function pickHouse(T, R, gen, ctx) {
  const pop = T.pop || 0, sp = ctx.specials;
  if (pop >= HOUSES[5].from && (sp[5] || 0) < 1 + pop / 1500 && R() < 0.2) return 5;
  if (pop >= HOUSES[6].from && (sp[6] || 0) < 1 + pop / 2500 && R() < 0.15) return 6;
  if (pop >= HOUSES[7].from && !sp[7] && R() < 0.3) return 7;
  let k = 0;
  for (let i = 1; i <= 4; i++) if (pop >= HOUSES[i].from && R() < 0.55) k = i;
  if (!gen) while (k > 0 && (T.mat || 0) < HOUSES[k].mat) k--;
  return k;
}
// ctx = { roads: [indeksy ulic miasta], specials: {typ: liczba} } — przygotowuje wywołujący
export function townCtx(tid) {
  const roads = [], specials = {};
  for (const [i, o] of W.obj) {
    if (o.w !== tid) continue;
    if (o.t === 'r') roads.push(i);
    else if (o.t === 'h' && HOUSES[o.k] && HOUSES[o.k].special) specials[o.k] = (specials[o.k] || 0) + 1;
  }
  return { roads, specials };
}
// jeden krok rozwoju; zwraca true, jeśli coś zbudowano. gen = darmowe materiały (tworzenie świata)
export function growStep(tid, R, gen, ctx) {
  const T = W.towns[tid]; if (!T || !ctx.roads.length) return false;
  const pop = T.pop || 0, rad = Math.min(34, 4 + Math.sqrt(pop) / 2.4);
  const ri = ctx.roads[Math.floor(R() * ctx.roads.length)], rx = ri % N, ry = (ri / N) | 0;
  const d = Math.floor(R() * 4), nx = rx + DX[d], ny = ry + DY[d];
  if (!inMap(nx, ny) || isWater(nx, ny) || Math.hypot(nx - T.x, ny - T.y) > rad) return false;
  const o = objAt(nx, ny);
  const gx = ((nx - T.x) % 4 + 4) % 4 === 0, gy = ((ny - T.y) % 4 + 4) % 4 === 0;
  if (!o && !indAt(nx, ny)) {
    const alongGrid = (d === 0 || d === 2) ? gy : gx;
    if (alongGrid) return placeTownRoad(tid, nx, ny, d, ctx);
    if (gx || gy) return false;
    if (slope(nx, ny).steep) return false;
    const k = pickHouse(T, R, gen, ctx);
    if (!gen && HOUSES[k].mat) T.mat = Math.max(0, (T.mat || 0) - HOUSES[k].mat);
    clearGround(nx, ny);
    setObj(ti(nx, ny), { t: 'h', o: 'town', w: tid, k });
    if (HOUSES[k].special) ctx.specials[k] = (ctx.specials[k] || 0) + 1;
    T.pop = pop + HOUSES[k].pop; T.hc = (T.hc || 0) + 1;
    return true;
  }
  if (o && o.t === 'h' && o.w === tid && o.k < 4 && !HOUSES[o.k].special) {
    const k2 = o.k + 1, H2 = HOUSES[k2];
    const centre = Math.hypot(nx - T.x, ny - T.y) < rad * (k2 >= 3 ? 0.45 : 0.75);
    if (pop < H2.from || !centre || R() > 0.5) return false;
    if (!gen) { if ((T.mat || 0) < H2.mat) return false; T.mat -= H2.mat; }
    setObj(ti(nx, ny), { ...o, k: k2 });
    T.pop = pop + H2.pop - HOUSES[o.k].pop;
    return true;
  }
  return false;
}
// założenie miasta: skrzyżowanie w środku, ratusz obok, cztery ulice
export function foundTown(tid, x, y, ctx) {
  const T = W.towns[tid];
  clearGround(x, y);
  setObj(ti(x, y), { t: 'r', o: 'town', w: tid, m: slopeDirs(x, y) || 15 });
  ctx.roads.push(ti(x, y));
  for (let d = 0; d < 4; d++) for (let s = 1; s <= 4; s++) if (!placeTownRoad(tid, x + DX[d] * s, y + DY[d] * s, d, ctx)) break;
  if (inMap(x + 1, y + 1) && !objAt(x + 1, y + 1) && !isWater(x + 1, y + 1)) { clearGround(x + 1, y + 1); setObj(ti(x + 1, y + 1), { t: 'c', o: 'town', w: tid }); }
  T.pop = T.pop || 0; T.hc = T.hc || 0;
}
