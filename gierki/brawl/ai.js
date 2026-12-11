// Przeciwnik komputerowy: „wciska klawisze” jak człowiek (kolejka kierunków i przycisków),
// reaguje z opóźnieniem zależnym od poziomu i widzi tylko to, co widać na ekranie.
import { U, D, L, R, LP, MP, HP, LK, MK, HK, GROUND, MOVES, CHARS } from './data.js';
import { M } from './sim.js';

const LV = [ // łatwy, normalny, trudny
  { react: 28, block: 0.22, aa: 0.15, punish: 0.2, confirm: 0.25, aggr: 0.3, fb: 0.01, jump: 0.006 },
  { react: 14, block: 0.62, aa: 0.55, punish: 0.6, confirm: 0.75, aggr: 0.5, fb: 0.02, jump: 0.008 },
  { react: 9, block: 0.86, aa: 0.85, punish: 0.9, confirm: 0.95, aggr: 0.6, fb: 0.026, jump: 0.007 },
];
// narzędzia postaci: pocisk/natarcie, anty-powietrze, super
const KIT = {
  BLAZE: { zone: ['236', 'P'], dp: ['623', 'P'], ender: ['214', 'K'], su: 'P' },
  VOLT: { zone: ['236', 'K'], dp: ['623', 'K'], ender: ['236', 'K'], su: 'K', tele: ['214', 'P'] },
  JADE: { zone: ['236', 'P'], dp: ['623', 'P'], ender: ['236', 'P'], su: 'P', over: ['214', 'K'] },
  TANK: { zone: ['236', 'K'], dp: ['623', 'P'], ender: ['236', 'K'], su: 'P', grab: ['214', 'P'] },
};
const MOT = { '236': [2, 2, 3, 3, 6], '623': [6, 6, 2, 2, 3], '214': [2, 2, 1, 1, 4], '236236': [2, 3, 6, 6, 2, 3, 6] };
const BTN = { P: [LP, MP, HP], K: [LK, MK, HK] };

export class CPU {
  constructor(level = 1, idx = 1, mode = 'cpu') { this.L = LV[Math.max(0, Math.min(2, level))]; this.i = idx; this.q = []; this.seen = []; this.mode = mode; this.confirm = null; this.wait = 0; this.lastOpMv = ''; this.blockFor = 0; }
  raw(S, dir, b) { // kierunek względny (klawiatura numeryczna) → bity wejścia
    const F = S.p[this.i]; let r = b || 0; const fwd = F.face > 0 ? R : L, back = F.face > 0 ? L : R;
    if (dir % 3 === 0) r |= fwd; else if (dir % 3 === 1) r |= back;
    if (dir >= 7) r |= U; else if (dir <= 3) r |= D;
    return r;
  }
  push(seq) { for (const s of seq) this.q.push(s); }
  special(mot, btnType, str, hold) { const m = MOT[mot]; const b = BTN[btnType][str]; this.push(m.map((d, k) => ({ d, b: k === m.length - 1 ? b : 0 }))); if (hold) this.push([{ d: hold, b: 0 }]); }
  normal(d, b, after = 0) { this.push([{ d, b: 0 }, { d, b }]); for (let i = 0; i < after; i++) this.push([{ d, b: 0 }]); }
  input(S) {
    const me = S.p[this.i], op = S.p[1 - this.i];
    // widok przeciwnika sprzed `react` klatek
    this.seen.push({ s: op.s, mv: op.mv, mt: op.mt, x: op.x, y: op.y, vy: op.vy, vx: op.vx, f: S.f }); if (this.seen.length > 40) this.seen.shift();
    const v = this.seen[Math.max(0, this.seen.length - 1 - this.L.react)];
    if (this.mode !== 'cpu') return this.dummy(S, me, op);
    if (S.phase !== 'fight') { this.q = []; return 0; }
    if (this.q.length) { const s = this.q.shift(); return this.raw(S, s.d, s.b); }
    return this.decide(S, me, op, v);
  }
  // manekin treningowy
  dummy(S, me, op) {
    const m = this.mode;
    if (m === 'crouch') return this.raw(S, 2, 0);
    if (m === 'jump') return this.raw(S, 8, 0);
    if (m === 'block' || m === 'blockrnd') {
      if (m === 'blockrnd' && me.s === 'block' && me.stun <= 1) return this.raw(S, 5, 0);
      const om = op.s === 'atk' ? M(op) : null; const low = om && om.h === 'l';
      return this.raw(S, low ? 1 : 4, 0);
    }
    return 0;
  }
  decide(S, me, op, v) {
    const L = this.L, dist = Math.abs(op.x - me.x), kit = KIT[CHARS[me.ch].name], r = Math.random;
    const busy = ['hit', 'air', 'kd', 'thrown', 'ko', 'prejump', 'jump', 'dashF', 'dashB', 'land'].includes(me.s);
    // potwierdzenie trafienia → kontynuacja combo
    if (me.s === 'atk') {
      const m = M(me);
      if (this.confirm && me.conn && m && me.mt >= m.st) {
        const c = this.confirm; this.confirm = null;
        if (me.conn === 1 || c.safe) { if (c.su && me.meter >= 100 && r() < 0.6) this.special('236236', kit.su, 2); else c.run(); }
      }
      return this.raw(S, 5, 0);
    }
    if (me.s === 'block' || me.s === 'cblock') { const om = M(op); return this.raw(S, om && om.h === 'l' ? 1 : me.s === 'cblock' ? 1 : 4, 0); }
    if (me.s === 'rise' || me.s === 'kd') {
      if (me.s === 'rise' && me.t >= 4 && r() < (L.aa * 0.25) && dist < 140) { this.special(kit.dp[0], kit.dp[1], 2); return 0; }
      return this.raw(S, 4, 0);
    }
    if (busy) return 0;
    const vm = v.mv ? MOVES[op.ch][v.mv] : null;
    // obrona przed widocznym atakiem
    if (v.s === 'atk' && vm && !vm.noHit && dist < 300 && v.mt < vm.st + vm.act) {
      if (this.lastOpMv !== v.mv + ':' + (v.f - v.mt)) { this.lastOpMv = v.mv + ':' + (v.f - v.mt); this.blockFor = r() < L.block ? 14 : 0; }
      if (this.blockFor > 0) { this.blockFor--; return this.raw(S, vm.h === 'l' || (vm.h !== 'o' && r() < 0.5) ? (vm.h === 'o' ? 4 : 1) : 4, 0); }
    }
    // pocisk w moją stronę
    const pr = S.proj.find((q) => q.o !== this.i && Math.sign(me.x - q.x) === Math.sign(q.vx) && Math.abs(me.x - q.x) < 320);
    if (pr) {
      const d = Math.abs(me.x - pr.x);
      if (d > 150 && d < 260 && r() < L.aa * 0.12) { this.push([{ d: 9, b: 0 }, { d: 9, b: 0 }, { d: 9, b: 0 }]); for (let i = 0; i < 14; i++) this.push([{ d: 5, b: 0 }]); this.push([{ d: 5, b: HK }]); return 0; }
      if (r() < L.block) return this.raw(S, 4, 0);
    }
    // przeciwnik w powietrzu leci na mnie → anty-powietrze
    if (op.y < GROUND - 40 && dist < 230 && Math.sign(op.vx || 0) === Math.sign(me.x - op.x) || (op.y < GROUND - 60 && dist < 120)) {
      if (!this.aaT || S.f - this.aaT > 40) { this.aaT = S.f; if (r() < L.aa) { if (r() < 0.6) this.special(kit.dp[0], kit.dp[1], 2); else this.normal(2, HP, 2); return 0; } }
    }
    // kara za pudło
    if (op.s === 'atk') { const om = M(op); if (om && op.mt > om.st + om.act && (om.st + om.act + om.rec + (om.land || 0)) - op.mt > 10 && dist < 150 && r() < L.punish * 0.2) { this.combo(S, me, op, kit, true); return 0; } }
    if (op.s === 'land' && op.landT > 8 && dist < 160 && r() < L.punish) { this.combo(S, me, op, kit, true); return 0; }
    // neutral
    if (this.wait > 0) { this.wait--; return this.raw(S, this.hold || 5, 0); }
    if (dist > 360) {
      if (kit.zone && CHARS[me.ch].name !== 'TANK' && !S.proj.some((q) => q.o === this.i) && r() < L.fb * 3) { this.special(kit.zone[0], kit.zone[1], r() * 3 | 0); this.wait = 10; return 0; }
      if (r() < 0.04) { this.push([{ d: 6, b: 0 }, { d: 5, b: 0 }, { d: 6, b: 0 }]); return 0; }
      this.hold = 6; this.wait = 6 + (r() * 14 | 0); return this.raw(S, 6, 0);
    }
    if (dist > 150) {
      const x = r();
      if (x < L.jump * 4) { this.push([{ d: 9, b: 0 }, { d: 9, b: 0 }, { d: 9, b: 0 }]); for (let i = 0; i < 12; i++) this.push([{ d: 5, b: 0 }]); this.push([{ d: 5, b: r() < 0.5 ? HK : HP }]); for (let i = 0; i < 14; i++) this.push([{ d: 5, b: 0 }]); this.confirm = { run: () => this.normal(2, MK, 0) }; return 0; }
      if (x < 0.05 && kit.zone && !S.proj.some((q) => q.o === this.i)) { this.special(kit.zone[0], kit.zone[1], 1); return 0; }
      if (x < 0.09) { this.normal(2, MK, 4); this.confirm = { safe: CHARS[me.ch].name === 'BLAZE', run: () => this.special(kit.zone[0], kit.zone[1], 1) }; return 0; }
      if (x < 0.12) { this.push([{ d: 6, b: 0 }, { d: 5, b: 0 }, { d: 6, b: 0 }]); return 0; }
      this.hold = r() < L.aggr ? 6 : r() < 0.5 ? 4 : 5; this.wait = 4 + (r() * 10 | 0); return this.raw(S, this.hold, 0);
    }
    // blisko
    const x = r();
    if (x < 0.2 * L.aggr + 0.05) { this.combo(S, me, op, kit, false); return 0; }
    if (x < 0.27) { if (kit.grab && r() < 0.5) this.special(kit.grab[0], kit.grab[1], 2); else this.push([{ d: 6, b: 0 }, { d: 6, b: LP | LK }]); return 0; }
    if (x < 0.31 && kit.over) { this.special(kit.over[0], kit.over[1], 1); return 0; }
    if (x < 0.36) { this.normal(2, HK, 0); return 0; }
    if (x < 0.42) { this.push([{ d: 4, b: 0 }, { d: 5, b: 0 }, { d: 4, b: 0 }]); return 0; }
    this.hold = r() < 0.5 ? 1 : 4; this.wait = 6 + (r() * 12 | 0); return this.raw(S, this.hold, 0);
  }
  combo(S, me, op, kit, punish) {
    const r = Math.random(), ender = () => this.special(kit.ender[0], kit.ender[1], 2);
    if (r < 0.4) { this.normal(2, LK, 0); this.confirm = { run: () => { this.normal(2, LP, 0); this.confirm = { run: () => this.special(kit.zone[0], kit.zone[1], 1) }; } }; }
    else if (r < 0.75) { this.normal(5, HP, 0); this.confirm = { su: 1, run: ender }; }
    else { this.normal(2, MP, 0); this.confirm = { su: 1, run: () => this.special(kit.dp[0], kit.dp[1], 2) }; }
    if (Math.random() > this.L.confirm) this.confirm = null;
  }
}
