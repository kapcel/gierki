// Party Mania — lobby, przebieg rund, punktacja.
// Model: host (właściciel lobby) steruje fazami, każdy gracz gra minigrę u siebie
// z tym samym seedem i wysyła wynik; host liczy miejsca i rozdaje punkty.
import { h } from './util.js';
import { GAMES, GAME_BY_ID, CATS } from './games.js';
import { runGame, localLive } from './runner.js';
import { sfx, isMuted, setMuted } from './sfx.js';

const COLORS = ['#ff4d6d', '#4dabf7', '#51cf66', '#ffd43b', '#cc5de8', '#ff922b', '#22b8cf', '#f783ac'];
const INTRO_MS = 8000;      // ekran z zasadami przed minigrą
const RESULTS_MS = 9000;    // ekran wyników po minigrze
const GRACE_MS = 1500;      // zapas na spóźnione wyniki
const PLACE_PTS = [10, 7, 5, 4, 3, 2, 1, 1];
const ROUND_OPTIONS = [3, 5, 8, 10, 15, 20, 30];

const $app = document.getElementById('app');
let net = null, netError = null;

const S = {
  name: localStorage.getItem('pm_name') || `Gracz${Math.floor(Math.random() * 900 + 100)}`,
  lobbyId: null, lobby: null, subs: [], listUnsub: null, screen: null, ui: {},
  run: null, startedRound: 0, doneRound: 0, myScore: null, pendingWrite: null,
  scores: {}, scoresRound: 0, scoresUnsub: null, hostTimer: null, ending: 0, advancing: 0, playingSet: 0,
  startTO: null, endTO: null, uiTimer: null,
};

/* ---------- pomocnicze ---------- */
const R = (p) => net.ref(p);
function toast(msg) {
  const t = h('div', { class: 'toast' }, msg); document.body.append(t);
  setTimeout(() => t.classList.add('show'), 10); setTimeout(() => t.remove(), 2800);
}
function playersOf(l) {
  return Object.entries((l && l.players) || {})
    .filter(([, p]) => p && p.name)
    .map(([uid, p]) => ({ uid, name: p.name, color: COLORS[(p.color || 0) % COLORS.length], pts: p.pts || 0, joinedAt: p.joinedAt || 0 }))
    .sort((a, b) => a.joinedAt - b.joinedAt);
}
const isHost = () => S.lobby && net && S.lobby.hostId === net.uid;
const fitting = (n) => GAMES.filter((g) => n >= g.min && n <= g.max);
const dot = (color) => h('span', { class: 'dot', style: { background: color } });
const asArr = (v) => (Array.isArray(v) ? v : Object.values(v || {})); // Firebase bywa, że zwraca tablice jako obiekty
const medal = (p) => ['🥇', '🥈', '🥉'][p - 1] || `${p}.`;
function muteBtn() {
  const b = h('button', { class: 'btn ghost small mute', title: 'Dźwięk wł./wył.' });
  const upd = () => { b.textContent = isMuted() ? '🔇' : '🔊'; };
  b.onclick = () => { setMuted(!isMuted()); upd(); if (!isMuted()) sfx('pop'); };
  upd(); return b;
}
const tag = (t, cls) => h('span', { class: 'tag' + (cls ? ' ' + cls : '') }, t);
function gameTags(g) {
  const cat = CATS[g.cat];
  return [cat ? tag(`${cat.icon} ${cat.name}`, 'cat-' + g.cat) : null, tag(`⏱ ${g.time} s`),
    tag(g.min > 1 ? `👥 od ${g.min} graczy` : '👤 1–8 graczy'), g.shared ? tag('🌐 wspólna plansza') : null, g.team ? tag('🤝 drużyny') : null];
}
// pasek czasu pod górną belką
function timeBar() {
  const fill = h('div', { class: 'tfill' });
  const el = h('div', { class: 'tbar' }, fill);
  return { el, set(frac, urgent) { fill.style.width = `${Math.max(0, Math.min(1, frac)) * 100}%`; el.classList.toggle('urgent', !!urgent); } };
}

function stopRun() {
  if (S.run) { S.run.stop(); S.run = null; }
  clearTimeout(S.startTO); clearTimeout(S.endTO); clearInterval(S.uiTimer);
  S.startTO = S.endTO = S.uiTimer = null;
}

/* ---------- ekran główny ---------- */
function showHome() {
  cleanupLobby(); S.screen = 'home';
  const nameIn = h('input', { class: 'inp', value: S.name, maxlength: 16, placeholder: 'Twój nick' });
  nameIn.oninput = () => { S.name = nameIn.value.trim().slice(0, 16) || 'Gracz'; localStorage.setItem('pm_name', S.name); };

  const parts = [
    h('header', { class: 'hero' }, h('div', { class: 'hero-mute' }, muteBtn()), h('div', { class: 'logo' }, '🎉 Party Mania'),
      h('p', { class: 'muted' }, `${GAMES.length} minigier · do 8 graczy · online`),
      h('div', { class: 'tags center' }, ...Object.entries(CATS).map(([k, c]) => tag(`${c.icon} ${c.name} · ${GAMES.filter((g) => g.cat === k).length}`, 'cat-' + k)))),
    h('div', { class: 'card' }, h('label', { class: 'lbl-top' }, 'Twój nick'), nameIn),
  ];

  if (net) {
    const lname = h('input', { class: 'inp', value: `Lobby ${S.name}`, maxlength: 30 });
    const maxSel = h('select', { class: 'inp' }, ...[2, 3, 4, 5, 6, 7, 8].map((n) => h('option', { value: n, selected: n === 8 }, `${n} graczy`)));
    const rSel = h('select', { class: 'inp' }, ...ROUND_OPTIONS.map((n) => h('option', { value: n, selected: n === 10 }, `${n} rund`)));
    const create = h('button', { class: 'btn primary big' }, '➕ Utwórz publiczne lobby');
    create.onclick = async () => {
      create.disabled = true;
      try { await createLobby(lname.value.trim() || `Lobby ${S.name}`, +maxSel.value, +rSel.value); }
      catch (e) { console.error(e); toast('Nie udało się utworzyć lobby: ' + e.message); create.disabled = false; }
    };
    const list = h('div', { class: 'lobby-list' }, h('p', { class: 'muted' }, 'Ładowanie…'));
    parts.push(
      h('div', { class: 'card' }, h('h3', {}, 'Nowe lobby'),
        h('div', { class: 'form-grid' }, h('label', {}, 'Nazwa', lname), h('label', {}, 'Maks. graczy', maxSel), h('label', {}, 'Liczba rund', rSel)),
        h('p', { class: 'muted small' }, 'Jedna runda = jedna minigra (ok. 1 min, nigdy więcej niż 5 min). Minigry dobierane są automatycznie do liczby graczy.'),
        create),
      h('div', { class: 'card' }, h('h3', {}, 'Publiczne lobby'), list),
    );
    subscribeList(list);
  } else {
    parts.push(h('div', { class: 'card warn' },
      h('h3', {}, netError ? '⚠️ Brak połączenia z Firebase' : '⏳ Łączenie z Firebase…'),
      h('p', { class: 'small' }, netError || 'Chwileczkę…'),
      netError ? h('p', { class: 'small muted' }, 'Uzupełnij js/firebase-config.js (instrukcja w README.md). Tryb treningu działa bez internetu.') : null));
  }
  parts.push(h('button', { class: 'btn big ghost', onclick: showPractice }, `🏋️ Trening — wypróbuj wszystkie ${GAMES.length} minigier`));
  $app.replaceChildren(h('div', { class: 'home' }, ...parts));
}

function subscribeList(list) {
  S.listUnsub = net.onValue(net.query(R('lobbies'), net.orderByChild('status'), net.equalTo('waiting')), (snap) => {
    const v = snap.val() || {};
    const items = Object.entries(v).map(([id, l]) => ({ id, ...l, count: playersOf(l).length }));
    // sprzątanie porzuconych lobby
    items.filter((l) => l.count === 0 && net.now() - (l.createdAt || 0) > 60000).forEach((l) => removeLobbyData(l.id));
    const open = items.filter((l) => l.count > 0).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    list.replaceChildren(...(open.length ? open.map((l) => {
      const host = playersOf(l).find((p) => p.uid === l.hostId);
      const full = l.count >= l.maxPlayers;
      return h('div', { class: 'lobby-row' },
        h('div', {}, h('div', { class: 'lname' }, l.name), h('div', { class: 'muted small' }, `host: ${host ? host.name : '?'} · ${l.rounds} rund`)),
        h('div', { class: 'lcount' }, `${l.count}/${l.maxPlayers}`),
        h('button', { class: 'btn primary', disabled: full, onclick: () => joinLobby(l.id) }, full ? 'Pełne' : 'Dołącz'));
    }) : [h('p', { class: 'muted' }, 'Brak otwartych lobby — utwórz pierwsze!')]));
  }, (err) => { list.replaceChildren(h('p', { class: 'muted' }, 'Błąd odczytu: ' + err.message)); });
}

function removeLobbyData(id) {
  net.remove(R(`lobbies/${id}`)).catch(() => {});
  net.remove(R(`scores/${id}`)).catch(() => {});
  net.remove(R(`live/${id}`)).catch(() => {});
}

/* ---------- lobby ---------- */
async function createLobby(name, maxPlayers, rounds) {
  const r = net.push(R('lobbies'));
  await net.set(r, { name, hostId: net.uid, maxPlayers, rounds, status: 'waiting', phase: 'waiting', createdAt: net.serverTimestamp() });
  await joinLobby(r.key);
}

async function joinLobby(id) {
  const l = (await net.get(R(`lobbies/${id}`))).val();
  if (!l) return toast('To lobby już nie istnieje');
  const ps = playersOf(l);
  if (!ps.some((p) => p.uid === net.uid)) {
    if (l.status !== 'waiting') return toast('Gra w tym lobby już trwa');
    if (ps.length >= l.maxPlayers) return toast('Lobby jest pełne');
  }
  const used = Object.values(l.players || {}).map((p) => p.color);
  const color = Math.max(0, [0, 1, 2, 3, 4, 5, 6, 7].findIndex((i) => !used.includes(i)));
  const pref = R(`lobbies/${id}/players/${net.uid}`);
  await net.set(pref, { name: S.name, color, pts: 0, joinedAt: net.serverTimestamp() });
  net.onDisconnect(pref).remove();
  if (S.listUnsub) { S.listUnsub(); S.listUnsub = null; }
  S.lobbyId = id;
  S.subs.push(net.onValue(R(`lobbies/${id}`), (s) => onLobby(s.val())));
  S.hostTimer = setInterval(hostTick, 300);
}

function cleanupLobby() {
  stopRun();
  S.subs.forEach((f) => f()); S.subs = [];
  if (S.listUnsub) { S.listUnsub(); S.listUnsub = null; }
  if (S.scoresUnsub) { S.scoresUnsub(); S.scoresUnsub = null; }
  clearInterval(S.hostTimer); clearTimeout(S.pendingWrite);
  Object.assign(S, { lobbyId: null, lobby: null, hostTimer: null, pendingWrite: null, startedRound: 0, doneRound: 0, scoresRound: 0, scores: {}, ending: 0, advancing: 0, playingSet: 0 });
}

async function leaveLobby() {
  const id = S.lobbyId; cleanupLobby(); showHome();
  if (!id || !net) return;
  const pref = R(`lobbies/${id}/players/${net.uid}`);
  try {
    await net.onDisconnect(pref).cancel(); await net.remove(pref);
    const rest = playersOf({ players: (await net.get(R(`lobbies/${id}/players`))).val() });
    if (!rest.length) removeLobbyData(id);
  } catch (e) { console.warn(e); }
}

function onLobby(l) {
  if (!S.lobbyId) return;
  if (!l || !l.players || !l.players[net.uid]) { toast('Opuszczono lobby'); cleanupLobby(); showHome(); return; }
  S.lobby = l;
  const ps = playersOf(l);
  // przejęcie roli hosta, gdy host wyszedł
  if (ps.length && !ps.some((p) => p.uid === l.hostId) && ps[0].uid === net.uid) net.set(R(`lobbies/${S.lobbyId}/hostId`), net.uid);

  const ph = l.phase || 'waiting'; const rd = l.round;
  if (ph === 'waiting') { if (S.screen !== 'lobby') showLobby(); else updateLobby(); }
  else if ((ph === 'intro' || ph === 'playing') && rd) { if (S.startedRound !== rd.n) beginRound(rd); else updateSidebar(); }
  else if (ph === 'results' && rd) { if (S.screen !== 'results' + rd.n) showResults(); }
  else if (ph === 'finished') { if (S.screen !== 'finished') showFinished(); }
}

function showLobby() {
  stopRun(); S.screen = 'lobby'; S.startedRound = 0; S.doneRound = 0;
  const l = S.lobby;
  S.ui = {
    players: h('div', { class: 'plist' }), settings: h('div', { class: 'settings' }), hint: h('p', { class: 'muted small' }),
    start: h('button', { class: 'btn primary big', onclick: startGame }, '▶ Start gry'), settingsKey: null, games: h('div', { class: 'games-sel' }), gamesKey: null, gOpen: false,
  };
  $app.replaceChildren(h('div', { class: 'panel lobby' },
    h('div', { class: 'row between' }, h('h2', {}, l.name), h('button', { class: 'btn ghost', onclick: leaveLobby }, '✕ Wyjdź')),
    S.ui.settings, S.ui.games, h('h3', {}, 'Gracze'), S.ui.players, S.ui.hint, S.ui.start));
  updateLobby();
}

function updateLobby() {
  const l = S.lobby; const ps = playersOf(l); const host = isHost();
  S.ui.players.replaceChildren(...ps.map((p) => h('div', { class: 'pchip' + (p.uid === net.uid ? ' me' : '') },
    dot(p.color), h('span', {}, p.name), p.uid === l.hostId ? h('span', { title: 'host' }, ' 👑') : null)),
  ...Array.from({ length: Math.max(0, l.maxPlayers - ps.length) }, () => h('div', { class: 'pchip empty' }, 'wolne miejsce')));

  const listMode = l.gmode === 'list' && asArr(l.playlist).length > 0;
  const key = `${host}|${l.rounds}|${l.maxPlayers}|${ps.length}|${listMode}`;
  if (S.ui.settingsKey !== key) {
    S.ui.settingsKey = key;
    if (host) {
      const rSel = h('select', { class: 'inp' }, ...ROUND_OPTIONS.map((n) => h('option', { value: n, selected: n === l.rounds }, `${n} rund`)));
      const mSel = h('select', { class: 'inp' }, ...[2, 3, 4, 5, 6, 7, 8].filter((n) => n >= ps.length).map((n) => h('option', { value: n, selected: n === l.maxPlayers }, `${n} graczy`)));
      rSel.disabled = listMode; if (listMode) rSel.title = 'Liczba rund = długość kolejki minigier';
      rSel.onchange = () => net.update(R(`lobbies/${S.lobbyId}`), { rounds: +rSel.value });
      mSel.onchange = () => net.update(R(`lobbies/${S.lobbyId}`), { maxPlayers: +mSel.value });
      S.ui.settings.replaceChildren(h('div', { class: 'form-grid' }, h('label', {}, 'Liczba rund', rSel), h('label', {}, 'Maks. graczy', mSel)));
    } else {
      S.ui.settings.replaceChildren(h('p', { class: 'muted' }, `Rundy: ${l.rounds} · maks. graczy: ${l.maxPlayers}`));
    }
  }
  const gk = JSON.stringify([host, l.gmode || 'random', l.off || null, l.playlist || null, ps.length]);
  if (S.ui.gamesKey !== gk) { S.ui.gamesKey = gk; renderGamePicker(l, host, ps.length); }
  const n = listMode ? asArr(l.playlist).length : fitting(ps.length).filter((g) => !(l.off || {})[g.id]).length;
  S.ui.hint.textContent = `${ps.length}/${l.maxPlayers} graczy · ${listMode ? 'kolejka' : 'pula'}: ${n} ${plMg(n)} · czas gry ≈ ${Math.round(l.rounds * 1.1)} min` +
    (host ? (ps.length < 2 ? ' · potrzeba min. 2 graczy' : '') : ' · czekamy, aż host 👑 wystartuje');
  S.ui.start.style.display = host ? '' : 'none';
  S.ui.start.disabled = ps.length < 2;
}

/* ---------- wybór minigier (host) ---------- */
const plMg = (k) => (k === 1 ? 'minigra' : k % 10 >= 2 && k % 10 <= 4 && (k % 100 < 12 || k % 100 > 14) ? 'minigry' : 'minigier');
const fitsN = (g, n) => n >= g.min && n <= g.max;
function renderGamePicker(l, host, n) {
  const mode = l.gmode === 'list' ? 'list' : 'random';
  const off = l.off || {}; const list = asArr(l.playlist).filter((id) => GAME_BY_ID[id]);
  const upd = (o) => net.update(R(`lobbies/${S.lobbyId}`), o);
  const onCount = GAMES.filter((g) => !off[g.id]).length;
  const summary = mode === 'list'
    ? `📋 Minigry: własna kolejność (${list.length})`
    : `🎲 Minigry: losowo z puli (${onCount}/${GAMES.length})`;
  const qchips = (removable) => list.map((id, i) => {
    const g = GAME_BY_ID[id];
    return h('span', { class: 'qchip' + (fitsN(g, n) ? '' : ' nofit') }, `${i + 1}. ${g.icon} ${g.name}`,
      removable ? h('button', { title: 'Usuń', onclick: () => setList(list.filter((_, j) => j !== i)) }, '✕') : null);
  });
  const setList = (nl) => upd({ playlist: nl.length ? nl : null, ...(nl.length ? { rounds: nl.length } : {}) });
  if (!host) {
    S.ui.games.replaceChildren(h('div', { class: 'gsum' }, h('b', {}, summary),
      mode === 'list' && list.length ? h('div', { class: 'queue' }, ...qchips(false)) : null));
    return;
  }
  const chip = (g, on, onclick, note) => h('button', { class: 'gchip' + (on ? ' on' : '') + (fitsN(g, n) ? '' : ' nofit'), title: g.desc, onclick },
    h('span', { class: 'gi' }, g.icon), h('span', {}, g.name, note ? h('span', { class: 'gnote' }, note) : null));
  const fitNote = (g) => (fitsN(g, n) ? null : `od ${g.min} graczy`);
  // minigry pogrupowane w kategorie (nagłówek + kafelki)
  const byCat = (mk) => Object.entries(CATS).flatMap(([k, c]) => {
    const gs = GAMES.filter((g) => g.cat === k); if (!gs.length) return [];
    return [h('div', { class: 'gpick-h' }, `${c.icon} ${c.name}`), ...gs.map(mk)];
  });
  const tabs = h('div', { class: 'gtabs' },
    h('button', { class: 'btn small' + (mode === 'random' ? ' primary' : ' ghost'), onclick: () => upd({ gmode: 'random' }) }, '🎲 Losowo z puli'),
    h('button', { class: 'btn small' + (mode === 'list' ? ' primary' : ' ghost'), onclick: () => upd({ gmode: 'list', ...(list.length ? { rounds: list.length } : {}) }) }, '📋 Własna kolejność'));
  const body = [];
  if (mode === 'random') {
    body.push(h('div', { class: 'row' },
      h('button', { class: 'btn small', onclick: () => upd({ off: null }) }, 'Zaznacz wszystkie'),
      h('button', { class: 'btn small ghost', onclick: () => upd({ off: Object.fromEntries(GAMES.map((g) => [g.id, true])) }) }, 'Odznacz wszystkie'),
      h('span', { class: 'muted small' }, 'Kliknij minigrę, by ją włączyć lub wyłączyć. Gra nie powtórzy minigry, dopóki pula się nie wyczerpie.')),
    h('div', { class: 'gpick' }, ...byCat((g) => chip(g, !off[g.id], () => upd({ [`off/${g.id}`]: off[g.id] ? null : true }), fitNote(g)))));
    if (!onCount) body.push(h('p', { class: 'muted small' }, '⚠ Nic nie zaznaczono — gra wylosuje spośród wszystkich minigier.'));
  } else {
    body.push(h('p', { class: 'muted small' }, 'Klikaj minigry w kolejności rund (można powtarzać). Liczba rund = długość kolejki, max 30.'),
      h('div', { class: 'queue' }, ...(list.length ? qchips(true) : [h('span', { class: 'muted small' }, 'Kolejka pusta — kliknij minigry poniżej.')])),
      h('div', { class: 'row' },
        h('button', { class: 'btn small ghost', disabled: !list.length, onclick: () => setList([]) }, 'Wyczyść'),
        h('button', { class: 'btn small ghost', disabled: !list.length, onclick: () => setList(list.slice(0, -1)) }, '⌫ Usuń ostatnią'),
        h('button', { class: 'btn small', onclick: () => setList(GAMES.filter((g) => fitsN(g, n)).map((g) => g.id).sort(() => Math.random() - 0.5).slice(0, 10)) }, '🎲 Wylosuj 10')),
      h('div', { class: 'gpick' }, ...byCat((g) => {
        const k = list.filter((x) => x === g.id).length;
        return chip(g, k > 0, () => { if (list.length < 30) setList([...list, g.id]); else toast('Maksymalnie 30 rund'); }, k ? `×${k} w kolejce` : fitNote(g));
      })));
    if (list.some((id) => !fitsN(GAME_BY_ID[id], n))) body.push(h('p', { class: 'muted small' }, '⚠ Szare minigry nie pasują do obecnej liczby graczy — w ich rundzie zostanie wylosowana inna.'));
  }
  const det = h('details', { class: 'gsel', open: S.ui.gOpen }, h('summary', {}, summary, h('span', { class: 'muted small' }, ' — kliknij, by wybrać')), tabs, ...body);
  det.addEventListener('toggle', () => { S.ui.gOpen = det.open; });
  S.ui.games.replaceChildren(det);
}

/* ---------- logika hosta ---------- */
async function startGame() {
  if (!isHost()) return;
  const ps = playersOf(S.lobby); if (ps.length < 2) return;
  S.ui.start.disabled = true;
  const upd = { status: 'playing', used: null, results: null };
  ps.forEach((p) => { upd[`players/${p.uid}/pts`] = 0; });
  await net.update(R(`lobbies/${S.lobbyId}`), upd);
  await Promise.all([net.remove(R(`scores/${S.lobbyId}`)), net.remove(R(`live/${S.lobbyId}`))]);
  S.ending = S.advancing = S.playingSet = 0;
  await startRound(1, []);
}

async function startRound(n, usedIn) {
  const ids = playersOf(S.lobby).map((p) => p.uid);
  let used = asArr(usedIn ?? S.lobby.used);
  const off = S.lobby.off || {}; const fit = fitting(ids.length);
  const allowed = fit.filter((x) => !off[x.id]); const base = allowed.length ? allowed : fit;
  const list = S.lobby.gmode === 'list' ? asArr(S.lobby.playlist) : [];
  let g = null;
  if (list.length) { const want = GAME_BY_ID[list[(n - 1) % list.length]]; if (want && fit.includes(want)) g = want; }
  if (!g) {
    let pool = base.filter((x) => !used.includes(x.id));
    if (!pool.length) { used = []; pool = base; }
    g = pool[Math.floor(Math.random() * pool.length)];
  }
  let teams = null;
  if (g.team) {
    teams = {};
    [...ids].sort(() => Math.random() - 0.5).forEach((id, i) => { teams[id] = i % 2; });
  }
  const t = net.now();
  await net.update(R(`lobbies/${S.lobbyId}`), {
    phase: 'intro', results: null, used: [...used, g.id],
    round: { n, gameId: g.id, seed: Math.floor(Math.random() * 2 ** 31), introAt: t, playAt: t + INTRO_MS, endAt: t + INTRO_MS + g.time * 1000, teams },
  });
}

function hostTick() {
  const l = S.lobby;
  if (!l || !isHost() || l.status !== 'playing' || !l.round) return;
  const now = net.now(); const rd = l.round;
  // usuń "duchy" (niepełne wpisy graczy)
  Object.entries(l.players || {}).forEach(([uid, p]) => { if (!p || !p.name) net.remove(R(`lobbies/${S.lobbyId}/players/${uid}`)); });

  if (l.phase === 'intro' && now >= rd.playAt && S.playingSet !== rd.n) {
    S.playingSet = rd.n; net.update(R(`lobbies/${S.lobbyId}`), { phase: 'playing' });
  } else if (l.phase === 'playing' || l.phase === 'intro') {
    const ids = playersOf(l).map((p) => p.uid);
    const allDone = S.scoresRound === rd.n && ids.length > 0 && ids.every((id) => S.scores[id] && S.scores[id].d);
    if (now >= rd.playAt && (allDone || now >= rd.endAt + GRACE_MS) && S.ending !== rd.n) {
      S.ending = rd.n; endRound(l).catch((e) => { console.error(e); S.ending = 0; });
    }
  } else if (l.phase === 'results' && now >= (l.resultsUntil || 0) && S.advancing !== rd.n) {
    S.advancing = rd.n;
    if (rd.n < l.rounds) startRound(rd.n + 1).catch((e) => { console.error(e); S.advancing = 0; });
    else net.update(R(`lobbies/${S.lobbyId}`), { phase: 'finished', status: 'finished' }).then(() => {
      net.remove(R(`scores/${S.lobbyId}`)); net.remove(R(`live/${S.lobbyId}`));
    });
  }
}

async function endRound(l) {
  const rd = l.round; const g = GAME_BY_ID[rd.gameId]; const ps = playersOf(l);
  const sc = (await net.get(R(`scores/${S.lobbyId}/${rd.n}`))).val() || {};
  let final = sc;
  if (g && g.resolve) {
    const live = (await net.get(R(`live/${S.lobbyId}/${rd.n}`))).val() || {};
    final = g.resolve(live, sc, ps, rd.teams || {});
  }
  const rows = ps.map((p) => {
    const f = final[p.uid]; const s = f && Number.isFinite(f.s) ? f.s : null;
    return { uid: p.uid, s, l: (f && f.l) || 'brak wyniku' };
  }).sort((a, b) => (b.s ?? -1e15) - (a.s ?? -1e15));
  let place = 0;
  rows.forEach((r, i) => {
    if (i === 0 || r.s !== rows[i - 1].s) place = i;
    r.place = place + 1; r.gain = r.s == null ? 0 : (PLACE_PTS[place] ?? 1);
    if (r.s == null) delete r.s;
  });
  const upd = { phase: 'results', resultsUntil: net.now() + RESULTS_MS, results: rows };
  rows.forEach((r) => { upd[`players/${r.uid}/pts`] = ((l.players[r.uid] && l.players[r.uid].pts) || 0) + r.gain; });
  await net.update(R(`lobbies/${S.lobbyId}`), upd);
}

async function playAgain() {
  if (!isHost()) return;
  const upd = { phase: 'waiting', status: 'waiting', round: null, results: null, used: null };
  playersOf(S.lobby).forEach((p) => { upd[`players/${p.uid}/pts`] = 0; });
  await net.update(R(`lobbies/${S.lobbyId}`), upd);
}

/* ---------- runda (u każdego gracza) ---------- */
function watchScores(n) {
  if (S.scoresRound === n) return;
  if (S.scoresUnsub) S.scoresUnsub();
  S.scoresRound = n; S.scores = {};
  S.scoresUnsub = net.onValue(R(`scores/${S.lobbyId}/${n}`), (s) => { S.scores = s.val() || {}; updateSidebar(); });
}

function introCard(g, teams, ps) {
  const parts = [h('div', { class: 'intro-icon' }, g.icon), h('h2', { class: 'intro-title' }, g.name),
    h('div', { class: 'tags center' }, ...gameTags(g)),
    g.goal ? h('p', { class: 'intro-goal' }, '🎯 ', g.goal) : null,
    h('div', { class: 'intro-rules' },
      h('div', { class: 'rule' }, h('b', {}, '📜 Zasady'), h('span', {}, g.desc)),
      g.ctrl ? h('div', { class: 'rule' }, h('b', {}, '🎮 Sterowanie'), h('span', {}, g.ctrl)) : null)];
  if (g.team && teams) {
    parts.push(h('div', { class: 'teams' }, ...[0, 1].map((t) => h('div', { class: 'team t' + t },
      h('b', {}, t ? '🔵 Niebiescy' : '🔴 Czerwoni'), ...ps.filter((p) => teams[p.uid] === t).map((p) => h('div', {}, dot(p.color), ' ', p.name))))));
  }
  return h('div', { class: 'intro' }, ...parts);
}
const waitCard = (msg, label) => h('div', { class: 'intro' }, h('div', { class: 'intro-icon' }, '⏳'), h('h2', {}, msg), label ? h('p', { class: 'big-num small' }, label) : null);

function beginRound(rd) {
  stopRun(); clearTimeout(S.pendingWrite); S.pendingWrite = null;
  S.startedRound = rd.n; S.doneRound = 0; S.myScore = null; S.screen = 'round';
  const l = S.lobby; const g = GAME_BY_ID[rd.gameId];
  if (!g) { $app.replaceChildren(waitCard('Nieznana minigra — zaktualizuj stronę')); return; }
  watchScores(rd.n);
  const timer = h('span', { class: 'timer' }), myScore = h('span', { class: 'myscore' }, '—');
  const stage = h('div', { class: 'stage' }), side = h('div', { class: 'side' }), tb = timeBar();
  $app.replaceChildren(h('div', { class: 'game-screen' },
    h('div', { class: 'topbar' }, h('span', { class: 'pill' }, `Runda ${rd.n}/${l.rounds}`),
      h('span', { class: 'gname' }, h('span', { class: 'gname-t' }, `${g.icon} ${g.name}`), g.goal ? h('small', { class: 'ggoal' }, g.goal) : null), timer, myScore, muteBtn()),
    tb.el,
    h('div', { class: 'game-main' }, stage, side)));
  S.ui = { timer, myScore, stage, side };
  const cd = h('div', { class: 'countdown' });
  const intro = introCard(g, rd.teams, playersOf(l)); intro.append(cd); stage.append(intro);
  let lastSec = null, wentGo = false;
  const tick = () => {
    const now = net.now();
    if (now < rd.playAt) {
      const s = Math.ceil((rd.playAt - now) / 1000); cd.textContent = s <= 3 ? s : `Start za ${s} s`; timer.textContent = `⏱ ${g.time} s`;
      tb.set(1, false); if (s <= 3 && s !== lastSec) sfx('tick'); lastSec = s;
    } else {
      if (!wentGo) { wentGo = true; if (now - rd.playAt < 1000) sfx('go'); }
      const s = Math.max(0, Math.ceil((rd.endAt - now) / 1000));
      if (s !== lastSec && s >= 1 && s <= 3 && S.doneRound !== rd.n) sfx('tick');
      lastSec = s;
      timer.textContent = `⏱ ${s} s`; timer.classList.toggle('urgent', s <= 5);
      tb.set((rd.endAt - now) / (g.time * 1000), s <= 5);
    }
  };
  tick(); S.uiTimer = setInterval(tick, 100);
  updateSidebar();
  const now = net.now();
  if (now >= rd.endAt - 1500) { stage.replaceChildren(waitCard('Ta minigra zaraz się kończy — poczekaj na następną')); return; }
  S.startTO = setTimeout(() => startPlay(rd, g), Math.max(0, rd.playAt - now));
}

function startPlay(rd, g) {
  const area = h('div', { class: 'game-area' }); S.ui.stage.replaceChildren(area);
  const ps = playersOf(S.lobby);
  const me = ps.find((p) => p.uid === net.uid) || { uid: net.uid, name: S.name, color: COLORS[0] };
  const base = `live/${S.lobbyId}/${rd.n}`;
  const live = {
    set: (p, v) => net.set(R(`${base}/${p}`), v).catch(() => {}),
    tx: (p, fn) => net.runTransaction(R(`${base}/${p}`), fn).then((r) => ({ committed: r.committed, value: r.snapshot.val() })),
    watch: (p, cb) => net.onValue(R(`${base}/${p}`), (s) => cb(s.val())),
  };
  S.run = runGame({
    game: g, el: area, seed: rd.seed, endAt: rd.endAt, now: net.now, me, players: ps, teams: rd.teams || {}, live,
    onScore: (s, l) => pushScore(rd.n, s, l),
    onDone: () => finishMine(rd.n, 'Gotowe! Czekamy na pozostałych…'),
  });
  S.endTO = setTimeout(() => finishMine(rd.n, 'Koniec czasu!'), Math.max(0, rd.endAt - net.now()));
}

function pushScore(n, s, l) {
  S.myScore = { s, l };
  if (S.ui.myScore) S.ui.myScore.textContent = l;
  if (S.doneRound === n || S.pendingWrite) return;
  S.pendingWrite = setTimeout(() => {
    S.pendingWrite = null;
    if (S.doneRound === n || !S.lobbyId || !S.myScore) return;
    net.set(R(`scores/${S.lobbyId}/${n}/${net.uid}`), { s: S.myScore.s, l: S.myScore.l, d: false }).catch(() => {});
  }, 300);
}

function finishMine(n, msg) {
  if (S.doneRound === n || !S.lobbyId) return;
  S.doneRound = n;
  if (S.run) { S.run.stop(); S.run = null; }
  clearTimeout(S.pendingWrite); S.pendingWrite = null;
  const v = { d: true, l: S.myScore ? S.myScore.l : 'brak wyniku' };
  if (S.myScore) v.s = S.myScore.s;
  net.set(R(`scores/${S.lobbyId}/${n}/${net.uid}`), v).catch(() => {});
  if (S.ui.stage) S.ui.stage.replaceChildren(waitCard(msg, S.myScore && S.myScore.l));
}

function updateSidebar() {
  const side = S.ui && S.ui.side; if (!side || !S.lobby) return;
  const ps = playersOf(S.lobby); const sc = S.scores || {};
  const live = ps.map((p) => ({ p, s: sc[p.uid] })).sort((a, b) => ((b.s && b.s.s) ?? -1e15) - ((a.s && a.s.s) ?? -1e15));
  side.replaceChildren(
    h('div', { class: 'side-title' }, 'Ta minigra'),
    ...live.map(({ p, s }) => h('div', { class: 'side-row' + (p.uid === net.uid ? ' me' : '') }, dot(p.color), h('span', { class: 'nm' }, p.name), h('span', { class: 'lbl' }, (s && s.l) || '…'), s && s.d ? h('span', { class: 'ok' }, '✓') : null)),
    h('div', { class: 'side-title' }, 'Klasyfikacja'),
    ...[...ps].sort((a, b) => b.pts - a.pts).map((p) => h('div', { class: 'side-row' + (p.uid === net.uid ? ' me' : '') }, dot(p.color), h('span', { class: 'nm' }, p.name), h('b', {}, p.pts))));
}

function standings(ps) {
  let place = 0;
  return h('div', { class: 'res' }, ...[...ps].sort((a, b) => b.pts - a.pts).map((p, i, arr) => {
    if (i === 0 || p.pts !== arr[i - 1].pts) place = i;
    return h('div', { class: 'res-row' + (p.uid === net.uid ? ' me' : '') }, h('span', { class: 'place' }, medal(place + 1)), dot(p.color), h('span', { class: 'nm' }, p.name), h('b', { class: 'gain' }, `${p.pts} pkt`));
  }));
}

function showResults() {
  stopRun();
  const l = S.lobby; const rd = l.round; S.screen = 'results' + rd.n;
  const g = GAME_BY_ID[rd.gameId] || { icon: '❓', name: rd.gameId };
  const ps = playersOf(l); const pm = Object.fromEntries(ps.map((p) => [p.uid, p]));
  const rows = asArr(l.results).filter(Boolean);
  const cd = h('div', { class: 'muted center-text' });
  $app.replaceChildren(h('div', { class: 'panel' },
    h('h2', {}, `${g.icon} ${g.name} — wyniki`),
    h('div', { class: 'res' }, ...rows.map((r) => {
      const p = pm[r.uid] || { name: '(wyszedł)', color: '#666' };
      return h('div', { class: 'res-row pop-in' + (r.uid === net.uid ? ' me' : '') }, h('span', { class: 'place' }, medal(r.place)), dot(p.color), h('span', { class: 'nm' }, p.name), h('span', { class: 'lbl' }, r.l), h('b', { class: 'gain' }, `+${r.gain}`));
    })),
    h('h3', {}, 'Klasyfikacja ogólna'), standings(ps), cd));
  const mine = rows.find((r) => r.uid === net.uid); sfx(mine && mine.place === 1 ? 'win' : 'pop');
  const tick = () => {
    const s = Math.max(0, Math.ceil(((l.resultsUntil || 0) - net.now()) / 1000));
    cd.textContent = rd.n < l.rounds ? `Następna minigra za ${s} s (runda ${rd.n + 1}/${l.rounds})` : `Wielki finał za ${s} s…`;
  };
  tick(); S.uiTimer = setInterval(tick, 250);
}

function showFinished() {
  stopRun(); S.screen = 'finished'; sfx('win');
  const ps = [...playersOf(S.lobby)].sort((a, b) => b.pts - a.pts);
  const top = ps.slice(0, 3); const order = [top[1], top[0], top[2]];
  $app.replaceChildren(h('div', { class: 'panel' },
    h('h2', { class: 'center-text' }, '🏆 Koniec gry!'),
    h('div', { class: 'podium' }, ...order.map((p, i) => p ? h('div', { class: 'pod p' + [2, 1, 3][i] },
      h('div', { class: 'pod-name' }, dot(p.color), ' ', p.name), h('div', { class: 'pod-pts' }, `${p.pts} pkt`), h('div', { class: 'pod-block' }, ['🥈', '🥇', '🥉'][i])) : h('div', {}))),
    standings(ps),
    h('div', { class: 'row center' },
      isHost() ? h('button', { class: 'btn primary big', onclick: playAgain }, '🔁 Zagraj ponownie') : h('p', { class: 'muted' }, 'Host może rozpocząć kolejną grę.'),
      h('button', { class: 'btn ghost big', onclick: leaveLobby }, 'Wyjdź do menu'))));
}

/* ---------- trening ---------- */
let practiceFilter = 'all', practiceQuery = '';
function showPractice() {
  stopRun(); S.screen = 'practice';
  const grid = h('div', { class: 'practice-list' });
  const search = h('input', { class: 'inp', placeholder: '🔎 Szukaj minigry…', value: practiceQuery });
  const chips = h('div', { class: 'gtabs' });
  const card = (g) => h('button', { class: 'game-card cat-' + g.cat, onclick: () => practice(g) },
    h('div', { class: 'gicon' }, g.icon), h('div', { class: 'gtitle' }, g.name),
    h('div', { class: 'ggoal-s' }, g.goal || ''),
    h('div', { class: 'muted small' }, `${g.time} s${g.min > 1 ? ` · od ${g.min} graczy` : ''}${g.team ? ' · drużyny' : ''}${g.shared ? ' · 🌐' : ''}`));
  const render = () => {
    chips.replaceChildren(...[['all', { icon: '✨', name: 'Wszystkie' }], ...Object.entries(CATS)].map(([k, c]) =>
      h('button', { class: 'btn small' + (practiceFilter === k ? ' primary' : ' ghost'), onclick: () => { practiceFilter = k; render(); } },
        `${c.icon} ${c.name}`)));
    const q = practiceQuery.toLowerCase();
    const list = GAMES.filter((g) => (practiceFilter === 'all' || g.cat === practiceFilter) &&
      (!q || (g.name + ' ' + (g.goal || '') + ' ' + g.desc).toLowerCase().includes(q)));
    const sections = Object.entries(CATS).map(([k, c]) => {
      const gs = list.filter((g) => g.cat === k); if (!gs.length) return null;
      return h('section', {}, h('h3', { class: 'cat-h cat-' + k }, `${c.icon} ${c.name}`, h('span', { class: 'muted small' }, ` · ${gs.length} · ${c.desc}`)),
        h('div', { class: 'games-grid' }, ...gs.map(card)));
    });
    grid.replaceChildren(...(list.length ? sections : [h('p', { class: 'muted' }, 'Nic nie znaleziono.')]));
  };
  search.oninput = () => { practiceQuery = search.value.trim(); render(); };
  $app.replaceChildren(h('div', { class: 'panel wide' },
    h('div', { class: 'row between' }, h('h2', {}, '🏋️ Trening'), h('div', { class: 'row' }, muteBtn(), h('button', { class: 'btn ghost', onclick: showHome }, '← Menu'))),
    h('p', { class: 'muted small' }, `Zagraj solo w dowolną z ${GAMES.length} minigier. Gry z 🌐 online toczą się na jednej, wspólnej planszy dla wszystkich graczy.`),
    search, chips, grid));
  render();
}

function practice(g) {
  stopRun(); S.screen = 'practice-run';
  const timer = h('span', { class: 'timer' }, `⏱ ${g.time} s`), myScore = h('span', { class: 'myscore' }, '—');
  const stage = h('div', { class: 'stage solo' }), tb = timeBar();
  $app.replaceChildren(h('div', { class: 'game-screen' },
    h('div', { class: 'topbar' }, h('button', { class: 'btn ghost small', onclick: () => { stopRun(); showPractice(); } }, '←'),
      h('span', { class: 'gname' }, h('span', { class: 'gname-t' }, `${g.icon} ${g.name}`), g.goal ? h('small', { class: 'ggoal' }, g.goal) : null), timer, myScore, muteBtn()),
    tb.el,
    h('div', { class: 'game-main solo' }, stage)));
  const me = { uid: 'me', name: S.name, color: COLORS[1] };
  const intro = introCard(g, { me: 0 }, [me]);
  const startBtn = h('button', { class: 'btn primary big', onclick: countdown }, '▶ Start');
  intro.append(startBtn);
  stage.append(intro);
  tb.set(1);
  function countdown() {
    const cd = h('div', { class: 'countdown big' }, '3');
    stage.replaceChildren(h('div', { class: 'intro' }, h('div', { class: 'intro-icon' }, g.icon), h('p', { class: 'intro-goal' }, '🎯 ', g.goal || g.name), cd));
    let n = 3; sfx('tick');
    S.uiTimer = setInterval(() => {
      n--;
      if (n > 0) { cd.textContent = n; sfx('tick'); } else { clearInterval(S.uiTimer); S.uiTimer = null; sfx('go'); go(); }
    }, 650);
  }
  function go() {
    let last = '—', ended = false, lastSec = g.time;
    const area = h('div', { class: 'game-area' }); stage.replaceChildren(area);
    const endAt = Date.now() + g.time * 1000;
    const end = () => {
      if (ended) return; ended = true; stopRun();
      sfx('win'); tb.set(0);
      stage.replaceChildren(h('div', { class: 'intro' }, h('div', { class: 'intro-icon' }, g.icon), h('h2', {}, 'Twój wynik'), h('div', { class: 'big-num small result-num' }, last),
        h('div', { class: 'row center' }, h('button', { class: 'btn primary big', onclick: () => practice(g) }, '🔁 Jeszcze raz'), h('button', { class: 'btn ghost big', onclick: showPractice }, 'Lista gier'))));
    };
    S.run = runGame({
      game: g, el: area, seed: (Math.random() * 2 ** 31) | 0, endAt, now: Date.now, me, players: [me], teams: { me: 0 }, live: localLive(),
      onScore: (s, l) => { last = l; myScore.textContent = l; }, onDone: () => setTimeout(end, 400),
    });
    S.endTO = setTimeout(end, g.time * 1000);
    S.uiTimer = setInterval(() => {
      const ms = endAt - Date.now(); const sec = Math.max(0, Math.ceil(ms / 1000));
      if (sec !== lastSec && sec >= 1 && sec <= 3) sfx('tick');
      lastSec = sec;
      timer.textContent = `⏱ ${sec} s`; timer.classList.toggle('urgent', sec <= 5);
      tb.set(ms / (g.time * 1000), sec <= 5);
    }, 100);
  }
}

/* ---------- start ---------- */
showHome();
import('./net.js')
  .then((m) => { net = m; })
  .catch((e) => { console.warn(e); netError = e.message || String(e); })
  .finally(() => { if (S.screen === 'home') showHome(); });
window.PartyMania = { GAMES, S }; // do debugowania w konsoli
