// Połączenie z Firebase Realtime Database (logowanie anonimowe) za prostym interfejsem:
// on(p, cb) · onChild(p, {add, change, remove}) · get(p) · set(p, v) · update(obj) · push(p, v) · remove(p)
// · tx(p, fn) · newKey(p) · onDisconnectRemove(p) · cancelDisconnect(p) · serverTime() · now() · uid
import { firebaseConfig, SDK } from './config.js';

// Zrozumiały opis błędu Firebase (najczęstsze problemy z konfiguracją)
export function explain(e) {
  const c = (e && (e.code || '')) + ' ' + (e && e.message || e || '');
  if (/operation-not-allowed|admin-restricted|configuration-not-found/i.test(c)) return 'Logowanie anonimowe jest wyłączone. Włącz je w konsoli Firebase: Authentication → Sign-in method → Anonymous.';
  if (/permission[_ ]denied/i.test(c)) return 'Reguły bazy danych blokują dostęp. Wklej reguły z pliku defcon/database.rules.json w konsoli Firebase: Realtime Database → Reguły.';
  if (/api-key|invalid-api-key/i.test(c)) return 'Nieprawidłowy klucz API w defcon/config.js.';
  if (/network|failed to fetch|import/i.test(c)) return 'Brak połączenia z serwerami Firebase (internet, blokada sieci albo rozszerzenie blokujące).';
  return String((e && e.message) || e);
}

export async function firebaseNet() {
  if (window.__szStoreFactory) return window.__szStoreFactory(); // testy: atrapa bazy
  const [{ initializeApp }, A, D] = await Promise.all([import(SDK + 'firebase-app.js'), import(SDK + 'firebase-auth.js'), import(SDK + 'firebase-database.js')]);
  const app = initializeApp(firebaseConfig);
  // sessionStorage => każda karta to osobny gracz, a odświeżenie strony zachowuje tożsamość
  const auth = A.initializeAuth(app, { persistence: A.browserSessionPersistence });
  const db = D.getDatabase(app);
  const uid = await new Promise((res, rej) => {
    const off = A.onAuthStateChanged(auth, (u) => { if (u) { off(); res(u.uid); } });
    A.signInAnonymously(auth).catch(rej);
    setTimeout(() => rej(new Error('network: logowanie trwa zbyt długo')), 15000);
  });
  let offset = 0;
  D.onValue(D.ref(db, '.info/serverTimeOffset'), (s) => { offset = s.val() || 0; });
  // test uprawnień: odczyt listy lobby
  await D.get(D.query(D.ref(db, 'lobbies'), D.limitToLast(1)));
  const r = (p) => D.ref(db, p);
  const clean = (v) => (v === undefined ? null : JSON.parse(JSON.stringify(v)));
  return {
    uid, kind: 'fb',
    now: () => Date.now() + offset,
    on: (p, cb) => D.onValue(r(p), (s) => cb(s.val()), (e) => console.warn('odczyt', p, e)),
    onChild(p, h) {
      const offs = [];
      if (h.add) offs.push(D.onChildAdded(r(p), (s) => h.add(s.key, s.val())));
      if (h.change) offs.push(D.onChildChanged(r(p), (s) => h.change(s.key, s.val())));
      if (h.remove) offs.push(D.onChildRemoved(r(p), (s) => h.remove(s.key)));
      return () => offs.forEach((f) => f());
    },
    get: (p) => D.get(r(p)).then((s) => s.val()),
    set: (p, v) => D.set(r(p), clean(v)),
    update: (o) => D.update(D.ref(db), clean(o)),
    push(p, v) { const k = D.push(r(p)); D.set(k, clean(v)).catch((e) => console.warn('push', e)); return k.key; },
    newKey: (p) => D.push(r(p)).key,
    remove: (p) => D.remove(r(p)),
    tx: (p, fn) => D.runTransaction(r(p), fn, { applyLocally: false }).then((x) => ({ committed: x.committed, value: x.snapshot.val() })),
    onDisconnectRemove: (p) => D.onDisconnect(r(p)).remove(),
    cancelDisconnect: (p) => D.onDisconnect(r(p)).cancel(),
    onConnected: (cb) => D.onValue(D.ref(db, '.info/connected'), (s) => cb(!!s.val())),
    serverTime: () => D.serverTimestamp(),
  };
}
