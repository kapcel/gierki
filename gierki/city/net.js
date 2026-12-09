// Magazyn danych: Firebase Realtime Database albo lokalny (w pamięci + localStorage) o tym samym API.
// API: onValue(p, cb), onChild(p, {add, change, remove}, last?), update(obj), set(p, v), push(p, v),
//      tx(p, fn), get(p), offset(cb), onDisconnectRemove(p), uid, mode
import { firebaseConfig, ROOT, SDK } from './config.js';

export async function firebaseStore() {
  const { initializeApp } = await import(SDK + 'firebase-app.js');
  const { getAuth, signInAnonymously, onAuthStateChanged } = await import(SDK + 'firebase-auth.js');
  const D = await import(SDK + 'firebase-database.js');
  const app = initializeApp(firebaseConfig), auth = getAuth(app), db = D.getDatabase(app);
  const uid = await new Promise((res, rej) => {
    const off = onAuthStateChanged(auth, (u) => { if (u) { off(); res(u.uid); } });
    signInAnonymously(auth).catch(rej);
  });
  const r = (p) => D.ref(db, p.startsWith('$root/') ? p.slice(6) : ROOT + (p ? '/' + p : ''));
  return {
    mode: 'fb', uid,
    onValue: (p, cb) => D.onValue(r(p), (s) => cb(s.val())),
    onChild(p, h, last) {
      const q = last ? D.query(r(p), D.limitToLast(last)) : r(p), offs = [];
      if (h.add) offs.push(D.onChildAdded(q, (s) => h.add(s.key, s.val())));
      if (h.change) offs.push(D.onChildChanged(q, (s) => h.change(s.key, s.val())));
      if (h.remove) offs.push(D.onChildRemoved(q, (s) => h.remove(s.key)));
      return () => offs.forEach((f) => f());
    },
    // Firebase odrzuca undefined i NaN — czyścimy dane przez JSON
    update(up) {
      const o = {}; for (const [k, v] of Object.entries(up)) o[k.startsWith('$root/') ? k.slice(6) : ROOT + '/' + k] = clean(v);
      return D.update(D.ref(db), o);
    },
    set: (p, v) => D.set(r(p), clean(v)),
    push(p, v) { const k = D.push(r(p)); D.set(k, v); return k.key; },
    tx: (p, fn) => D.runTransaction(r(p), fn).then((x) => ({ committed: x.committed, value: x.snapshot.val() })),
    get: (p) => D.get(r(p)).then((s) => s.val()),
    offset: (cb) => D.onValue(D.ref(db, '.info/serverTimeOffset'), (s) => cb(s.val() || 0)),
    onDisconnectRemove: (p) => D.onDisconnect(r(p)).remove(),
  };
}

// ---------- magazyn lokalny ----------
const clone = (v) => (v == null ? null : JSON.parse(JSON.stringify(v)));
const clean = (v) => (v === undefined ? null : clone(v));
const split = (p) => (p ? p.split('/').filter(Boolean) : []);
export function localStore(key = 'ttd_local_v1') {
  let tree = {};
  try { const s = localStorage.getItem(key); if (s) tree = JSON.parse(s) || {}; } catch (e) { tree = {}; }
  const ls = new Set();
  const getP = (p) => { let o = tree; for (const k of split(p)) { if (o == null || typeof o !== 'object') return null; o = o[k]; } return o === undefined ? null : o; };
  function setP(p, v) {
    const ks = split(p); if (!ks.length) { tree = v && typeof v === 'object' ? v : {}; return; }
    let o = tree;
    for (const k of ks.slice(0, -1)) { if (o[k] == null || typeof o[k] !== 'object') o[k] = {}; o = o[k]; }
    const last = ks[ks.length - 1];
    if (v == null || (typeof v === 'object' && !Object.keys(v).length)) delete o[last]; else o[last] = v;
  }
  let saveT = null;
  const save = () => { clearTimeout(saveT); saveT = setTimeout(() => { try { localStorage.setItem(key, JSON.stringify(tree)); } catch (e) { console.warn('zapis lokalny', e); } }, 3000); };
  addEventListener('beforeunload', () => { try { localStorage.setItem(key, JSON.stringify(tree)); } catch (e) { /* brak miejsca */ } });
  const isPre = (a, b) => b === a || b.startsWith(a + '/');      // a jest przodkiem b (albo równe)
  function apply(up) {
    const paths = Object.keys(up).filter((k) => !k.startsWith('$root/'));
    // stare dzieci dla słuchaczy potomnych
    const before = new Map();
    for (const L of ls) {
      if (L.type !== 'child') continue;
      const keys = new Set();
      for (const P of paths) {
        if (P.startsWith(L.p + '/')) keys.add(split(P.slice(L.p.length + 1))[0]);
        else if (isPre(P, L.p)) { for (const k of Object.keys(getP(L.p) || {})) keys.add(k); L.all = true; }
      }
      if (keys.size) before.set(L, [...keys].map((k) => [k, getP(L.p + '/' + k) != null]));
    }
    for (const P of paths) setP(P, clone(up[P]));
    for (const L of ls) {
      if (L.type === 'value') { if (paths.some((P) => isPre(P, L.p) || isPre(L.p, P))) L.cb(clone(getP(L.p))); continue; }
      let keys = before.get(L); if (!keys) continue;
      if (L.all) { const cur = Object.keys(getP(L.p) || {}); const known = new Set(keys.map((k) => k[0])); for (const k of cur) if (!known.has(k)) keys.push([k, false]); L.all = false; }
      for (const [k, had] of keys) {
        const v = getP(L.p + '/' + k);
        if (v != null && !had) L.h.add && L.h.add(k, clone(v));
        else if (v != null && had) L.h.change && L.h.change(k, clone(v));
        else if (v == null && had) L.h.remove && L.h.remove(k);
      }
    }
    save();
    return Promise.resolve();
  }
  const uid = localStorage.getItem('ttd_local_uid') || ('L' + Math.random().toString(36).slice(2, 10));
  localStorage.setItem('ttd_local_uid', uid);
  let seq = 0;
  return {
    mode: 'local', uid,
    onValue(p, cb) { const L = { type: 'value', p, cb }; ls.add(L); cb(clone(getP(p))); return () => ls.delete(L); },
    onChild(p, h) { const L = { type: 'child', p, h }; ls.add(L); for (const [k, v] of Object.entries(getP(p) || {})) h.add && h.add(k, clone(v)); return () => ls.delete(L); },
    update: (up) => apply(up),
    set: (p, v) => apply({ [p]: v }),
    push(p, v) { const k = 'k' + Date.now().toString(36) + (seq++).toString(36).padStart(3, '0'); apply({ [p + '/' + k]: v }); return k; },
    tx(p, fn) { const cur = clone(getP(p)); const nv = fn(cur); if (nv === undefined) return Promise.resolve({ committed: false, value: cur }); apply({ [p]: nv }); return Promise.resolve({ committed: true, value: clone(nv) }); },
    get: (p) => Promise.resolve(clone(getP(p))),
    offset: (cb) => cb(0),
    onDisconnectRemove: () => {},
    wipe() { tree = {}; localStorage.removeItem(key); },
  };
}
