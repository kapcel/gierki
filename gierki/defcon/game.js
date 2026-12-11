// Sesja gry: lockstep przez Firebase albo lokalnie.
// Przez sieć lecą tylko rozkazy. Host co 300 ms zapisuje turę (listę rozkazów albo 0); każdy klient
// odtwarza tury w tej samej kolejności w deterministycznej symulacji. Co minutę host zapisuje migawkę
// stanu, od której startują gracze dołączający w trakcie i ci, którym rozjechała się symulacja.
import { createSim, step, applyCmd, hashSim, serialize, deserialize, TICK_MS, TURN_TICKS, SNAP_EVERY } from './sim.js';

const TURN_MS = TICK_MS * TURN_TICKS;
const BUF = 4; // kroki zapasu za czasem rzeczywistym (wygładza opóźnienia sieci)
const key = (n) => 't' + String(n).padStart(6, '0');
const asArr = (v) => (Array.isArray(v) ? v : v && typeof v === 'object' ? Object.values(v) : []);

export class Session {
  // o: { net?, lid?, cfg:[{a,b,uid,name,team}], seed, startAt, speed, score, diff, mySlot, local, onEvents(evs, quiet), isHost() }
  constructor(o) {
    Object.assign(this, o);
    this.sim = createSim({ seed: o.seed, speed: o.speed, score: o.score, diff: o.diff, slots: o.cfg.map((c) => ({ active: !!c.a, bot: !!c.b, name: c.name, team: c.team | 0 })) });
    this.turns = []; this.applied = -1; this.maxTurn = -1; this.queue = []; this.hostNext = null;
    this.lastTurnAt = performance.now(); this.lastStepAt = performance.now(); this.desync = false; this.ready = false;
    this.offs = []; this.catchPct = 1;
  }
  now() { return this.local ? Date.now() : this.net.now(); }
  async start() {
    if (this.local) { this.ready = true; return; }
    const lid = this.lid;
    // gracz dołącza do trwającej gry: zacznij od migawki
    if (this.now() - this.startAt > 30000) {
      try { const snap = await this.net.get(`sync/${lid}/snap`); if (snap && snap.s) this.loadSnap(snap); } catch (e) { console.warn('migawka', e); }
    }
    this.offs.push(this.net.onChild(`turns/${lid}`, {
      add: (k, v) => { const n = parseInt(k.slice(1), 10); if (!(n >= 0)) return; this.turns[n] = v || 0; if (n > this.maxTurn) this.maxTurn = n; this.lastTurnAt = performance.now(); },
    }));
    this.ready = true;
  }
  loadSnap(snap) {
    try {
      const sim = deserialize(snap.s);
      if (sim.tick > this.sim.tick) { this.sim = sim; this.applied = snap.applied; this.desync = false; }
    } catch (e) { console.warn('zła migawka', e); }
  }
  async resync() {
    const snap = await this.net.get(`sync/${this.lid}/snap`);
    if (!snap || !snap.s) return false;
    const sim = deserialize(snap.s); this.sim = sim; this.applied = snap.applied; this.desync = false;
    return true;
  }
  destroy() { this.offs.forEach((f) => f()); this.offs = []; if (this.inboxOff) this.inboxOff(); this.inboxOff = null; this.dead = true; }

  /* ---------- rozkazy ---------- */
  send(c) {
    const cmd = { ...c };
    if ('x' in cmd) { cmd.x = Math.round(cmd.x * 100) / 100; cmd.y = Math.round(cmd.y * 100) / 100; }
    if (this.local) { this.queue.push({ ...cmd, p: cmd.t === 'chat' ? this.mySlot : this.mySlot }); return; }
    if (this.mySlot < 0 && cmd.t !== 'chat' && cmd.t !== 'pause') return;
    this.net.push(`inbox/${this.lid}`, { u: this.net.uid, c: cmd });
  }

  /* ---------- odtwarzanie ---------- */
  // zwraca true, gdy nadrabia zaległości
  pump() {
    const sim = this.sim; if (!sim || !this.ready) return false;
    if (this.local) this.localTurns();
    const target = Math.floor((this.now() - this.startAt) / TICK_MS) - BUF;
    const behind = target - sim.tick, catching = behind > 40;
    let budget = catching ? 1500 : 40; const t0 = performance.now();
    while (sim.tick < target && budget-- > 0 && !sim.ended) {
      if (sim.tick % TURN_TICKS === 0) {
        const n = sim.tick / TURN_TICKS;
        if (this.applied < n) {
          if (this.turns[n] === undefined) break;
          for (const c of asArr(this.turns[n])) { try { applyCmd(sim, c); } catch (e) { console.error('rozkaz', c, e); } }
          this.applied = n;
        }
      }
      step(this.sim); this.lastStepAt = performance.now();
      if (this.onEvents) this.onEvents(sim.ev, catching); sim.ev.length = 0;
      if (!this.local && sim.tick % SNAP_EVERY === 0) this.checkpoint();
      if (catching && performance.now() - t0 > 40) break;
    }
    this.catchPct = catching ? sim.tick / Math.max(1, target) : 1;
    return catching;
  }
  localTurns() {
    const n = Math.floor((Date.now() - this.startAt) / TURN_MS) + 1;
    for (let k = this.maxTurn + 1; k <= n; k++) { this.turns[k] = k === n ? this.queue.splice(0) : []; this.maxTurn = k; }
  }
  checkpoint() {
    const sim = this.sim, tick = sim.tick, lid = this.lid, h = hashSim(sim);
    if (this.isHost() && !this.desync) this.net.set(`sync/${lid}/snap`, { tick, applied: this.applied, s: serialize(sim) }).catch(() => {});
    this.net.set(`sync/${lid}/h/${tick}/${this.net.uid}`, h).catch(() => {});
    setTimeout(async () => {
      if (this.dead) return;
      try {
        const all = (await this.net.get(`sync/${lid}/h/${tick}`)) || {};
        const host = this.lobbyHost && this.lobbyHost();
        if (host && all[host] && all[host] !== h) { this.desync = true; console.warn('ROZBIEŻNOŚĆ', tick, all); }
        if (this.isHost()) this.net.remove(`sync/${lid}/h/${tick - SNAP_EVERY * 3}`).catch(() => {});
      } catch (e) { /* brak sieci */ }
    }, 6000);
  }

  /* ---------- host: zapis tur ---------- */
  hostTick(lobby) {
    if (this.local || !this.sim) return;
    const lid = this.lid;
    if (!this.isHost()) {
      if (this.inboxOff) { this.inboxOff(); this.inboxOff = null; for (const c of this.queue.splice(0)) this.net.push(`inbox/${lid}`, { u: this.uidOf(c.p), c }); }
      this.hostNext = null; return;
    }
    if (!this.inboxOff) {
      this.inboxOff = this.net.onChild(`inbox/${lid}`, {
        add: (k, v) => {
          this.net.remove(`inbox/${lid}/${k}`).catch(() => {});
          if (!v || !v.c || typeof v.c !== 'object') return;
          const slot = this.cfg.findIndex((c) => c.uid && c.uid === v.u);
          const c = { ...v.c, p: slot };
          if (c.t === 'pause' && v.u !== this.lobbyHost()) return;   // pauza tylko dla hosta
          if (slot < 0 && c.t !== 'chat' && c.t !== 'pause') return;  // widzowie mogą tylko pisać
          if (c.t === 'chat') { const pl = lobby && lobby.players && lobby.players[v.u]; c.n = slot >= 0 ? this.sim.players[slot].name : (pl && pl.name) || 'widz'; }
          this.queue.push(c);
        },
      });
    }
    if (this.hostNext == null) this.hostNext = this.maxTurn + 1;
    const n = Math.floor((this.now() - this.startAt) / TURN_MS) + 1;
    let guard = 0;
    while (this.hostNext <= n && guard++ < 120) {
      const k = this.hostNext++; const cmds = guard === 1 ? this.queue.splice(0) : [];
      this.net.tx(`turns/${lid}/${key(k)}`, (cur) => (cur === null ? (cmds.length ? cmds : 0) : undefined))
        .then((r) => { if (!r.committed && cmds.length) this.queue.unshift(...cmds); })
        .catch(() => { if (cmds.length) this.queue.unshift(...cmds); });
    }
  }
  uidOf(slot) { const c = this.cfg[slot]; return (c && c.uid) || this.net.uid; }
}
export { TURN_MS };
