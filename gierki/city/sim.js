// Symulacja świata. Działa tylko u hosta (jednego z graczy online) — reszta widzi wyniki przez bazę.
import {
  N, IND, HOUSES, CARGO, VEH, KIND, TOWN_NEEDS, TOWN_ACCEPT, DPM, DPY, POWER_RADIUS, COST, MAINT, DX, DY, OPP,
  tilesPerDay, DEFAULT_SET, COLORS, START_YEAR, AX_X, AX_Y,
} from './data.js';
import {
  W, G, DIRTY, ti, tx, ty, K, KI, kToI, parseK, objAt, setObj, setH, setG, encH, encG, rebuildOcc, roadMask, railMask,
  gameNow, now, SET, idx, accepts, stTilesOf, stFacilities, capOf, runCostOf, vehValue, vehCostOf, pathPts, forgetPath,
  model, vehName, money, fmt, dateOf, yearOf, isWater, coName, KIND_BIT, indOutputs, townPop,
} from './world.js';
import { findPath } from './path.js';
import * as PL from './plan.js';
import { generate, newIndustry, nameIndustry, plantFields, indSiteOk, rng } from './gen.js';
import { growStep, townCtx } from './town.js';

export const host = { active: false, store: null, timer: null, cmdQ: [], seen: new Set(), lazyAt: 0, onState: null };
const DP = new Set(), LZ = new Set(), RAW = {};
const accF = new Map();                       // ułamki produkcji (tylko w pamięci hosta)
const R = Math.random;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const LOAN_STEP = 10000;

export const dirt = (p, lazy = false) => (lazy ? LZ : DP).add(p);
const raw = (p, v) => { RAW[p] = v; };
function resolve(path) {
  const parts = path.split('/');
  let cur = { st: W.st, ind: W.ind, towns: W.towns, veh: W.veh, co: W.co, clock: W.clock, meta: W.meta, sub: W.sub }[parts[0]];
  if (parts[0] === 'clock' || parts[0] === 'meta') { for (let k = 1; k < parts.length; k++) cur = cur == null ? null : cur[parts[k]]; return cur ?? null; }
  for (let k = 1; k < parts.length; k++) { if (cur == null) return null; cur = cur[parts[k]]; }
  return cur === undefined ? null : cur;
}
export function flush(lazy) {
  const up = {};
  for (const i of DIRTY.obj) up['obj/' + KI(i)] = W.obj.get(i) || null;
  for (const y of DIRTY.hrows) up['map/h/' + y] = encH(y);
  for (const y of DIRTY.grows) up['map/g/' + y] = encG(y);
  DIRTY.obj.clear(); DIRTY.hrows.clear(); DIRTY.grows.clear();
  const paths = [...DP, ...(lazy ? LZ : [])]; DP.clear(); if (lazy) LZ.clear();
  const set = new Set(paths);
  for (const p of paths) {
    const parts = p.split('/'); let skip = false;
    for (let k = 1; k < parts.length && !skip; k++) if (set.has(parts.slice(0, k).join('/'))) skip = true;
    if (!skip) up[p] = resolve(p);
  }
  for (const k of Object.keys(RAW)) { up[k] = RAW[k]; delete RAW[k]; }
  if (Object.keys(up).length && host.store) return host.store.update(up).catch((e) => console.warn('zapis', e));
}

// ---------- wiadomości ----------
let newsSeq = 0;
export function news(m, o = {}) {
  const id = 'n' + Date.now().toString(36) + (newsSeq++ % 1000).toString(36).padStart(2, '0');
  const rec = { m, t: Math.floor(gameNow()), k: o.k || '' };
  if (o.x != null) { rec.x = o.x; rec.y = o.y; }
  raw('news/' + id, rec);
  host.newsIds = host.newsIds || [];
  host.newsIds.push(id);
  while (host.newsIds.length > 50) raw('news/' + host.newsIds.shift(), null);
}
function tell(u, m, k = '') { if (!u || u === 'town' || u === 'sys') return; raw(`msg/${u}/m${Date.now().toString(36)}${(newsSeq++ % 1000)}`, { m, k, t: now() }); }

// ---------- finanse ----------
const newFin = () => ({});
function charge(u, n, cat) {
  const c = W.co[u]; if (!c || !n) return;
  c.cash = Math.round((c.cash || 0) - n); c.fin = c.fin || {}; c.fin[cat] = Math.round((c.fin[cat] || 0) + n); c.me = Math.round((c.me || 0) + n);
  dirt(`co/${u}/cash`); dirt(`co/${u}/fin`); dirt(`co/${u}/me`);
}
function earn(u, n, cat) {
  const c = W.co[u]; if (!c || !n) return;
  c.cash = Math.round((c.cash || 0) + n); c.fin = c.fin || {}; c.fin[cat] = Math.round((c.fin[cat] || 0) + n); c.mi = Math.round((c.mi || 0) + n);
  dirt(`co/${u}/cash`); dirt(`co/${u}/fin`); dirt(`co/${u}/mi`);
}
function fuelMult(k) { const f = (W.meta && W.meta.fuel) || 1; return k === 'rail' ? 0.6 + 0.4 * f : f; }

// ---------- wykonanie planów budowy ----------
function execPlan(u, p, free) {
  if (!p) return 'Błędny rozkaz.';
  if (p.err) return p.err;
  const c = W.co[u];
  if (!free) { if (!c) return 'Najpierw załóż firmę.'; if (p.cost > 0 && c.cash < p.cost) return `Za mało pieniędzy (potrzeba ${money(p.cost)}). Weź kredyt w oknie Finanse.`; }
  const removed = new Set();
  for (const op of p.ops) applyOp(op, u, removed);
  if (!free && p.cost) charge(u, p.cost, 'bud');
  if (removed.size) reroute(removed);
  return null;
}
function applyOp(op, u, removed) {
  switch (op[0]) {
    case 'h': setH(op[1], op[2], op[3]); break;
    case 'g': setG(op[1], op[2], op[3]); break;
    case 'obj': {
      const i = op[1], old = W.obj.get(i), nv = op[2];
      if (old && (roadMask(old) || railMask(old)) && (!nv || roadMask(nv) !== roadMask(old) || railMask(nv) !== railMask(old))) removed.add(i);
      if (old && old.t === 'h' && W.towns[old.w] && (!nv || nv.t !== 'h')) { const T = W.towns[old.w]; T.pop = Math.max(0, (T.pop || 0) - (HOUSES[old.k] || HOUSES[0]).pop); T.hc = Math.max(0, (T.hc || 1) - 1); dirt('towns/' + old.w); }
      setObj(i, nv); break;
    }
    case 'st':
      if (op[2]) { if (!W.st[op[1]]) W.st[op[1]] = op[2]; }
      else delete W.st[op[1]];
      W.ver.st++; dirt('st/' + op[1]); break;
    case 'ind': if (!op[2] && W.ind[op[1]]) { news(`🏭 ${W.ind[op[1]].n} została zlikwidowana.`, { k: 'ind' }); delete W.ind[op[1]]; rebuildOcc(); W.ver.ind++; dirt('ind/' + op[1]); } break;
    case 'fund': createIndustry(op[1], op[2], op[3], u); break;
    case 'town': { const T = W.towns[op[1]]; if (T) { T.r = T.r || {}; T.r[u] = clamp((T.r[u] ?? 50) + op[2], 0, 100); dirt(`towns/${op[1]}/r`); } break; }
    case 'cof': { const c = W.co[op[1]]; if (c) { if (op[3] == null) delete c[op[2]]; else c[op[2]] = op[3]; dirt(`co/${op[1]}/${op[2]}`); } break; }
  }
}
function createIndustry(t, x, y, u) {
  const id = 'i' + Date.now().toString(36) + Math.floor(R() * 1000).toString(36);
  W.ind[id] = newIndustry(t, x, y, R, Math.floor(gameNow()));
  for (let j = 0; j < IND[t].h; j++) for (let i = 0; i < IND[t].w; i++) setG(x + i, y + j, t === 'forest' ? G.FOREST : G.GRASS);
  rebuildOcc(); nameIndustry(id); W.ver.ind++;
  if (IND[t].fields) { const before = new Uint8Array(W.G); plantFields(W.ind[id], R); for (let k = 0; k < before.length; k++) if (before[k] !== W.G[k]) { DIRTY.grows.add((k / N) | 0); } }
  dirt('ind/' + id);
  news(`${IND[t].ic} ${u && u !== 'sys' ? coName(u) + ' finansuje nowy zakład: ' : 'Nowy zakład: '}${W.ind[id].n}.`, { k: 'ind', x: x + 1, y: y + 1 });
  return id;
}

// ---------- pojazdy ----------
const curTile = (id, v) => { const pts = pathPts(v, id), e = pts[pts.length - 1]; return ti(e[0], e[1]); };
function stationTargets(v, sid) {
  const out = [];
  for (const i of stTilesOf(sid)) {
    const o = W.obj.get(i); if (!o) continue;
    if (v.k === 'road' && o.k === 'road') out.push(i);
    else if (v.k === 'rail' && o.k === 'rail') out.push(i);
    else if (v.k === 'ship' && o.k === 'dock') { const x = tx(i) + DX[o.d], y = ty(i) + DY[o.d]; if (isWater(x, y)) out.push(ti(x, y)); }
  }
  return out;
}
export function airportCenter(sid) {
  for (const i of stTilesOf(sid)) { const o = W.obj.get(i); if (o && o.k === 'air' && o.p === 4) return [tx(i), ty(i)]; }
  return null;
}
function setLeg(id, v, start, res, st, tgt) {
  v.p0 = KI(start); v.pd = res.pd; v.t0 = gameNow(); v.sp = tilesPerDay(v.m); v.st = st; v.tg = tgt; v.te = v.t0 + res.pd.length / v.sp;
  forgetPath(id); dirt('veh/' + id);
}
function lost(id, v, why) {
  const first = v.st !== 'lost';
  v.st = 'lost'; v.te = gameNow() + 3; dirt('veh/' + id);
  if (first) tell(v.o, `⚠ ${vehName(v, id)}: ${why}`, 'bad');
}
// wyślij pojazd do stacji sid
function dispatch(id, v, sid) {
  const S = W.st[sid];
  if (!S) { lost(id, v, 'stacja z rozkazu nie istnieje.'); return; }
  if (v.k === 'air') {
    const c = airportCenter(sid); if (!c) { lost(id, v, 'brak lotniska na stacji docelowej.'); return; }
    const from = v.st === 'stop' && v.dep ? airportCenter(v.dep) || [v.bx, v.by] : [v.bx ?? c[0], v.by ?? c[1]];
    v.ax = from[0]; v.ay = from[1]; v.bx = c[0]; v.by = c[1]; v.t0 = gameNow(); v.sp = tilesPerDay(v.m); v.st = 'go'; v.tg = sid;
    v.te = v.t0 + Math.hypot(v.bx - v.ax, v.by - v.ay) / v.sp; dirt('veh/' + id); return;
  }
  const start = curTile(id, v), tg = stationTargets(v, sid);
  if (!tg.length) { lost(id, v, `${S.n} nie obsługuje tego typu pojazdów.`); return; }
  const res = findPath(v.k, start, tg, v.k === 'rail' ? v.o : null);
  if (!res) { lost(id, v, `brak połączenia do ${S.n}.`); return; }
  setLeg(id, v, start, res, 'go', sid);
}
function sendToDepot(id, v) {
  if (v.k === 'air') {
    const own = Object.entries(W.st).filter(([sid, s]) => s.o === v.o && airportCenter(sid));
    if (!own.length) return 'Brak własnego lotniska.';
    const p = vehicleXY(id, v); own.sort((a, b) => dist2(airportCenter(a[0]), p) - dist2(airportCenter(b[0]), p));
    dispatch(id, v, own[0][0]); v.st = 'go'; v.dp = 1; v.dep = own[0][0]; dirt('veh/' + id); return null;
  }
  const kind = v.k === 'ship' ? 'ship' : v.k;
  const deps = []; for (const [i, o] of W.obj) if (o.t === 'd' && o.k === kind && o.o === v.o) deps.push(i);
  if (!deps.length) return 'Brak własnej zajezdni tego typu.';
  const start = curTile(id, v), res = findPath(v.k, start, deps, v.k === 'rail' ? v.o : null);
  if (!res) return 'Nie ma drogi do żadnej zajezdni.';
  setLeg(id, v, start, res, 'go', null); v.dp = 1; v.dep = KI(res.end); dirt('veh/' + id);
  return null;
}
const dist2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;
function vehicleXY(id, v) {
  if (v.k === 'air') { const t = gameNow(), len = Math.hypot(v.bx - v.ax, v.by - v.ay) || 1e-6, d = Math.min(len, Math.max(0, (t - v.t0) * v.sp)); return [v.ax + (v.bx - v.ax) * d / len, v.ay + (v.by - v.ay) * d / len]; }
  const pts = pathPts(v, id), L = pts.length - 1, d = v.st === 'go' ? Math.min(L, Math.max(0, Math.floor((gameNow() - v.t0) * v.sp))) : L;
  return pts[d];
}
const isFull = (v) => { const cap = capOf(v); let c = 0, n = 0; for (const [k, m] of Object.entries(cap)) { c += m; n += (v.ld && v.ld[k] ? v.ld[k].n : 0); } return c > 0 && n >= c; };
function arrive(id, v) {
  if (v.dp) {                                   // dojazd do zajezdni
    v.dp = 0; v.st = 'stop'; v.ld = {}; dirt('veh/' + id);
    if (v.sell) { sellVeh(id, v); return; }
    tell(v.o, `🔧 ${vehName(v, id)} czeka w zajezdni.`);
    return;
  }
  const sid = v.tg; v.tg = null;
  if (!sid || !W.st[sid]) { nextOrder(id, v); return; }
  service(id, v, sid);
}
function payFor(c, n, distT, days) {
  const C = CARGO[c]; const tf = days <= C.d1 ? 1 : Math.max(0.12, 1 - (days - C.d1) / (C.d2 * 2));
  return C.rate * n * Math.max(1, distT) * tf * SET().pay;
}
function service(id, v, sid) {
  const S = W.st[sid], T = gameNow(), I = idx(), M = model(v);
  let moved = 0, pay = 0; const got = [];
  v.ld = v.ld || {};
  const order = (v.or || [])[v.ci] || {};
  // 1. rozładunek tego, co ta stacja przyjmuje
  for (const c of Object.keys(v.ld)) {
    const L = v.ld[c]; if (!L || !(L.n > 0)) { delete v.ld[c]; continue; }
    if (L.s === sid || !accepts(sid, c)) continue;
    const src = W.st[L.s], sx = src ? src.x : L.x, sy = src ? src.y : L.y;
    const distT = Math.abs((sx ?? S.x) - S.x) + Math.abs((sy ?? S.y) - S.y);
    let p = payFor(c, L.n, distT, T - L.d);
    const dest = deliverTo(sid, c, L.n);
    if (dest && dest.sat) p *= 0.5;
    const sub = subsidyFor(v.o, c, L.s, sid); if (sub) p *= sub;
    pay += p; moved += L.n; got.push(`${fmt(L.n)} ${CARGO[c].u} ${CARGO[c].n.toLowerCase()}`);
    if (!((S.fd || 0) & KIND_BIT[v.k])) firstArrival(S, sid, v);
    delete v.ld[c];
  }
  if (pay > 0) {
    pay = Math.round(pay);
    earn(v.o, pay, KIND[v.k].inc); v.py = Math.round((v.py || 0) + pay); v.lp = pay;
    if (pay >= 1000) tell(v.o, `${M.ic} ${vehName(v, id)} → ${S.n}: +${money(pay)} (${got.join(', ')})`, 'cash');
  }
  // 2. załadunek
  if (!(order.f & 2)) moved += loadAt(id, v, sid, T);
  v.st = 'ld'; v.te = T + 0.35 + moved / KIND[v.k].load; dirt('veh/' + id);
}
function loadAt(id, v, sid, T) {
  const S = W.st[sid], cap = capOf(v), M = model(v); let moved = 0;
  S.c = S.c || {};
  for (const [c, n] of Object.entries(cap)) {
    const has = v.ld[c] ? v.ld[c].n : 0, free = n - has;
    const sc = S.c[c] || (S.c[c] = { w: 0, r: 175, l: T, e: 1, v: M.kmh });
    sc.e = 1; sc.l = Math.floor(T); sc.v = M.kmh; sc.a = Math.floor(T - (v.born || 0));
    dirt(`st/${sid}/c/${c}`);
    if (free <= 0 || !(sc.w > 0)) continue;
    const take = Math.min(free, sc.w); sc.w -= take; moved += take;
    if (has) { const L = v.ld[c]; L.d = (L.d * has + T * take) / (has + take); L.n += take; }
    else v.ld[c] = { n: take, s: sid, d: T, x: S.x, y: S.y };
  }
  return moved;
}
function firstArrival(S, sid, v) {
  S.fd = (S.fd || 0) | KIND_BIT[v.k]; dirt(`st/${sid}/fd`);
  const tw = idx().stTown[sid], T = tw && W.towns[tw];
  const what = { road: 'pojazd', rail: 'pociąg', ship: 'statek', air: 'samolot' }[v.k];
  news(`🎉 Mieszkańcy ${T ? 'miasta ' + T.n : ''} świętują! Pierwszy ${what} firmy ${coName(v.o)} dotarł do: ${S.n}.`, { k: 'first', x: S.x, y: S.y });
}
// co się dzieje z dostarczonym ładunkiem: do zakładu (surowiec) albo do miasta
function deliverTo(sid, c, n) {
  const I = idx();
  for (const id of I.stInd[sid] || []) {
    const d = W.ind[id], T = d && IND[d.t]; if (!T || !T.inp || T.inp[c] === undefined) continue;
    d.s = d.s || {}; d.s[c] = (d.s[c] || 0) + n; d.ci = d.ci || {}; d.ci[c] = (d.ci[c] || 0) + n;
    dirt(`ind/${id}/s`); dirt(`ind/${id}/ci`);
    return { ind: id };
  }
  const tw = I.stTown[sid], T = tw && W.towns[tw];
  if (T && TOWN_ACCEPT.includes(c)) {
    T.del = T.del || {}; const before = T.del[c] || 0; T.del[c] = before + n;
    if (c === 'mat') T.mat = (T.mat || 0) + n;
    dirt(`towns/${tw}/del`); if (c === 'mat') dirt(`towns/${tw}/mat`);
    const need = TOWN_NEEDS[c]; const cap = need ? Math.max(20, (T.pop || 0) / need.per) * 2 : Infinity;
    return { town: tw, sat: before > cap };
  }
  return null;
}
function depart(id, v) {
  const order = (v.or || [])[v.ci];
  if (order && (order.f & 1) && !isFull(v)) { v.st = 'fl'; v.te = gameNow() + 1; dirt('veh/' + id); return; }
  nextOrder(id, v);
}
function nextOrder(id, v) {
  if (!v.or || !v.or.length) { v.st = 'halt'; dirt('veh/' + id); return; }
  for (let k = 0; k < v.or.length; k++) {           // pomiń przystanki, które zburzono
    v.ci = ((v.ci ?? -1) + 1) % v.or.length;
    if (W.st[v.or[v.ci].s]) break;
  }
  dispatch(id, v, v.or[v.ci].s);
}
function startVeh(id, v) {
  if (!v.or || !v.or.length) return 'Najpierw dodaj przystanki do rozkazów.';
  if (v.or.length < 2) return 'Rozkazy muszą mieć co najmniej 2 stacje.';
  v.ci = Math.min(v.ci || 0, v.or.length - 1);
  dispatch(id, v, v.or[v.ci].s);
  return v.st === 'lost' ? 'Pojazd nie może dojechać — sprawdź połączenie.' : null;
}
function sellVeh(id, v) {
  const val = vehValue(v), c = W.co[v.o];
  if (c) { c.cash = Math.round((c.cash || 0) + val); c.fin = c.fin || {}; c.fin.poj = Math.round((c.fin.poj || 0) - val); dirt(`co/${v.o}/cash`); dirt(`co/${v.o}/fin`); }
  delete W.veh[id]; W.ver.veh++; dirt('veh/' + id); forgetPath(id);
  tell(v.o, `💰 Sprzedano ${vehName(v, id)} za ${money(val)}.`);
}
// przeliczenie tras pojazdów, gdy zniknął fragment sieci
function reroute(removed) {
  const T = gameNow();
  for (const [id, v] of Object.entries(W.veh)) {
    if (v.st !== 'go' || v.k === 'air') continue;
    const pts = pathPts(v, id), L = pts.length - 1, d = Math.min(L, Math.max(0, Math.floor((T - v.t0) * v.sp)));
    let hit = false; for (let k = d + 1; k <= L && !hit; k++) hit = removed.has(ti(pts[k][0], pts[k][1]));
    if (!hit) continue;
    const here = ti(pts[d][0], pts[d][1]);
    v.p0 = KI(here); v.pd = ''; forgetPath(id);
    if (v.dp) { v.dp = 0; const e = sendToDepot(id, v); if (e) lost(id, v, e); }
    else if (v.tg) dispatch(id, v, v.tg);
  }
}
function vehTick() {
  const T = gameNow();
  for (const [id, v] of Object.entries(W.veh)) {
    if ((v.st === 'go') && T >= (v.te ?? 0)) arrive(id, v);
    else if (v.st === 'ld' && T >= v.te) depart(id, v);
    else if (v.st === 'lost' && T >= v.te) { if (v.dp) { v.dp = 0; const e = sendToDepot(id, v); if (e) lost(id, v, e); } else if (v.or && v.or.length) dispatch(id, v, v.or[v.ci || 0].s); }
  }
}
function fullLoadDaily() {
  const T = gameNow();
  for (const [id, v] of Object.entries(W.veh)) {
    if (v.st !== 'fl') continue;
    const sid = v.or && v.or[v.ci] && v.or[v.ci].s;
    if (!sid || !W.st[sid]) { nextOrder(id, v); continue; }
    loadAt(id, v, sid, T);
    if (isFull(v)) nextOrder(id, v); else dirt('veh/' + id);
  }
}

// ---------- produkcja i stacje ----------
function giveStations(sids, c, amount, accKey) {
  if (!sids || !sids.length) return 0;
  const cand = [];
  for (const sid of sids) { const S = W.st[sid]; const sc = S && S.c && S.c[c]; if (sc && sc.e) cand.push([sid, sc]); }
  if (!cand.length) return 0;
  cand.sort((a, b) => (b[1].r || 0) - (a[1].r || 0));
  const r1 = cand[0][1].r || 0; let moved = amount * r1 / 255;
  const parts = [[cand[0], moved]];
  if (cand.length > 1) { const r2 = cand[1][1].r || 0; const s2 = moved * r2 / (r1 + r2 || 1); parts[0][1] = moved - s2; parts.push([cand[1], s2]); }
  let total = 0;
  for (const [[sid, sc], m] of parts) {
    const k = sid + '|' + c + '|' + accKey, f = (accF.get(k) || 0) + m, n = Math.floor(f); accF.set(k, f - n);
    if (n > 0) { sc.w = Math.min(4095, (sc.w || 0) + n); total += n; dirt(`st/${sid}/c/${c}`, true); }
  }
  return total;
}
function produce() {
  const I = idx(), set = SET();
  for (const [id, d] of Object.entries(W.ind)) {
    const T = IND[d.t]; if (!T) continue;
    d.cm = d.cm || {}; d.ct = d.ct || {};
    const out = {};
    if (T.out) {
      const pw = 0.85 + 0.3 * (d.pw || 0);
      for (const [c, p] of Object.entries(d.p || {})) out[c] = p * set.prod * pw / DPM;
    } else if (T.inp) {
      const eff = 0.6 + 0.4 * (d.pw || 0); d.s = d.s || {};
      for (const [c, rec] of Object.entries(T.inp)) {
        const s = d.s[c] || 0; if (!s || rec === 'boost') continue;
        if (T.power) { d.s[c] = 0; continue; }          // elektrownia spala węgiel (moc liczona co miesiąc)
        let boost = 1;
        if (d.t === 'steel' && (d.s.coal || 0) > 0) { const b = Math.min(d.s.coal, s * 0.5); d.s.coal -= b; boost = 1 + 0.6 * b / Math.max(1, s * 0.5); }
        for (const [oc, ratio] of Object.entries(rec)) out[oc] = (out[oc] || 0) + s * ratio * eff * boost;
        d.s[c] = 0;
      }
      if (d.t === 'steel' && d.s.coal > 200) d.s.coal = 200;
      dirt(`ind/${id}/s`, true);
    }
    for (const [c, amt] of Object.entries(out)) {
      const k = id + '|' + c, f = (accF.get(k) || 0) + amt, n = Math.floor(f); accF.set(k, f - n);
      if (n <= 0) continue;
      d.cm[c] = (d.cm[c] || 0) + n;
      const moved = giveStations(I.indSt[id], c, n, id);
      d.ct[c] = (d.ct[c] || 0) + moved;
    }
    dirt(`ind/${id}/cm`, true); dirt(`ind/${id}/ct`, true);
  }
}
function townDaily() {
  const I = idx(), set = SET();
  for (const [hi, sids] of I.houseSt) {
    const o = W.obj.get(hi); if (!o || o.t !== 'h') continue;
    const T = W.towns[o.w]; if (!T) continue;
    const H = HOUSES[o.k] || HOUSES[0]; if (!H.pop) continue;
    const bonus = (1 + 0.2 * (T.pw || 0)) * (1 + 0.15 * ((T.sat && T.sat.food) || 0));
    const pass = H.pop * 0.30 / DPM * bonus, mail = H.pop * 0.08 / DPM * bonus;
    T.pt = (T.pt || 0) + giveStations(sids, 'pass', pass, 'h');
    T.mt = (T.mt || 0) + giveStations(sids, 'mail', mail, 'h');
  }
  // wzrost miast
  for (const [tid, T] of Object.entries(W.towns)) {
    if (!T.gd) continue;
    T.gr = (T.gr || 0) + 1;
    if (T.gr < T.gd) continue;
    T.gr = 0;
    const ctx = townCtx(tid); let ok = false;
    for (let k = 0; k < 8 && !ok; k++) ok = growStep(tid, R, false, ctx);
    if (ok) dirt('towns/' + tid);
    const p = T.pop || 0, lv = [1000, 2500, 5000, 10000, 20000].filter((q) => p >= q).pop() || 0;
    if (lv > (T.ms || 0)) { T.ms = lv; news(`🏙️ ${T.n} rośnie: już ${fmt(p)} mieszkańców!`, { k: 'town', x: T.x, y: T.y }); dirt('towns/' + tid); }
  }
}
function rateStations() {
  const T = gameNow(), I = idx();
  for (const [sid, S] of Object.entries(W.st)) {
    const tw = I.stTown[sid], adv = tw && W.towns[tw] && W.towns[tw].adv && W.towns[tw].adv[S.o] > 0;
    const ship = stFacilities(sid) === 4;
    for (const [c, sc] of Object.entries(S.c || {})) {
      if (!sc.e) continue;
      const days = (T - (sc.l ?? T)) / (ship ? 4 : 1), w = sc.w || 0;
      let t = 33 + (days > 21 ? 0 : days > 12 ? 25 : days > 6 ? 45 : days > 3 ? 65 : 95);
      t += w <= 100 ? 40 : w <= 300 ? 30 : w <= 600 ? 10 : w <= 1000 ? 0 : w <= 1500 ? -35 : -90;
      t += Math.min(42, Math.max(0, ((sc.v || 0) - 85) / 4));
      if ((sc.a ?? 9999) < 2 * DPY) t += 10;
      if (adv) t += 40;
      t = clamp(t, 0, 255);
      const r = sc.r ?? 175; sc.r = Math.round(r + clamp(t - r, -16, 16));
      if (w > 100 && sc.r < 128) sc.w = Math.floor(w * (0.9 + 0.1 * sc.r / 128));
      dirt(`st/${sid}/c/${c}`, true);
    }
  }
}

// ---------- miesiąc i rok ----------
function powerGrid() {
  const plants = Object.values(W.ind).filter((d) => IND[d.t] && IND[d.t].power).map((d) => ({ x: d.x + 1, y: d.y + 1, sup: ((d.lci || {}).coal || 0) * 2 }));
  const cons = [];
  for (const [id, d] of Object.entries(W.ind)) if (IND[d.t] && IND[d.t].pw) cons.push({ ref: d, path: 'ind/' + id, x: d.x + 1, y: d.y + 1, dem: IND[d.t].pw });
  for (const [id, T] of Object.entries(W.towns)) cons.push({ ref: T, path: 'towns/' + id, x: T.x, y: T.y, dem: Math.max(4, (T.pop || 0) / 25) });
  for (const c of cons) c.pw = 0;
  for (const p of plants) {
    if (!p.sup) continue;
    const mine = cons.filter((c) => Math.hypot(c.x - p.x, c.y - p.y) <= POWER_RADIUS);
    const dem = mine.reduce((a, c) => a + c.dem, 0) || 1, ratio = Math.min(1, p.sup / dem);
    for (const c of mine) c.pw = Math.max(c.pw, ratio);
  }
  for (const c of cons) { c.ref.pw = Math.round(c.pw * 100) / 100; dirt(c.path + '/pw'); }
}
function industriesMonthly() {
  const set = SET(), Tn = gameNow();
  for (const [id, d] of Object.entries(W.ind)) {
    const T = IND[d.t]; if (!T) continue;
    d.lm = d.cm || {}; d.lt = d.ct || {}; d.lci = d.ci || {}; d.cm = {}; d.ct = {}; d.ci = {};
    if (T.out) {
      const prod = Object.values(d.lm).reduce((a, b) => a + b, 0), tr = Object.values(d.lt).reduce((a, b) => a + b, 0), share = prod ? tr / prod : 0;
      d.nt = share > 0.05 ? 0 : (d.nt || 0) + 1;
      if (share >= 0.6 && R() < 0.07) {
        let up = false; for (const c of Object.keys(d.p)) { const nv = Math.min(d.base[c] * 4, Math.round(d.p[c] * 1.25)); if (nv > d.p[c]) { d.p[c] = nv; up = true; } }
        if (up) news(`📈 ${d.n} zwiększa produkcję dzięki dobremu transportowi!`, { k: 'ind', x: d.x + 1, y: d.y + 1 });
      } else if (share < 0.15 && R() < 0.05) {
        for (const c of Object.keys(d.p)) d.p[c] = Math.max(Math.round(d.base[c] * 0.25), Math.round(d.p[c] * 0.8));
      }
      if (d.nt >= 36 && Tn - (d.born || 0) > 5 * DPY && R() < 0.12) {
        news(`📉 ${d.n} ogłasza zamknięcie — od lat nikt nie odbiera produkcji.`, { k: 'ind', x: d.x + 1, y: d.y + 1 });
        delete W.ind[id]; rebuildOcc(); W.ver.ind++; dirt('ind/' + id); continue;
      }
    }
    dirt('ind/' + id);
  }
  // nowe zakłady (świat się zmienia)
  if (R() < 0.3) {
    const count = {}; for (const d of Object.values(W.ind)) count[d.t] = (count[d.t] || 0) + 1;
    const mult = (W.meta && W.meta.opts && W.meta.opts.ind) || 1;
    const lacking = Object.keys(IND).filter((t) => (count[t] || 0) < Math.round(IND[t].count * mult));
    if (lacking.length) {
      const t = lacking[Math.floor(R() * lacking.length)];
      for (let k = 0; k < 300; k++) {
        const x = 3 + Math.floor(R() * (N - 8)), y = 3 + Math.floor(R() * (N - 8));
        const p = PL.planFund(t, x, y, 'sys', true); if (p.err) continue;
        for (const op of p.ops) if (op[0] === 'h' || op[0] === 'g') applyOp(op, 'sys', new Set());
        createIndustry(t, x, y, 'sys'); break;
      }
    }
  }
}
function townsMonthly() {
  const I = idx(), Tn = gameNow(), set = SET();
  for (const [tid, T] of Object.entries(W.towns)) {
    const pop = T.pop || 0;
    T.lpg = Math.round(pop * 0.3); T.lpt = T.pt || 0; T.lmg = Math.round(pop * 0.08); T.lmt = T.mt || 0; T.pt = 0; T.mt = 0;
    T.ld = T.del || {}; T.del = {};
    // potrzeby: spełnione przyspieszają wzrost (+25% każda), niespełnione spowalniają (−15% każda)
    T.sat = {}; let got = 0, miss = 0;
    for (const [c, nd] of Object.entries(TOWN_NEEDS)) {
      if (pop < nd.from) continue;
      const need = Math.max(5, pop / nd.per), s = Math.min(1, (T.ld[c] || 0) / need);
      T.sat[c] = Math.round(s * 100) / 100; got += s; miss += 1 - s;
    }
    const mult = (1 + 0.25 * got) * (1 - 0.15 * miss);
    const served = (I.townSt[tid] || []).filter((sid) => { const S = W.st[sid]; return S && S.c && ['pass', 'mail'].some((c) => S.c[c] && Tn - (S.c[c].l || -999) < 30); });
    const nS = Math.min(5, served.length);
    const base = nS === 0 ? (pop < 250 ? 100 : 0) : [0, 45, 32, 24, 18, 14][nS];
    const fund = (T.fund || 0) > 0;
    T.gd = base || fund ? Math.min(400, Math.max(3, Math.round((base || 60) / Math.max(0.05, mult) / (fund ? 2.5 : 1) / set.growth / (0.8 + 0.4 * (T.pw || 0))))) : 0;
    T.ns = nS;
    // oceny firm w mieście
    T.r = T.r || {};
    const servedBy = new Set(served.map((sid) => W.st[sid].o));
    for (const u of Object.keys(W.co)) {
      const r = T.r[u] ?? 50;
      if (servedBy.has(u)) T.r[u] = Math.min(100, r + 3);
      else if (r !== 50) T.r[u] = r + (r < 50 ? 1 : -1);
    }
    if (T.adv) for (const u of Object.keys(T.adv)) { T.adv[u]--; if (T.adv[u] <= 0) delete T.adv[u]; }
    if (T.fund) T.fund--;
    dirt('towns/' + tid);
  }
}
function fuelIndex() {
  let dem = 50, del = 0;
  for (const T of Object.values(W.towns)) { if ((T.pop || 0) >= TOWN_NEEDS.fuel.from) dem += (T.pop || 0) / TOWN_NEEDS.fuel.per; del += (T.ld && T.ld.fuel) || 0; }
  W.meta.fuel = Math.round(clamp(1.15 - 0.4 * Math.min(1, del / dem), 0.75, 1.15) * 100) / 100;
  dirt('meta/fuel');
}
function companiesMonthly() {
  const set = SET(), infra = {};
  for (const [, o] of W.obj) {
    if (!o.o || o.o === 'town' || o.o === 'sys') continue;
    const m = o.t === 's' ? (o.k === 'air' ? MAINT.air : MAINT.s) : o.b ? MAINT.bridge : (MAINT[o.t] || 0);
    infra[o.o] = (infra[o.o] || 0) + m;
  }
  const vval = {}, run = {};
  for (const [id, v] of Object.entries(W.veh)) {
    vval[v.o] = (vval[v.o] || 0) + vehValue(v);
    if (v.st === 'stop') continue;
    const c = runCostOf(v) / 12 * set.run * fuelMult(v.k);
    run[v.o] = (run[v.o] || 0) + c; v.py = Math.round((v.py || 0) - c); dirt(`veh/${id}/py`);
    const M = model(v); if (M && (gameNow() - v.born) / DPY >= M.life && !v.old) { v.old = 1; dirt(`veh/${id}/old`); tell(v.o, `👴 ${vehName(v, id)} się zestarzał — koszty utrzymania rosną o 50%. Rozważ wymianę.`, 'bad'); }
  }
  for (const [u, c] of Object.entries(W.co)) {
    charge(u, Math.round(run[u] || 0), 'ut');
    charge(u, Math.round((infra[u] || 0) * set.run), 'inf');
    charge(u, Math.round((c.loan || 0) * set.interest / 100 / 12), 'ods');
    // automatyczny kredyt, a w ostateczności bankructwo
    if (c.cash < 0 && (c.loan || 0) < set.loan) {
      const need = Math.min(set.loan - (c.loan || 0), Math.ceil(-c.cash / LOAN_STEP) * LOAN_STEP);
      c.loan = (c.loan || 0) + need; c.cash += need; tell(u, `🏦 Brak gotówki — bank dopisał ${money(need)} do kredytu.`, 'bad');
    }
    if (c.cash < 0 && set.bankrupt) {
      c.bk = (c.bk || 0) + 1;
      if (c.bk === 1 || c.bk === 4) tell(u, `⚠ Firma jest niewypłacalna (${c.bk}/6 mies.). Sprzedaj nierentowne pojazdy albo zbankrutujesz!`, 'bad');
      if (c.bk >= 6) { bankrupt(u); continue; }
    } else c.bk = 0;
    let infraVal = 0; for (const [, o] of W.obj) if (o.o === u) infraVal += ({ r: COST.road, l: COST.rail, s: COST.station, d: COST.roadDepot, q: COST.hq, x: COST.crossing }[o.t] || 0) * 0.5;
    c.val = Math.round(c.cash - (c.loan || 0) + (vval[u] || 0) + infraVal);
    c.hist = Array.isArray(c.hist) ? c.hist : [];
    c.hist.push({ d: Math.floor(gameNow()), v: c.val, c: c.cash, i: c.mi || 0, e: c.me || 0 });
    while (c.hist.length > 24) c.hist.shift();
    c.mi = 0; c.me = 0;
    dirt('co/' + u);
  }
}
function bankrupt(u, silent) {
  const c = W.co[u]; if (!c) return;
  for (const [id, v] of Object.entries(W.veh)) if (v.o === u) { delete W.veh[id]; dirt('veh/' + id); }
  for (const [sid, S] of Object.entries(W.st)) if (S.o === u) { delete W.st[sid]; dirt('st/' + sid); }
  for (const [i, o] of [...W.obj]) {
    if (o.o !== u && !(o.t === 'x' && o.ro === u)) continue;
    if (o.t === 's' && o.k === 'road') setObj(i, { t: 'r', o: o.ro && o.ro !== u ? o.ro : 'town', w: o.w, m: o.a ? AX_Y : AX_X });
    else if (o.t === 'x') setObj(i, o.o === u ? { t: 'r', o: o.ro && o.ro !== u ? o.ro : 'town', w: o.w, m: o.m === AX_X ? AX_Y : AX_X } : { t: 'l', o: o.o, m: o.m });
    else if (o.t === 'r') setObj(i, { ...o, o: 'town' });
    else setObj(i, null);
  }
  W.ver.veh++; W.ver.st++;
  const set = SET();
  W.co[u] = { n: c.n, c: c.c, cash: set.cash, loan: 0, born: Math.floor(gameNow()), fin: {}, hist: [], bk: 0, ar: c.ar ?? 1, val: set.cash };
  dirt('co/' + u);
  if (!silent) news(`💥 Firma ${c.n} zbankrutowała! Jej majątek przejął bank, a właściciel zaczyna od nowa.`, { k: 'bad' });
}
function companiesYearly() {
  for (const [u, c] of Object.entries(W.co)) { c.lfin = c.fin || {}; c.lfin.y = yearOf(gameNow()) - 1; c.fin = {}; dirt('co/' + u); }
  for (const [id, v] of Object.entries(W.veh)) { v.pl = v.py || 0; v.py = 0; dirt('veh/' + id); }
  const y = yearOf(gameNow());
  for (const M of Object.values(VEH)) if (M.yr === y) news(`🆕 Nowy model w sprzedaży: ${M.ic} ${M.n} (${M.kmh} km/h).`, { k: 'veh' });
  autoRenew();
}
function autoRenew() {
  for (const [id, v] of Object.entries(W.veh)) {
    const c = W.co[v.o], M = model(v); if (!c || !c.ar || !M || !v.old) continue;
    const cost = vehCostOf(v.m, v.wp, v.wm, v.wf) - vehValue(v);
    if (c.cash - cost < 20000) continue;
    charge(v.o, cost, 'poj'); v.born = Math.floor(gameNow()); v.val = vehCostOf(v.m, v.wp, v.wm, v.wf); v.old = 0; dirt('veh/' + id);
    tell(v.o, `🔄 Automatyczna wymiana: ${vehName(v, id)} (${money(cost)}).`);
  }
}

// ---------- dotacje (jak w OpenTTD) ----------
function subsidyFor(u, c, srcSid, dstSid) {
  const I = idx();
  for (const [id, s] of Object.entries(W.sub || {})) {
    if (s.c !== c) continue;
    const srcOk = s.sk === 'i' ? (I.indSt[s.src] || []).includes(srcSid) : I.stTown[srcSid] === s.src;
    const dstOk = s.dk === 'i' ? (I.indSt[s.dst] || []).includes(dstSid) : I.stTown[dstSid] === s.dst;
    if (!srcOk || !dstOk) continue;
    if (!s.co) {
      s.co = u; s.until = Math.floor(gameNow()) + DPY; dirt('sub/' + id);
      news(`🏆 Dotacja przyznana firmie ${coName(u)}: ${CARGO[c].n.toLowerCase()} z ${subName(s, 'src')} do ${subName(s, 'dst')} — przez rok płacimy podwójnie!`, { k: 'sub' });
      return 2;
    }
    if (s.co === u) return 2;
  }
  return 0;
}
export function subName(s, which) { const id = s[which], k = which === 'src' ? s.sk : s.dk; return k === 'i' ? (W.ind[id] || {}).n || '?' : (W.towns[id] || {}).n || '?'; }
function subsidiesMonthly() {
  W.sub = W.sub || {}; const T = Math.floor(gameNow());
  for (const [id, s] of Object.entries(W.sub)) if (T > s.until) { delete W.sub[id]; dirt('sub/' + id); }
  const open = Object.values(W.sub).filter((s) => !s.co).length;
  if (open >= 4 || R() > 0.35) return;
  const inds = Object.entries(W.ind).filter(([, d]) => IND[d.t] && indOutputs(d.t).length);
  if (!inds.length) return;
  const [sid, src] = inds[Math.floor(R() * inds.length)], outs = indOutputs(src.t), c = outs[Math.floor(R() * outs.length)];
  const dests = [];
  for (const [id, d] of Object.entries(W.ind)) { const TT = IND[d.t]; if (TT.inp && TT.inp[c] !== undefined) { const dd = Math.hypot(d.x - src.x, d.y - src.y); if (dd > 18 && dd < 90) dests.push(['i', id]); } }
  if (TOWN_ACCEPT.includes(c)) for (const [id, Tw] of Object.entries(W.towns)) { const dd = Math.hypot(Tw.x - src.x, Tw.y - src.y); if (dd > 18 && dd < 90 && (Tw.pop || 0) > 400) dests.push(['t', id]); }
  if (!dests.length) return;
  const [dk, did] = dests[Math.floor(R() * dests.length)];
  const id = 'b' + Date.now().toString(36);
  W.sub[id] = { c, src: sid, sk: 'i', dst: did, dk, until: T + DPY, co: null };
  dirt('sub/' + id);
  news(`📜 Oferta dotacji: ${CARGO[c].n.toLowerCase()} z ${src.n} do ${subName(W.sub[id], 'dst')}. Pierwsza firma, która to przewiezie, dostanie rok podwójnych stawek.`, { k: 'sub', x: src.x + 1, y: src.y + 1 });
}

// ---------- pętla dnia ----------
function dayTick() {
  const d = W.clock.d;
  produce();
  townDaily();
  fullLoadDaily();
  if (d % 5 === 0) rateStations();
  if (d % DPM === 0) {
    industriesMonthly(); powerGrid(); townsMonthly(); fuelIndex(); subsidiesMonthly(); companiesMonthly();
    if (d % DPY === 0) companiesYearly();
  }
}
let lastLazy = 0;
function tick() {
  if (!host.active) return;
  try {
    const sp = SET().day; let n = 0;
    if (!W.clock.p) {
      while (now() - W.clock.at >= sp && n < 6) { W.clock.d++; W.clock.at += sp; n++; dayTick(); }
      if (now() - W.clock.at > sp * 6) W.clock.at = now() - sp / 2;
      if (n) dirt('clock');
    }
    vehTick();
    processCmds();
    const lazy = W.clock.d - lastLazy >= 4; if (lazy) lastLazy = W.clock.d;
    flush(lazy);
  } catch (e) { console.error('Błąd symulacji', e); }
}
export function hostStart() {
  if (host.active) return;
  host.active = true;
  W.clock = W.clock || { d: 0 }; W.clock.at = now(); dirt('clock');
  W.sub = W.sub || {};
  host.timer = setInterval(tick, 250);
  host.hbTimer = setInterval(heartbeat, 3000); heartbeat();
  if (!W.meta) newWorld(Math.floor(Math.random() * 2 ** 31), {});
}
export function hostStop() {
  host.active = false; clearInterval(host.timer); clearInterval(host.hbTimer);
}
function heartbeat() {
  if (!host.active) return;
  if (W.host && W.host.u && W.host.u !== W.uid && now() - (W.host.hb || 0) < 15000) { hostStop(); if (host.onState) host.onState(false); return; }
  W.host = { u: W.uid, hb: now() };
  host.store.set('host', W.host).catch(() => {});
}

// ---------- nowy świat ----------
export async function newWorld(seed, opts) {
  const keepSet = (W.meta && W.meta.set) || {};
  const o = { water: 0.28, hills: 1, towns: 20, ind: 1, rivers: 7, ...opts };
  generate(seed, o);
  DIRTY.obj.clear(); DIRTY.hrows.clear(); DIRTY.grows.clear(); DP.clear(); LZ.clear();
  W.st = {}; W.veh = {}; W.sub = {};
  const up = {};
  for (let y = 0; y <= N; y++) up['map/h/' + y] = encH(y);
  for (let y = 0; y < N; y++) up['map/g/' + y] = encG(y);
  const objRec = {}; for (const [i, ob] of W.obj) objRec[KI(i)] = ob;
  up.obj = objRec; up.ind = W.ind; up.towns = W.towns; up.st = null; up.veh = null; up.sub = null; up.news = null; up.msg = null; up.cmd = null;
  const set = { ...DEFAULT_SET, ...keepSet };
  for (const [u, c] of Object.entries(W.co)) up['co/' + u] = { n: c.n, c: c.c, cash: set.cash, loan: 0, born: 0, fin: {}, hist: [], bk: 0, ar: c.ar ?? 1, val: set.cash };
  W.clock = { d: 0, at: now(), p: 0 };
  up.clock = W.clock;
  W.meta = { seed, gen: Date.now().toString(36), born: now(), set, opts: o, fuel: 1 };
  up.meta = W.meta;
  host.newsIds = [];
  await host.store.update(up);
  news('🌍 Powstał nowy świat! Miasta czekają na komunikację, a zakłady na transport.', { k: 'good' });
}

// ---------- rozkazy graczy ----------
export function queueCmd(id, c) { if (host.seen.has(id)) return; host.seen.add(id); host.cmdQ.push([id, c]); }
function processCmds() {
  let n = 0;
  while (host.cmdQ.length && n++ < 40) {
    const [id, c] = host.cmdQ.shift();
    raw('cmd/' + id, null);
    let err = null;
    try { err = runCmd(c); } catch (e) { console.error(e); err = 'Błąd: ' + e.message; }
    if (c && c.u) raw(`msg/${c.u}/r${id}`, { ok: err ? 0 : 1, m: err || c.okm || '', t: now(), ref: c.ref || null });
  }
}
const ownsVeh = (u, v) => v && (v.o === u);
function runCmd(c) {
  const u = c.u; if (!u) return 'Brak nadawcy.';
  const admin = !!(W.admins && W.admins[u]) || W.local === true;
  const free = admin && !!c.free;
  if (c.a !== 'join' && c.a !== 'adm' && !W.co[u]) return 'Najpierw załóż firmę.';
  switch (c.a) {
    case 'join': {
      const name = String(c.n || '').trim().slice(0, 28) || 'Firma ' + u.slice(0, 4);
      if (W.co[u]) { W.co[u].n = name; dirt(`co/${u}/n`); return null; }
      const used = new Set(Object.values(W.co).map((x) => x.c));
      let col = Number.isInteger(c.c) ? c.c : -1; if (col < 0 || col >= COLORS.length || used.has(col)) col = [...Array(COLORS.length).keys()].find((k) => !used.has(k)) ?? 0;
      const set = SET();
      W.co[u] = { n: name, c: col, cash: set.cash, loan: 0, born: Math.floor(gameNow()), fin: {}, hist: [], bk: 0, ar: 1, val: set.cash };
      dirt('co/' + u); news(`🏢 Nowa firma na rynku: ${name}!`, { k: 'good' });
      return null;
    }
    case 'build': {
      const t = c.tool, a = c.a1, b = c.b1 || c.a1, fl = !!c.flip;
      let p;
      if (t === 'road' || t === 'rail') p = PL.planLine(t, a, b, fl, u, admin);
      else if (t === 'stop') p = PL.planStation('road', a, b, fl, u, admin);
      else if (t === 'station') p = PL.planStation('rail', a, b, fl, u, admin);
      else if (t === 'dock') p = PL.planStation('dock', a, b, fl, u, admin);
      else if (t === 'airport') p = PL.planStation('air', a, b, fl, u, admin);
      else if (t === 'rdepot') p = PL.planDepot('road', a.x, a.y, u, admin, c.d);
      else if (t === 'ldepot') p = PL.planDepot('rail', a.x, a.y, u, admin, c.d);
      else if (t === 'sdepot') p = PL.planDepot('ship', a.x, a.y, u, admin, c.d);
      else if (t === 'hq') p = PL.planHQ(a.x, a.y, u);
      else if (t === 'demolish') p = PL.planDemolish(a, b, u, admin);
      else if (t === 'raise' || t === 'lower' || t === 'level') p = PL.planTerra(t, a, b);
      else if (t === 'trees') p = PL.planTrees(a, b);
      else if (t === 'fund') p = PL.planFund(c.it, a.x, a.y, u, admin);
      else return 'Nieznane narzędzie.';
      return execPlan(u, p, free);
    }
    case 'buy': {
      const M = VEH[c.m]; if (!M) return 'Nieznany model.';
      if (M.yr > yearOf(gameNow()) && !admin) return 'Ten model nie jest jeszcze produkowany.';
      let depKey = c.dep, hx = 1, hy = 0;
      if (M.k === 'air') { const S = W.st[depKey]; if (!S || S.o !== u || !airportCenter(depKey)) return 'Samoloty kupuje się na własnym lotnisku.'; }
      else {
        const [x, y] = parseK(depKey), o = objAt(x, y), need = M.k === 'ship' ? 'ship' : M.k;
        if (!o || o.t !== 'd' || o.k !== need || o.o !== u) return 'Pojazd kupuje się we własnej zajezdni odpowiedniego typu.';
        hx = DX[o.d]; hy = DY[o.d];
      }
      let wp = 0, wm = 0, wf = 0, cg = null;
      if (M.k === 'rail') { wp = clamp(c.wp | 0, 0, M.maxw); wm = clamp(c.wm | 0, 0, M.maxw); wf = clamp(c.wf | 0, 0, M.maxw); if (wp + wm + wf > M.maxw) return 'Za dużo wagonów dla tej lokomotywy.'; if (!wp && !wm && !wf) return 'Dodaj co najmniej jeden wagon.'; if (wf) cg = c.cg; }
      else if (M.cap.f) cg = c.cg;
      if ((M.cap && M.cap.f) || wf) { if (!cg || !CARGO[cg] || CARGO[cg].cl !== 'f') return 'Wybierz ładunek (przebudowa wagonu/naczepy).'; }
      const cost = Math.round(vehCostOf(c.m, wp, wm, wf) * SET().cost);
      const co = W.co[u]; if (!free && co.cash < cost) return `Za mało pieniędzy (potrzeba ${money(cost)}).`;
      co.vn = typeof co.vn === 'object' && co.vn ? co.vn : {}; co.vn[M.k] = (co.vn[M.k] || 0) + 1; dirt(`co/${u}/vn`);
      const id = 'v' + Date.now().toString(36) + Math.floor(R() * 1296).toString(36);
      const v = { o: u, m: c.m, k: M.k, no: co.vn[M.k], st: 'stop', dep: depKey, t0: gameNow(), sp: tilesPerDay(c.m), or: [], ci: 0, ld: {}, born: Math.floor(gameNow()), val: cost, py: 0, pl: 0, hx, hy };
      if (M.k === 'air') { const ac = airportCenter(depKey); v.ax = v.bx = ac[0]; v.ay = v.by = ac[1]; v.p0 = K(ac[0], ac[1]); v.pd = ''; }
      else { v.p0 = depKey; v.pd = ''; }
      if (cg) v.cg = cg; if (wp) v.wp = wp; if (wm) v.wm = wm; if (wf) v.wf = wf;
      W.veh[id] = v; W.ver.veh++; dirt('veh/' + id);
      if (!free) charge(u, cost, 'poj');
      c.okm = `Kupiono: ${M.n} (#${v.no}). Ustaw rozkazy i uruchom pojazd.`; c.ref = id; c.cref = id;
      return null;
    }
    case 'orders': {
      const v = W.veh[c.v]; if (!ownsVeh(u, v)) return 'To nie twój pojazd.';
      const list = (Array.isArray(c.or) ? c.or : []).slice(0, 16).map((o) => ({ s: String(o.s), f: (o.f | 0) & 3 }));
      for (const o of list) {
        const S = W.st[o.s]; if (!S) return 'Stacja nie istnieje.';
        if (S.o !== u && !admin) return `Stacja ${S.n} należy do innej firmy.`;
        const need = KIND_BIT[v.k]; if (!(stFacilities(o.s) & need)) return `${S.n} nie obsługuje pojazdów: ${KIND[v.k].n.toLowerCase()}.`;
      }
      v.or = list; if ((v.ci || 0) >= list.length) v.ci = 0; dirt('veh/' + c.v);
      if (v.st === 'halt' && list.length >= 2) startVeh(c.v, v);
      return null;
    }
    case 'vstart': { const v = W.veh[c.v]; if (!ownsVeh(u, v)) return 'To nie twój pojazd.'; if (v.st !== 'stop' && v.st !== 'halt') return null; return startVeh(c.v, v); }
    case 'vstop': {
      const v = W.veh[c.v]; if (!ownsVeh(u, v)) return 'To nie twój pojazd.';
      if (v.st === 'go' && v.k !== 'air') { const p = vehicleXY(c.v, v); v.p0 = K(p[0], p[1]); v.pd = ''; forgetPath(c.v); }
      if (v.st !== 'stop') { v.st = 'halt'; v.dp = 0; dirt('veh/' + c.v); }
      return null;
    }
    case 'vdepot': { const v = W.veh[c.v]; if (!ownsVeh(u, v)) return 'To nie twój pojazd.'; if (v.st === 'stop') return 'Pojazd już stoi w zajezdni.'; v.sell = c.sell ? 1 : 0; if (v.st === 'go' && v.k !== 'air') { const p = vehicleXY(c.v, v); v.p0 = K(p[0], p[1]); v.pd = ''; forgetPath(c.v); } return sendToDepot(c.v, v); }
    case 'vsell': { const v = W.veh[c.v]; if (!ownsVeh(u, v)) return 'To nie twój pojazd.'; sellVeh(c.v, v); return null; }
    case 'vclone': {
      const v = W.veh[c.v]; if (!ownsVeh(u, v)) return 'To nie twój pojazd.';
      const bc = { a: 'buy', u, m: v.m, dep: v.dep, cg: v.cg, wp: v.wp, wm: v.wm, wf: v.wf, free: c.free };
      const r = runCmd(bc); if (r) return r;
      c.ref = bc.cref;
      const nid = c.ref;
      if (nid) { W.veh[nid].or = (v.or || []).map((o) => ({ ...o })); dirt('veh/' + nid); if (c.start) startVeh(nid, W.veh[nid]); c.ref = nid; }
      c.okm = 'Sklonowano pojazd razem z rozkazami.';
      return null;
    }
    case 'vrefit': {
      const v = W.veh[c.v]; if (!ownsVeh(u, v)) return 'To nie twój pojazd.';
      if (v.st !== 'stop') return 'Przebudowa tylko w zajezdni.';
      if (!CARGO[c.cg] || CARGO[c.cg].cl !== 'f') return 'Zły ładunek.';
      v.cg = c.cg; v.ld = {}; dirt('veh/' + c.v); return null;
    }
    case 'rename': {
      const n = String(c.n || '').trim().slice(0, 30); if (!n) return 'Pusta nazwa.';
      if (c.what === 'co') { W.co[u].n = n; dirt(`co/${u}/n`); return null; }
      if (c.what === 'st') { const S = W.st[c.id]; if (!S || (S.o !== u && !admin)) return 'To nie twoja stacja.'; S.n = n; dirt(`st/${c.id}/n`); return null; }
      if (c.what === 'veh') { const v = W.veh[c.id]; if (!ownsVeh(u, v)) return 'To nie twój pojazd.'; v.nm = n; dirt(`veh/${c.id}/nm`); return null; }
      if (c.what === 'town' && admin) { const T = W.towns[c.id]; if (T) { T.n = n; dirt(`towns/${c.id}/n`); } return null; }
      return 'Nie można zmienić nazwy.';
    }
    case 'color': { const col = c.c | 0; if (Object.entries(W.co).some(([k, x]) => k !== u && x.c === col)) return 'Ten kolor ma już inna firma.'; W.co[u].c = clamp(col, 0, COLORS.length - 1); dirt(`co/${u}/c`); W.ver.obj++; return null; }
    case 'loan': {
      const co = W.co[u], set = SET();
      if (c.d > 0) { const n = Math.min(LOAN_STEP * (c.max ? 100 : 1), set.loan - (co.loan || 0)); if (n <= 0) return 'Osiągnięto limit kredytu.'; co.loan = (co.loan || 0) + n; co.cash += n; }
      else { const n = Math.min(LOAN_STEP * (c.max ? 100 : 1), co.loan || 0, Math.floor(co.cash / LOAN_STEP) * LOAN_STEP); if (n <= 0) return 'Za mało gotówki na spłatę.'; co.loan -= n; co.cash -= n; }
      dirt(`co/${u}/loan`); dirt(`co/${u}/cash`); return null;
    }
    case 'autorenew': W.co[u].ar = c.on ? 1 : 0; dirt(`co/${u}/ar`); return null;
    case 'townact': {
      const T = W.towns[c.w]; if (!T) return 'Brak miasta.';
      const pop = T.pop || 0;
      if (c.act === 'adv') { const cost = Math.round((3000 + pop * 2) * SET().cost); if (!free && W.co[u].cash < cost) return `Za mało pieniędzy (${money(cost)}).`; if (!free) charge(u, cost, 'inn'); T.adv = T.adv || {}; T.adv[u] = 3; T.r = T.r || {}; T.r[u] = Math.min(100, (T.r[u] ?? 50) + 10); dirt('towns/' + c.w); c.okm = `Kampania reklamowa w ${T.n} ruszyła (3 miesiące).`; return null; }
      if (c.act === 'fund') { const cost = Math.round((15000 + pop * 12) * SET().cost); if (!free && W.co[u].cash < cost) return `Za mało pieniędzy (${money(cost)}).`; if (!free) charge(u, cost, 'inn'); T.fund = 3; T.mat = (T.mat || 0) + Math.round(pop / 10); T.gd = Math.max(3, Math.round((T.gd || 60) / 2.5)); T.r = T.r || {}; T.r[u] = Math.min(100, (T.r[u] ?? 50) + 15); dirt('towns/' + c.w); news(`🏗️ ${coName(u)} finansuje rozbudowę miasta ${T.n}!`, { k: 'town', x: T.x, y: T.y }); return null; }
      return 'Nieznana akcja.';
    }
    case 'adm': return admin ? adminCmd(c, u) : 'Brak uprawnień administratora.';
    default: return 'Nieznany rozkaz.';
  }
}
function adminCmd(c, u) {
  const set = W.meta.set = { ...DEFAULT_SET, ...(W.meta.set || {}) };
  switch (c.op) {
    case 'regen': newWorld((c.seed | 0) || Math.floor(Math.random() * 2 ** 31), c.opts || {}); return null;
    case 'set': {
      const lim = { day: [300, 20000], pay: [0.2, 5], cost: [0.2, 5], run: [0, 5], growth: [0, 10], prod: [0.2, 5], cash: [0, 1e8], loan: [0, 1e8], interest: [0, 30], bankrupt: [0, 1] };
      for (const [k, v] of Object.entries(c.set || {})) if (lim[k]) set[k] = clamp(Number(v), lim[k][0], lim[k][1]);
      dirt('meta/set'); return null;
    }
    case 'pause': W.clock.p = c.p ? 1 : 0; W.clock.at = now(); dirt('clock'); news(c.p ? '⏸ Administrator zatrzymał czas.' : '▶ Czas znów płynie.', { k: 'admin' }); return null;
    case 'date': { const y = clamp(c.y | 0, START_YEAR, 2100); W.clock.d = (y - START_YEAR) * DPY; dirt('clock'); for (const v of Object.values(W.veh)) { v.t0 = W.clock.d; v.te = W.clock.d; } for (const id of Object.keys(W.veh)) dirt('veh/' + id); return null; }
    case 'cash': { const co = W.co[c.to]; if (!co) return 'Brak firmy.'; co.cash = Math.round((co.cash || 0) + Number(c.n || 0)); dirt(`co/${c.to}/cash`); tell(c.to, `🛡️ Administrator zmienił twoją gotówkę o ${money(Number(c.n || 0))}.`); return null; }
    case 'coreset': if (!W.co[c.to]) return 'Brak firmy.'; bankrupt(c.to, true); tell(c.to, '🛡️ Administrator zresetował twoją firmę.', 'bad'); return null;
    case 'codel': if (!W.co[c.to]) return 'Brak firmy.'; bankrupt(c.to, true); delete W.co[c.to]; dirt('co/' + c.to); return null;
    case 'news': news('📢 ' + String(c.m || '').slice(0, 200), { k: 'admin' }); return null;
    case 'grow': { const T = W.towns[c.w]; if (!T) return 'Brak miasta.'; const ctx = townCtx(c.w); for (let k = 0; k < (c.n | 0 || 20) * 3; k++) growStep(c.w, R, true, ctx); dirt('towns/' + c.w); return null; }
    case 'clearold': raw('$root/tiles', null); raw('$root/stock', null); raw('$root/vehicles', null); raw('$root/players', null); raw('$root/resetAt', null); return null;
    default: return 'Nieznana operacja.';
  }
}
export { R as hostRandom };
// do testów automatycznych
export const _t = { dayTick, vehTick, processCmds, runCmd, flush, rateStations };
