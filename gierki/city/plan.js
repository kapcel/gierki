// Planowanie budowy. Ten sam kod liczy podgląd u gracza i sprawdza rozkaz u hosta.
// Plan = { ops: [[typ, ...]], cost, err, blocked: [indeksy kafli], tiles: [indeksy do podświetlenia] }
import { N, NV, MAXH, DX, DY, OPP, AX_X, AX_Y, COST, IND, HOUSES, RADIUS } from './data.js';
import {
  W, G, ti, tx, ty, K, inMap, objAt, indAt, isWater, corners, slope, slopeDirs, roadMask, railMask,
  SET, isAdmin, stTilesOf, gameNow,
} from './world.js';
import { indSiteOk } from './gen.js';

const dirTo = (p, q) => (q[0] > p[0] ? 0 : q[1] > p[1] ? 1 : q[0] < p[0] ? 2 : 3);
export function lpath(a, b, flip) {
  const pts = [[a.x, a.y]]; let x = a.x, y = a.y; const sx = Math.sign(b.x - x), sy = Math.sign(b.y - y);
  if ((Math.abs(b.x - a.x) >= Math.abs(b.y - a.y)) !== !!flip) { while (x !== b.x) { x += sx; pts.push([x, y]); } while (y !== b.y) { y += sy; pts.push([x, y]); } }
  else { while (y !== b.y) { y += sy; pts.push([x, y]); } while (x !== b.x) { x += sx; pts.push([x, y]); } }
  return pts;
}
const P = () => ({ ops: [], cost: 0, err: null, blocked: [], tiles: [] });
const C = (n) => Math.round(n * SET().cost);
const isTrees = (x, y) => { const g = W.G[ti(x, y)]; return g === G.FOREST || g === G.TREES; };

// ---------- terraformowanie: zmiana wierzchołków z zachowaniem różnicy ≤ 1 ----------
// targets: [[vx, vy, h]], allow: zbiór kafli, które mogą mieć zmieniony teren mimo obiektu (brak = żaden)
export function terraPlan(targets, allow = new Set(), who = W.uid) {
  const H2 = new Map(), get = (x, y) => (H2.has(y * NV + x) ? H2.get(y * NV + x) : W.H[y * NV + x]);
  const q = [];
  for (const [x, y, h] of targets) { if (x < 0 || y < 0 || x >= NV || y >= NV) continue; const hh = Math.max(0, Math.min(MAXH, h)); if (get(x, y) !== hh) { H2.set(y * NV + x, hh); q.push([x, y]); } }
  while (q.length) {
    if (H2.size > 500) return { err: 'Zbyt duża zmiana terenu naraz.' };
    const [cx, cy] = q.pop(), ch = get(cx, cy);
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const nx = cx + i, ny = cy + j; if ((!i && !j) || nx < 0 || ny < 0 || nx >= NV || ny >= NV) continue;
      const h = get(nx, ny);
      if (h > ch + 1) { H2.set(ny * NV + nx, ch + 1); q.push([nx, ny]); } else if (h < ch - 1) { H2.set(ny * NV + nx, ch - 1); q.push([nx, ny]); }
    }
  }
  const p = P(), touched = new Set();
  for (const k of H2.keys()) {
    const vx = k % NV, vy = (k / NV) | 0;
    p.ops.push(['h', vx, vy, H2.get(k)]);
    for (const [x, y] of [[vx - 1, vy - 1], [vx, vy - 1], [vx - 1, vy], [vx, vy]]) if (inMap(x, y)) touched.add(ti(x, y));
  }
  for (const i of touched) {
    const x = tx(i), y = ty(i);
    if ((objAt(x, y) || indAt(x, y)) && !allow.has(i)) p.blocked.push(i);
    if (isWater(x, y)) { const c = [0, 0, 0, 0].map((_, k) => get(x + (k === 1 || k === 2 ? 1 : 0), y + (k >= 2 ? 1 : 0))); if (c.some((h) => h > 0)) p.ops.push(['g', x, y, G.SAND]); }
  }
  p.tiles = [...touched];
  p.cost = C(H2.size * COST.terra);
  if (p.blocked.length) p.err = 'Przeszkoda na terenie — najpierw usuń obiekty.';
  return p;
}
// wyrównanie kafla do płaskiego (najpierw w dół, potem w górę)
function levelTile(x, y, allow) {
  const c = corners(x, y), lo = Math.min(...c), hi = Math.max(...c);
  for (const h of [lo, hi]) {
    const t = terraPlan([[x, y, h], [x + 1, y, h], [x + 1, y + 1, h], [x, y + 1, h]], allow);
    if (!t.err) return t;
  }
  return null;
}
const merge = (p, q) => { p.ops.push(...q.ops); p.cost += q.cost; };

// ---------- linie dróg i torów ----------
export function planLine(kind, a, b, flip, who = W.uid, admin = isAdmin(who)) {
  const pts = lpath(a, b, flip), p = P(), single = pts.length === 1;
  const mine = (o) => o && (o.o === who || admin);
  pts.forEach((pt, n) => {
    const [x, y] = pt; if (!inMap(x, y)) return;
    const i = ti(x, y); p.tiles.push(i);
    let bits = 0;
    if (pts[n - 1]) bits |= 1 << dirTo(pt, pts[n - 1]);
    if (pts[n + 1]) bits |= 1 << dirTo(pt, pts[n + 1]);
    const o = objAt(x, y);
    if (single && !o) { // pojedynczy klik: połącz z sąsiadami
      const allowed = slopeDirs(x, y);
      for (let d = 0; d < 4; d++) { const nmask = kind === 'road' ? roadMask(objAt(x + DX[d], y + DY[d])) : railMask(objAt(x + DX[d], y + DY[d])); if (nmask >> OPP(d) & 1 && allowed >> d & 1) bits |= 1 << d; }
      if (!bits) bits = allowed & AX_X ? AX_X : allowed & AX_Y ? AX_Y : AX_X;
    }
    const base = kind === 'road' ? COST.road : COST.rail;
    if (indAt(x, y)) { p.blocked.push(i); return; }
    if (isWater(x, y)) {
      const end = n === 0 || n === pts.length - 1;
      if (o && o.b && o.t === (kind === 'road' ? 'r' : 'l')) return;            // most już jest
      if (o || end || (bits !== AX_X && bits !== AX_Y)) { p.blocked.push(i); return; }
      p.ops.push(['obj', i, kind === 'road' ? { t: 'r', o: who, m: bits, b: 1 } : { t: 'l', o: who, m: bits, b: 1 }]);
      p.cost += C(base * COST.bridge); return;
    }
    if (o) {
      if (kind === 'road') {
        const rm = roadMask(o);
        if (rm) {
          if ((rm & bits) === bits) return;
          if (o.t === 'r' && !o.b && (o.o === who || o.o === 'town' || admin)) {
            const m = rm | bits; if ((m & slopeDirs(x, y)) !== m) { p.blocked.push(i); return; }
            p.ops.push(['obj', i, { ...o, m }]); p.cost += C(base / 2); return;
          }
          p.blocked.push(i); return;
        }
        if (o.t === 'l' && !o.b && (o.m === AX_X || o.m === AX_Y) && (bits & o.m) === 0 && slope(x, y).s === 0) {
          p.ops.push(['obj', i, { t: 'x', o: o.o, ro: who, m: o.m }]); p.cost += C(COST.crossing); return;
        }
        p.blocked.push(i); return;
      }
      // kolej
      const lm = railMask(o);
      if (o.t === 'l' && !o.b && mine(o)) {
        const m = lm | bits; if (m === lm) return;
        if ((m & slopeDirs(x, y)) !== m) { p.blocked.push(i); return; }
        p.ops.push(['obj', i, { ...o, m }]); p.cost += C(base / 2); return;
      }
      if (lm && (lm & bits) === bits && mine(o)) return;                              // własna stacja/zajezdnia/przejazd wzdłuż osi
      if (o.t === 'r' && !o.b && (o.m === AX_X || o.m === AX_Y) && (bits === AX_X || bits === AX_Y || single || n === 0 || n === pts.length - 1) && (o.m & bits) === 0 && slope(x, y).s === 0 && (o.o === 'town' || o.o === who || admin)) {
        p.ops.push(['obj', i, { t: 'x', o: who, ro: o.o, w: o.w, m: o.m === AX_X ? AX_Y : AX_X }]); p.cost += C(COST.crossing); return;
      }
      p.blocked.push(i); return;
    }
    // pusty kafel
    if ((bits & slopeDirs(x, y)) !== bits) {
      const lv = levelTile(x, y, new Set([i]));
      if (!lv) { p.blocked.push(i); return; }
      merge(p, lv);
    }
    if (isTrees(x, y)) { p.ops.push(['g', x, y, G.GRASS]); p.cost += C(COST.trees); }
    p.ops.push(['obj', i, kind === 'road' ? { t: 'r', o: who, m: bits } : { t: 'l', o: who, m: bits }]);
    p.cost += C(base);
  });
  if (p.blocked.length) p.err = `Przeszkoda na trasie (${p.blocked.length} pól, zaznaczone na czerwono). Shift zmienia kierunek załamania.`;
  return p;
}

// ---------- stacje ----------
const STATION_SUFFIX = { road: 'Przystanek', rail: 'Dworzec', dock: 'Port', air: 'Lotnisko' };
export function stationName(x, y, kind, taken = new Set(Object.values(W.st).map((s) => s.n))) {
  let best = null, bd = 1e9; for (const T of Object.values(W.towns)) { const d = Math.hypot(T.x - x, T.y - y); if (d < bd) { bd = d; best = T; } }
  const base = (best ? best.n : 'Pustkowie') + ' ' + STATION_SUFFIX[kind];
  const ext = ['', ' Wschód', ' Zachód', ' Północ', ' Południe', ' Centrum', ' Rynek', ' Przedmieście'];
  for (const e of ext) if (!taken.has(base + e)) return base + e;
  for (let k = 2; ; k++) if (!taken.has(base + ' ' + k)) return base + ' ' + k;
}
// istniejąca stacja gracza obok (do łączenia kafli w jedną stację)
function adjStation(x, y, who, extra) {
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const o = objAt(x + i, y + j); if (o && o.t === 's' && o.o === who) return o.s;
    const e = extra && extra.get(ti(x + i, y + j)); if (e) return e;
  }
  return null;
}
function newStationOp(p, sid, x, y, kind, who) {
  p.ops.push(['st', sid, { n: stationName(x, y, kind), o: who, x, y, c: {}, born: Math.floor(gameNow()) }]);
}
export const newSid = () => 's' + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36);

export function planStation(kind, a, b, flip, who = W.uid, admin = isAdmin(who), sidHint) {
  const p = P();
  if (kind === 'air') return planAirport(a.x, a.y, who, admin, sidHint);
  const pts = kind === 'rail' ? lpath(a, b, flip) : [[a.x, a.y]];
  const placed = new Map(); let sid = null, created = false;
  for (const [x, y] of pts) {
    if (!inMap(x, y)) continue;
    const i = ti(x, y), o = objAt(x, y); p.tiles.push(i);
    let v = null;
    if (kind === 'road') {
      if (!o || o.t !== 'r' || o.b || (o.m !== AX_X && o.m !== AX_Y)) { p.err = 'Przystanek stawiaj na prostym odcinku drogi.'; p.blocked.push(i); continue; }
      if (o.o !== who && o.o !== 'town' && !admin) { p.err = 'To droga innej firmy.'; p.blocked.push(i); continue; }
      if (slope(x, y).s) { p.err = 'Przystanek wymaga płaskiego terenu.'; p.blocked.push(i); continue; }
      v = { t: 's', o: who, k: 'road', a: o.m === AX_Y ? 1 : 0, ro: o.o, w: o.w };
      p.cost += C(COST.stop);
    } else if (kind === 'rail') {
      if (!o || o.t !== 'l' || o.b || (o.m !== AX_X && o.m !== AX_Y) || (o.o !== who && !admin)) { p.err = 'Dworzec stawiaj na prostym odcinku własnego toru.'; p.blocked.push(i); continue; }
      if (slope(x, y).s) { p.err = 'Dworzec wymaga płaskiego terenu.'; p.blocked.push(i); continue; }
      v = { t: 's', o: who, k: 'rail', a: o.m === AX_Y ? 1 : 0 };
      p.cost += C(COST.station);
    } else if (kind === 'dock') {
      if (o || indAt(x, y) || isWater(x, y)) { p.err = 'Port stawiaj na wolnym brzegu.'; p.blocked.push(i); continue; }
      let d = -1; for (let k = 0; k < 4; k++) if (isWater(x + DX[k], y + DY[k]) && !objAt(x + DX[k], y + DY[k])) { d = k; break; }
      if (d < 0) { p.err = 'Port musi przylegać do wody.'; p.blocked.push(i); continue; }
      if (slope(x, y).steep) { p.err = 'Za stromo.'; p.blocked.push(i); continue; }
      if (isTrees(x, y)) { p.ops.push(['g', x, y, G.GRASS]); p.cost += C(COST.trees); }
      v = { t: 's', o: who, k: 'dock', d };
      p.cost += C(COST.dock);
    }
    if (!sid) sid = adjStation(x, y, who, placed) || null;
    if (!sid) { sid = sidHint || newSid(); created = true; newStationOp(p, sid, x, y, kind, who); }
    v.s = sid; placed.set(i, sid);
    p.ops.push(['obj', i, v]);
  }
  if (!p.ops.some((o) => o[0] === 'obj') && !p.err) p.err = 'Nic do zbudowania.';
  if (p.err && !p.ops.some((o) => o[0] === 'obj')) return p;
  if (p.err) { p.err = null; }  // część kafli się udała — buduj to, co można
  p.sid = sid; p.created = created;
  return p;
}
function planAirport(x, y, who, admin, sidHint) {
  const p = P(); const tiles = [];
  for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
    const nx = x + i, ny = y + j; if (!inMap(nx, ny)) { p.err = 'Poza mapą.'; return p; }
    const k = ti(nx, ny); tiles.push(k); p.tiles.push(k);
    if (objAt(nx, ny) || indAt(nx, ny) || isWater(nx, ny)) p.blocked.push(k);
  }
  if (p.blocked.length) { p.err = 'Lotnisko (3×3) wymaga wolnego terenu.'; return p; }
  let hi = 0; for (let j = 0; j <= 3; j++) for (let i = 0; i <= 3; i++) hi = Math.max(hi, W.H[(y + j) * NV + x + i]);
  const tg = []; for (let j = 0; j <= 3; j++) for (let i = 0; i <= 3; i++) tg.push([x + i, y + j, hi]);
  const lv = terraPlan(tg, new Set(tiles));
  if (lv.err) { p.err = 'Nie da się wyrównać terenu pod lotnisko.'; p.blocked = lv.blocked; return p; }
  merge(p, lv);
  const sid = adjStation(x + 1, y + 1, who) || sidHint || newSid();
  if (!W.st[sid] && !p.ops.some((o) => o[0] === 'st')) newStationOp(p, sid, x + 1, y + 1, 'air', who);
  tiles.forEach((k, n) => { if (isTrees(tx(k), ty(k))) p.ops.push(['g', tx(k), ty(k), G.GRASS]); p.ops.push(['obj', k, { t: 's', o: who, k: 'air', p: n, s: sid }]); });
  p.cost += C(COST.airport);
  p.sid = sid;
  return p;
}

// ---------- zajezdnie ----------
export function planDepot(kind, x, y, who = W.uid, admin = isAdmin(who), dirPref) {
  const p = P(); if (!inMap(x, y)) { p.err = 'Poza mapą.'; return p; }
  const i = ti(x, y); p.tiles.push(i);
  if (kind === 'ship') {
    if (!isWater(x, y) || objAt(x, y)) { p.err = 'Stocznię stawiaj na wolnej wodzie.'; p.blocked.push(i); return p; }
    p.ops.push(['obj', i, { t: 'd', k: 'ship', o: who, d: 0 }]); p.cost = C(COST.shipDepot); return p;
  }
  if (objAt(x, y) || indAt(x, y) || isWater(x, y)) { p.err = 'Pole jest zajęte.'; p.blocked.push(i); return p; }
  const maskOf = kind === 'road' ? roadMask : railMask;
  const cand = [];
  for (let d = 0; d < 4; d++) {
    const nx = x + DX[d], ny = y + DY[d], n = objAt(nx, ny); if (!n) continue;
    const ok = kind === 'road' ? (n.t === 'r' && !n.b && (n.o === who || n.o === 'town' || admin)) : (n.t === 'l' && !n.b && (n.o === who || admin));
    if (!ok) continue;
    const m = maskOf(n) | (1 << OPP(d)); if ((m & slopeDirs(nx, ny)) !== m) continue;
    cand.push(d);
  }
  if (!cand.length) { p.err = kind === 'road' ? 'Zajezdnia musi stać obok drogi.' : 'Lokomotywownia musi stać na końcu własnego toru.'; p.blocked.push(i); return p; }
  const d = cand.includes(dirPref) ? dirPref : cand[0];
  if (!isFlatOk(x, y)) { const lv = levelTile(x, y, new Set([i])); if (!lv) { p.err = 'Za stromo.'; p.blocked.push(i); return p; } merge(p, lv); }
  if (isTrees(x, y)) { p.ops.push(['g', x, y, G.GRASS]); p.cost += C(COST.trees); }
  const nx = x + DX[d], ny = y + DY[d], n = objAt(nx, ny);
  p.ops.push(['obj', ti(nx, ny), { ...n, m: maskOf(n) | (1 << OPP(d)) }]);
  p.ops.push(['obj', i, { t: 'd', k: kind, o: who, d }]);
  p.cost += C(kind === 'road' ? COST.roadDepot : COST.railDepot);
  return p;
}
const isFlatOk = (x, y) => slope(x, y).s === 0;

// ---------- siedziba firmy ----------
export function planHQ(x, y, who = W.uid) {
  const p = P(); const i = ti(x, y); p.tiles.push(i);
  if (!inMap(x, y) || objAt(x, y) || indAt(x, y) || isWater(x, y)) { p.err = 'Pole jest zajęte.'; p.blocked.push(i); return p; }
  if (slope(x, y).steep) { p.err = 'Za stromo.'; return p; }
  const old = (W.co[who] || {}).hq; if (old) { const [ox, oy] = old.split('_').map(Number); if (objAt(ox, oy) && objAt(ox, oy).t === 'q') p.ops.push(['obj', ti(ox, oy), null]); }
  if (isTrees(x, y)) p.ops.push(['g', x, y, G.GRASS]);
  p.ops.push(['obj', i, { t: 'q', o: who }]); p.ops.push(['cof', who, 'hq', K(x, y)]);
  p.cost = C(COST.hq); return p;
}

// ---------- burzenie ----------
export function planDemolish(a, b, who = W.uid, admin = isAdmin(who)) {
  const p = P(); const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
  const stLeft = {}, indDone = new Set(); let refused = '';
  const depotBusy = (key) => Object.values(W.veh).some((v) => v.st === 'stop' && v.dep === key);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    if (!inMap(x, y)) continue;
    const i = ti(x, y), o = objAt(x, y), ind = indAt(x, y);
    if (ind) { if (admin && !indDone.has(ind)) { indDone.add(ind); p.ops.push(['ind', ind, null]); } else if (!admin) refused = 'Zakładów nie można burzyć.'; continue; }
    if (!o) { if (isTrees(x, y)) { p.ops.push(['g', x, y, G.GRASS]); p.cost += C(COST.clear); p.tiles.push(i); } continue; }
    p.tiles.push(i);
    if (o.t === 'x') {
      if (o.o === who || admin) p.ops.push(['obj', i, { t: 'r', o: o.ro || 'town', w: o.w, m: o.m === AX_X ? AX_Y : AX_X }]);
      else if (o.ro === who) p.ops.push(['obj', i, { t: 'l', o: o.o, m: o.m }]);
      else { refused = 'To cudzy przejazd.'; continue; }
      p.cost += C(COST.crossing * COST.demolish); continue;
    }
    if (o.o === 'town') {
      if (o.t === 'c' && !admin) { refused = 'Ratusza nie można zburzyć.'; continue; }
      if (!admin && o.w && W.towns[o.w] && ((W.towns[o.w].r || {})[who] ?? 50) < 20) { refused = 'Władze miasta nie pozwalają (zbyt niska ocena firmy).'; continue; }
      p.ops.push(['obj', i, null]);
      if (!admin && o.w) p.ops.push(['town', o.w, o.t === 'h' ? -6 : -2]);
      p.cost += C(o.t === 'h' ? 800 + (HOUSES[o.k] || HOUSES[0]).pop * 60 : 200);
      continue;
    }
    if (o.o !== who && !admin) { refused = 'To obiekt innej firmy.'; continue; }
    if (o.t === 'd' && depotBusy(K(x, y))) { refused = 'W zajezdni stoją pojazdy — sprzedaj je najpierw.'; continue; }
    if (o.t === 's') {
      stLeft[o.s] = (stLeft[o.s] ?? stTilesOf(o.s).length) - 1;
      if (o.k === 'road') p.ops.push(['obj', i, { t: 'r', o: o.ro || who, w: o.w, m: o.a ? AX_Y : AX_X }]);
      else p.ops.push(['obj', i, null]);
      if (stLeft[o.s] <= 0) p.ops.push(['st', o.s, null]);
      p.cost += C((o.k === 'air' ? COST.airport / 9 : o.k === 'dock' ? COST.dock : o.k === 'rail' ? COST.station : COST.stop) * COST.demolish);
      continue;
    }
    if (o.t === 'q') p.ops.push(['cof', o.o, 'hq', null]);
    p.ops.push(['obj', i, null]);
    p.cost += C(({ r: COST.road, l: COST.rail, d: COST.roadDepot, q: COST.hq }[o.t] || 100) * COST.demolish * (o.b ? COST.bridge : 1));
  }
  if (!p.ops.length) p.err = refused || 'Nic do zburzenia.';
  return p;
}

// ---------- teren i drzewa ----------
export function planTerra(op, a, b) {
  if (op === 'raise' || op === 'lower') {
    const h = W.H[a.y * NV + a.x] + (op === 'raise' ? 1 : -1);
    if (h < 0 || h > MAXH) { const p = P(); p.err = 'Granica wysokości.'; return p; }
    return terraPlan([[a.x, a.y, h]]);
  }
  // wyrównanie obszaru kafli do wysokości pierwszego narożnika
  const h = W.H[a.y * NV + a.x], tg = [];
  const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
  for (let y = y0; y <= y1 + 1; y++) for (let x = x0; x <= x1 + 1; x++) tg.push([x, y, h]);
  return terraPlan(tg);
}
export function planTrees(a, b) {
  const p = P(); const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    if (!inMap(x, y) || objAt(x, y) || indAt(x, y)) continue;
    const g = W.G[ti(x, y)]; if (g === G.WATER || g === G.FOREST || g === G.ROCK) continue;
    p.ops.push(['g', x, y, g === G.TREES ? G.FOREST : G.TREES]); p.tiles.push(ti(x, y)); p.cost += C(COST.plant);
  }
  if (!p.ops.length) p.err = 'Tu nie można sadzić drzew.';
  return p;
}

// ---------- finansowanie nowego zakładu ----------
export const fundCost = (t) => C(IND[t].out ? 60000 : 120000);
export function planFund(t, x, y, who = W.uid, admin = isAdmin(who)) {
  const p = P(), T = IND[t]; if (!T) { p.err = 'Nieznany zakład.'; return p; }
  for (let j = 0; j < T.h; j++) for (let i = 0; i < T.w; i++) if (inMap(x + i, y + j)) p.tiles.push(ti(x + i, y + j));
  if (!indSiteOk(t, x, y)) { p.err = T.ter === 'forest' ? 'Leśnictwo wymaga lasu; inne zakłady muszą stać z dala od miast (9 pól) i innych zakładów (7 pól).' : 'Tu nie można postawić zakładu (za blisko miasta/innego zakładu, woda albo za stromo).'; p.blocked = p.tiles.slice(); return p; }
  const c = []; for (let j = 0; j <= T.h; j++) for (let i = 0; i <= T.w; i++) c.push(W.H[(y + j) * NV + x + i]);
  c.sort((a, b) => a - b); const h = Math.max(1, c[c.length >> 1]);
  const tg = []; for (let j = 0; j <= T.h; j++) for (let i = 0; i <= T.w; i++) tg.push([x + i, y + j, h]);
  const lv = terraPlan(tg, new Set(p.tiles));
  if (lv.err) { p.err = 'Nie da się wyrównać terenu.'; p.blocked = lv.blocked; return p; }
  p.ops.push(...lv.ops);
  p.ops.push(['fund', t, x, y]);
  p.cost = admin ? 0 : fundCost(t);
  return p;
}
export { RADIUS };
