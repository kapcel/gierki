// Silnik walki 60 kl./s — deterministyczny (tylko + − × ÷, bez losowości), żeby online działał rollback.
// step(S, [wejścieP1, wejścieP2]) przesuwa grę o jedną klatkę. Zdarzenia dla grafiki i dźwięku trafiają do S.ev.
import { W, GROUND, WALL_L, WALL_R, PUSH_W, U, D, L, R, LP, MP, HP, LK, MK, HK, BTNS, PUNCH, KICK, CHARS, MOVES, SPEC, SUP } from './data.js';

export const ROUND_FRAMES = 99 * 60, BUF = 6, HIST = 40;
const START_X = [W / 2 - 150, W / 2 + 150];

export function newMatch(cfg) {
  const S = { f: 0, phase: 'intro', pt: 0, round: 1, wins: [0, 0], timer: ROUND_FRAMES, hitstop: 0, freeze: 0, fw: -1, proj: [], ev: [], cfg: { rounds: 2, ...cfg }, winner: -1, timeUp: 0, nextId: 1, p: [] };
  S.p = [0, 1].map((i) => fighter(S, i, 0));
  return S;
}
function fighter(S, i, meter) {
  const ch = S.cfg.chars[i], C = CHARS[ch];
  return {
    i, ch, x: START_X[i], y: GROUND, vx: 0, vy: 0, kb: 0, face: i ? -1 : 1, s: 'idle', t: 0, hp: C.hp, hpMax: C.hp, meter,
    mv: '', mt: 0, hitN: 0, lastHit: -99, conn: 0, stun: 0, inv: 0, tinv: 0, armor: 0, combo: 0, jug: 0, kdNext: 0, landT: 0, dv: 0, dT: 0,
    airAtk: 0, prev: 0, dir: 5, hist: new Array(HIST).fill(5), pf: [-99, -99, -99, -99, -99, -99], buf: 0, bufT: 0, tap: [0, -99, 0], grab: 0, tech: 0, cnt: 0, dmgTaken: 0, idleT: 0,
  };
}
export function clone(S) {
  const p = S.p.map((F) => ({ ...F, hist: F.hist.slice(), pf: F.pf.slice(), tap: F.tap.slice() }));
  return { ...S, p, proj: S.proj.map((q) => ({ ...q })), wins: S.wins.slice(), ev: [], cfg: S.cfg };
}
export function hash(S) {
  let h = 2166136261 >>> 0;
  const add = (v) => { const s = String(v); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } };
  add(S.f); add(S.phase); add(S.timer);
  for (const F of S.p) { add(F.x); add(F.y); add(F.hp); add(F.s); add(F.mv); add(F.mt); add(F.meter); }
  for (const q of S.proj) { add(q.x); add(q.o); }
  return h;
}

/* ================= WEJŚCIE ================= */
const relDir = (raw, face) => {
  const h = ((raw & R) ? 1 : 0) - ((raw & L) ? 1 : 0), v = ((raw & U) ? 1 : 0) - ((raw & D) ? 1 : 0);
  return 5 + h * face + 3 * v;
};
function readInput(S, F, raw) {
  const pressed = raw & ~F.prev & 1008; F.prev = raw;
  F.raw = raw; F.dir = relDir(raw, F.face);
  F.hist.shift(); F.hist.push(F.dir);
  if (pressed) {
    for (let b = 0; b < 6; b++) if (pressed & BTNS[b]) F.pf[b] = S.f;
    // ruch drążka zapamiętany w chwili wciśnięcia (ważne przy wciskaniu w trakcie zatrzymania po trafieniu)
    const mt = motions(F); F.bm = (F.bufT > 0 ? F.bm : 0) | (mt['236'] ? 1 : 0) | (mt['623'] ? 2 : 0) | (mt['214'] ? 4 : 0) | (mt['236236'] ? 8 : 0);
    F.buf |= pressed; F.bufT = BUF;
  }
  // podwójne stuknięcie (dash): 6 → 5 → 6 albo 4 → 5 → 4 w ciągu 12 klatek
  const h = F.dir === 6 ? 1 : F.dir === 4 ? -1 : 0;
  if (h !== 0 && F.tap[2] !== h) {
    if (F.tap[0] === h && S.f - F.tap[1] <= 12) { F.dq = h; F.dqf = S.f; F.tap = [0, -99, h]; }
    else F.tap = [h, S.f, h];
  } else if (F.dir === 5) F.tap[2] = 0;
  else if (h === 0) F.tap = [0, -99, 0];
}
const dashReq = (S, F) => (F.dq && S.f - F.dqf <= 3 ? F.dq : 0);
// ruch drążka: kolejne kierunki w historii (bez względu na to, co pomiędzy)
function motion(F, seq, win, endTol) {
  const H = F.hist; let k = seq.length - 1, i = H.length - 1; const lim = Math.max(0, H.length - win);
  // ostatni kierunek musi być blisko końca
  for (; i >= H.length - endTol && i >= 0; i--) if (H[i] === seq[k]) break;
  if (i < H.length - endTol || i < 0) return false;
  k--;
  for (; i >= lim && k >= 0; i--) if (H[i] === seq[k]) k--;
  return k < 0;
}
function motions(F) {
  const last = F.hist[F.hist.length - 1];
  const qcf = motion(F, [2, 6], 16, 7), qcb = motion(F, [2, 4], 16, 7), dp = motion(F, [6, 2, 3], 18, 7);
  const sup = motion(F, [2, 6, 2, 6], 30, 8);
  return { '236': qcf && !(dp && (last === 3 || last === 2)), '623': dp && (last === 3 || last === 2 || !qcf), '214': qcb, '236236': sup };
}
const recent = (S, F, b, n) => S.f - F.pf[b] <= n;

/* ================= POMOCNICZE ================= */
export const M = (F) => (F.mv ? MOVES[F.ch][F.mv] : null);
const grounded = (F) => F.y >= GROUND && F.vy >= 0;
const NEUTRAL = new Set(['idle', 'walkF', 'walkB', 'crouch', 'guard', 'cguard']);
const crouching = (F) => F.s === 'crouch' || F.s === 'cguard' || F.s === 'cblock' || (F.s === 'hit' && F.cr) || (F.s === 'atk' && M(F) && M(F).crouch);
function set(F, s) { F.s = s; F.t = 0; }
function toNeutral(F) { F.mv = ''; F.mt = 0; F.conn = 0; F.armor = 0; set(F, F.dir <= 3 ? 'crouch' : 'idle'); F.vx = 0; }
function ev(S, o) { S.ev.push(o); }
function addMeter(F, v, S) { if (S.cfg.training && S.cfg.infMeter) { F.meter = 100; return; } F.meter = Math.max(0, Math.min(100, F.meter + v)); }

/* ================= WYBÓR CIOSU ================= */
// zwraca klucz ruchu albo '' — `cancel`: 0 zwykły start, 1 anulowanie normalnego w specjal, 2 łańcuch, 3 specjal w super
function choose(S, F, O, mode) {
  const b = F.buf; if (!b) return '';
  const C = CHARS[F.ch], air = !grounded(F), mt = motions(F), bm = F.bm || 0;
  if (bm & 1) mt['236'] = true; if (bm & 2) mt['623'] = true; if (bm & 4) mt['214'] = true; if (bm & 8) mt['236236'] = true;
  if (mt['623'] && (bm & 2)) mt['236'] = false;
  const strP = b & HP ? 2 : b & MP ? 1 : b & LP ? 0 : -1, strK = b & HK ? 2 : b & MK ? 1 : b & LK ? 0 : -1;
  const exP = F.meter >= 50 && countBits(recentMask(S, F, PUNCH, 3)) >= 2, exK = F.meter >= 50 && countBits(recentMask(S, F, KICK, 3)) >= 2;
  // super
  if (!air && F.meter >= 100 && mt['236236']) {
    const su = SUP[C.su]; const ok = su.btn === 'P' ? strP >= 0 : strK >= 0;
    if (ok) return 'su:' + C.su;
  }
  if (mode === 3) return '';
  // specjale
  for (const id of C.sp) {
    const sp = SPEC[id]; if (!!sp.air !== air || !mt[sp.motion]) continue;
    const str = sp.btn === 'P' ? strP : strK; if (str < 0) continue;
    if (sp.air && F.y > GROUND - 50) continue;
    if (id === 'fireball' && S.proj.some((q) => q.o === F.i)) continue;
    const ex = sp.btn === 'P' ? exP : exK;
    return `sp:${id}:${str}:${ex ? 1 : 0}`;
  }
  if (mode === 1) return '';
  // rzut: LP+LK naraz, blisko
  if (!air && mode === 0 && recent(S, F, 0, 2) && recent(S, F, 3, 2) && Math.abs(O.x - F.x) <= MOVES[F.ch].throw.hb[1] && throwable(O)) return 'throw';
  // normalne
  const pre = air ? 'j' : F.dir <= 3 ? 'c' : 's';
  const order = [[HP, 'HP'], [HK, 'HK'], [MP, 'MP'], [MK, 'MK'], [LP, 'LP'], [LK, 'LK']];
  for (const [bit, n] of order) if (b & bit) {
    const key = pre + n;
    if (mode === 2) { // łańcuch
      const cur = M(F); const nm = MOVES[F.ch][key];
      if (!nm || nm.air) continue;
      if (!((cur.chain && nm.chain) || (C.chains && nm.lvl > cur.lvl))) continue;
    }
    return key;
  }
  return '';
}
function recentMask(S, F, mask, n) { let m = 0; for (let b = 0; b < 6; b++) if (mask & BTNS[b] && S.f - F.pf[b] <= n) m |= BTNS[b]; return m; }
const countBits = (m) => { let c = 0; while (m) { c += m & 1; m >>= 1; } return c; };
function throwable(O) { return grounded(O) && O.tinv <= 0 && O.inv <= 0 && !['hit', 'block', 'cblock', 'kd', 'rise', 'air', 'thrown', 'ko'].includes(O.s); }

function start(S, F, key) {
  const m = MOVES[F.ch][key];
  F.s = 'atk'; F.t = 0; F.mv = key; F.mt = 0; F.hitN = 0; F.lastHit = -99; F.conn = 0; F.armor = m.armor || 0; F.grab = 0;
  F.buf = 0; F.bufT = 0; F.bm = 0;
  if (!m.air && m.beh !== 'rise') F.vx = 0;
  if (m.inv) F.inv = m.inv;
  if (m.air) F.airAtk = 1;
  if (m.kind === 'u') { addMeter(F, -100, S); S.freeze = 44; S.fw = F.i; ev(S, { k: 'super', who: F.i }); }
  else if (m.kind === 's' && m.ex) { addMeter(F, -50, S); ev(S, { k: 'ex', who: F.i, x: F.x, y: F.y - 90 }); }
  else if (m.kind === 's') addMeter(F, 2, S);
  ev(S, { k: 'sfx', n: m.kind === 's' && m.id === 'fireball' ? 'fireball' : m.lvl >= 2 ? 'swing2' : 'swing' });
}

/* ================= KROK ================= */
export function step(S, inputs) {
  S.f++;
  const [A, B] = S.p;
  readInput(S, A, inputs[0] | 0); readInput(S, B, inputs[1] | 0);
  if (S.freeze > 0) { S.freeze--; return; }
  if (S.hitstop > 0) { S.hitstop--; return; }
  for (const F of S.p) if (F.bufT > 0 && --F.bufT === 0) { F.buf = 0; F.bm = 0; }
  // fazy rundy
  let ctl = S.phase === 'fight';
  if (S.phase === 'intro') {
    if (S.pt === 0) ev(S, { k: 'round', n: S.round });
    if (S.pt === 64) ev(S, { k: 'fight' });
    if (++S.pt >= 80) { S.phase = 'fight'; S.pt = 0; }
  } else if (S.phase === 'fight') {
    if (!S.cfg.training && S.timer > 0 && --S.timer === 0) timeUp(S);
  } else if (S.phase === 'ko') {
    S.pt++;
    if (S.pt === 70) for (const F of S.p) if (F.hp > 0 && S.winner !== -2) F.winPose = 1;
    if (S.pt >= 190) endRound(S);
  } else if (S.phase === 'over') S.pt++;
  for (const F of S.p) update(S, F, S.p[1 - F.i], ctl && F.hp > 0);
  facingAndPush(S);
  projectiles(S);
  // trafienia (oba naraz — możliwa wymiana ciosów)
  const hA = strike(S, A, B), hB = strike(S, B, A);
  if (hA) applyHit(S, A, B, hA); if (hB) applyHit(S, B, A, hB);
  throws(S, A, B); throws(S, B, A);
  // trening: odnawianie życia
  if (S.cfg.training) for (const F of S.p) {
    if (F.combo === 0 && !['hit', 'air', 'kd', 'thrown'].includes(F.s)) { if (++F.idleT > 50) { F.hp = F.hpMax; } } else F.idleT = 0;
    if (S.cfg.infMeter) F.meter = 100;
  }
  if (S.phase === 'fight') checkKO(S);
}

function update(S, F, O, ctl) {
  F.t++;
  if (F.inv > 0) F.inv--;
  if (F.tinv > 0) F.tinv--;
  const C = CHARS[F.ch];
  switch (F.s) {
    case 'hit': case 'block': case 'cblock':
      F.vx = 0; if (--F.stun <= 0) { F.tinv = 5; F.combo = F.s === 'hit' ? 0 : F.combo; if (F.s === 'hit') F.jug = 0; toNeutral(F); }
      break;
    case 'air': break; // lot po trafieniu — fizyka niżej
    case 'kd': F.vx = 0; if (F.t >= 32) { set(F, 'rise'); F.inv = 12; } break;
    case 'rise': if (F.t >= 10) { F.combo = 0; F.jug = 0; F.tinv = 6; toNeutral(F); } break;
    case 'thrown': return; // pozycję ustawia rzucający
    case 'ko': break;
    case 'prejump':
      if (F.t >= 3) {
        const d = F.dir; const hdir = d === 9 ? 1 : d === 7 ? -1 : F.jd;
        F.vy = -C.jumpV; F.vx = hdir * F.face * (hdir > 0 ? C.jumpX : C.jumpX * 0.85); F.y -= 1; set(F, 'jump'); F.airAtk = 0;
        ev(S, { k: 'sfx', n: 'jump' });
      }
      break;
    case 'land': F.vx = 0; if (F.t >= F.landT) toNeutral(F); break;
    case 'dashF': case 'dashB': {
      const T = F.dT; F.vx = F.dv * Math.max(0, 1 - F.t / T);
      if (F.t >= T) toNeutral(F);
      break;
    }
    case 'atk': runMove(S, F, O); break;
  }
  // decyzje gracza
  if (ctl) act(S, F, O, C);
  physics(S, F, C);
}

function act(S, F, O, C) {
  const s = F.s;
  if (s === 'atk') { // anulowania
    const m = M(F); if (!m || !F.conn || !F.buf || F.grab) return;
    if (F.mt > m.st + m.act + 6) return;
    let key = '';
    if (m.kind === 'n' && !m.air) {
      if (m.sc) key = choose(S, F, O, 1);
      if (!key && (m.chain || C.chains)) key = choose(S, F, O, 2);
    } else if (m.kind === 's' && F.meter >= 100) key = choose(S, F, O, 3);
    if (key) start(S, F, key);
    return;
  }
  if (s === 'jump') {
    if (!F.airAtk && F.buf) { const key = choose(S, F, O, 0); if (key) start(S, F, key); }
    return;
  }
  const actionable = NEUTRAL.has(s) || (s === 'dashF' && F.t >= 8) || (s === 'land' && F.landT <= 2 && F.t >= 1);
  if (!actionable) return;
  if (F.buf) { const key = choose(S, F, O, 0); if (key) { start(S, F, key); return; } }
  if (s === 'land' || s.startsWith('dash')) return;
  const d = F.dir, dash = dashReq(S, F);
  if (d >= 7) { set(F, 'prejump'); F.jd = d === 9 ? 1 : d === 7 ? -1 : 0; F.vx = 0; return; }
  if (dash) {
    const fwd = dash > 0; set(F, fwd ? 'dashF' : 'dashB'); F.dq = 0;
    const [T, v] = fwd ? C.dashF : C.dashB; F.dT = T; F.dv = (fwd ? 1 : -1) * F.face * v;
    if (!fwd) { F.inv = 7; F.tinv = T; }
    ev(S, { k: 'dash', x: F.x, y: F.y, f: F.face * (fwd ? 1 : -1) }); return;
  }
  const th = threat(S, F, O);
  if (d <= 3) { const st = d === 1 && th ? 'cguard' : 'crouch'; if (F.s !== st) set(F, st); F.vx = 0; return; }
  if (d === 6) { if (F.s !== 'walkF') set(F, 'walkF'); F.vx = F.face * C.walkF; return; }
  if (d === 4) { if (th) { if (F.s !== 'guard') set(F, 'guard'); F.vx = 0; } else { if (F.s !== 'walkB') set(F, 'walkB'); F.vx = -F.face * C.walkB; } return; }
  if (F.s !== 'idle') set(F, 'idle'); F.vx = 0;
}
// czy coś leci w moją stronę (wtedy „do tyłu” = gardę zamiast cofania)
function threat(S, F, O) {
  if (O.s === 'atk') { const m = M(O); if (m && !m.noHit && O.mt < m.st + m.act && Math.abs(O.x - F.x) < 330) return true; }
  return S.proj.some((q) => q.o !== F.i && Math.sign(F.x - q.x) === Math.sign(q.vx) && Math.abs(F.x - q.x) < 360);
}

function runMove(S, F, O) {
  const m = M(F); F.mt++;
  const t = F.mt, end = m.st + m.act + m.rec;
  switch (m.beh) {
    case 'proj':
      if (t === m.st) { S.proj.push({ id: S.nextId++, o: F.i, ch: F.ch, x: F.x + F.face * 60, y: F.y - 112, vx: F.face * m.proj.sp, hits: m.proj.hits, hn: 0, last: -99, dmg: m.proj.dmg, chip: m.proj.chip, hs: m.proj.hs, bs: m.proj.bs, ex: m.ex }); ev(S, { k: 'sfx', n: 'fireball' }); }
      break;
    case 'rise':
      if (t < m.st) F.vx = 0;
      if (t === m.st) { F.vy = m.vy; F.vx = F.face * m.vx; F.y = Math.min(F.y, GROUND - 1); }
      break;
    case 'move': {
      const a0 = m.st, a1 = m.st + (m.mvT || m.act);
      F.vx = t >= a0 && t < a1 ? F.face * m.vx : 0;
      break;
    }
    case 'slide': F.vx = t >= m.st && t < m.st + m.act ? F.face * m.vx * (1 - 0.6 * (t - m.st) / m.act) : 0; break;
    case 'tele':
      if (t === m.st) {
        let nx = m.to === 0 ? F.x + F.face * 230 : m.to === 1 ? O.x + (O.x > F.x ? 1 : -1) * 92 : F.x - F.face * 270;
        nx = Math.max(WALL_L + 10, Math.min(WALL_R - 10, nx));
        if (m.to === 1 && Math.abs(nx - O.x) < 60) nx = O.x + (O.x > W / 2 ? -1 : 1) * 92;
        ev(S, { k: 'tele', x: F.x, y: F.y, x2: nx }); F.x = nx;
      }
      break;
    case 'dive':
      if (t === m.st) { F.vy = m.vy; F.vx = F.face * m.vx; }
      break;
    case 'hop':
      if (t === m.jt) { F.vy = m.vy; F.vx = F.face * m.vx; F.y = Math.min(F.y, GROUND - 1); }
      break;
    default:
      if (!m.air) F.vx = m.mv && t <= m.st ? F.face * m.mv : 0;
  }
  if (F.grab) { throwRun(S, F, O, m); return; }
  const airMove = m.air || m.beh === 'rise' || m.beh === 'dive' || m.beh === 'hop';
  if (m.air && t >= m.st + m.act) { F.mv = ''; F.s = 'jump'; F.t = 20; return; }
  if (!airMove && t >= end) toNeutral(F);
}

function physics(S, F, C) {
  if (F.s === 'thrown') return;
  F.x += F.vx + F.kb; F.kb *= 0.8; if (Math.abs(F.kb) < 0.25) F.kb = 0;
  const air = F.y < GROUND || F.vy < 0;
  if (air) {
    const g = F.s === 'air' || F.s === 'ko' ? 1.0 : (F.s === 'atk' && M(F) && M(F).beh === 'dive' && F.mt >= M(F).st ? 0 : C.grav);
    F.vy += g; F.y += F.vy;
    if (F.y >= GROUND) { F.y = GROUND; landed(S, F); }
  }
  F.x = Math.max(WALL_L, Math.min(WALL_R, F.x));
}
function landed(S, F) {
  const vy = F.vy; F.vy = 0;
  if (F.s === 'air' || F.s === 'ko') {
    if (vy > 6 && F.bounce < 1) { F.bounce = (F.bounce || 0) + 1; F.vy = -vy * 0.35; F.y = GROUND - 1; ev(S, { k: 'thud', x: F.x, y: F.y }); return; }
    F.vx = 0; F.bounce = 0;
    if (F.s === 'ko') return;
    if (F.kdNext) { set(F, 'kd'); F.kdNext = 0; ev(S, { k: 'thud', x: F.x, y: F.y }); }
    else { set(F, 'land'); F.landT = 6; F.combo = 0; F.jug = 0; F.inv = 6; ev(S, { k: 'land', x: F.x, y: F.y }); }
    return;
  }
  F.vx = 0; ev(S, { k: 'land', x: F.x, y: F.y });
  if (F.s === 'atk') {
    const m = M(F);
    if (m.air) { F.mv = ''; set(F, 'land'); F.landT = 2; }
    else { F.mv = ''; set(F, 'land'); F.landT = (m.land || 4) + (m.beh === 'dive' && !F.conn ? 6 : 0); }
  } else { set(F, 'land'); F.landT = 2; }
  F.airAtk = 0;
}

function facingAndPush(S) {
  const [A, B] = S.p;
  for (const F of S.p) {
    const O = S.p[1 - F.i];
    const free = NEUTRAL.has(F.s) || F.s === 'land' || F.s === 'prejump' || F.s === 'rise' || (F.s === 'kd') || F.s === 'hit' || F.s === 'block' || F.s === 'cblock';
    if (free && grounded(F) && Math.abs(O.x - F.x) > 1) {
      const nf = O.x > F.x ? 1 : -1;
      if (nf !== F.face) { F.face = nf; F.dir = relDir(F.raw || 0, F.face); }
    }
  }
  if (A.s === 'thrown' || B.s === 'thrown' || A.s === 'ko' || B.s === 'ko') return;
  const dx = B.x - A.x, ov = PUSH_W * 2 - Math.abs(dx);
  const vert = Math.abs(A.y - B.y) < 115;
  if (ov > 0 && vert) {
    let s = dx > 0 ? 1 : dx < 0 ? -1 : A.face;
    let ma = -s * ov / 2, mb = s * ov / 2;
    if (A.x + ma < WALL_L) { mb += WALL_L - (A.x + ma); ma = WALL_L - A.x; }
    if (A.x + ma > WALL_R) { mb -= (A.x + ma) - WALL_R; ma = WALL_R - A.x; }
    if (B.x + mb < WALL_L) { ma += WALL_L - (B.x + mb); mb = WALL_L - B.x; }
    if (B.x + mb > WALL_R) { ma -= (B.x + mb) - WALL_R; mb = WALL_R - B.x; }
    A.x += ma; B.x += mb;
  }
}

/* ================= TRAFIENIA ================= */
export function hurtbox(F) {
  if (F.inv > 0 || F.s === 'kd' || F.s === 'rise' || F.s === 'thrown' || F.s === 'ko') return null;
  if (F.s === 'air' && F.jug >= 4) return null;
  const m = M(F);
  if (!grounded(F)) return [F.x - 26, F.x + 26, F.y - 150, F.y - 20];
  const cr = crouching(F);
  let top = F.y - (cr ? 104 : 160);
  if (m && m.headInv && F.mt < m.st + m.headInv) top = F.y - 100;
  if (m && m.aa && F.mt < m.st + m.act) top = Math.max(top, F.y - 130);
  return [F.x - 28, F.x + 28, top, F.y];
}
// wydłużona „kończyna” w trakcie ciosu (można ją trafić)
function limbBox(F) {
  const m = M(F); if (!m || F.s !== 'atk' || !m.hb || m.kind !== 'n' || F.inv > 0) return null;
  if (F.mt < m.st - 1 || F.mt > m.st + m.act + m.rec - 2) return null;
  return box(F, [m.hb[0], m.hb[1] - 14, m.hb[2] + 6, m.hb[3] - 6]);
}
function box(F, hb) { const a = F.x + F.face * hb[0], b = F.x + F.face * hb[1]; return [Math.min(a, b), Math.max(a, b), F.y - hb[3], F.y - hb[2]]; }
const over = (a, b) => a && b && a[0] < b[1] && a[1] > b[0] && a[2] < b[3] && a[3] > b[2];
function strike(S, F, O) {
  if (F.s !== 'atk' || S.phase === 'over' || S.phase === 'intro') return null;
  const m = M(F); if (!m || m.noHit || m.h === 't' || !m.hb) return null;
  const t = F.mt; if (t < m.st || t >= m.st + m.act) return null;
  if (m.beh === 'hop' && F.vy <= 0) return null;
  const max = m.hits || 1; if (F.hitN >= max || (F.hitN > 0 && t - F.lastHit < (m.gap || 99))) return null;
  const hb = box(F, m.hb), hu = hurtbox(O), lb = limbBox(O);
  if (!(over(hb, hu) || over(hb, lb))) return null;
  F.hitN++; F.lastHit = t;
  return { m, final: F.hitN >= max, y: (Math.max(hb[2], (hu || lb)[2]) + Math.min(hb[3], (hu || lb)[3])) / 2 };
}
function canBlock(F) { return grounded(F) && (NEUTRAL.has(F.s) || F.s === 'block' || F.s === 'cblock' || F.s === 'land' && F.t >= 1); }
function holdsAway(F, ax) { const r = F.raw || 0; return ax < F.x ? (r & R) && !(r & L) : (r & L) && !(r & R); }
const HITSTOP = [8, 10, 12, 12, 10];
function applyHit(S, A, Dd, h) {
  const isProj = !!h.proj, m = h.m, dir = isProj ? (h.vx > 0 ? 1 : -1) : Dd.x >= A.x ? 1 : -1;
  const lvl = m.lvl ?? 2;
  // pancerz (szarża): przyjmuje cios bez ogłuszenia
  if (Dd.s === 'atk' && Dd.armor > 0) { const dm = M(Dd); if (Dd.mt >= 2 && Dd.mt < dm.st + dm.act) { Dd.armor--; Dd.hp -= Math.round(m.dmg * 0.5); S.hitstop = Math.max(S.hitstop, 8); ev(S, { k: 'armor', x: Dd.x, y: h.y }); if (!isProj) A.conn = 2; checkKO(S); return; } }
  const r = Dd.raw || 0, down = !!(r & D) && !(r & U);
  const lowOk = m.h !== 'l' || down, highOk = m.h !== 'o' || !down;
  if (canBlock(Dd) && holdsAway(Dd, isProj ? h.x : A.x) && lowOk && highOk) {
    const chip = m.kind === 'n' && !isProj ? 0 : (m.chip || 0);
    Dd.hp -= chip; if (S.cfg.training && Dd.hp < 1) Dd.hp = 1;
    Dd.mv = ''; set(Dd, down ? 'cblock' : 'block'); Dd.stun = m.bs; Dd.vx = 0;
    push(A, Dd, dir, lvl >= 2 ? 6.5 : 5, isProj);
    if (!isProj) A.conn = 2;
    addMeter(A, Math.ceil((m.dmg || 40) / 16), S); addMeter(Dd, 2, S);
    S.hitstop = Math.max(S.hitstop, (HITSTOP[Math.min(lvl, 4)] || 10) - 2);
    ev(S, { k: 'block', x: Dd.x - dir * 22, y: h.y, who: Dd.i });
    if (Dd.hp <= 0 && !S.cfg.training) checkKO(S);
    return;
  }
  // trafienie
  const om = M(Dd);
  const counter = Dd.s === 'atk' && om && Dd.mt < om.st + om.act && !isProj;
  const inCombo = ['hit', 'air'].includes(Dd.s);
  Dd.combo = inCombo ? Dd.combo + 1 : 1;
  const sc = Dd.combo <= 2 ? 1 : Math.max(m.kind === 'u' ? 0.5 : 0.3, 1 - 0.1 * (Dd.combo - 1));
  let dmg = Math.max(1, Math.round((m.dmg || 0) * sc * (counter ? 1.2 : 1)));
  if (m.fin && h.final) dmg += Math.round(m.fin * sc);
  Dd.hp -= dmg; Dd.dmgTaken += dmg;
  if (S.cfg.training && Dd.hp < 1) Dd.hp = 1;
  addMeter(A, Math.ceil(dmg / (m.kind === 'n' ? 8 : 10)), S); addMeter(Dd, Math.ceil(dmg / 18), S);
  if (!isProj) A.conn = 1;
  Dd.buf = 0; Dd.mv = ''; Dd.armor = 0;
  const air = !grounded(Dd) || Dd.s === 'air';
  const kd = m.kd && (!m.hits || m.hits === 1 || h.final) || (m.lastKd && h.final);
  if (air || kd || m.hs === 0) {
    set(Dd, 'air'); Dd.jug++; Dd.bounce = 0; Dd.y = Math.min(Dd.y, GROUND - 1);
    if (m.h === 'l' && kd && !air) { Dd.vy = -5; Dd.vx = dir * 2; }
    else if (air) { Dd.vy = m.launch || -7; Dd.vx = dir * 3; }
    else if (kd) { Dd.vy = -8; Dd.vx = dir * 4.5; }
    else { Dd.vy = -6; Dd.vx = dir * 1.5; }
    Dd.kdNext = kd || m.hs === 0 || (air && lvl >= 2) ? 1 : 0;
  } else {
    Dd.cr = crouching(Dd); set(Dd, 'hit'); Dd.stun = m.hs + (counter ? 3 : 0); Dd.vx = 0;
    push(A, Dd, dir, lvl === 0 ? 4.5 : lvl === 1 ? 5.5 : 7, isProj);
  }
  if (m.push) push(A, Dd, dir, m.push, isProj);
  S.hitstop = Math.max(S.hitstop, (m.hits > 1 && !h.final ? 7 : HITSTOP[Math.min(lvl, 4)]) + (counter ? 3 : 0) + (m.kind === 'u' && h.final ? 10 : 0));
  ev(S, { k: 'hit', x: Dd.x - dir * 22, y: h.y, big: lvl >= 2 || kd, counter, dmg, combo: Dd.combo, who: Dd.i, by: A.i });
  if (Dd.hp <= 0) checkKO(S);
}
// odepchnięcie; przy ścianie odpycha atakującego
function push(A, Dd, dir, v, isProj) {
  const atWall = (dir > 0 && Dd.x >= WALL_R - 4) || (dir < 0 && Dd.x <= WALL_L + 4);
  if (atWall && !isProj) A.kb = -dir * v; else Dd.kb = dir * v;
}

/* ================= RZUTY ================= */
function throws(S, A, Dd) {
  if (A.s !== 'atk' || A.grab) return;
  const m = M(A); if (!m || m.h !== 't' || A.mt !== m.st) return;
  const range = m.range || m.hb[1];
  if (A.mv === 'throw' && Dd.s === 'atk' && Dd.mv === 'throw' && Dd.mt === M(Dd).st && !Dd.grab) { // oba rzuty naraz
    if (A.i === 0) { const dir = Dd.x >= A.x ? 1 : -1; set(A, 'block'); A.stun = 14; A.mv = ''; set(Dd, 'block'); Dd.stun = 14; Dd.mv = ''; A.kb = -dir * 8; Dd.kb = dir * 8; ev(S, { k: 'tech', x: (A.x + Dd.x) / 2, y: GROUND - 110 }); }
    return;
  }
  if (Math.abs(Dd.x - A.x) > range || !throwable(Dd)) return; // pudło — normalny powrót
  // chwyt
  A.grab = 1; A.gt = 0; const back = holdsAway(A, Dd.x) && A.mv === 'throw';
  A.gback = back ? 1 : 0;
  set(Dd, 'thrown'); Dd.mv = ''; Dd.vx = 0; Dd.vy = 0; Dd.kb = 0; Dd.tech = A.mv === 'throw' ? 7 : 0;
  Dd.x = A.x + A.face * 62; Dd.y = GROUND;
  ev(S, { k: 'grab', x: (A.x + Dd.x) / 2, y: GROUND - 100, cmd: A.mv !== 'throw' });
}
function throwRun(S, A, Dd, m) {
  A.gt++;
  if (Dd.s !== 'thrown') { A.grab = 0; return; }
  // wybicie rzutu: LP+LK w ciągu 7 klatek
  if (Dd.tech > 0) {
    Dd.tech--;
    if (S.f - Dd.pf[0] <= 8 && S.f - Dd.pf[3] <= 8 && Math.abs(Dd.pf[0] - Dd.pf[3]) <= 3) {
      A.grab = 0; set(Dd, 'block'); Dd.stun = 16; set(A, 'block'); A.stun = 16; A.mv = '';
      const dir = Dd.x >= A.x ? 1 : -1; Dd.kb = dir * 9; A.kb = -dir * 9; Dd.buf = 0;
      ev(S, { k: 'tech', x: (A.x + Dd.x) / 2, y: GROUND - 110 }); S.hitstop = 8; return;
    }
  }
  const T = 22;
  if (A.gt < T) { Dd.x = A.x + A.face * (62 - A.gt * (A.gback ? 6 : 0.5)); return; }
  // wykonanie rzutu
  const dir = A.gback ? -A.face : A.face;
  Dd.x = Math.max(WALL_L, Math.min(WALL_R, A.x + dir * 40));
  const dmg = m.dmg; Dd.hp -= dmg; Dd.dmgTaken += dmg; if (S.cfg.training && Dd.hp < 1) Dd.hp = 1;
  set(Dd, 'air'); Dd.vy = -10; Dd.vx = dir * 6; Dd.y = GROUND - 1; Dd.kdNext = 1; Dd.jug = 3; Dd.combo = 1; Dd.bounce = 0;
  if (A.gback) A.face = -A.face;
  addMeter(A, 10, S); A.grab = 0; A.conn = 1;
  S.hitstop = m.kind === 'u' ? 22 : 10;
  ev(S, { k: 'hit', x: Dd.x, y: GROUND - 90, big: 1, dmg, combo: 1, who: Dd.i, by: A.i, thr: 1 });
  A.mt = m.st + m.act; // reszta to powrót
  if (Dd.hp <= 0) checkKO(S);
}

/* ================= POCISKI ================= */
function projectiles(S) {
  for (const q of S.proj) {
    q.x += q.vx; q.age = (q.age || 0) + 1;
    const O = S.p[1 - q.o];
    const hb = [q.x - 22, q.x + 22, q.y - 22, q.y + 22];
    // dłoń żurawia niszczy pociski
    if (O.s === 'atk' && M(O) && M(O).beh === 'palm' && O.mt >= M(O).st && O.mt < M(O).st + M(O).act && over(hb, box(O, M(O).hb))) { q.dead = 1; ev(S, { k: 'clash', x: q.x, y: q.y }); continue; }
    if (S.phase !== 'fight' && S.phase !== 'ko') continue;
    if (q.hn < q.hits && q.age - q.last >= 6 && over(hb, hurtbox(O))) {
      q.hn++; q.last = q.age;
      applyHit(S, S.p[q.o], O, { m: { dmg: q.dmg, chip: q.chip, hs: q.hs, bs: q.bs, h: 'm', lvl: 3, kind: 's', kd: 0 }, final: q.hn >= q.hits, y: q.y, proj: 1, x: q.x, vx: q.vx });
      if (q.hn >= q.hits) q.dead = 1;
    }
  }
  for (const a of S.proj) for (const b of S.proj) if (a.o === 0 && b.o === 1 && !a.dead && !b.dead && Math.abs(a.x - b.x) < 34 && Math.abs(a.y - b.y) < 40) {
    a.hits--; b.hits--; if (a.hits <= a.hn) a.dead = 1; if (b.hits <= b.hn) b.dead = 1; ev(S, { k: 'clash', x: (a.x + b.x) / 2, y: a.y });
  }
  S.proj = S.proj.filter((q) => !q.dead && q.x > -80 && q.x < W + 80);
}

/* ================= KONIEC RUNDY ================= */
function checkKO(S) {
  if (S.phase !== 'fight' || S.cfg.training) return;
  const [A, B] = S.p, ka = A.hp <= 0, kb = B.hp <= 0;
  if (!ka && !kb) return;
  for (const F of S.p) if (F.hp <= 0) { F.hp = 0; F.mv = ''; set(F, 'ko'); F.vy = Math.min(F.vy, -10); F.vx = (F.x >= S.p[1 - F.i].x ? 1 : -1) * 5; F.y = Math.min(F.y, GROUND - 1); F.bounce = 0; }
  S.phase = 'ko'; S.pt = 0; S.hitstop = 48; S.timeUp = 0;
  if (ka && kb) { S.winner = -2; S.wins[0]++; S.wins[1]++; } else { S.winner = ka ? 1 : 0; S.wins[S.winner]++; }
  ev(S, { k: 'ko', winner: S.winner });
}
function timeUp(S) {
  const [A, B] = S.p, ra = A.hp / A.hpMax, rb = B.hp / B.hpMax;
  S.phase = 'ko'; S.pt = 0; S.timeUp = 1;
  if (Math.abs(ra - rb) < 1e-9) { S.winner = -2; S.wins[0]++; S.wins[1]++; } else { S.winner = ra > rb ? 0 : 1; S.wins[S.winner]++; }
  ev(S, { k: 'timeup', winner: S.winner });
}
function endRound(S) {
  const need = S.cfg.rounds;
  if (S.wins[0] >= need || S.wins[1] >= need) {
    S.phase = 'over'; S.pt = 0;
    S.matchWinner = S.wins[0] >= need && S.wins[1] >= need ? -2 : S.wins[0] >= need ? 0 : 1;
    ev(S, { k: 'over', winner: S.matchWinner });
    return;
  }
  S.round++; S.phase = 'intro'; S.pt = 0; S.timer = ROUND_FRAMES; S.proj = []; S.winner = -1; S.timeUp = 0;
  S.p = S.p.map((F) => { const n = fighter(S, F.i, F.meter); n.prev = F.prev; n.hist = F.hist; n.pf = F.pf; return n; });
}
export { relDir, motions };
