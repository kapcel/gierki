// STREFA ZERO — menu, gra z botami, lobby online (Firebase), start sesji.
import { h, toast } from './util.js';
import { TERR, TEAMS, SPEEDS, SCORE_MODES, DIFF, U, NAME } from './rules.js';
import { firebaseNet, explain } from './net.js';
import { Session } from './game.js';
import { Hud } from './hud.js';
import { unlock } from './audio.js';

const $app = document.getElementById('app');
const LS = {
  get(k, d) { try { const v = localStorage.getItem('sz_' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('sz_' + k, JSON.stringify(v)); } catch (e) { /* */ } },
};
const A = { name: LS.get('name', `Dowódca ${Math.floor(Math.random() * 900 + 100)}`), net: null, netErr: null, netState: 'idle', lid: null, lobby: null, offs: [], timers: [], session: null, hud: null, screen: '', botified: {} };
const asArr = (v) => (Array.isArray(v) ? v : v && typeof v === 'object' ? Object.keys(v).sort((a, b) => a - b).map((k) => v[k]) : []);
const slotsOf = (l) => [0, 1, 2, 3, 4, 5].map((i) => (l && l.slots && l.slots[i]) || { s: 'closed', team: 0 });
const present = (l) => Object.entries((l && l.players) || {}).filter(([, p]) => p && p.name).map(([uid, p]) => ({ uid, ...p })).sort((a, b) => (a.joinedAt || 0) - (b.joinedAt || 0) || (a.uid < b.uid ? -1 : 1));
const isHost = () => !!(A.lobby && A.net && A.lobby.hostId === A.net.uid);
const opt = (list, cur) => list.map(([v, t]) => h('option', { value: v, selected: String(v) === String(cur) }, t));
const SPEED_OPTS = SPEEDS.map((v) => [v, `×${v}${v === 1 ? ' (ok. 15 min)' : v === 2 ? ' (ok. 8 min)' : v === 4 ? ' (ok. 4 min)' : ' (błyskawiczne)'}`]);
const SCORE_OPTS = Object.entries(SCORE_MODES).map(([k, v]) => [k, v.split(':')[0]]);
const DIFF_OPTS = DIFF.map((t, i) => [i, t]);
const TEAM_OPTS = TEAMS.map((t, i) => [i, i ? t : 'bez sojuszu']);

/* ================= SIEĆ ================= */
async function connect() {
  if (A.netState === 'connecting' || A.netState === 'ok') return;
  A.netState = 'connecting'; A.netErr = null; if (A.screen === 'home') home();
  try { A.net = await firebaseNet(); A.netState = 'ok'; }
  catch (e) { console.warn(e); A.netErr = explain(e); A.netState = 'err'; A.net = null; }
  if (A.screen === 'home') home();
}

/* ================= EKRANY ================= */
function clearScreen() {
  A.offs.forEach((f) => { try { f(); } catch (e) { /* */ } }); A.offs = [];
  A.timers.forEach(clearInterval); A.timers = [];
}
function endGame() { if (A.hud) A.hud.destroy(); if (A.session) A.session.destroy(); A.hud = null; A.session = null; }

function home() {
  clearScreen(); endGame(); A.screen = 'home'; A.lid = null; A.lobby = null;
  const nameIn = h('input', { class: 'inp', value: A.name, maxlength: 20 });
  nameIn.oninput = () => { A.name = nameIn.value.trim().slice(0, 20) || 'Dowódca'; LS.set('name', A.name); };
  const online = h('div', { class: 'card' }, h('h3', {}, '🌐 Gra online'));
  if (A.netState === 'ok') {
    const lname = h('input', { class: 'inp', value: `Sztab ${A.name}`, maxlength: 30 });
    const spd = h('select', { class: 'inp' }, ...opt(SPEED_OPTS, LS.get('ospeed', 2)));
    const create = h('button', { class: 'btn pri' }, '➕ Utwórz lobby');
    create.onclick = async () => { create.disabled = true; LS.set('ospeed', +spd.value); try { await createLobby(lname.value.trim() || `Sztab ${A.name}`, +spd.value); } catch (e) { console.error(e); toast('Błąd: ' + explain(e)); create.disabled = false; } };
    const list = h('div', { class: 'llist' }, h('p', { class: 'mut' }, 'Ładowanie listy…'));
    online.append(h('div', { class: 'fgrid' }, h('label', {}, 'Nazwa lobby', lname), h('label', {}, 'Tempo', spd)), create, h('h3', { style: { marginTop: '14px' } }, 'Otwarte lobby'), list);
    subscribeList(list);
  } else if (A.netState === 'err') {
    online.classList.add('warn');
    online.append(h('p', { class: 'err' }, '⚠ ' + A.netErr), h('p', { class: 'mut small' }, 'Gra z botami działa bez internetu.'), h('button', { class: 'btn', onclick: () => { A.netState = 'idle'; connect(); } }, '↻ Spróbuj ponownie'));
  } else online.append(h('p', { class: 'mut' }, '⏳ Łączenie z serwerem…'));
  const local = h('div', { class: 'card' }, h('h3', {}, '🤖 Gra z botami'),
    h('p', { class: 'mut' }, 'Wybierz terytorium, ustaw przeciwników i sojusze. Działa bez internetu.'),
    h('button', { class: 'btn pri', onclick: localSetup }, '▶ Nowa gra'));
  $app.replaceChildren(h('div', { class: 'page' },
    h('header', { class: 'hero' }, h('div', { class: 'logo' }, 'STREFA', h('b', {}, '·'), 'ZERO'), h('div', { class: 'sub' }, 'strategia globalnej wojny nuklearnej · 2–6 dowódców')),
    h('div', { class: 'card' }, h('label', { class: 'lbl' }, 'Kryptonim dowódcy'), nameIn),
    h('div', { class: 'cols' }, local, online),
    rulesCard()));
}
function rulesCard() {
  const li = (...a) => h('li', {}, ...a);
  return h('div', { class: 'card help' }, h('h3', {}, 'Zasady w skrócie'),
    h('ul', {},
      li(h('b', {}, 'DEFCON 5–4: '), 'rozmieszczasz silosy, radary, lotniska i flotę na swoim terytorium. Przeciwników nie widać poza zasięgiem twoich czujników.'),
      li(h('b', {}, 'DEFCON 3–2: '), 'zaczynają się starcia flot i lotnictwa. Okręty mogą wpływać na obce wody.'),
      li(h('b', {}, 'DEFCON 1: '), 'broń jądrowa. Rakiety lecą po łukach wielkiego koła — także nad biegunem. Silosy w trybie obrony strącają je w promieniu ' + U.silo.ad + '°.'),
      li(h('b', {}, 'Wynik: '), '+2 pkt za każdy milion zabitych wrogów, −1 za każdy milion własnych strat (albo inny tryb punktacji). Wojna kończy się, gdy zostanie 20% arsenału.')),
    h('div', { class: 'units', style: { marginTop: '10px' } }, ...[
      ['silo', `▲ ${NAME.silo} ×6`, `Obrona plot. (strąca rakiety i samoloty) albo atak: ${U.silo.ammo} rakiet. Zmiana trybu trwa.`],
      ['radar', `◠ ${NAME.radar} ×4`, `Widzi samoloty, okręty i rakiety w promieniu ${U.radar.sense}°.`],
      ['base', `▭ ${NAME.base} ×3`, `${U.base.f} myśliwców (zwiad, przechwytywanie) i ${U.base.b} bombowce z bombami.`],
      ['bship', `◆ ${NAME.bship} ×4`, 'Niszczy okręty i samoloty w pobliżu.'],
      ['carrier', `▬ ${NAME.carrier} ×2`, 'Pływające lotnisko; w trybie zwalczania OP poluje na okręty podwodne.'],
      ['sub', `⬮ ${NAME.sub} ×4`, `Niewidoczny pod wodą. Wynurzony odpala ${U.sub.ammo} rakiet na ${U.sub.nuke}°.`],
    ].map(([, a, b]) => h('div', { class: 'unit' }, h('b', {}, a), b))));
}

/* ---------- gra z botami ---------- */
function localSetup() {
  clearScreen(); A.screen = 'local';
  const S = LS.get('local', null) || { mine: 0, slots: TERR.map(() => ({ s: 'bot', team: 0 })), speed: 2, diff: 1, score: 'std', watch: false };
  const save = () => LS.set('local', S);
  const box = h('div', { class: 'page' });
  const render = () => {
    const cards = TERR.map((t, i) => {
      const s = S.slots[i], mine = i === S.mine && !S.watch;
      const team = h('select', { class: 'inp' }, ...opt(TEAM_OPTS, s.team)); team.onchange = () => { s.team = +team.value; save(); };
      const acts = [];
      if (mine) acts.push(h('span', { class: 'tag amber' }, 'TY'));
      else {
        const kind = h('select', { class: 'inp' }, ...opt([['bot', '🤖 Bot'], ['closed', '✕ Puste']], s.s)); kind.onchange = () => { s.s = kind.value; save(); render(); };
        acts.push(kind); if (!S.watch) acts.push(h('button', { class: 'btn xs', onclick: () => { S.mine = i; s.s = 'bot'; save(); render(); } }, 'Graj tutaj'));
      }
      if (mine || s.s === 'bot') acts.push(team);
      return h('div', { class: 'slot' + (mine ? ' mine' : '') + (!mine && s.s === 'closed' ? ' closed' : ''), style: { '--c': t.color } },
        h('div', { class: 'slot-t' }, h('span', { class: 'sw' }), t.name), h('div', { class: 'slot-a' }, ...acts));
    });
    const spd = h('select', { class: 'inp' }, ...opt(SPEED_OPTS, S.speed)); spd.onchange = () => { S.speed = +spd.value; save(); };
    const dif = h('select', { class: 'inp' }, ...opt(DIFF_OPTS, S.diff)); dif.onchange = () => { S.diff = +dif.value; save(); };
    const sc = h('select', { class: 'inp' }, ...opt(SCORE_OPTS, S.score)); sc.onchange = () => { S.score = sc.value; save(); };
    const watch = h('input', { type: 'checkbox', checked: S.watch }); watch.onchange = () => { S.watch = watch.checked; save(); render(); };
    box.replaceChildren(
      h('header', { class: 'hero' }, h('button', { class: 'btn ghost back', onclick: home }, '← Menu'), h('div', { class: 'logo', style: { fontSize: '2rem' } }, 'GRA Z BOTAMI')),
      h('div', { class: 'card' }, h('h3', {}, 'Terytoria'), h('p', { class: 'mut small' }, 'Gracze w tym samym sojuszu nie atakują się, dzielą widok i wspólny wynik.'), h('div', { class: 'slots' }, ...cards),
        h('div', { class: 'fgrid' }, h('label', {}, 'Tempo', spd), h('label', {}, 'Poziom botów', dif), h('label', {}, 'Punktacja', sc)),
        h('label', { class: 'row mut', style: { marginBottom: '12px' } }, watch, 'Tylko obserwuj (wszystkie terytoria to boty)'),
        h('button', { class: 'btn pri', onclick: () => startLocal(S) }, '☢ Rozpocznij')),
      rulesCard());
  };
  render(); $app.replaceChildren(box);
}
function validCfg(cfg) {
  const act = cfg.filter((c) => c.a);
  if (act.length < 2) return 'Potrzeba co najmniej 2 aktywnych terytoriów';
  const sides = new Set(act.map((c, i) => (c.team ? 'T' + c.team : 'S' + i + c.name)));
  if (sides.size < 2) return 'Wszyscy są w jednym sojuszu — nie ma z kim walczyć';
  return null;
}
function startLocal(S) {
  const cfg = TERR.map((t, i) => {
    const s = S.slots[i];
    if (i === S.mine && !S.watch) return { a: 1, b: 0, name: A.name, team: s.team | 0 };
    if (s.s === 'bot' || (S.watch && i === S.mine)) return { a: 1, b: 1, name: `BOT · ${t.name}`, team: s.team | 0 };
    return { a: 0, b: 0, name: t.name, team: 0 };
  });
  const err = validCfg(cfg); if (err) { toast(err); return; }
  clearScreen(); endGame(); A.screen = 'game';
  const mySlot = S.watch ? -1 : S.mine;
  A.session = new Session({ local: true, cfg, seed: Math.floor(Math.random() * 2 ** 31), startAt: Date.now() + 2500, speed: S.speed, score: S.score, diff: S.diff, mySlot, isHost: () => true, lobbyHost: () => null });
  A.session.start();
  A.hud = new Hud({ session: A.session, local: true, mySlot, isHost: () => true, canPause: () => true, onQuit: home, onAgain: () => startLocal(S), onLobby: home });
}

/* ---------- lista lobby ---------- */
function subscribeList(list) {
  const net = A.net;
  A.offs.push(net.on('lobbies', (v) => {
    v = v || {};
    const items = Object.entries(v).map(([id, l]) => ({ id, ...l, n: present(l).length }));
    for (const l of items) if (l.n === 0 && net.now() - (l.createdAt || 0) > 120000) removeLobby(l.id);
    const open = items.filter((l) => l.v === 2 && l.n > 0).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    list.replaceChildren(...(open.length ? open.map((l) => {
      const sl = slotsOf(l), humans = sl.filter((s) => s.s === 'human').length, bots = sl.filter((s) => s.s === 'bot').length, free = sl.filter((s) => s.s === 'open').length;
      const playing = l.status === 'playing';
      return h('div', { class: 'lrow' },
        h('div', {}, h('div', { class: 'lname' }, l.name), h('div', { class: 'mut small' }, `${humans} graczy · ${bots} botów · ${free} wolnych · tempo ×${l.speed || 1}`)),
        h('span', { class: 'tag ' + (playing ? 'red' : l.status === 'finished' ? 'amber' : 'green') }, playing ? 'W TRAKCIE' : l.status === 'finished' ? 'PO GRZE' : 'CZEKA'),
        h('button', { class: 'btn sm ' + (playing ? '' : 'pri'), onclick: () => joinLobby(l.id).catch((e) => toast('Błąd: ' + explain(e))) }, playing ? '👁 Oglądaj' : 'Dołącz'));
    }) : [h('p', { class: 'mut' }, 'Brak otwartych lobby — utwórz pierwsze!')]));
  }));
}
function removeLobby(id) { const n = A.net; n.update({ [`lobbies/${id}`]: null, [`turns/${id}`]: null, [`inbox/${id}`]: null, [`sync/${id}`]: null }).catch(() => {}); }

/* ================= LOBBY ================= */
async function createLobby(name, speed) {
  const net = A.net, lid = net.newKey('lobbies'), slots = {};
  for (let i = 0; i < 6; i++) slots[i] = { s: 'open', team: 0 };
  await net.set(`lobbies/${lid}`, { v: 2, name, hostId: net.uid, speed, score: 'std', diff: 1, status: 'waiting', createdAt: net.serverTime(), slots });
  await joinLobby(lid);
}
async function joinLobby(lid) {
  const net = A.net;
  const l = await net.get(`lobbies/${lid}`);
  if (!l || l.v !== 2) { toast('To lobby już nie istnieje'); return; }
  const pref = `lobbies/${lid}/players/${net.uid}`;
  await net.set(pref, { name: A.name, joinedAt: net.serverTime(), hid: document.hidden ? 1 : 0 });
  net.onDisconnectRemove(pref);
  clearScreen(); A.lid = lid; A.lobby = l; A.screen = 'joining'; A.botified = {}; A.ui = null;
  if (l.status === 'waiting' && !slotsOf(l).some((s) => s.uid === net.uid)) { const free = slotsOf(l).findIndex((s) => s.s === 'open'); if (free >= 0) await takeSlot(free); }
  A.chat = [];
  A.offs.push(net.on(`lobbies/${lid}`, (v) => onLobby(v)));
  A.offs.push(net.onChild(`lobbies/${lid}/chat`, { add: (k, m) => { if (!m) return; A.chat.push(m); if (A.chat.length > 50) A.chat.shift(); if (A.screen === 'lobby') renderChat(); } }));
  A.timers.push(setInterval(() => { if (A.session) A.session.hostTick(A.lobby); }, 100));
  A.timers.push(setInterval(watchdog, 1000));
  const vis = () => { if (A.lid) net.set(`lobbies/${A.lid}/players/${net.uid}/hid`, document.hidden ? 1 : 0).catch(() => {}); };
  document.addEventListener('visibilitychange', vis); A.offs.push(() => document.removeEventListener('visibilitychange', vis));
}
async function leaveLobby() {
  const net = A.net, lid = A.lid; endGame(); clearScreen(); A.lid = null; A.lobby = null; home();
  if (!lid) return;
  try {
    const l = await net.get(`lobbies/${lid}`);
    if (l && l.status === 'waiting') slotsOf(l).forEach((s, i) => { if (s.uid === net.uid) net.set(`lobbies/${lid}/slots/${i}`, { s: 'open', team: s.team || 0 }); });
    const pref = `lobbies/${lid}/players/${net.uid}`; await net.cancelDisconnect(pref); await net.remove(pref);
    const rest = present({ players: await net.get(`lobbies/${lid}/players`) });
    if (!rest.length) removeLobby(lid);
    else if (l && l.hostId === net.uid) await net.set(`lobbies/${lid}/hostId`, rest[0].uid);
  } catch (e) { console.warn(e); }
}
async function takeSlot(i) {
  const net = A.net, lid = A.lid;
  const r = await net.tx(`lobbies/${lid}/slots/${i}`, (cur) => (cur && cur.s === 'open' ? { s: 'human', uid: net.uid, name: A.name, team: cur.team || 0 } : undefined));
  if (!r.committed) { toast('To miejsce jest już zajęte'); return; }
  const l = await net.get(`lobbies/${lid}`);
  slotsOf(l).forEach((s, j) => { if (j !== i && s.uid === net.uid) net.set(`lobbies/${lid}/slots/${j}`, { s: 'open', team: s.team || 0 }); });
}
const setSlot = (i, v) => A.net.set(`lobbies/${A.lid}/slots/${i}`, v).catch((e) => toast(explain(e)));
function onLobby(l) {
  const net = A.net;
  if (!A.lid) return;
  if (!l || !l.players || !l.players[net.uid]) { toast(l ? 'Opuszczono lobby' : 'Lobby zostało zamknięte'); endGame(); clearScreen(); A.lid = null; A.lobby = null; home(); return; }
  A.lobby = l;
  const ps = present(l);
  if (ps.length && !ps.some((p) => p.uid === l.hostId) && ps[0].uid === net.uid) net.tx(`lobbies/${A.lid}/hostId`, (cur) => (cur === l.hostId ? net.uid : undefined)).catch(() => {});
  if (l.status === 'waiting') {
    if (A.session) { endGame(); }
    if (A.screen !== 'lobby' || !A.ui) { A.screen = 'lobby'; buildLobby(); } else renderLobby();
  } else if ((l.status === 'playing' || l.status === 'finished') && l.cfg && l.startAt) {
    if (!A.session || A.session.startAt !== l.startAt) startOnline(l);
  }
}
function watchdog() {
  const l = A.lobby, net = A.net, s = A.session; if (!l || !net || !s || l.status !== 'playing' || s.sim.ended) return;
  const ps = present(l), here = new Set(ps.map((p) => p.uid)), hostP = l.players && l.players[l.hostId];
  const stalled = performance.now() - s.lastTurnAt > 4500 && net.now() > s.startAt + 5000;
  const cand = ps.filter((p) => p.uid !== l.hostId && !p.hid);
  if ((!hostP || stalled || hostP.hid) && cand.length && cand[0].uid === net.uid && !document.hidden) {
    net.tx(`lobbies/${A.lid}/hostId`, (cur) => (cur === l.hostId ? net.uid : undefined)).then((r) => { if (r.committed) toast('Przejmujesz rolę hosta'); }).catch(() => {});
  }
  if (!isHost()) return;
  asArr(l.cfg).forEach((c, i) => {
    if (!c || !c.uid) return;
    if (!here.has(c.uid) && !s.sim.players[i].bot && !A.botified[i]) { A.botified[i] = true; s.queue.push({ t: 'bot', p: i }); }
    if (here.has(c.uid)) A.botified[i] = false;
  });
}
function buildLobby() {
  clearScreenUi();
  A.ui = { box: h('div', { class: 'page' }), chatLog: h('div', { class: 'chatlog' }) };
  $app.replaceChildren(A.ui.box); renderLobby();
}
function clearScreenUi() { /* miejsce na przyszłe sprzątanie */ }
function renderLobby() {
  const l = A.lobby, net = A.net, host = isHost(), sl = slotsOf(l), ps = present(l);
  const inSlot = new Set(sl.filter((s) => s.s === 'human').map((s) => s.uid));
  const cards = sl.map((s, i) => {
    const t = TERR[i], mine = s.uid === net.uid; let body; const acts = [];
    if (s.s === 'open') { body = h('span', { class: 'mut' }, 'wolne'); acts.push(h('button', { class: 'btn xs pri', onclick: () => takeSlot(i) }, 'Zajmij')); if (host) acts.push(h('button', { class: 'btn xs', onclick: () => setSlot(i, { s: 'bot', team: s.team || 0 }) }, '🤖 Bot'), h('button', { class: 'btn xs ghost', onclick: () => setSlot(i, { s: 'closed', team: 0 }) }, '✕')); }
    else if (s.s === 'human') { const away = !ps.some((p) => p.uid === s.uid); body = h('b', {}, s.name + (mine ? ' (ty)' : '') + (s.uid === l.hostId ? ' 👑' : '') + (away ? ' (rozłączony)' : '')); if (mine) acts.push(h('button', { class: 'btn xs ghost', onclick: () => setSlot(i, { s: 'open', team: s.team || 0 }) }, 'Zwolnij')); else if (host) acts.push(h('button', { class: 'btn xs ghost', onclick: () => setSlot(i, { s: 'open', team: s.team || 0 }) }, 'Wyrzuć')); }
    else if (s.s === 'bot') { body = h('span', {}, '🤖 Bot'); if (host) acts.push(h('button', { class: 'btn xs ghost', onclick: () => setSlot(i, { s: 'open', team: s.team || 0 }) }, 'Otwórz'), h('button', { class: 'btn xs ghost', onclick: () => setSlot(i, { s: 'closed', team: 0 }) }, '✕')); }
    else { body = h('span', { class: 'mut' }, 'puste terytorium'); if (host) acts.push(h('button', { class: 'btn xs ghost', onclick: () => setSlot(i, { s: 'open', team: 0 }) }, 'Otwórz')); }
    if (s.s !== 'closed') {
      if (host || mine) { const sel = h('select', { class: 'inp' }, ...opt(TEAM_OPTS, s.team || 0)); sel.onchange = () => net.set(`lobbies/${A.lid}/slots/${i}/team`, +sel.value).catch((e) => toast(explain(e))); acts.push(sel); }
      else if (s.team) acts.push(h('span', { class: 'tag amber' }, TEAMS[s.team]));
    }
    return h('div', { class: 'slot' + (s.s === 'closed' ? ' closed' : '') + (mine ? ' mine' : ''), style: { '--c': t.color } },
      h('div', { class: 'slot-t' }, h('span', { class: 'sw' }), t.name), h('div', {}, body), h('div', { class: 'slot-a' }, ...acts));
  });
  const active = sl.filter((s) => s.s === 'human' || s.s === 'bot').length;
  const spect = ps.filter((p) => !inSlot.has(p.uid));
  const ctrl = [];
  const setL = (k, v) => net.set(`lobbies/${A.lid}/${k}`, v).catch((e) => toast(explain(e)));
  if (host) {
    const spd = h('select', { class: 'inp' }, ...opt(SPEED_OPTS, l.speed || 1)); spd.onchange = () => setL('speed', +spd.value);
    const sc = h('select', { class: 'inp' }, ...opt(SCORE_OPTS, l.score || 'std')); sc.onchange = () => setL('score', sc.value);
    const df = h('select', { class: 'inp' }, ...opt(DIFF_OPTS, l.diff ?? 1)); df.onchange = () => setL('diff', +df.value);
    ctrl.push(h('div', { class: 'fgrid' }, h('label', {}, 'Tempo', spd), h('label', {}, 'Punktacja', sc), h('label', {}, 'Poziom botów', df)),
      h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => sl.forEach((s, i) => { if (s.s === 'open') setSlot(i, { s: 'bot', team: s.team || 0 }); }) }, '🤖 Uzupełnij botami'),
        h('button', { class: 'btn pri', disabled: active < 2, onclick: startMatch }, '☢ START')));
  } else ctrl.push(h('p', { class: 'mut' }, `Tempo ×${l.speed || 1} · ${SCORE_MODES[l.score || 'std'].split(':')[0]} · boty: ${DIFF[l.diff ?? 1]} — czekamy, aż host 👑 rozpocznie grę.`));
  const chatIn = h('input', { class: 'inp', maxlength: 160, placeholder: 'Napisz do lobby… (Enter)' });
  chatIn.onkeydown = (e) => { if (e.key === 'Enter' && chatIn.value.trim()) { net.push(`lobbies/${A.lid}/chat`, { n: A.name, m: chatIn.value.trim().slice(0, 160), t: net.serverTime() }); chatIn.value = ''; } };
  const last = l.final ? h('div', { class: 'card' }, h('h3', {}, 'Ostatnia gra'), ...asArr(l.final).map((r, i) => h('div', { class: 'row' }, h('b', {}, `${i + 1}.`), h('span', { class: 'sw', style: { '--c': TERR[r.t] ? TERR[r.t].color : '#888' } }), r.name, h('span', { class: 'mut' }, `${r.s} pkt`)))) : null;
  A.ui.box.replaceChildren(
    h('div', { class: 'card' },
      h('div', { class: 'row between' }, h('h2', {}, l.name), h('button', { class: 'btn ghost', onclick: leaveLobby }, '← Wyjdź')),
      h('div', { class: 'slots' }, ...cards),
      h('p', { class: 'mut small' }, `Aktywne terytoria: ${active}/6 (min. 2)` + (spect.length ? ` · widzowie: ${spect.map((p) => p.name).join(', ')}` : '') + ' · Sojusznicy nie atakują się i dzielą widok.'),
      ...ctrl),
    h('div', { class: 'card chatbox' }, h('h3', {}, 'Czat'), A.ui.chatLog, chatIn), ...(last ? [last] : []), rulesCard());
  renderChat();
}
function renderChat() {
  if (!A.ui || !A.ui.chatLog) return;
  A.ui.chatLog.replaceChildren(...A.chat.map((m) => h('div', { class: 'cm' }, h('b', {}, (m.n || '?') + ': '), String(m.m || ''))));
  A.ui.chatLog.scrollTop = 1e9;
}
async function startMatch() {
  const l = A.lobby, net = A.net; if (!isHost()) return;
  const here = new Set(present(l).map((p) => p.uid));
  const cfg = slotsOf(l).map((s, i) => {
    if (s.s === 'human' && here.has(s.uid)) return { a: 1, b: 0, uid: s.uid, name: s.name, team: s.team || 0 };
    if (s.s === 'bot' || s.s === 'human') return { a: 1, b: 1, name: `BOT · ${TERR[i].name}`, team: s.team || 0 };
    return { a: 0, b: 0, name: TERR[i].name, team: 0 };
  });
  const err = validCfg(cfg); if (err) { toast(err); return; }
  try {
    await net.update({ [`turns/${A.lid}`]: null, [`inbox/${A.lid}`]: null, [`sync/${A.lid}`]: null });
    await net.update({ [`lobbies/${A.lid}/status`]: 'playing', [`lobbies/${A.lid}/cfg`]: cfg, [`lobbies/${A.lid}/seed`]: Math.floor(Math.random() * 2 ** 31), [`lobbies/${A.lid}/startAt`]: net.now() + 4500, [`lobbies/${A.lid}/final`]: null });
  } catch (e) { toast('Błąd: ' + explain(e)); }
}
function startOnline(l) {
  const net = A.net; endGame(); A.screen = 'game';
  const cfg = asArr(l.cfg), mySlot = cfg.findIndex((c) => c && c.uid === net.uid);
  A.session = new Session({ net, lid: A.lid, cfg, seed: l.seed, startAt: l.startAt, speed: l.speed || 1, score: l.score || 'std', diff: l.diff ?? 1, mySlot, local: false, isHost, lobbyHost: () => A.lobby && A.lobby.hostId });
  A.session.start().catch((e) => toast('Błąd: ' + explain(e)));
  A.hud = new Hud({ session: A.session, local: false, mySlot, isHost, canPause: isHost, onQuit: leaveLobby, onLobby: backToLobby, onAgain: backToLobby, specName: A.name });
  A.hud.onEnded = (st) => {
    if (!isHost()) return;
    const sim = A.session.sim;
    const final = st.flatMap((t) => t.players).map((p) => ({ name: p.name, t: p.slot, s: Math.round((sim.cfg.score === 'kill' ? p.killed : sim.cfg.score === 'surv' ? p.pop : 2 * p.killed - p.lost) * 10) / 10 })).sort((a, b) => b.s - a.s);
    net.update({ [`lobbies/${A.lid}/status`]: 'finished', [`lobbies/${A.lid}/final`]: final }).catch(() => {});
  };
}
async function backToLobby() {
  const net = A.net; if (!isHost()) return;
  try {
    await net.update({ [`turns/${A.lid}`]: null, [`inbox/${A.lid}`]: null, [`sync/${A.lid}`]: null, [`lobbies/${A.lid}/status`]: 'waiting', [`lobbies/${A.lid}/cfg`]: null, [`lobbies/${A.lid}/startAt`]: null });
  } catch (e) { toast('Błąd: ' + explain(e)); }
}

/* ================= START ================= */
document.addEventListener('pointerdown', unlock, { once: true });
home();
connect();
window.SZ = A;
