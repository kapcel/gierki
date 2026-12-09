// Synchronizacja: baza → stan świata (W), wybór hosta, obecność graczy, wysyłanie rozkazów.
import { N, NV } from './data.js';
import { W, decH, decG, setObj, kToI, rebuildOcc, now, hostAlive } from './world.js';
import { host, hostStart, hostStop, queueCmd } from './sim.js';

export const net = { store: null, ready: false, hRows: 0, gRows: 0, pending: new Map(), handlers: {} };
const emit = (ev, ...a) => { const f = net.handlers[ev]; if (f) f(...a); };
export const on = (ev, f) => { net.handlers[ev] = f; };

export function connect(store, name) {
  net.store = store; host.store = store; W.uid = store.uid; W.local = store.mode === 'local';
  W.myName = name;
  store.offset((o) => { W.srvOff = o; });
  let gen = null;
  store.onValue('meta', (v) => {
    if (v && gen && v.gen !== gen) { emit('newworld'); setTimeout(() => location.reload(), 1200); }
    if (v) gen = v.gen;
    W.meta = v; W.ver.town++; emit('meta'); checkReady();
  });
  store.onValue('clock', (v) => { if (v && !host.active) W.clock = v; else if (v && host.active && !W.clock) W.clock = v; });
  store.onValue('host', (v) => { W.host = v; emit('host'); });
  store.onValue('admins', (v) => { W.admins = v || {}; emit('admins'); });
  const hset = new Set(), gset = new Set();
  store.onChild('map/h', { add: (k, v) => { decH(+k, v); hset.add(k); net.hRows = hset.size; checkReady(); }, change: (k, v) => decH(+k, v) });
  store.onChild('map/g', { add: (k, v) => { decG(+k, v); gset.add(k); net.gRows = gset.size; checkReady(); }, change: (k, v) => decG(+k, v) });
  store.onChild('obj', {
    add: (k, v) => setObj(kToI(k), v, true), change: (k, v) => setObj(kToI(k), v, true), remove: (k) => setObj(kToI(k), null, true),
  });
  let occT = null; const occ = () => { clearTimeout(occT); occT = setTimeout(() => { rebuildOcc(); W.ver.ind++; emit('ind'); }, 50); };
  store.onChild('ind', { add: (k, v) => { W.ind[k] = v; occ(); }, change: (k, v) => { W.ind[k] = v; W.ver.indStat = (W.ver.indStat || 0) + 1; }, remove: (k) => { delete W.ind[k]; occ(); } });
  const rec = (path, bag, verKey) => store.onChild(path, {
    add: (k, v) => { W[bag][k] = v; W.ver[verKey]++; }, change: (k, v) => { W[bag][k] = v; if (verKey !== 'st') W.ver[verKey]++; else W.ver.stData = (W.ver.stData || 0) + 1; },
    remove: (k) => { delete W[bag][k]; W.ver[verKey]++; },
  });
  W.sub = W.sub || {};
  rec('towns', 'towns', 'town'); rec('st', 'st', 'st'); rec('veh', 'veh', 'veh'); rec('co', 'co', 'co'); rec('pres', 'pres', 'pres'); rec('sub', 'sub', 'sub');
  store.onChild('news', {
    add: (k, v) => { W.news.push({ id: k, ...v }); W.news.sort((a, b) => (a.id < b.id ? -1 : 1)); while (W.news.length > 60) W.news.shift(); emit('news', { id: k, ...v }); },
    remove: (k) => { W.news = W.news.filter((n) => n.id !== k); },
  }, 50);
  store.onChild('msg/' + store.uid, {
    add: (k, v) => {
      store.set(`msg/${store.uid}/${k}`, null);
      if (k.startsWith('r')) { const id = k.slice(1), p = net.pending.get(id); if (p) { net.pending.delete(id); p(v); } else if (v && v.m) emit('msg', v); return; }
      emit('msg', v);
    },
  });
  store.onChild('cmd', { add: (k, v) => { if (host.active) queueCmd(k, v); } });
  // obecność
  const pres = () => store.set('pres/' + store.uid, { hb: now(), n: W.myName || '' }).catch(() => {});
  pres(); setInterval(pres, 10000); store.onDisconnectRemove('pres/' + store.uid);
  // wybór hosta
  setInterval(election, 2000); setTimeout(election, 600);
  host.onState = (on) => emit('host');
}
function checkReady() {
  if (net.ready) return;
  if (W.meta && net.hRows >= NV && net.gRows >= N) { net.ready = true; setTimeout(() => { rebuildOcc(); emit('ready'); }, 300); }
}
let claiming = false;
async function election() {
  const s = net.store; if (!s || claiming) return;
  const others = Object.entries(W.pres).filter(([u, p]) => u !== W.uid && p && now() - (p.hb || 0) < 30000).length;
  if (host.active) {
    // ukryta karta oddaje hosta, jeśli ktoś inny gra (przeglądarka spowalnia ukryte karty)
    if (document.hidden && others > 0) { if (!net.hiddenSince) net.hiddenSince = now(); if (now() - net.hiddenSince > 10000) { hostStop(); emit('host'); } }
    else net.hiddenSince = 0;
    return;
  }
  if (hostAlive() && W.host.u !== W.uid) return;
  if (document.hidden && others > 0) return;
  claiming = true;
  try {
    const t = now();
    const r = await s.tx('host', (cur) => (!cur || cur.u === W.uid || t - (cur.hb || 0) > 15000 ? { u: W.uid, hb: t } : undefined));
    if (r.committed && r.value && r.value.u === W.uid) {
      W.host = r.value;
      const cmds = await s.get('cmd'); for (const [k, v] of Object.entries(cmds || {})) queueCmd(k, v);
      const clock = await s.get('clock'); if (clock) W.clock = clock;
      hostStart(); emit('host');
    }
  } catch (e) { console.warn('wybór hosta', e); } finally { claiming = false; }
}
// rozkaz do hosta; zwraca Promise z odpowiedzią {ok, m, ref}
export function send(a, payload = {}) {
  const s = net.store; if (!s) return Promise.resolve({ ok: 0, m: 'Brak połączenia.' });
  return new Promise((res) => {
    const id = s.push('cmd', { u: s.uid, a, ...payload, t: now() });
    net.pending.set(id, res);
    setTimeout(() => { if (net.pending.has(id)) { net.pending.delete(id); res({ ok: 0, m: 'Brak odpowiedzi hosta — spróbuj ponownie.' }); } }, 15000);
  });
}
