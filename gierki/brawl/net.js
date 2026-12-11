// Online: pokoje w Firebase Realtime Database + rollback.
// Przez sieć lecą tylko wejścia (po 16 ostatnich klatek w każdej wiadomości). Każda strona liczy obie postacie;
// brakujące wejście rywala przewiduje (powtarza ostatnie), a gdy prawdziwe się różni — cofa grę i przelicza klatki.
import { step, clone, hash } from './sim.js';

export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyDTVjabPRhMNWDY4th1KMoOJo-2t0mkKdo',
  authDomain: 'bijatyka-e81d5.firebaseapp.com',
  projectId: 'bijatyka-e81d5',
  storageBucket: 'bijatyka-e81d5.firebasestorage.app',
  messagingSenderId: '309642242474',
  appId: '1:309642242474:web:3e59dc16a0d30deb8a23d3',
  databaseURL: 'https://bijatyka-e81d5-default-rtdb.europe-west1.firebasedatabase.app/',
};
const SDK = 'https://www.gstatic.com/firebasejs/10.12.2/';

export async function connect() {
  if (window.__brawlStoreFactory) return window.__brawlStoreFactory();
  const [{ initializeApp }, D] = await Promise.all([import(SDK + 'firebase-app.js'), import(SDK + 'firebase-database.js')]);
  const db = D.getDatabase(initializeApp(FIREBASE_CONFIG));
  let offset = 0; D.onValue(D.ref(db, '.info/serverTimeOffset'), (s) => { offset = s.val() || 0; });
  await Promise.race([D.get(D.query(D.ref(db, 'rooms'), D.limitToLast(1))), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 12000))]);
  const r = (p) => D.ref(db, p), cl = (v) => (v === undefined ? null : JSON.parse(JSON.stringify(v)));
  return {
    now: () => Date.now() + offset,
    on: (p, cb) => D.onValue(r(p), (s) => cb(s.val())),
    get: (p) => D.get(r(p)).then((s) => s.val()),
    set: (p, v) => D.set(r(p), cl(v)),
    update: (o) => D.update(D.ref(db), cl(o)),
    remove: (p) => D.remove(r(p)),
    newKey: (p) => D.push(r(p)).key,
    tx: (p, fn) => D.runTransaction(r(p), fn).then((x) => ({ committed: x.committed, value: x.snapshot.val() })),
    onDisconnectRemove: (p) => D.onDisconnect(r(p)).remove(),
    cancelDisconnect: (p) => D.onDisconnect(r(p)).cancel(),
    serverTime: () => D.serverTimestamp(),
  };
}

/* ================= ROLLBACK ================= */
export const FRAME_MS = 1000 / 60;
const enc = (v) => (v & 1023).toString(32).padStart(2, '0');
export class Rollback {
  // o: { S (stan początkowy), me (0|1), startAt (czas serwera), now(), send(msg), delay, max }
  constructor(o) {
    Object.assign(this, { delay: 2, max: 15 }, o);
    this.op = 1 - this.me; this.f = 0; this.inp = [[], []]; this.pred = []; this.remoteMax = 0; this.lastRemoteVal = 0;
    this.saved = new Map([[0, clone(this.S)]]); this.evMax = 0; this.events = []; this.lastMsg = performance.now(); this.lastSend = 0;
    this.myHash = new Map(); this.desync = false; this.stall = 0; this.rollbacks = 0; this.maxRoll = 0; this.adv = 0; this.remoteAdv = 0; this.skip = 0;
    for (let k = 1; k <= this.delay; k++) this.inp[this.me][k] = 0;
  }
  input(k, p) { const v = this.inp[p][k]; if (v !== undefined) return v; return p === this.op ? this.lastKnownBefore(k) : 0; }
  lastKnownBefore(k) { return this.inp[this.op][Math.min(k, this.remoteMax)] ?? 0; }
  stepOne(emit) {
    const k = this.f + 1;
    const a = this.input(k, 0), b = this.input(k, 1);
    if (this.inp[this.op][k] === undefined) this.pred[k] = this.op === 0 ? a : b; else delete this.pred[k];
    step(this.S, [a, b]);
    if (emit && k > this.evMax) { this.events.push(...this.S.ev); this.evMax = k; }
    this.S.ev = [];
    this.f = k; this.saved.set(k, clone(this.S));
    this.saved.delete(k - this.max - 4);
  }
  // wywoływane co klatkę animacji; localRaw = bieżące wejście gracza
  tick(localRaw) {
    const target = Math.floor((this.now() - this.startAt) / FRAME_MS);
    let n = 0;
    // wyrównywanie: gdy jesteśmy wyraźnie przed rywalem, odpuszczamy pojedynczą klatkę
    if (this.adv - this.remoteAdv > 3 && this.f > 60 && ++this.skip % 20 === 0) return;
    while (this.f < target && n++ < 8) {
      if (this.f - this.remoteMax >= this.max) { this.stall++; break; }
      const lf = this.f + 1 + this.delay;
      if (this.inp[this.me][lf] === undefined) this.inp[this.me][lf] = localRaw | 0;
      this.stepOne(true);
    }
    if (performance.now() - this.lastSend > 30 || n > 0) this.sendInputs();
  }
  sendInputs() {
    this.lastSend = performance.now();
    const top = this.f + this.delay; let d = '';
    for (let k = Math.max(1, top - 15); k <= top; k++) d += enc(this.inp[this.me][k] ?? 0);
    const msg = { f: top, d, cf: this.f, adv: this.adv };
    // suma kontrolna potwierdzonej klatki (wykrywanie rozjazdu)
    const hf = Math.floor(Math.min(this.remoteMax, this.f) / 120) * 120;
    if (hf > 0 && !this.myHash.has(hf) && this.saved.has(hf)) this.myHash.set(hf, hash(this.saved.get(hf)));
    if (hf > 0 && this.myHash.has(hf)) { msg.hf = hf; msg.h = this.myHash.get(hf); }
    this.send(msg);
  }
  receive(msg) {
    if (!msg || typeof msg.d !== 'string') return;
    this.lastMsg = performance.now();
    const n = msg.d.length / 2, first = msg.f - n + 1;
    let rb = Infinity;
    for (let i = 0; i < n; i++) {
      const k = first + i; if (k < 1 || k <= this.remoteMax) continue;
      const v = parseInt(msg.d.substr(i * 2, 2), 32);
      this.inp[this.op][k] = v;
      if (k <= this.f && this.pred[k] !== undefined && this.pred[k] !== v) rb = Math.min(rb, k);
      if (k <= this.f) delete this.pred[k];
      this.remoteMax = k;
    }
    // klatki przewidziane wcześniej z innym założeniem (kolejne po zmianie) też wymagają powtórki
    if (rb !== Infinity) this.rollback(rb);
    for (let hf = Math.floor(this.remoteMax / 120) * 120; hf > 0 && !this.myHash.has(hf); hf -= 120) { if (!this.saved.has(hf)) break; this.myHash.set(hf, hash(this.saved.get(hf))); }
    this.adv = this.f - (msg.cf || 0); this.remoteAdv = msg.adv || 0;
    if (msg.hf && msg.h != null) { const mine = this.myHash.get(msg.hf) ?? (this.saved.has(msg.hf) ? hash(this.saved.get(msg.hf)) : null); if (mine != null && mine !== msg.h) this.desync = true; }
  }
  rollback(from) {
    const base = this.saved.get(from - 1); if (!base) { this.desync = true; return; }
    const cur = this.f; this.S = clone(base); this.f = from - 1;
    this.rollbacks++; this.maxRoll = Math.max(this.maxRoll, cur - from + 1);
    while (this.f < cur) this.stepOne(false);
  }
  takeEvents() { const e = this.events; this.events = []; return e; }
  lag() { return performance.now() - this.lastMsg; }
}
