// Boty (deterministyczne — część symulacji). Widzą tylko to, co ich radary i jednostki (sim._vis).
import { U, PLACE_ORDER, STRUCT } from './rules.js';
import { rnd, rint, c2, canPlace, addUnit, orderMove, setMode, addTarget, orderAir, hostile, airCapable, airReach } from './sim.js';
import { vec, unvec, chord2, angDeg, LANDC, SEAC, cellX, cellY, findPath, G, GW, GH, isWater } from './geo.js';

// środki terytoriów (wektor i x/y)
const CEN = LANDC.map((cells) => {
  let a = 0, b = 0, c = 0; for (const k of cells) { const v = vec(cellX(k), cellY(k)); a += v[0]; b += v[1]; c += v[2]; }
  const n = Math.sqrt(a * a + b * b + c * c) || 1; const v = [a / n, b / n, c / n]; const xy = unvec(v);
  return { v, x: xy[0], y: xy[1] };
});
export const terrCenter = (t) => CEN[t];
const D = (a, b) => angDeg(a, b);

function hostiles(sim, p) { return sim.players.filter((q) => q.active && hostile(sim, p.slot, q.slot) && q.pop > 0.5); }
function enemiesByDist(sim, p) { return hostiles(sim, p).sort((a, b) => chord2(CEN[p.slot].v, CEN[a.slot].v) - chord2(CEN[p.slot].v, CEN[b.slot].v) || a.slot - b.slot); }

/* ---------- rozmieszczanie ---------- */
export function botPlace(sim, p, force) {
  const s = p.slot; const myC = sim.cities.filter((c) => c.t === s).sort((a, b) => b.pop0 - a.pop0);
  const foes = enemiesByDist(sim, p); const fv = (i) => (foes.length ? CEN[foes[Math.min(i, foes.length - 1)].slot].v : CEN[s].v);
  for (const k of PLACE_ORDER) {
    let guard = 0;
    while (p.stock[k] > 0 && guard++ < 30) {
      const pool = STRUCT.includes(k) ? LANDC[s] : SEAC[s]; if (!pool.length) break;
      const mine = sim.units.filter((u) => u.o === s);
      const same = mine.filter((u) => u.k === k);
      let best = null, bs = -1e9;
      for (let i = 0; i < 70; i++) {
        const c = pool[rint(sim, pool.length)]; const x = cellX(c), y = cellY(c);
        if (canPlace(sim, s, k, x, y, force)) continue;
        const v = vec(x, y); let sc = 0;
        if (k === 'silo') {
          // ochrona największej ludności, której jeszcze nikt nie osłania
          for (const ct of myC) { const d = D(v, ct.v); if (d > 6) continue; const cov = same.filter((u) => chord2(u.v, ct.v) < c2(6)).length; sc += ct.pop0 / (1 + 2 * cov) * (1 - d / 9); }
          for (const u of same) if (chord2(u.v, v) < c2(2.5)) sc -= 30;
        } else if (k === 'radar') {
          let md = 30; for (const u of same) md = Math.min(md, D(u.v, v)); sc = md + 0.25 * Math.min(25, D(CEN[s].v, v)) - 0.08 * D(fv(0), v);
        } else if (k === 'base') {
          let md = 18; for (const u of same) md = Math.min(md, D(u.v, v)); sc = md - 0.1 * D(fv(0), v);
          for (const ct of myC.slice(0, 8)) if (chord2(ct.v, v) < c2(5)) sc += 1;
        } else if (k === 'bship' || k === 'carrier') {
          // dwie floty: parzyste okręty w stronę najbliższego wroga, nieparzyste w stronę drugiego
          const fleet = mine.filter((u) => u.k === 'bship' || u.k === 'carrier');
          const idx = fleet.length % 2; const mates = fleet.filter((u, i) => i % 2 === idx);
          sc = -D(fv(idx), v);
          if (mates.length) { let cd = 0; for (const u of mates) cd += D(u.v, v); sc -= 2 * cd / mates.length; }
        } else if (k === 'sub') {
          let md = 25; for (const u of same) md = Math.min(md, D(u.v, v)); sc = md - 0.2 * D(fv(same.length % 2), v);
        }
        sc += rnd(sim) * 0.6;
        if (sc > bs) { bs = sc; best = [x, y]; }
      }
      if (!best) break;
      addUnit(sim, s, k, best[0], best[1]); p.stock[k]--;
    }
    if (force) p.stock[k] = 0;
  }
}

/* ---------- myślenie ---------- */
function pickEnemy(sim, p) {
  const ai = p.ai, list = enemiesByDist(sim, p); if (!list.length) return null;
  if (ai.hitBy != null && sim.players[ai.hitBy].active && hostile(sim, p.slot, ai.hitBy) && sim.t - (ai.hitT || 0) < 200 && rnd(sim) < 0.75) return ai.hitBy;
  return list[Math.min(list.length - 1, rint(sim, Math.min(2, list.length)))].slot;
}
// miasto wroga ważone ludnością; maxD = zasięg od punktu v
function pickCity(sim, p, v, maxD, prefer) {
  const list = sim.cities.filter((c) => c.pop > 0.3 && sim.players[c.t].active && hostile(sim, p.slot, c.t) && (maxD == null || chord2(c.v, v) <= c2(maxD)));
  if (!list.length) return null;
  const pref = prefer != null ? list.filter((c) => c.t === prefer) : [];
  const L = pref.length && rnd(sim) < 0.7 ? pref : list;
  let sum = 0; for (const c of L) sum += c.pop; let r = rnd(sim) * sum;
  for (const c of L) { r -= c.pop; if (r <= 0) return c; }
  return L[L.length - 1];
}
function randomWaterNear(sim, v, minD, maxD, tries = 90) {
  let best = null, bs = -1e9; const mid = (minD + maxD) / 2;
  for (let i = 0; i < tries; i++) {
    const k = rint(sim, GW * GH); const c = G[k]; if (!isWater(c)) continue;
    const x = cellX(k), y = cellY(k); if (y < 12 || y > 148) continue;
    const d = D(vec(x, y), v); if (d < minD || d > maxD) continue;
    const sc = -Math.abs(d - mid) + (c === 0 ? 3 : 0) + rnd(sim) * 2;
    if (sc > bs) { bs = sc; best = [x, y]; }
  }
  return best;
}
function fleetCenter(ships) {
  let a = 0, b = 0, c = 0; for (const u of ships) { a += u.v[0]; b += u.v[1]; c += u.v[2]; }
  const n = Math.sqrt(a * a + b * b + c * c) || 1; return [a / n, b / n, c / n];
}

export function botThink(sim, p) {
  const s = p.slot, ai = p.ai, t = sim.t, diff = sim.cfg.diff;
  if (sim.defcon >= 4) {
    if (t >= 2 + s * 1.5 && Object.values(p.stock).some((n) => n > 0)) botPlace(sim, p, false);
    return;
  }
  const mine = sim.units.filter((u) => u.o === s && u.hp > 0);
  const vis = sim._vis[s];
  if (ai.enemy == null || !sim.players[ai.enemy].active || !hostile(sim, s, ai.enemy) || t > (ai.enemyT || 0)) {
    ai.enemy = pickEnemy(sim, p); ai.enemyT = t + 150 + rnd(sim) * 120;
  }
  if (ai.hitBy != null && ai.enemy !== ai.hitBy && hostile(sim, s, ai.hitBy) && t - (ai.hitT || 0) < 5 && rnd(sim) < 0.5) ai.enemy = ai.hitBy;
  const E = ai.enemy; if (E == null) return;
  const seen = (pred) => sim.units.filter((u) => u.hp > 0 && u.o !== s && hostile(sim, s, u.o) && vis.has(u.id) && pred(u));

  /* --- flota nawodna --- */
  if (!ai.fleetT || t > ai.fleetT) {
    ai.fleetT = t + (diff === 0 ? 70 : 45) + rnd(sim) * 30;
    const fleets = [mine.filter((u, i) => (u.k === 'bship' || u.k === 'carrier')), []];
    const ships = fleets[0];
    // podział na dwie grupy jak przy rozmieszczeniu
    const A = ships.filter((u, i) => i % 2 === 0), B = ships.filter((u, i) => i % 2 === 1);
    const foes = enemiesByDist(sim, p);
    [[A, E], [B, foes.length > 1 && diff > 0 ? foes[1].slot : E]].forEach(([grp, foe]) => {
      if (!grp.length) return;
      const idle = grp.filter((u) => !u.path.length).length;
      if (idle < grp.length / 2 && rnd(sim) < 0.7) return;
      const cv = fleetCenter(grp);
      // cel: wody wroga najbliżej floty; gdy widać wrogą flotę w zasięgu — tam
      let tgt = null;
      const enemyShips = seen((u) => u.k === 'bship' || u.k === 'carrier');
      if (enemyShips.length && diff > 0) { let bd = c2(40); for (const u of enemyShips) { const d = chord2(u.v, cv); if (d < bd) { bd = d; tgt = [u.x, u.y]; } } }
      if (!tgt) {
        const pool = SEAC[foe]; let bd = 1e9;
        for (let i = 0; i < 40 && pool.length; i++) { const k = pool[rint(sim, pool.length)]; const x = cellX(k), y = cellY(k); const d = chord2(vec(x, y), cv) * (0.8 + rnd(sim) * 0.4); if (d < bd) { bd = d; tgt = [x, y]; } }
      }
      if (!tgt) return;
      const lead = grp[0]; const path = findPath(lead.x, lead.y, tgt[0], tgt[1], null);
      if (!path) return;
      grp.forEach((u, i) => {
        if (i === 0 || chord2(u.v, lead.v) > c2(3)) orderMove(sim, u, tgt[0] + (i % 3) * 0.4, tgt[1] + Math.floor(i / 3) * 0.4);
        else orderMove(sim, u, 0, 0, path);
      });
    });
  }
  /* --- lotniskowce: zwalczanie okrętów podwodnych, gdy widać wrogie --- */
  for (const u of mine) if (u.k === 'carrier' && u.sw <= 0) {
    const subs = seen((v) => v.k === 'sub' && chord2(v.v, u.v) < c2(8));
    if (subs.length && u.mode === 'air' && u.f === 0) setMode(sim, u, 'asw');
    else if (subs.length && u.mode === 'air' && diff > 0 && rnd(sim) < 0.3) setMode(sim, u, 'asw');
    else if (!subs.length && u.mode === 'asw' && rnd(sim) < 0.2) setMode(sim, u, 'air');
  }
  /* --- okręty podwodne: podejście na pozycję startową --- */
  if (!ai.subT || t > ai.subT) {
    ai.subT = t + 40 + rnd(sim) * 25;
    for (const u of mine) {
      if (u.k !== 'sub' || u.mode !== 'move' || u.path.length) continue;
      if (u.ammo > 0) {
        const c = pickCity(sim, p, u.v, null, E); if (!c) continue;
        if (chord2(u.v, c.v) < c2(U.sub.nuke - 6)) continue; // już na pozycji
        const w = randomWaterNear(sim, c.v, 18, U.sub.nuke - 8); if (w) orderMove(sim, u, w[0], w[1]);
      } else {
        // bez rakiet: polowanie na okręty
        const tg = seen((v) => v.k === 'bship' || v.k === 'carrier');
        if (tg.length) { const v = tg[rint(sim, tg.length)]; orderMove(sim, u, v.x, v.y); }
      }
    }
  }
  /* --- myśliwce: przechwytywanie i zwiad --- */
  if (!ai.airT || t > ai.airT) {
    ai.airT = t + (diff === 2 ? 14 : 22) + rnd(sim) * 15;
    const flying = mine.filter((u) => u.k === 'fighter').length;
    if (flying < 3 + diff * 2) {
      const bases = mine.filter((u) => airCapable(u, 'fighter'));
      const bombers = seen((v) => v.k === 'bomber');
      let tgt = null;
      for (const b of bases) { for (const e of bombers) if (airReach(b, 'fighter', e.x, e.y)) { tgt = [b, e.x, e.y]; break; } if (tgt) break; }
      if (!tgt && bases.length && rnd(sim) < 0.6) {
        const b = bases[rint(sim, bases.length)];
        const ships = seen((v) => SHIPSET.has(v.k) && airReach(b, 'fighter', v.x, v.y));
        if (ships.length) { const v = ships[rint(sim, ships.length)]; tgt = [b, v.x, v.y]; }
        else { const w = randomWaterNear(sim, b.v, 8, U.fighter.fuel / 2 - 4, 40); if (w) tgt = [b, w[0], w[1]]; }
      }
      if (tgt) orderAir(sim, s, [tgt[0].id], 'fighter', tgt[1], tgt[2]);
    }
    // bombowce na wrogie okręty (konwencjonalnie, przed DEFCON 1)
    if (sim.defcon > 1 && diff > 0 && rnd(sim) < 0.35) {
      for (const b of mine.filter((u) => airCapable(u, 'bomber'))) {
        const ships = seen((v) => SHIPSET.has(v.k) && airReach(b, 'bomber', v.x, v.y));
        if (ships.length) { const v = ships[rint(sim, ships.length)]; orderAir(sim, s, [b.id], 'bomber', v.x, v.y); break; }
      }
    }
  }
  if (sim.defcon !== 1) return;

  /* --- DEFCON 1: uderzenie jądrowe --- */
  if (ai.atkT == null) {
    const base = [60, 25, 8][diff] ?? 25;
    ai.atkT = sim.d1At + base + rnd(sim) * base * 1.5;
  }
  if (ai.hitBy != null && t - (ai.hitT || 0) < 30 && ai.atkT > t + 4) ai.atkT = t + 4; // odwet
  if (t < ai.atkT) return;
  const silos = mine.filter((u) => u.k === 'silo');
  const wave2 = t > ai.atkT + (diff === 2 ? 60 : 120);
  const keepAD = wave2 ? 0 : [3, 2, 1][diff];
  let nukeMode = silos.filter((u) => u.mode === 'nuke').length;
  for (const u of silos) {
    if (u.mode === 'air' && u.ammo > 0 && silos.length - nukeMode > keepAD && u.sw <= 0) { setMode(sim, u, 'nuke'); nukeMode++; }
    if (u.mode === 'nuke' && u.ammo === 0 && u.sw <= 0) setMode(sim, u, 'air');
    if (u.mode === 'nuke' && u.sw <= 2 && u.q.length === 0 && u.ammo > 0) {
      // salwa: wszystkie rakiety naraz w kolejce
      const cs = seen((v) => STRUCT.includes(v.k));
      for (let i = 0; i < u.ammo; i++) {
        let x, y;
        if (diff > 0 && cs.length && rnd(sim) < (diff === 2 ? 0.3 : 0.12)) { const v = cs[rint(sim, cs.length)]; x = v.x; y = v.y; }
        else { const c = pickCity(sim, p, u.v, null, E); if (!c) break; x = c.x; y = c.y; }
        addTarget(sim, s, [u.id], x + (rnd(sim) - 0.5) * 0.5, y + (rnd(sim) - 0.5) * 0.5, true);
      }
    }
  }
  for (const u of mine) if (u.k === 'sub' && u.ammo > 0) {
    if (u.mode === 'move' && !u.path.length && u.sw <= 0) { const c = pickCity(sim, p, u.v, U.sub.nuke - 1, E); if (c) setMode(sim, u, 'nuke'); }
    else if (u.mode === 'nuke' && u.q.length === 0) {
      let n = 0; for (let i = 0; i < u.ammo; i++) { const c = pickCity(sim, p, u.v, U.sub.nuke - 1, E); if (!c) break; n += addTarget(sim, s, [u.id], c.x, c.y, true); }
      if (!n) setMode(sim, u, 'move');
    }
  } else if (u.k === 'sub' && u.ammo === 0 && u.mode === 'nuke' && u.sw <= 0) setMode(sim, u, 'move');
  // bombowce z ładunkiem
  if (!ai.bombT || t > ai.bombT) {
    ai.bombT = t + 6 + rnd(sim) * 8;
    for (const b of mine) if ((b.k === 'base' || b.k === 'carrier') && b.bn > 0 && airCapable(b, 'bomber')) {
      const c = pickCity(sim, p, b.v, U.bomber.fuel / 2 - 2, E); if (c) { orderAir(sim, s, [b.id], 'bomber', c.x, c.y); break; }
    }
  }
}
const SHIPSET = new Set(['bship', 'carrier', 'sub']);
