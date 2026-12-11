// STREFA ZERO — deterministyczny silnik gry.
// Każdy klient liczy tę samą symulację z tych samych rozkazów (lockstep), więc w silniku:
// tylko arytmetyka i sqrt (trygonometria z geo.js), własny generator losowy, stała kolejność tablic,
// zero Math.random / Date / Math.sin. Stan to zwykły JSON (zapis i wczytanie = migawka dla dołączających).
import { CITIES } from './world.js';
import { U, STOCK, STRUCT, SHIPS, AIR, PHASES, D1_MAX, ENDGAME, END_PCT, SPEEDS, PLACE_ORDER, TERR } from './rules.js';
import { vec, unvec, chord2, C2, angDeg, gcStep, wrap, ddx, landOf, seaOf, findPath, dcos, dsin, RAD, waterAt } from './geo.js';
import { botThink, botPlace } from './bots.js';

export const TICK_MS = 100;      // 10 kroków na sekundę czasu rzeczywistego
export const TURN_TICKS = 3;     // tura sieciowa = 3 kroki
export const SNAP_EVERY = 600;   // migawka co 600 kroków (1 min)

const CC = new Map();
export const c2 = (d) => { let v = CC.get(d); if (v === undefined) { v = C2(d); CC.set(d, v); } return v; };

/* ---------- losowość ---------- */
export function rnd(sim) {
  let a = (sim.r = (sim.r + 0x6D2B79F5) | 0);
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export const rint = (sim, n) => Math.floor(rnd(sim) * n);

/* ---------- tworzenie ---------- */
// o = { seed, speed, score, diff, slots: [{active, bot, name, team}] × 6 }
export function createSim(o) {
  const sim = {
    v: 2, tick: 0, t: 0, r: (o.seed | 0) || 7, speed: o.speed || 1, speed0: o.speed || 1, paused: false, defcon: 5,
    cfg: { score: o.score || 'std', diff: o.diff ?? 1 },
    nextId: 1, ended: false, endAt: 0, nukeTotal: 0, d1At: 0,
    players: o.slots.map((s, i) => ({
      slot: i, active: !!s.active, bot: !!s.bot, name: String(s.name || TERR[i].name).slice(0, 30), team: s.active ? (s.team | 0) : 0,
      stock: s.active ? { ...STOCK } : {}, vote: o.speed || 1, killed: 0, lost: 0, pop: 0, pop0: 0,
      st: { fired: 0, icpt: 0, hits: 0, uk: 0, ul: 0 }, ai: {},
    })),
    cities: CITIES.map(([n, x, y, pop, t]) => ({ n, x, y, v: vec(x, y), pop, pop0: pop, t })),
    units: [], missiles: [], booms: [], ev: [],
  };
  for (const c of sim.cities) { const p = sim.players[c.t]; if (p.active) { p.pop += c.pop; p.pop0 += c.pop; } }
  return prepare(sim);
}
export function prepare(sim) {
  Object.defineProperty(sim, '_ix', { value: new Map(), writable: true, enumerable: false, configurable: true });
  Object.defineProperty(sim, '_vis', { value: [], writable: true, enumerable: false, configurable: true });
  reindex(sim); updateVis(sim);
  return sim;
}
// migawka: miasta zapisujemy tylko jako ludność (reszta jest stała)
export const serialize = (sim) => JSON.stringify({ ...sim, ev: [], cities: sim.cities.map((c) => c.pop) });
export function deserialize(s) {
  const o = JSON.parse(s);
  o.cities = CITIES.map(([n, x, y, pop, t], i) => ({ n, x, y, v: vec(x, y), pop: o.cities[i], pop0: pop, t }));
  return prepare(o);
}
function reindex(sim) { sim._ix = new Map(); for (const u of sim.units) sim._ix.set(u.id, u); }
export const getU = (sim, id) => { const u = sim._ix.get(id); return u && u.hp > 0 ? u : null; };

/* ---------- sojusze ---------- */
export function ally(sim, a, b) {
  if (a === b) return true; const A = sim.players[a], B = sim.players[b];
  return !!(A && B && A.team && A.team === B.team);
}
export const hostile = (sim, a, b) => !ally(sim, a, b);
export const visibleTo = (sim, slot, id) => { const s = sim._vis[slot]; return !s || s.has(id); };

/* ---------- jednostki ---------- */
export function canPlace(sim, slot, k, x, y, force) {
  if (sim.defcon < 4 && !force) return 'Rozmieszczanie jest możliwe tylko przy DEFCON 5 i 4';
  const p = sim.players[slot]; if (!p || !p.active) return 'Brak gracza';
  if (!(p.stock[k] > 0)) return 'Nie masz już jednostek tego typu';
  if (y < 4 || y > 152) return 'Poza mapą';
  const v = vec(x, y);
  if (STRUCT.includes(k)) {
    if (landOf(x, y) !== slot) return 'Budowle stawiasz tylko na własnym lądzie';
    for (const u of sim.units) if (u.o === slot && STRUCT.includes(u.k) && chord2(u.v, v) < c2(1.2)) return 'Za blisko innej budowli';
  } else if (SHIPS.includes(k)) {
    if (seaOf(x, y) !== slot) return 'Okręty stawiasz tylko na własnych wodach terytorialnych';
    for (const u of sim.units) if (u.o === slot && SHIPS.includes(u.k) && chord2(u.v, v) < c2(0.5)) return 'Za blisko innego okrętu';
  } else return 'Nieznany typ jednostki';
  return null;
}
export function addUnit(sim, o, k, x, y, extra) {
  const u = { id: sim.nextId++, k, o, x, y, px: x, py: y, v: vec(x, y), hp: (U[k] && U[k].hp) || 1, cd: 0, sw: 0 };
  if (k === 'silo') Object.assign(u, { mode: 'air', ammo: U.silo.ammo, q: [], revP: 0, revT: 0 });
  else if (k === 'base') Object.assign(u, { f: U.base.f, b: U.base.b, bn: U.base.b, q: [] });
  else if (k === 'bship') Object.assign(u, { path: [] });
  else if (k === 'carrier') Object.assign(u, { path: [], mode: 'air', f: U.carrier.f, b: U.carrier.b, bn: U.carrier.b, q: [] });
  else if (k === 'sub') Object.assign(u, { path: [], mode: 'move', ammo: U.sub.ammo, q: [], revT: 0 });
  if (extra) Object.assign(u, extra);
  sim.units.push(u); sim._ix.set(u.id, u);
  return u;
}
export function place(sim, slot, k, x, y) {
  if (canPlace(sim, slot, k, x, y)) return null;
  sim.players[slot].stock[k]--;
  return addUnit(sim, slot, k, wrap(x), y);
}
// zablokowane obce wody terytorialne przed DEFCON 3
export function blockerFor(sim, slot) {
  if (sim.defcon <= 3) return null;
  return (code) => code >= 20 && code - 20 !== slot && sim.players[code - 20].active && !ally(sim, slot, code - 20);
}
export function canMove(u) { return (u.k === 'bship' || u.k === 'carrier' || (u.k === 'sub' && u.mode === 'move')) && u.hp > 0; }
export function orderMove(sim, u, x, y, path) {
  if (!canMove(u)) return false;
  const p = path || findPath(u.x, u.y, x, y, blockerFor(sim, u.o));
  if (!p) return false;
  u.path = p.map((q) => [q[0], q[1]]); return true;
}
export function setMode(sim, u, m) {
  if (!u || u.hp <= 0 || u.mode === m) return;
  if (u.k === 'silo' && (m === 'air' || m === 'nuke')) { u.mode = m; u.sw = U.silo.sw; }
  else if (u.k === 'sub' && (m === 'move' || m === 'nuke')) { u.mode = m; u.sw = U.sub.sw; u.path = []; }
  else if (u.k === 'carrier' && (m === 'air' || m === 'asw')) { u.mode = m; u.sw = U.carrier.sw; }
}
export function inRange(u, x, y) {
  if (u.k === 'sub') return angDeg(u.v, vec(x, y)) <= U.sub.nuke;
  return true;
}
export function launchers(sim, slot, ids) {
  const out = [];
  for (const id of ids) {
    const u = getU(sim, id); if (!u || u.o !== slot) continue;
    if ((u.k === 'silo' || u.k === 'sub') && u.ammo > u.q.length) out.push(u);
  }
  return out;
}
export function addTarget(sim, slot, ids, x, y, all) {
  if (sim.defcon > 3) return 0;
  let L = launchers(sim, slot, ids).filter((u) => inRange(u, x, y));
  if (!L.length) return 0;
  if (!all) { let best = L[0]; for (const u of L) if (u.q.length < best.q.length) best = u; L = [best]; }
  for (const u of L) u.q.push([wrap(x), y]);
  return L.length;
}
export function airCapable(u, k) {
  if (u.hp <= 0 || !(u.k === 'base' || (u.k === 'carrier' && u.mode === 'air' && u.sw <= 0))) return false;
  const queued = u.q.filter((e) => e[0] === k[0]).length;
  return (k === 'fighter' ? u.f : u.b) - queued > 0;
}
export function airReach(u, k, x, y) { return angDeg(u.v, vec(x, y)) <= U[k].fuel / 2 - 1; }
export function orderAir(sim, slot, ids, k, x, y) {
  if (sim.defcon > 3 || (k !== 'fighter' && k !== 'bomber')) return false;
  const tv = vec(x, y); let best = null, bd = 1e9;
  for (const id of ids) {
    const u = getU(sim, id); if (!u || u.o !== slot || !airCapable(u, k) || !airReach(u, k, x, y)) continue;
    const d = chord2(u.v, tv); if (d < bd) { bd = d; best = u; }
  }
  if (!best) return false;
  best.q.push([k[0], wrap(x), y]); return true;
}

/* ---------- rozkazy graczy ---------- */
const num = (v, lo, hi) => { v = +v; return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : lo; };
export function applyCmd(sim, c) {
  if (!c || typeof c !== 'object') return;
  const t = c.t;
  if (t === 'chat') { sim.ev.push({ k: 'chat', p: c.p | 0, n: String(c.n || '?').slice(0, 24), m: String(c.m || '').slice(0, 200) }); return; }
  if (t === 'pause') { sim.paused = !!c.v; sim.ev.push({ k: 'pause', v: sim.paused }); return; }
  const p = sim.players[c.p]; if (!p || !p.active) return;
  if (t === 'bot') { if (!p.bot) { p.bot = true; sim.ev.push({ k: 'botctl', p: p.slot, bot: true }); } return; }
  if (t === 'human') { if (p.bot) { p.bot = false; sim.ev.push({ k: 'botctl', p: p.slot, bot: false }); } return; }
  if (p.bot) return;
  if (t === 'speed') { if (SPEEDS.includes(+c.v)) p.vote = +c.v; return; }
  const ids = Array.isArray(c.ids) ? c.ids.slice(0, 60).map((v) => v | 0) : [];
  const x = wrap(num(c.x, 0, 360)), y = num(c.y, 0, 180);
  if (t === 'place') { if (PLACE_ORDER.includes(c.k)) place(sim, p.slot, c.k, x, y); }
  else if (t === 'auto') { if (sim.defcon >= 4) botPlace(sim, p, false); }
  else if (t === 'move') {
    const ships = ids.map((id) => getU(sim, id)).filter((u) => u && u.o === p.slot && canMove(u));
    ships.forEach((u, i) => {
      // szyk: kolejne okręty lekko obok punktu docelowego
      const a = i * 2.4, r = i ? 0.35 + 0.12 * i : 0;
      let tx = x + dcos(a) * r / Math.max(0.2, dcos((90 - y) * RAD)), ty = y + dsin(a) * r;
      if (!waterAt(tx, ty)) { tx = x; ty = y; }
      orderMove(sim, u, tx, ty);
    });
  } else if (t === 'mode') { for (const id of ids) { const u = getU(sim, id); if (u && u.o === p.slot) setMode(sim, u, c.m); } }
  else if (t === 'target') addTarget(sim, p.slot, ids, x, y, !!c.all);
  else if (t === 'clear') { for (const id of ids) { const u = getU(sim, id); if (u && u.o === p.slot && u.q) u.q = []; } }
  else if (t === 'air') orderAir(sim, p.slot, ids, c.k, x, y);
  else if (t === 'stop') { for (const id of ids) { const u = getU(sim, id); if (u && u.o === p.slot && u.path) u.path = []; } }
}

/* ---------- walka ---------- */
function kill(sim, u, by, why) {
  if (u.hp <= 0 && u.dead) return;
  u.hp = 0; u.dead = 1;
  sim.ev.push({ k: 'dead', x: u.x, y: u.y, uk: u.k, o: u.o, by: by ?? -1, why: why || '' });
  sim.players[u.o].st.ul++;
  if (by != null && by >= 0 && hostile(sim, by, u.o)) sim.players[by].st.uk++;
}
function damage(sim, u, dmg, by) { u.hp -= dmg; if (u.hp <= 0) kill(sim, u, by); }
function shot(sim, u, tgt, hit, w) { sim.ev.push({ k: 'shot', x: u.x, y: u.y, tx: tgt.x, ty: tgt.y, hit, o: u.o, w }); }
function nearestHostile(sim, u, R2, pred, needVis) {
  let best = null, bd = R2; const vis = needVis ? sim._vis[u.o] : null;
  for (const v of sim.units) {
    if (v.hp <= 0 || !hostile(sim, u.o, v.o) || !pred(v)) continue;
    if (vis && !vis.has(v.id)) continue;
    const d = chord2(u.v, v.v); if (d <= bd) { bd = d; best = v; }
  }
  return best;
}
const isSurface = (v) => v.k === 'bship' || v.k === 'carrier' || (v.k === 'sub' && v.mode === 'nuke');
const isShip = (v) => SHIPS.includes(v.k);
const isAir = (v) => AIR.includes(v.k);

export function detonate(sim, o, v, x, y, src) {
  sim.ev.push({ k: 'boom', o, x, y, src });
  sim.booms.push([Math.round(x * 100) / 100, Math.round(y * 100) / 100, o]);
  const R2 = c2(U.nuke.r);
  for (let i = 0; i < sim.cities.length; i++) {
    const c = sim.cities[i];
    if (c.pop <= 0.001 || chord2(c.v, v) > R2) continue;
    const kill = c.pop * 0.5; c.pop -= kill;
    const vict = sim.players[c.t];
    if (vict.active) {
      vict.lost += kill; vict.pop -= kill;
      if (hostile(sim, o, c.t)) { sim.players[o].killed += kill; sim.players[o].st.hits++; }
      if (c.t !== o) { vict.ai.hitBy = o; vict.ai.hitT = sim.t; }
    }
    sim.ev.push({ k: 'city', i, kill, o, t: c.t });
  }
  for (const u of sim.units) {
    if (u.hp <= 0 || chord2(u.v, v) > R2) continue;
    if (STRUCT.includes(u.k)) damage(sim, u, 2, o); else kill(sim, u, o, 'nuke');
  }
}
function fireMissile(sim, u, k, tx, ty) {
  const tv = vec(tx, ty);
  const m = { id: sim.nextId++, k, o: u.o, sx: u.x, sy: u.y, x: u.x, y: u.y, px: u.x, py: u.y, v: u.v.slice(), tv, tx, ty, tot: Math.max(0.01, angDeg(u.v, tv)), done: 0 };
  sim.missiles.push(m);
  sim.players[u.o].st.fired++;
  sim.ev.push({ k: 'launch', o: u.o, x: u.x, y: u.y, mk: k, id: u.id });
}
function launchAircraft(sim, b, k, tx, ty) {
  if (k === 'fighter') { if (b.f <= 0) return; b.f--; } else { if (b.b <= 0) return; b.b--; }
  let nuke = 0; if (k === 'bomber' && sim.defcon === 1 && b.bn > 0) { b.bn--; nuke = 1; }
  addUnit(sim, b.o, k, b.x, b.y, { home: b.id, tx, ty, tv: vec(tx, ty), st: 'out', fuel: U[k].fuel, nuke, lt: 0 });
  sim.ev.push({ k: 'takeoff', o: b.o, x: b.x, y: b.y, ak: k });
}
function landingFor(sim, a) {
  const h = getU(sim, a.home); if (h && h.o === a.o && (h.k === 'base' || h.k === 'carrier')) return h;
  let best = null, bd = 1e9;
  for (const u of sim.units) if (u.hp > 0 && u.o === a.o && (u.k === 'base' || u.k === 'carrier')) { const d = chord2(u.v, a.v); if (d < bd) { bd = d; best = u; } }
  if (best) a.home = best.id;
  return best;
}
function setPos(u, nv) { u.v = nv; const xy = unvec(nv); u.x = xy[0]; u.y = xy[1]; }
function airTick(sim, u, dt) {
  const S = U[u.k], ang = S.sp * dt;
  u.fuel -= ang;
  if (u.fuel <= 0) { kill(sim, u, null, 'fuel'); return; }
  if (u.st === 'out') {
    const nv = gcStep(u.v, u.tv, ang * RAD);
    if (!nv) {
      u.v = u.tv.slice(); u.x = u.tx; u.y = u.ty;
      if (u.k === 'bomber') { bomberStrike(sim, u); u.st = 'back'; } else { u.st = 'loiter'; u.lt = S.loiter; }
    } else setPos(u, nv);
  } else if (u.st === 'loiter') { u.lt -= dt; if (u.lt <= 0) u.st = 'back'; }
  if (u.st === 'back') {
    const h = landingFor(sim, u);
    if (h) { const nv = gcStep(u.v, h.v, ang * RAD); if (!nv) { landAt(sim, u, h); return; } setPos(u, nv); }
  } else {
    const h = landingFor(sim, u);
    if (h && u.fuel <= angDeg(u.v, h.v) + 2) u.st = 'back';
  }
}
function landAt(sim, a, h) {
  if (a.k === 'fighter') h.f++; else { h.b++; if (a.nuke) h.bn++; }
  a.hp = 0; a.dead = 1;
}
function bomberStrike(sim, u) {
  if (u.nuke && sim.defcon === 1) { u.nuke = 0; detonate(sim, u.o, u.v, u.x, u.y, 'bomber'); return; }
  if (sim.defcon > 3) return;
  const tgt = nearestHostile(sim, u, c2(U.bomber.strike), isShip, true);
  if (tgt) { const hit = rnd(sim) < U.bomber.hit; shot(sim, u, tgt, hit, 'bomb'); if (hit) damage(sim, tgt, tgt.k === 'sub' ? 2 : 1, u.o); }
}
function shipMove(u, dt) {
  if (!u.path || !u.path.length || (u.k === 'sub' && u.mode !== 'move')) return;
  let step = U[u.k].sp * dt;
  while (step > 0 && u.path.length) {
    const tx = u.path[0][0], ty = u.path[0][1];
    const cl = Math.max(0.05, dcos((90 - (u.y + ty) / 2) * RAD));
    const ex = ddx(u.x, tx), dx = ex * cl, dy = ty - u.y, d = Math.sqrt(dx * dx + dy * dy);
    if (d <= step) { u.x = wrap(tx); u.y = ty; u.path.shift(); step -= d; }
    else { const f = step / d; u.x = wrap(u.x + ex * f); u.y += dy * f; step = 0; }
  }
  u.v = vec(u.x, u.y);
}

export function nukesLeft(sim, slot) {
  let n = 0;
  for (const u of sim.units) {
    if (u.hp <= 0 || (slot != null && u.o !== slot)) continue;
    if (u.k === 'silo' || u.k === 'sub') n += u.ammo; else if (u.k === 'base' || u.k === 'carrier') n += u.bn; else if (u.k === 'bomber') n += u.nuke;
  }
  for (const m of sim.missiles) if (slot == null || m.o === slot) n++;
  return n;
}

/* ---------- krok symulacji ---------- */
export function step(sim) {
  sim.tick++;
  // tempo: najwolniejszy głos spośród ludzi (boty nie głosują)
  let sp = 99; for (const p of sim.players) if (p.active && !p.bot) sp = Math.min(sp, p.vote);
  sim.speed = sp === 99 ? sim.speed0 : sp;
  const dt = sim.paused ? 0 : 0.1 * sim.speed;
  sim.t += dt;
  for (const u of sim.units) { u.px = u.x; u.py = u.y; }
  for (const m of sim.missiles) { m.px = m.x; m.py = m.y; }
  if (dt === 0) return;
  let d = 5; for (let i = 1; i < 5; i++) if (sim.t >= PHASES[i]) d = 5 - i;
  if (d !== sim.defcon) {
    sim.defcon = d; sim.ev.push({ k: 'defcon', d });
    if (d === 3) for (const p of sim.players) if (p.active) botPlace(sim, p, true);
    if (d === 1) { sim.d1At = sim.t; sim.nukeTotal = nukesLeft(sim); }
  }
  for (const p of sim.players) if (p.active && p.bot && (sim.tick + p.slot * 2) % 10 === 0) botThink(sim, p);
  const war = sim.defcon <= 3;

  for (const u of sim.units) {
    if (u.hp <= 0) continue;
    if (u.cd > 0) u.cd -= dt;
    if (u.sw > 0) u.sw -= dt;
    switch (u.k) {
      case 'silo':
        if (u.mode === 'nuke') {
          if (sim.defcon === 1 && u.sw <= 0 && u.cd <= 0 && u.q.length && u.ammo > 0) {
            const [tx, ty] = u.q.shift(); u.ammo--; u.cd = U.silo.cd; u.revP = 1; fireMissile(sim, u, 'icbm', tx, ty);
          }
        } else if (war && u.sw <= 0 && u.cd <= 0) {
          const R2 = c2(U.silo.ad); let tgt = null, bd = R2;
          for (const m of sim.missiles) if (!m.dead && hostile(sim, u.o, m.o)) { const dd = chord2(u.v, m.v); if (dd < bd) { bd = dd; tgt = m; } }
          if (!tgt) tgt = nearestHostile(sim, u, R2, isAir, false);
          if (tgt) {
            u.cd = U.silo.adCd; u.revT = sim.t + U.silo.rev;
            const isM = !!tgt.tot; const hit = rnd(sim) < (isM ? U.silo.adHit : U.silo.adAir);
            shot(sim, u, tgt, hit, 'ad');
            if (hit) {
              if (isM) { tgt.dead = 1; sim.players[u.o].st.icpt++; sim.ev.push({ k: 'icpt', x: tgt.x, y: tgt.y, o: u.o, mo: tgt.o }); }
              else kill(sim, tgt, u.o);
            }
          }
        }
        break;
      case 'base': case 'carrier':
        if (u.k === 'carrier') {
          shipMove(u, dt);
          if (war && u.cd <= 0 && u.sw <= 0) {
            if (u.mode === 'asw') {
              const tgt = nearestHostile(sim, u, c2(U.carrier.asw), (v) => v.k === 'sub', true);
              if (tgt) { u.cd = U.carrier.aswCd; const hit = rnd(sim) < U.carrier.aswHit; shot(sim, u, tgt, hit, 'asw'); if (hit) damage(sim, tgt, 1, u.o); }
            } else {
              const tgt = nearestHostile(sim, u, c2(U.carrier.aa), isAir, false);
              if (tgt) { u.cd = U.carrier.cd; const hit = rnd(sim) < U.carrier.air; shot(sim, u, tgt, hit, 'aa'); if (hit) kill(sim, tgt, u.o); }
            }
          }
        }
        if (u.q.length && u.cd <= 0 && sim.defcon <= 3 && (u.k === 'base' || (u.mode === 'air' && u.sw <= 0))) {
          const [kk, tx, ty] = u.q.shift(); launchAircraft(sim, u, kk === 'f' ? 'fighter' : 'bomber', tx, ty); u.cd = U.base.cd;
        }
        break;
      case 'bship':
        shipMove(u, dt);
        if (war && u.cd <= 0) {
          const R2 = c2(U.bship.rng);
          const tgt = nearestHostile(sim, u, R2, isShip, true) || nearestHostile(sim, u, R2, isAir, false);
          if (tgt) {
            u.cd = U.bship.cd; const air = isAir(tgt); const hit = rnd(sim) < (air ? U.bship.air : U.bship.hit);
            shot(sim, u, tgt, hit, 'gun'); if (hit) { if (air) kill(sim, tgt, u.o); else damage(sim, tgt, 1, u.o); }
          }
        }
        break;
      case 'sub':
        if (u.mode === 'nuke') {
          if (sim.defcon === 1 && u.sw <= 0 && u.cd <= 0 && u.q.length && u.ammo > 0) {
            const [tx, ty] = u.q.shift();
            if (angDeg(u.v, vec(tx, ty)) <= U.sub.nuke) { u.ammo--; u.cd = U.sub.lcd; fireMissile(sim, u, 'slbm', tx, ty); }
          }
        } else {
          shipMove(u, dt);
          if (war && u.cd <= 0) {
            const tgt = nearestHostile(sim, u, c2(U.sub.rng), isShip, true);
            if (tgt) { u.cd = U.sub.cd; u.revT = sim.t + U.sub.reveal; const hit = rnd(sim) < U.sub.hit; shot(sim, u, tgt, hit, 'torp'); if (hit) damage(sim, tgt, 1, u.o); }
          }
        }
        break;
      case 'fighter': case 'bomber':
        airTick(sim, u, dt);
        if (u.hp > 0 && u.k === 'fighter' && war && u.cd <= 0) {
          const tgt = nearestHostile(sim, u, c2(U.fighter.rng), isAir, false);
          if (tgt) { u.cd = U.fighter.cd; const hit = rnd(sim) < U.fighter.hit; shot(sim, u, tgt, hit, 'air'); if (hit) kill(sim, tgt, u.o); }
        }
        break;
    }
  }
  for (const m of sim.missiles) {
    if (m.dead) continue;
    const ang = U[m.k].sp * dt;
    if (m.done + ang >= m.tot) { m.dead = 1; m.v = m.tv; m.x = m.tx; m.y = m.ty; detonate(sim, m.o, m.tv, m.tx, m.ty, m.k); continue; }
    const nv = gcStep(m.v, m.tv, ang * RAD);
    if (!nv) { m.dead = 1; detonate(sim, m.o, m.tv, m.tx, m.ty, m.k); continue; }
    m.done += ang; setPos(m, nv);
  }
  if (sim.units.some((u) => u.hp <= 0)) { sim.units = sim.units.filter((u) => u.hp > 0); reindex(sim); }
  if (sim.missiles.some((m) => m.dead)) sim.missiles = sim.missiles.filter((m) => !m.dead);
  if (sim.tick % 5 === 0) updateVis(sim);
  // koniec wojny
  if (!sim.endAt && sim.defcon === 1) {
    const left = nukesLeft(sim);
    if ((sim.nukeTotal > 0 && left <= sim.nukeTotal * END_PCT) || sim.t >= sim.d1At + D1_MAX || (sim.nukeTotal === 0 && sim.t >= sim.d1At + 60)) {
      sim.endAt = sim.t + ENDGAME; sim.ev.push({ k: 'endsoon' });
    }
  }
  if (sim.endAt && sim.t >= sim.endAt && !sim.ended) { sim.ended = true; sim.ev.push({ k: 'end' }); }
}

/* ---------- mgła wojny ---------- */
function senseOf(u) {
  switch (u.k) {
    case 'radar': return [U.radar.sense, 0];
    case 'silo': return [U.silo.sense, 0];
    case 'base': return [U.base.sense, 0];
    case 'bship': return [U.bship.sense, U.bship.sonar];
    case 'carrier': return [U.carrier.sense, u.mode === 'asw' ? U.carrier.asw : U.carrier.sonar];
    case 'sub': return [U.sub.sense, U.sub.sonar];
    case 'fighter': return [U.fighter.sense, 0];
    case 'bomber': return [U.bomber.sense, 0];
  }
  return [0, 0];
}
export const teamKey = (p) => (p.team ? 'T' + p.team : 'S' + p.slot);
export function updateVis(sim) {
  const groups = new Map();
  for (const p of sim.players) if (p.active) { const k = teamKey(p); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(p.slot); }
  sim._vis = sim.players.map(() => new Set());
  for (const slots of groups.values()) {
    const mine = new Set(slots), sens = [];
    for (const u of sim.units) if (u.hp > 0 && mine.has(u.o)) { const [a, b] = senseOf(u); sens.push(u.v, c2(a), b ? c2(b) : 0); }
    const set = new Set();
    for (const u of sim.units) {
      if (u.hp <= 0) continue;
      if (mine.has(u.o)) { set.add(u.id); continue; }
      const sub = u.k === 'sub' && u.mode !== 'nuke' && !(u.revT > sim.t);
      if (!sub && u.k === 'silo' && (u.revP || u.revT > sim.t)) { set.add(u.id); continue; }
      for (let i = 0; i < sens.length; i += 3) {
        const R = sub ? sens[i + 2] : sens[i + 1]; if (!R) continue;
        if (chord2(sens[i], u.v) <= R) { set.add(u.id); break; }
      }
    }
    for (const m of sim.missiles) {
      if (mine.has(m.o)) { set.add(m.id); continue; }
      for (let i = 0; i < sens.length; i += 3) if (chord2(sens[i], m.v) <= sens[i + 1]) { set.add(m.id); break; }
    }
    for (const s of slots) sim._vis[s] = set;
  }
}

/* ---------- wyniki ---------- */
const r1 = (v) => Math.round(v * 10) / 10;
export function score(sim, p) {
  const m = sim.cfg.score;
  if (m === 'kill') return r1(p.killed);
  if (m === 'surv') return r1(Math.max(0, p.pop));
  return r1(2 * p.killed - p.lost);
}
export function standings(sim) {
  const act = sim.players.filter((p) => p.active);
  const teams = new Map();
  for (const p of act) { const k = teamKey(p); if (!teams.has(k)) teams.set(k, { key: k, team: p.team, players: [], score: 0 }); const t = teams.get(k); t.players.push(p); t.score = r1(t.score + score(sim, p)); }
  return [...teams.values()].sort((a, b) => b.score - a.score);
}
export function hashSim(sim) {
  let h = 2166136261 >>> 0;
  const add = (v) => { const s = String(v); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } };
  add(sim.tick); add(sim.r); add(sim.t); add(sim.nextId);
  for (const u of sim.units) { add(u.id); add(u.x); add(u.y); add(u.hp); }
  for (const m of sim.missiles) { add(m.id); add(m.x); add(m.y); }
  for (const p of sim.players) { add(p.killed); add(p.lost); }
  return h.toString(36);
}
export { PHASES };
