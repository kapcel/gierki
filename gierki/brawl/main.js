// STREET BRAWL — menu, tryby gry, sterowanie (klawiatura, pady, dotyk), pętla 60 kl./s.
import { CHARS, MOVES, SPEC, SUP, MOTION_TXT, U, D, L, R, LP, MP, HP, LK, MK, HK, GROUND } from './data.js';
import { newMatch, step } from './sim.js';
import { Renderer, PALS, renderFighter, SW, SH, GY } from './render.js';
import { sfx, ac, audio, setMuted } from './audio.js';
import { CPU } from './ai.js';
import { connect, Rollback, FRAME_MS } from './net.js';

const $ = (id) => document.getElementById(id);
function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'style' && typeof v === 'object') { for (const [a, b] of Object.entries(v)) a.startsWith('--') ? e.style.setProperty(a, b) : (e.style[a] = b); }
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = v; else if (k === 'html') e.innerHTML = v; else if (k === 'value') e.value = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(3)) if (c != null && c !== false) e.append(c.nodeType ? c : String(c));
  return e;
}
function toast(m, ms = 2600) { const t = $('toast'); t.textContent = m; t.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(() => (t.style.display = 'none'), ms); }
const LS = { get: (k, d) => { const v = localStorage.getItem('sb_' + k); return v == null ? d : v; }, set: (k, v) => localStorage.setItem('sb_' + k, v) };
const clampC = (v) => { v = v | 0; return v >= 0 && v < CHARS.length ? v : 0; };
const myId = sessionStorage.getItem('sb_id') || Math.random().toString(36).slice(2, 10); sessionStorage.setItem('sb_id', myId);
const A = { nick: LS.get('nick', 'Fighter' + Math.floor(Math.random() * 99)), c1: clampC(LS.get('char', 0)), c2: clampC(LS.get('char2', 1)), level: +LS.get('level', 1), game: null, store: null, netErr: '', boxes: false };
const nick = () => (A.nick.trim() || 'Fighter').slice(0, 12);

/* ================= WEJŚCIE ================= */
const keys = Object.create(null), latch = Object.create(null); // zatrzask: krótkie stuknięcie trafia do co najmniej jednej klatki
const KB = [
  { U: ['KeyW'], D: ['KeyS'], L: ['KeyA'], R: ['KeyD'], LP: ['KeyU'], MP: ['KeyI'], HP: ['KeyO'], LK: ['KeyJ'], MK: ['KeyK'], HK: ['KeyL'] },
  { U: ['ArrowUp'], D: ['ArrowDown'], L: ['ArrowLeft'], R: ['ArrowRight'], LP: ['Numpad7', 'Insert'], MP: ['Numpad8', 'Home'], HP: ['Numpad9', 'PageUp'], LK: ['Numpad4', 'Delete'], MK: ['Numpad5', 'End'], HK: ['Numpad6', 'PageDown'] },
];
const BIT = { U, D, L, R, LP, MP, HP, LK, MK, HK };
let touchBits = 0, touchLatch = 0;
addEventListener('keydown', (e) => {
  const tag = e.target && e.target.tagName; if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
  if (A.game && (e.code.startsWith('Arrow') || e.code === 'Space' || e.code.startsWith('Numpad') || ['Home', 'End', 'PageUp', 'PageDown', 'Insert', 'Delete'].includes(e.code))) e.preventDefault();
  if (e.repeat) return; keys[e.code] = true; latch[e.code] = true;
  if (e.code === 'Escape' && A.game) A.game.pause();
  if (e.code === 'KeyM') toggleMute();
  if (e.code === 'KeyR' && A.game && A.game.mode === 'training') A.game.resetPos();
  ac();
});
addEventListener('keyup', (e) => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
function kbBits(set) { let b = 0; for (const [n, codes] of Object.entries(set)) for (const c of codes) if (keys[c] || latch[c]) { b |= BIT[n]; break; } return b; }
function clearLatch() { for (const k in latch) delete latch[k]; touchLatch = 0; }
function padBits(p) {
  if (!p) return 0; let b = 0; const bt = (i) => p.buttons[i] && (p.buttons[i].pressed || p.buttons[i].value > 0.5);
  const ax = p.axes[0] || 0, ay = p.axes[1] || 0;
  if (bt(12) || ay < -0.55) b |= U; if (bt(13) || ay > 0.55) b |= D; if (bt(14) || ax < -0.55) b |= L; if (bt(15) || ax > 0.55) b |= R;
  if (bt(2)) b |= LP; if (bt(3)) b |= MP; if (bt(5)) b |= HP; if (bt(0)) b |= LK; if (bt(1)) b |= MK; if (bt(7)) b |= HK;
  if (bt(4)) b |= LP | LK; if (bt(6)) b |= LP | MP | HP;
  return b;
}
const pads = () => (navigator.getGamepads ? [...navigator.getGamepads()].filter((p) => p && p.connected) : []);
function readInput(p, solo) {
  const P = pads();
  if (solo) return kbBits(KB[0]) | kbBits(KB[1]) | padBits(P[0]) | touchBits | touchLatch;
  return kbBits(KB[p]) | padBits(P[p]) | (p === 0 ? touchBits | touchLatch : 0);
}

/* ================= DŹWIĘK ZDARZEŃ ================= */
function sounds(evs) {
  for (const e of evs) {
    const n = { hit: e.big ? 'hhit' : 'hit', block: 'block', super: 'super', ex: 'ex', ko: 'ko', timeup: 'ko', round: 'round', fight: 'fight', dash: 'dash', land: 'land', thud: 'thud', tech: 'tech', grab: 'throw', clash: 'hhit', armor: 'block', over: 'coin' }[e.k];
    if (n) sfx(n); else if (e.k === 'sfx') sfx(e.n);
    if (e.k === 'hit' && e.counter) sfx('counter');
  }
}

/* ================= MECZ LOKALNY ================= */
const R0 = new Renderer($('cv'));
class Match {
  // o: { mode, chars, alts, names, cpu:[lvl|null, lvl|null], persp, onOver }
  constructor(o) {
    Object.assign(this, o);
    this.solo = this.mode !== 'versus';
    this.S = newMatch({ chars: this.chars, rounds: 2, training: this.mode === 'training', infMeter: this.mode === 'training' && A.infMeter });
    this.cpus = this.cpu.map((c, i) => (c == null ? null : new CPU(typeof c === 'number' ? c : 1, i, typeof c === 'string' ? c : 'cpu')));
    this.acc = 0; this.paused = false; this.done = false; this.adv = null; this.info = [];
    R0.combo = null; R0.msgs = [];
  }
  frame(dt) {
    if (this.paused) return;
    this.acc += dt; let n = 0;
    while (this.acc >= FRAME_MS && n++ < 5) { this.tick(); this.acc -= FRAME_MS; }
    if (n >= 5) this.acc = 0;
  }
  tick() {
    const S = this.S;
    const inp = [0, 1].map((i) => (this.cpus[i] ? this.cpus[i].input(S) : readInput(i, this.solo))); clearLatch();
    step(S, inp);
    if (S.ev.length) { R0.events(S, S.ev); sounds(S.ev); if (this.mode === 'training') this.trainInfo(S.ev); }
    S.ev = []; R0.update();
    if (this.mode === 'training') this.trainTick();
    if (S.phase === 'over' && S.pt === 100 && !this.done) { this.done = true; this.onOver && this.onOver(S); }
  }
  draw() { R0.draw(this.S, { names: this.names, alts: this.alts, persp: this.persp, boxes: A.boxes && this.mode === 'training', info: this.mode === 'training' || this.mode === 'online-wait' ? this.info : null }); }
  pause() { if (this.done) return; this.paused = !this.paused; if (this.paused) pauseMenu(); else closeModal(); }
  resetPos() { const S = this.S; S.p.forEach((F, i) => { F.x = [330, 630][i]; F.y = GROUND; F.vx = F.vy = F.kb = 0; F.s = 'idle'; F.mv = ''; F.hp = F.hpMax; F.combo = 0; F.face = i ? -1 : 1; }); S.proj = []; }
  // trening: przewaga klatek po ostatnim ciosie gracza
  trainInfo(evs) { for (const e of evs) if ((e.k === 'hit' && e.by === 0) || (e.k === 'block' && e.who === 1)) { this.adv = { a: null, b: null, kind: e.k === 'hit' ? 'trafienie' : 'blok', dmg: e.dmg || 0 }; } }
  trainTick() {
    const S = this.S, ok = (F) => ['idle', 'walkF', 'walkB', 'crouch', 'guard', 'cguard'].includes(F.s) && S.hitstop === 0;
    const a = this.adv;
    if (a) { if (a.a == null && ok(S.p[0])) a.a = S.f; if (a.b == null && ok(S.p[1])) a.b = S.f; if (a.a != null && a.b != null) { const v = a.b - a.a; this.info[0] = `PRZEWAGA PO ${a.kind === 'blok' ? 'BLOKU' : 'TRAFIENIU'}: ${v > 0 ? '+' : ''}${v} KL.`; this.adv = null; } }
    const c = R0.combo; if (c && c.side === 0) this.info[1] = `COMBO ${c.n} · ${c.dmg} OBRAŻEŃ`;
  }
}

/* ================= MECZ ONLINE ================= */
class NetMatch {
  constructor(o) {
    Object.assign(this, o); // { S, me, startAt, store, rid, n, names, alts }
    this.mode = 'online'; this.persp = this.me; this.done = false;
    this.rb = new Rollback({ S: this.S, me: this.me, startAt: this.startAt, now: () => this.store.now(), send: (m) => this.store.set(`games/${this.rid}/i${this.me + 1}`, { ...m, n: this.n }) });
    this.off = this.store.on(`games/${this.rid}/i${2 - this.me}`, (m) => { if (m && m.n === this.n) this.rb.receive(m); });
    R0.combo = null; R0.msgs = [];
  }
  frame() {
    if (this.store.now() < this.startAt) return;
    const before = this.rb.f; this.rb.tick(readInput(0, true)); if (this.rb.f !== before) clearLatch();
    const evs = this.rb.takeEvents(); if (evs.length) { R0.events(this.rb.S, evs); sounds(evs); }
    R0.update();
    const S = this.rb.S;
    if (S.phase === 'over' && S.pt >= 100 && !this.done) { this.done = true; this.onOver && this.onOver(S); }
    if (!this.done && this.rb.lag() > 7000 && this.store.now() > this.startAt + 3000) { this.done = true; this.onLost && this.onLost(); }
  }
  draw() {
    const S = this.rb.S, info = [];
    if (this.store.now() < this.startAt) info.push('START ZA ' + Math.ceil((this.startAt - this.store.now()) / 1000));
    if (this.rb.f - this.rb.remoteMax >= this.rb.max - 1) info.push('CZEKAM NA PRZECIWNIKA…');
    if (this.rb.desync) info.push('UWAGA: ROZJAZD GRY');
    R0.draw(S, { names: this.names, alts: this.alts, persp: this.me, info });
    $('netinfo').textContent = `rollback: ${this.rb.maxRoll} kl. · opóźnienie: ${Math.round(Math.min(9999, this.rb.lag()))} ms`;
  }
  pause() { toast('W grze online nie ma pauzy'); }
  stop() { if (this.off) this.off(); this.off = null; }
}

/* ================= TŁO MENU (CPU kontra CPU) ================= */
const bgR = new Renderer($('bg'));
let attract = null;
function newAttract() { const a = Math.random() * 4 | 0, b = (a + 1 + (Math.random() * 3 | 0)) % 4; attract = { S: newMatch({ chars: [a, b], rounds: 1 }), cpu: [new CPU(2, 0), new CPU(1 + (Math.random() * 2 | 0), 1)], acc: 0 }; }
function attractFrame(dt) {
  if (!attract) newAttract();
  attract.acc += dt; let n = 0;
  while (attract.acc >= FRAME_MS && n++ < 4) { attract.acc -= FRAME_MS; const S = attract.S; step(S, [attract.cpu[0].input(S), attract.cpu[1].input(S)]); bgR.events(S, S.ev); S.ev = []; bgR.update(); if (S.phase === 'over' && S.pt > 120) newAttract(); }
  bgR.draw(attract.S, { hud: false });
}

/* ================= EKRANY ================= */
const SCR = $('screen');
function show(el) { SCR.replaceChildren(el); $('screen').style.display = 'flex'; $('game').style.display = 'none'; window.scrollTo(0, 0); }
function logo(small) { return h('h1', { class: 'logo pix' + (small ? ' sm' : '') }, h('span', { class: 'l1' }, 'STREET'), h('span', { class: 'l2' }, 'BRAWL')); }
function panel(title, col, ...kids) { return h('section', { class: 'panel', style: { '--pc': col } }, h('div', { class: 'ph pix' }, title), ...kids); }

function menu() {
  stopGame();
  const nickIn = h('input', { class: 'in', maxlength: 12, value: A.nick, placeholder: 'NICK' }); nickIn.oninput = () => { A.nick = nickIn.value; LS.set('nick', nick()); };
  const mode = (t, d, col, fn) => h('button', { class: 'mode', style: { '--mc': col }, onclick: () => { sfx('select'); fn(); } }, h('b', {}, t), h('span', {}, d));
  show(h('div', { style: { display: 'contents' } }, logo(),
    h('div', { class: 'tagline pix' }, '1 VS 1 · 4 FIGHTERS · CPU · 2P · ONLINE'),
    h('div', { class: 'coin pix' }, '— INSERT COIN · PRESS START —'),
    h('div', { class: 'wrap' },
      h('div', { class: 'col' },
        panel('SELECT MODE', 'var(--y)', h('div', { class: 'lbl' }, 'TWÓJ NICK'), h('div', { class: 'row', style: { marginBottom: '22px' } }, nickIn),
          h('div', { class: 'modes' },
            mode('ARCADE', 'Pokonaj czterech rywali sterowanych przez komputer.', '#ffd23f', () => select('arcade')),
            mode('VERSUS', 'Dwóch graczy na jednej klawiaturze albo padach.', '#ff3d6e', () => select('versus')),
            mode('TRENING', 'Manekin, hitboxy, przewaga klatek, pełny pasek.', '#5dff7a', () => select('training')),
            mode('ONLINE', 'Pokoje przez internet, netcode z rollbackiem.', '#2de2e6', () => online())))),
      h('div', { class: 'col' }, controlsPanel())),
    h('div', { class: 'foot' }, '© STREET BRAWL ARCADE · 1 CREDIT = 1 FIGHT')));
}
function controlsPanel() {
  const k = (t, c) => h('span', { class: 'k' + (c ? ' ' + c : '') }, t);
  return panel('STEROWANIE', 'var(--v)', h('dl', { class: 'ml' },
    h('dt', {}, 'GRACZ 1'), h('dd', {}, k('W'), k('A'), k('S'), k('D'), ' ruch · ', k('U', 'a'), k('I', 'a'), k('O', 'a'), ' ciosy L/M/H · ', k('J', 'b'), k('K', 'b'), k('L', 'b'), ' kopnięcia L/M/H'),
    h('dt', {}, 'GRACZ 2'), h('dd', {}, k('←'), k('↑'), k('↓'), k('→'), ' · ', k('Num7', 'a'), k('8', 'a'), k('9', 'a'), ' ciosy · ', k('Num4', 'b'), k('5', 'b'), k('6', 'b'), ' kopnięcia (albo Ins/Home/PgUp, Del/End/PgDn)'),
    h('dt', {}, 'PAD'), h('dd', {}, 'X Y RB = ciosy · A B RT = kopnięcia · LB = rzut · LT = 3 ciosy'),
    h('div', { class: 'sep' }),
    h('dt', {}, 'BLOK'), h('dd', {}, 'trzymaj ', h('b', {}, 'od przeciwnika'), ' (w kucki na dolne ciosy, na stojąco na skoki)'),
    h('dt', {}, 'DASH'), h('dd', {}, '2× do przodu / do tyłu (cofnięcie jest chwilowo nietykalne)'),
    h('dt', {}, 'RZUT'), h('dd', {}, k('LP', 'a'), '+', k('LK', 'b'), ' blisko · wybicie: to samo zaraz po chwycie · z kierunkiem do tyłu = rzut za siebie'),
    h('dt', {}, 'SPECJALE'), h('dd', {}, k('↓↘→'), ' / ', k('→↓↘'), ' / ', k('↓↙←'), ' + cios albo kopnięcie (siła = L/M/H)'),
    h('dt', {}, 'EX'), h('dd', {}, 'specjal dwoma przyciskami tego samego rodzaju — pół paska'),
    h('dt', {}, 'SUPER'), h('dd', {}, k('↓↘→↓↘→'), ' + przycisk — pełny pasek'),
    h('dt', {}, 'COMBO'), h('dd', {}, 'słabe łączą się ze sobą; ciosy anuluje się w specjal, specjal w super'),
    h('dt', {}, 'INNE'), h('dd', {}, k('Esc'), ' pauza · ', k('M'), ' dźwięk · ', k('R'), ' reset w treningu')));
}
function moveList(ch) {
  const C = CHARS[ch], items = [];
  const btn = (b) => (b === 'P' ? 'CIOS' : 'KOPNIĘCIE');
  for (const id of C.sp) { const s = SPEC[id]; items.push(h('dt', {}, s.name.toUpperCase()), h('dd', {}, (s.air ? 'w powietrzu ' : '') + MOTION_TXT[s.motion] + ' + ' + btn(s.btn))); }
  const su = SUP[C.su]; items.push(h('div', { class: 'sep' }), h('dt', {}, 'SUPER: ' + su.name.toUpperCase()), h('dd', {}, MOTION_TXT[su.motion] + ' + ' + btn(su.btn) + ' (pełny pasek)'));
  if (C.chains) items.push(h('dt', {}, 'ŁAŃCUCHY'), h('dd', {}, 'każdy cios łączy się w mocniejszy: L → M → H'));
  if (C.name === 'TANK') items.push(h('dt', {}, 'PANCERZ'), h('dd', {}, 'Taran wytrzymuje jeden cios bez ogłuszenia'));
  return h('dl', { class: 'ml' }, ...items);
}

/* ---------- wybór postaci ---------- */
function roster(cur, onPick, tags) {
  const box = h('div', { class: 'roster' }), cans = [];
  CHARS.forEach((F, i) => {
    const c = h('canvas', { width: 80, height: 96 }); cans.push(c);
    const tg = tags ? tags(i) : null;
    box.append(h('button', { class: 'fc' + (i === cur() ? ' sel' : ''), style: { '--fc': F.col }, onclick: () => { onPick(i); sfx('select'); } }, ...(tg || []), c, h('div', { class: 'fn pix' }, F.name)));
  });
  box._cans = cans; return box;
}
const portraits = [];
function animPortraits(fr) {
  for (const P of portraits) for (let i = 0; i < P.cans.length; i++) {
    const g = P.cans[i].getContext('2d'); g.clearRect(0, 0, 80, 96); g.imageSmoothingEnabled = false;
    g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(26, 91, 28, 2);
    const sel = P.sel(i), F = { s: sel ? 'atk' : 'idle', t: fr, mv: '', mt: 0, x: fr * 2, y: GROUND, ch: i, face: 1, winPose: 0, i: 0, vy: 0 };
    if (sel) { const seq = ['sLP', 'sMK', 'sHP', 'cHK', 'sHK']; const k = seq[(fr / 50 | 0) % seq.length], m = MOVES[i][k], t = fr % 50; if (t < m.st + m.act + m.rec) { F.mv = k; F.mt = t; } else { F.s = 'idle'; F.winPose = 1; } }
    renderFighter(g, sel ? 34 : 36, 91, { F, f: 1, ch: i, alt: P.alt ? P.alt(i) : 0, fr, st: 0 });
  }
}
function select(mode) {
  stopGame(); portraits.length = 0;
  const st = { p: mode === 'versus' ? 0 : 0 };
  const info = h('div', { class: 'cinfo' }), info2 = h('div', { class: 'cinfo' });
  const show1 = (i, el) => el.replaceChildren(h('span', { class: 'nm pix', style: { color: CHARS[i].col } }, CHARS[i].name), h('p', {}, CHARS[i].desc), moveList(i));
  const r1 = roster(() => A.c1, (i) => { A.c1 = i; LS.set('char', i); rerender(); });
  const r2 = roster(() => A.c2, (i) => { A.c2 = i; LS.set('char2', i); rerender(); });
  portraits.push({ cans: r1._cans, sel: (i) => i === A.c1 }, { cans: r2._cans, sel: (i) => i === A.c2, alt: (i) => (i === A.c1 ? 1 : 0) });
  const lvl = h('select', { class: 'in' }, ...['ŁATWY', 'NORMALNY', 'TRUDNY'].map((t, i) => h('option', { value: i, selected: i === A.level }, t))); lvl.onchange = () => { A.level = +lvl.value; LS.set('level', A.level); };
  function rerender() {
    [...r1.children].forEach((e, j) => e.classList.toggle('sel', j === A.c1)); [...r2.children].forEach((e, j) => e.classList.toggle('sel', j === A.c2));
    show1(A.c1, info); show1(A.c2, info2);
  }
  rerender();
  const titles = { arcade: 'ARCADE', versus: 'VERSUS', training: 'TRENING' };
  const go = () => {
    sfx('coin');
    if (mode === 'arcade') arcade(0);
    else if (mode === 'versus') startLocal({ mode, chars: [A.c1, A.c2], alts: [0, A.c1 === A.c2 ? 1 : 0], names: ['1P', '2P'], cpu: [null, null], persp: null });
    else startLocal({ mode, chars: [A.c1, A.c2], alts: [0, A.c1 === A.c2 ? 1 : 0], names: [nick(), 'MANEKIN'], cpu: [null, A.dummy || 'stand'], persp: null });
  };
  const second = mode === 'arcade' ? h('div', {}, h('div', { class: 'lbl' }, 'POZIOM TRUDNOŚCI'), h('div', { class: 'row' }, lvl), h('p', { class: 'mut' }, 'Czterech rywali po kolei. Ostatni walczy na wyższym poziomie.'))
    : h('div', {}, h('div', { class: 'lbl' }, mode === 'versus' ? '2P · WYBIERZ POSTAĆ' : 'MANEKIN'), r2, info2);
  show(h('div', { style: { display: 'contents' } },
    h('button', { class: 'btn sm back', onclick: menu }, '← MENU'), logo(true),
    h('div', { class: 'tagline pix' }, titles[mode] + ' · SELECT FIGHTER'),
    h('div', { class: 'wrap' },
      h('div', { class: 'col' }, panel('1P · WYBIERZ POSTAĆ', 'var(--p)', r1, info)),
      h('div', { class: 'col' }, panel(mode === 'arcade' ? 'USTAWIENIA' : mode === 'versus' ? '2P' : 'MANEKIN', 'var(--c)', second),
        h('button', { class: 'btn pink', onclick: go }, 'WALCZ!'))),
    h('button', { class: 'btn pink fight', onclick: go }, 'WALCZ!')));
}

/* ---------- start meczu lokalnego ---------- */
function startLocal(o) {
  stopGame();
  $('screen').style.display = 'none'; $('game').style.display = 'flex'; closeModal();
  $('tpanel').style.display = o.mode === 'training' ? 'flex' : 'none'; $('netinfo').textContent = '';
  A.game = new Match({ ...o, onOver: (S) => results(o, S) });
  if (o.mode === 'training') buildTrainPanel();
}
function stopGame() {
  if (A.game && A.game.stop) A.game.stop();
  A.game = null; for (const k in keys) keys[k] = false; closeModal();
}
function buildTrainPanel() {
  const d = h('select', { class: 'in' }, ...[['stand', 'MANEKIN: STOI'], ['crouch', 'KUCA'], ['jump', 'SKACZE'], ['block', 'BLOKUJE WSZYSTKO'], ['blockrnd', 'BLOKUJE 1. CIOS'], ['cpu', 'CPU']].map(([v, t]) => h('option', { value: v, selected: (A.dummy || 'stand') === v }, t)));
  d.onchange = () => { A.dummy = d.value; const g = A.game; if (g) g.cpus[1] = new CPU(A.level, 1, d.value === 'cpu' ? 'cpu' : d.value); d.blur(); };
  const cb = (t, get, set) => { const i = h('input', { type: 'checkbox', checked: get() }); i.onchange = () => { set(i.checked); i.blur(); }; return h('label', {}, i, t); };
  $('tpanel').replaceChildren(d,
    cb('HITBOXY', () => A.boxes, (v) => { A.boxes = v; }),
    cb('PEŁNY PASEK', () => !!A.infMeter, (v) => { A.infMeter = v; if (A.game) A.game.S.cfg.infMeter = v; }),
    h('button', { class: 'btn xs', onclick: (e) => { A.game.resetPos(); e.target.blur(); } }, 'RESET (R)'));
}
function arcade(stage) {
  const others = [0, 1, 2, 3].filter((i) => i !== A.c1); const ladder = [...others, A.c1];
  if (stage >= ladder.length) { ending(); return; }
  const opp = ladder[stage], lv = Math.min(2, A.level + (stage === ladder.length - 1 ? 1 : 0));
  startLocal({ mode: 'arcade', stage, chars: [A.c1, opp], alts: [0, opp === A.c1 ? 1 : 0], names: [nick(), 'CPU ' + (stage + 1) + '/4'], cpu: [null, lv], persp: 0 });
}
function ending() {
  stopGame();
  show(h('div', { style: { display: 'contents' } }, logo(true), h('div', { class: 'tagline pix' }, 'GRATULACJE!'),
    panel('MISTRZ ULICY', 'var(--y)', h('p', {}, `${nick()} (${CHARS[A.c1].name}) pokonał(a) wszystkich rywali na poziomie ${['łatwym', 'normalnym', 'trudnym'][A.level]}.`),
      h('div', { class: 'row' }, h('button', { class: 'btn pink', onclick: () => select('arcade') }, 'JESZCZE RAZ'), h('button', { class: 'btn', onclick: menu }, 'MENU')))));
  sfx('challenger');
}

/* ---------- okna ---------- */
function modal(...kids) { $('modal').replaceChildren(...kids); $('modal').style.display = 'flex'; }
function closeModal() { $('modal').style.display = 'none'; }
function results(o, S) {
  const w = S.matchWinner, acts = [];
  let title = w === -2 ? 'REMIS' : o.mode === 'versus' ? `${w + 1}P WYGRYWA` : w === 0 ? 'WYGRANA!' : 'PRZEGRANA';
  if (o.mode === 'arcade') {
    if (w === 0) acts.push(h('button', { class: 'btn pink', onclick: () => arcade(o.stage + 1) }, o.stage >= 3 ? 'ZAKOŃCZENIE' : 'NASTĘPNA WALKA'));
    else acts.push(h('button', { class: 'btn pink', onclick: () => arcade(o.stage) }, 'KONTYNUUJ'));
  } else acts.push(h('button', { class: 'btn pink', onclick: () => startLocal(o) }, 'REWANŻ'));
  acts.push(h('button', { class: 'btn cyan', onclick: () => select(o.mode) }, 'WYBÓR POSTACI'), h('button', { class: 'btn', onclick: menu }, 'MENU'));
  modal(panel('KONIEC WALKI', w === 0 || o.mode === 'versus' ? 'var(--y)' : 'var(--p)', h('div', { class: 'pix', style: { fontSize: '18px', color: '#ffd23f', margin: '6px 0 12px' } }, title),
    h('p', {}, `Rundy: ${S.wins[0]} : ${S.wins[1]}`), h('div', { class: 'acts' }, ...acts)));
}
function pauseMenu() {
  const g = A.game; const ch = g.chars[0];
  modal(panel('PAUZA', 'var(--v)', moveList(ch),
    h('div', { class: 'acts' }, h('button', { class: 'btn pink', onclick: () => g.pause() }, 'GRAJ DALEJ'),
      h('button', { class: 'btn cyan', onclick: () => select(g.mode) }, 'WYBÓR POSTACI'), h('button', { class: 'btn', onclick: menu }, 'MENU'))));
}
function toggleMute() { setMuted(!audio.muted); const b = $('mute'); if (b) b.textContent = audio.muted ? 'BEZ DŹWIĘKU' : 'DŹWIĘK'; }
$('mute').textContent = audio.muted ? 'BEZ DŹWIĘKU' : 'DŹWIĘK'; $('mute').onclick = toggleMute;
$('pauseb').onclick = () => A.game && A.game.pause();
$('leave').onclick = () => { if (A.game && A.game.mode === 'online') leaveRoom(); else menu(); };
$('mlb').onclick = () => { if (!A.game) return; if (A.game.mode === 'online') modal(panel('RUCHY', 'var(--v)', moveList(A.game.chars ? A.game.chars[A.game.persp || 0] : A.c1), h('div', { class: 'acts' }, h('button', { class: 'btn', onclick: closeModal }, 'ZAMKNIJ')))); else A.game.pause(); };

/* ================= ONLINE ================= */
const NET = { rid: null, slot: 0, room: null, offs: [], n: 0, rematch: false, start: null };
async function online() {
  stopGame(); portraits.length = 0;
  const status = h('div', { class: 'empty' }, 'Łączenie z serwerem…');
  const list = h('div', {}, status);
  const rname = h('input', { class: 'in', maxlength: 24, placeholder: '(opcjonalnie)' });
  const nickIn = h('input', { class: 'in', maxlength: 12, value: A.nick }); nickIn.oninput = () => { A.nick = nickIn.value; LS.set('nick', nick()); };
  const r1 = roster(() => A.c1, (i) => { A.c1 = i; LS.set('char', i); [...r1.children].forEach((e, j) => e.classList.toggle('sel', j === i)); });
  portraits.push({ cans: r1._cans, sel: (i) => i === A.c1 });
  const create = h('button', { class: 'btn pink', disabled: true }, 'STWÓRZ');
  show(h('div', { style: { display: 'contents' } },
    h('button', { class: 'btn sm back', onclick: menu }, '← MENU'), logo(true), h('div', { class: 'tagline pix' }, 'ONLINE · ROLLBACK NETCODE'),
    h('div', { class: 'wrap' },
      h('div', { class: 'col' }, panel('1P · TWOJA POSTAĆ', 'var(--y)', h('div', { class: 'lbl' }, 'NICK'), h('div', { class: 'row', style: { marginBottom: '16px' } }, nickIn), r1)),
      h('div', { class: 'col' },
        panel('NOWY POKÓJ', 'var(--p)', h('div', { class: 'lbl' }, 'NAZWA POKOJU'), h('div', { class: 'row' }, rname, create)),
        panel('OTWARTE POKOJE', 'var(--c)', list)))));
  if (!A.store) {
    try { A.store = await connect(); } catch (e) { console.warn(e); status.replaceChildren(h('span', { class: 'pix' }, 'BRAK POŁĄCZENIA'), h('span', { class: 'err' }, /timeout|fetch|import|network/i.test(String(e)) ? 'Nie udało się połączyć z Firebase (internet albo blokada sieci).' : String(e.message || e)), h('br'), h('button', { class: 'btn sm', onclick: () => online() }, 'SPRÓBUJ PONOWNIE')); return; }
  }
  const S = A.store; create.disabled = false;
  create.onclick = async () => {
    create.disabled = true; sfx('coin');
    const id = S.newKey('rooms');
    try {
      await S.set(`rooms/${id}`, { v: 2, name: rname.value.trim() || nick() + "'s room", host: { id: myId, name: nick(), c: A.c1 }, guest: null, ts: S.serverTime() });
      S.onDisconnectRemove(`rooms/${id}`); S.onDisconnectRemove(`games/${id}`);
      enterRoom(id, 0);
    } catch (e) { toast('Błąd: ' + (e.message || e)); create.disabled = false; }
  };
  const off = S.on('rooms', (v) => {
    if (!list.isConnected) { off && off(); return; }
    v = v || {}; const now = S.now();
    const ids = Object.keys(v).filter((id) => v[id] && v[id].v === 2 && v[id].host && now - (v[id].ts || 0) < 6 * 3600e3).sort((a, b) => (v[b].ts || 0) - (v[a].ts || 0));
    if (!ids.length) { list.replaceChildren(h('div', { class: 'empty' }, h('span', { class: 'pix' }, 'NO CHALLENGERS'), 'Brak pokojów. Stwórz pierwszy!')); return; }
    list.replaceChildren(...ids.map((id) => {
      const r = v[id], full = !!r.guest, hc = clampC(r.host.c);
      const pc = h('canvas', { class: 'mini', width: 32, height: 32 }); const g = pc.getContext('2d'); g.imageSmoothingEnabled = false;
      renderFighter(g, 16, 90, { F: { s: 'idle', t: 0, x: 0, y: GROUND, ch: hc, face: 1, mv: '', i: 0 }, f: 1, ch: hc, alt: 0, fr: 0, st: 0 });
      return h('div', { class: 'room' + (full ? ' full' : '') }, pc, h('div', { class: 'inf' }, h('span', { class: 'nm' }, r.name), h('small', {}, `Host: ${r.host.name} · ${CHARS[hc].name}${full ? ' · vs ' + r.guest.name : ''}`)),
        h('button', { class: 'btn sm' + (full ? '' : ' cyan'), disabled: full, onclick: () => joinRoom(id) }, full ? 'W GRZE' : 'DOŁĄCZ'));
    }));
  });
}
async function joinRoom(id) {
  const S = A.store; sfx('coin');
  const res = await S.tx(`rooms/${id}/guest`, (c) => (c === null ? { id: myId, name: nick(), c: A.c1 } : undefined));
  if (!res.committed) { toast('Pokój jest już zajęty'); return; }
  S.onDisconnectRemove(`rooms/${id}/guest`); S.onDisconnectRemove(`games/${id}/i2`);
  enterRoom(id, 1);
}
function enterRoom(id, slot) {
  const S = A.store; Object.assign(NET, { rid: id, slot, room: null, offs: [], n: 0, start: null });
  practice();
  NET.offs.push(S.on(`rooms/${id}`, (r) => {
    if (NET.rid !== id) return;
    if (!r) { if (slot === 1) { toast('Host zamknął pokój'); leaveRoom(true); } return; }
    const hadGuest = NET.room && NET.room.guest; NET.room = r; tryStart();
    if (slot === 0 && r.guest && !hadGuest) { sfx('challenger'); S.set(`games/${id}/start`, { n: (NET.n || 0) + 1, at: S.now() + 3200 }); }
    if (slot === 0 && !r.guest && hadGuest) { toast('Przeciwnik wyszedł'); S.remove(`games/${id}/start`); practice(); }
  }));
  NET.offs.push(S.on(`games/${id}/start`, (st) => { if (NET.rid !== id) return; NET.start = st; tryStart(); }));
  NET.offs.push(S.on(`games/${id}/r1`, (v) => rematchCheck()), S.on(`games/${id}/r2`, (v) => rematchCheck()));
}
function tryStart() { const st = NET.start; if (!st || !NET.room || !NET.room.guest || st.n === NET.n) return; startNet(st); }
function practice() {
  // czekając na rywala — trening z manekinem
  startLocal({ mode: 'training', chars: [A.c1, (A.c1 + 1) % 4], alts: [0, 0], names: [nick(), 'MANEKIN'], cpu: [null, 'stand'], persp: null });
  A.game.mode = 'online-wait'; A.game.info = ['CZEKAM NA PRZECIWNIKA…', 'W MIĘDZYCZASIE: TRENING'];
  A.game.trainTick = () => {}; $('tpanel').style.display = 'none';
}
function startNet(st) {
  const S = A.store, r = NET.room; NET.n = st.n; NET.rematch = false;
  const chars = [clampC(r.host.c), clampC(r.guest.c)];
  stopGame(); $('screen').style.display = 'none'; $('game').style.display = 'flex'; $('tpanel').style.display = 'none';
  A.game = new NetMatch({ S: newMatch({ chars, rounds: 2 }), me: NET.slot, startAt: st.at, store: S, rid: NET.rid, n: st.n, names: [r.host.name, r.guest.name], alts: [0, chars[0] === chars[1] ? 1 : 0], chars,
    onOver: (sim) => netResults(sim), onLost: () => { toast('Utracono połączenie z przeciwnikiem'); if (NET.slot === 0) practice(); else leaveRoom(); } });
}
function netResults(sim) {
  const w = sim.matchWinner, me = NET.slot;
  const status = h('p', { class: 'mut' }, '');
  modal(panel('KONIEC WALKI', w === me ? 'var(--y)' : 'var(--p)', h('div', { class: 'pix', style: { fontSize: '18px', color: '#ffd23f', margin: '6px 0 12px' } }, w === -2 ? 'REMIS' : w === me ? 'WYGRANA!' : 'PRZEGRANA'),
    h('p', {}, `Rundy: ${sim.wins[0]} : ${sim.wins[1]}`), status,
    h('div', { class: 'acts' }, h('button', { class: 'btn pink', onclick: (e) => { e.target.disabled = true; status.textContent = 'Czekam na zgodę przeciwnika…'; A.store.set(`games/${NET.rid}/r${me + 1}`, NET.n); } }, 'REWANŻ'),
      h('button', { class: 'btn', onclick: () => leaveRoom() }, 'WYJDŹ'))));
}
async function rematchCheck() {
  if (NET.slot !== 0 || !NET.rid) return;
  const S = A.store, [a, b] = await Promise.all([S.get(`games/${NET.rid}/r1`), S.get(`games/${NET.rid}/r2`)]);
  if (a === NET.n && b === NET.n && NET.room && NET.room.guest) S.set(`games/${NET.rid}/start`, { n: NET.n + 1, at: S.now() + 3000 });
}
function leaveRoom(silent) {
  const S = A.store, id = NET.rid; if (!id) { menu(); return; }
  NET.offs.forEach((f) => f && f()); NET.offs = []; NET.rid = null;
  if (!silent) {
    if (NET.slot === 0) { S.cancelDisconnect(`rooms/${id}`); S.update({ [`rooms/${id}`]: null, [`games/${id}`]: null }); }
    else { S.cancelDisconnect(`rooms/${id}/guest`); S.update({ [`rooms/${id}/guest`]: null, [`games/${id}/i2`]: null, [`games/${id}/r2`]: null }); }
  }
  stopGame(); online();
}
addEventListener('beforeunload', () => { if (NET.rid && NET.slot === 0 && A.store) A.store.remove(`rooms/${NET.rid}`); });

/* ================= DOTYK ================= */
if (matchMedia('(pointer:coarse)').matches) document.body.classList.add('touch');
(function () {
  const stick = $('stick'), knob = $('knob'); let sid = null, dirBits = 0, btnBits = 0;
  const upd = () => { touchBits = dirBits | btnBits; };
  function setStick(dx, dy) {
    const t = 18; dirBits = (dx < -t ? L : 0) | (dx > t ? R : 0) | (dy < -t * 1.2 ? U : 0) | (dy > t ? D : 0); upd();
    const m = Math.min(1, 40 / (Math.hypot(dx, dy) || 1)); knob.style.transform = `translate(${dx * m}px,${dy * m}px)`;
  }
  const mv = (e) => { const r = stick.getBoundingClientRect(); setStick(e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2); };
  stick.addEventListener('pointerdown', (e) => { sid = e.pointerId; stick.setPointerCapture(sid); ac(); mv(e); });
  stick.addEventListener('pointermove', (e) => { if (e.pointerId === sid) mv(e); });
  const end = (e) => { if (e.pointerId !== sid) return; sid = null; setStick(0, 0); };
  stick.addEventListener('pointerup', end); stick.addEventListener('pointercancel', end);
  document.querySelectorAll('#tbtns button').forEach((b) => {
    const bit = BIT[b.dataset.b];
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); btnBits |= bit; touchLatch |= bit; b.classList.add('on'); upd(); ac(); });
    const up = () => { btnBits &= ~bit; b.classList.remove('on'); upd(); };
    b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up);
  });
})();

/* ================= PĘTLA ================= */
let last = performance.now(), fr = 0;
function loop(now) {
  const dt = Math.min(100, now - last); last = now; fr++;
  try {
    if (A.game) { A.game.frame(dt); A.game.draw(); }
    else { attractFrame(dt); if (fr % 2 === 0) animPortraits(fr >> 1); }
  } catch (e) { console.error(e); }
  requestAnimationFrame(loop);
}
if (document.fonts && document.fonts.load) document.fonts.load('16px "Press Start 2P"').catch(() => {});
menu();
requestAnimationFrame(loop);
window.SB = { A, NET, keys, get game() { return A.game; } };
