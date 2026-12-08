// Podstawowe minigry. Każda: {id, name, icon, cat, goal, desc, ctrl, time (s), min, max, team?, shared?, play(ctx), resolve?}
//  - goal: jedno zdanie "co robić" (pokazywane na karcie zasad i w górnej belce)
//  - desc: pełne zasady + punktacja, ctrl: sterowanie, cat: klucz z CATS
// Wynik: ctx.score(liczba, etykieta) — WIĘKSZA liczba = lepiej.
// Wszyscy gracze dostają ten sam seed => te same plansze/pytania.
import { h, ri, pick, shuffle, clamp, norm } from './util.js';
import { flash, shake, pop, hud, legend, numpad } from './ui.js';
import { sfx } from './sfx.js';
import { WORDS, QUIZ } from './data.js';
import { register } from './games-extra.js';
import { registerNew } from './games-new.js';

export const CATS = {
  szybkosc: { icon: '⚡', name: 'Refleks', desc: 'szybkość reakcji i klikania' },
  zrecznosc: { icon: '🕹️', name: 'Zręczność', desc: 'gry zręcznościowe i celowanie' },
  logika: { icon: '🧩', name: 'Łamigłówki', desc: 'logiczne myślenie' },
  pamiec: { icon: '👁️', name: 'Pamięć i oko', desc: 'zapamiętywanie i spostrzegawczość' },
  wiedza: { icon: '📚', name: 'Wiedza i liczby', desc: 'quizy, rachunki i słowa' },
  wspolne: { icon: '👥', name: 'Wspólne', desc: 'jedna plansza dla wszystkich — rywalizacja na żywo' },
};

export const GAMES = [];
const def = (g) => GAMES.push({ min: 1, max: 8, time: 30, cat: 'szybkosc', ...g });
const kbd = (k) => h('span', { class: 'kbd' }, k);
const MEMO = ['🍕', '🚀', '🐸', '🎸', '⚽', '🌈', '🍩', '🦄', '🐙', '🎈', '🍉', '👑', '🐝', '🎲', '🌵', '🍄'];
const ODD = [['😀', '😃'], ['🐶', '🐱'], ['🍎', '🍅'], ['🌲', '🌳'], ['😺', '😸'], ['🍊', '🍑'], ['🐭', '🐹'], ['🌙', '🌛'], ['🍩', '🍪'], ['🙂', '🙃'], ['🐻', '🐼'], ['🌷', '🌹'], ['⚽', '🏀'], ['🚗', '🚕']];

/* 1 */ def({
  id: 'klik', name: 'Klikomania', icon: '👆', time: 10, cat: 'szybkosc',
  goal: 'Klikaj w przycisk jak najszybciej!',
  desc: 'Liczy się każde kliknięcie w ciągu 10 sekund. Najwięcej kliknięć wygrywa.',
  ctrl: '👆 klik / stuknięcie w przycisk · ⌨️ spacja (każde osobne wciśnięcie)',
  play(c) {
    let n = 0; const t0 = performance.now();
    const num = h('div', { class: 'big-num' }, '0');
    const hd = hud({ cps: '⚡ 0.0 klik/s' });
    const btn = h('button', { class: 'mega-btn' }, 'KLIK!');
    const hit = () => {
      if (!c.alive) return;
      n++; num.textContent = n; c.score(n, `${n} kliknięć`); sfx('tap');
      btn.classList.remove('pop'); void btn.offsetWidth; btn.classList.add('pop');
      if (n % 10 === 0) pop(num, `${n}!`, 'gold');
    };
    c.on(btn, 'pointerdown', (e) => { e.preventDefault(); hit(); });
    c.keys((k) => { if (k === 'space' || k === 'enter') hit(); });
    c.every(() => hd.set('cps', `⚡ ${(n / Math.max(0.5, (performance.now() - t0) / 1000)).toFixed(1)} klik/s`), 250);
    c.el.append(h('div', { class: 'col center' }, hd.el, num, btn));
    c.score(0, '0 kliknięć');
  },
});

/* 2 */ def({
  id: 'refleks', name: 'Refleks', icon: '⚡', time: 30, cat: 'szybkosc',
  goal: 'Kliknij, gdy pole zrobi się ZIELONE!',
  desc: '5 prób. Czekaj na czerwonym, klikaj na zielonym. Liczy się średni czas reakcji — im mniej ms, tym lepiej. Klik za wcześnie (falstart) = 1000 ms.',
  ctrl: '👆 klik w duże pole · ⌨️ spacja',
  play(c) {
    const T = 5, times = []; let st = 'idle', goAt = 0, tm = null;
    const hd = hud(Object.fromEntries(Array.from({ length: T }, (_, i) => [i, `#${i + 1} —`])));
    const pad = h('div', { class: 'reflex-pad' }, 'Przygotuj się…');
    c.el.append(h('div', { class: 'col center' }, hd.el, pad));
    const report = () => {
      const done = times.reduce((a, b) => a + b, 0);
      const avg = Math.round((done + (T - times.length) * 1000) / T);
      c.score(-avg, times.length === T ? `śr. ${avg} ms` : `${Math.round(done / times.length)} ms (${times.length}/${T})`);
    };
    const next = () => {
      if (times.length >= T) { report(); c.done(); return; }
      hd.set(times.length, `#${times.length + 1} …`, 'gold');
      st = 'wait'; pad.className = 'reflex-pad wait'; pad.textContent = 'Czekaj na zielone…';
      tm = c.after(() => { st = 'go'; goAt = performance.now(); pad.className = 'reflex-pad go'; pad.textContent = 'KLIK!'; sfx('go'); }, 900 + c.rng() * 2600);
    };
    const tap = () => {
      if (st === 'wait') {
        clearTimeout(tm); st = 'idle'; hd.set(times.length, `#${times.length + 1} falstart`, 'warn'); times.push(1000);
        pad.className = 'reflex-pad bad'; pad.textContent = 'Falstart! +1000 ms'; sfx('bad'); report(); c.after(next, 1100);
      } else if (st === 'go') {
        const rt = Math.round(performance.now() - goAt); st = 'idle';
        hd.set(times.length, `#${times.length + 1} ${rt} ms`, rt < 300 ? 'good' : ''); times.push(rt);
        pad.className = 'reflex-pad'; pad.textContent = `${rt} ms`; sfx('ok'); report(); c.after(next, 1000);
      }
    };
    c.on(pad, 'pointerdown', (e) => { e.preventDefault(); tap(); });
    c.keys((k) => { if (k === 'space' || k === 'enter') tap(); });
    c.after(next, 700);
  },
});

/* 3 */ def({
  id: 'matma', name: 'Matematyk', icon: '🧮', time: 30, cat: 'wiedza',
  goal: 'Rozwiązuj działania jak najszybciej.',
  desc: 'Wybierz poprawny wynik spośród 4. Dobra odpowiedź +1, zła −1.',
  ctrl: '👆 klik w odpowiedź · ⌨️ klawisze 1–4',
  play(c) {
    let pts = 0, streak = 0, ans = 0, vals = [];
    const hd = hud({ pts: '0 pkt', st: '🔥 0' });
    const q = h('div', { class: 'big-q' }); const opts = h('div', { class: 'grid2' }); const fb = h('div', { class: 'fb' });
    c.el.append(h('div', { class: 'col center' }, hd.el, q, opts, fb));
    const answer = (v, btn) => {
      if (!c.alive) return;
      if (v === ans) { pts++; streak++; flash(fb, '✔ dobrze', 'ok'); pop(btn, '+1', 'ok'); } else { pts--; streak = 0; flash(fb, `✘ było ${ans}`, 'bad'); pop(btn, '−1', 'bad'); }
      c.score(pts, `${pts} pkt`); hd.set('pts', `${pts} pkt`); hd.set('st', `🔥 ${streak}`, streak >= 5 ? 'gold' : ''); gen();
    };
    const gen = () => {
      const r = c.rng; const op = pick(r, ['+', '−', '×']); let a, b;
      if (op === '+') { a = ri(r, 5, 60); b = ri(r, 5, 60); ans = a + b; }
      else if (op === '−') { a = ri(r, 20, 99); b = ri(r, 1, a); ans = a - b; }
      else { a = ri(r, 2, 12); b = ri(r, 2, 12); ans = a * b; }
      const set = new Set([ans]);
      while (set.size < 4) { const d = ans + ri(r, -10, 10); if (d >= 0) set.add(d); }
      q.textContent = `${a} ${op} ${b} = ?`; vals = shuffle(r, [...set]);
      opts.replaceChildren(...vals.map((v, i) => h('button', { class: 'opt', onpointerdown: (e) => { e.preventDefault(); answer(v, e.currentTarget); } }, String(v), kbd(i + 1))));
    };
    c.on(window, 'keydown', (e) => { const i = +e.key - 1; if (i >= 0 && i < 4) answer(vals[i], opts.children[i]); });
    gen(); c.score(0, '0 pkt');
  },
});

/* 4 */ const COLS = [['CZERWONY', '#ff4d6d'], ['NIEBIESKI', '#4dabf7'], ['ZIELONY', '#51cf66'], ['ŻÓŁTY', '#ffd43b'], ['FIOLETOWY', '#cc5de8']];
def({
  id: 'stroop', name: 'Kolorowy mętlik', icon: '🎨', time: 30, cat: 'szybkosc',
  goal: 'Wybierz KOLOR liter, a nie znaczenie słowa!',
  desc: 'Słowo „ZIELONY” napisane na czerwono → klikasz CZERWONY. Dobrze +1, źle −1.',
  ctrl: '👆 klik w nazwę koloru · ⌨️ klawisze 1–5',
  play(c) {
    let pts = 0, ink = 0;
    const hd = hud({ pts: '0 pkt' });
    const word = h('div', { class: 'stroop-word' }); const fb = h('div', { class: 'fb' });
    const answer = (i) => {
      if (!c.alive) return;
      if (i === ink) { pts++; flash(fb, '✔', 'ok'); } else { pts--; flash(fb, `✘ to był ${COLS[ink][0]}`, 'bad'); shake(word, false); }
      c.score(pts, `${pts} pkt`); hd.set('pts', `${pts} pkt`); gen();
    };
    const opts = h('div', { class: 'opts' }, ...COLS.map((col, i) => h('button', { class: 'opt', onpointerdown: (e) => { e.preventDefault(); answer(i); } }, col[0], kbd(i + 1))));
    const gen = () => {
      const w = ri(c.rng, 0, COLS.length - 1); ink = ri(c.rng, 0, COLS.length - 2); if (ink >= w) ink++;
      word.textContent = COLS[w][0]; word.style.color = COLS[ink][1];
    };
    c.on(window, 'keydown', (e) => { const i = +e.key - 1; if (i >= 0 && i < COLS.length) answer(i); });
    c.el.append(h('div', { class: 'col center' }, hd.el, h('div', { class: 'muted' }, 'Jakim kolorem jest napisane to słowo?'), word, opts, fb));
    gen(); c.score(0, '0 pkt');
  },
});

/* 5 */ def({
  id: 'simon', name: 'Powtórz za mną', icon: '🔴', time: 45, cat: 'pamiec',
  goal: 'Zapamiętaj sekwencję świateł i powtórz ją.',
  desc: 'Pola zapalają się po kolei — potem klikasz je w tej samej kolejności. Każdy poziom dodaje jedno światło. Pierwszy błąd kończy grę. Wynik = najwyższy ukończony poziom.',
  ctrl: '👆 klik w kolorowe pola · ⌨️ klawisze 1–4',
  play(c) {
    const cols = ['#ff4d6d', '#4dabf7', '#51cf66', '#ffd43b']; const seq = []; let idx = 0, lock = true, lvl = 0;
    const hd = hud({ lvl: 'Poziom 0', st: '👀 Patrz…' });
    const press = (i) => {
      if (lock || !c.alive) return;
      lit(i, 200);
      if (seq[idx] !== i) { lock = true; hd.set('st', `❌ Błąd! Wynik: poziom ${lvl}`, 'warn'); sfx('bad'); shake(board, false); c.after(() => c.done(), 1100); return; }
      idx++; hd.set('st', `👉 ${idx}/${seq.length}`);
      if (idx === seq.length) { lvl++; c.score(lvl, `Poziom ${lvl}`); hd.set('lvl', `Poziom ${lvl}`); hd.bump('lvl'); lock = true; c.after(() => sfx('ok'), 150); c.after(show, 750); }
    };
    const pads = cols.map((col, i) => h('button', { class: 'simon-pad', style: { background: col }, onpointerdown: (e) => { e.preventDefault(); press(i); } }, kbd(i + 1)));
    const board = h('div', { class: 'simon' }, ...pads);
    const lit = (i, ms) => { pads[i].classList.add('lit'); sfx('note' + [0, 2, 4, 7][i]); c.after(() => pads[i].classList.remove('lit'), ms); };
    const show = () => {
      lock = true; hd.set('st', `👀 Patrz… (${seq.length + 1} świateł)`, ''); seq.push(ri(c.rng, 0, 3));
      const gap = Math.max(380, 560 - seq.length * 15);
      seq.forEach((v, k) => c.after(() => lit(v, gap * 0.7), 600 + k * gap));
      c.after(() => { lock = false; idx = 0; hd.set('st', `👉 Twoja kolej! 0/${seq.length}`, 'gold'); }, 600 + seq.length * gap);
    };
    c.on(window, 'keydown', (e) => { const i = +e.key - 1; if (i >= 0 && i < 4) press(i); });
    c.el.append(h('div', { class: 'col center' }, hd.el, board));
    c.score(0, 'Poziom 0'); show();
  },
});

/* 6 */ def({
  id: 'celownik', name: 'Snajper', icon: '🎯', time: 25, cat: 'zrecznosc',
  goal: 'Trafiaj w tarcze, zanim znikną!',
  desc: 'Tarcza kurczy się i znika. Szybkie trafienie +3, średnie +2, późne +1. Strzał w puste tło = −1. Tarcze są coraz mniejsze.',
  ctrl: '🖱️ klik / 👆 stuknięcie w tarczę',
  play(c) {
    let pts = 0, hits = 0, n = 0, spawnT = 0, life = 1800, cur = null;
    const hd = hud({ pts: '0 pkt', hits: '🎯 0' });
    const area = h('div', { class: 'arena range' });
    const t = h('div', { class: 'target2' }); area.append(t);
    const next = () => {
      n++; life = Math.max(900, 1800 - n * 30);
      cur = { x: ri(c.rng, 8, 92), y: ri(c.rng, 10, 90), s: Math.max(44, 92 - n * 1.6) };
      t.style.left = cur.x + '%'; t.style.top = cur.y + '%'; t.style.width = t.style.height = cur.s + 'px';
      spawnT = performance.now(); t.style.display = '';
    };
    const report = () => { c.score(pts, `${pts} pkt · ${hits} trafień`); hd.set('pts', `${pts} pkt`); hd.set('hits', `🎯 ${hits}`); };
    c.on(t, 'pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation(); if (!c.alive) return;
      const f = (performance.now() - spawnT) / life; const p = f < 0.33 ? 3 : f < 0.66 ? 2 : 1;
      pts += p; hits++; pop(t, `+${p}`, p === 3 ? 'gold' : 'ok'); sfx(p === 3 ? 'coin' : 'ok'); report(); next();
    });
    c.on(area, 'pointerdown', (e) => { if (!c.alive) return; pts--; pop({ x: e.clientX, y: e.clientY }, '−1', 'bad'); sfx('bad'); report(); });
    c.loop(() => {
      const f = (performance.now() - spawnT) / life;
      if (f >= 1) { pop(t, 'pudło', 'info'); next(); return; }
      t.style.transform = `translate(-50%,-50%) scale(${1 - f * 0.55})`;
      t.style.opacity = f > 0.66 ? 0.65 : 1;
    });
    c.el.append(h('div', { class: 'col center' }, hd.el, area, legend([['⚡', 'szybko +3'], ['⏳', 'później +2 / +1'], ['❌', 'pudło w tło −1', 'bad']])));
    next(); report();
  },
});

/* 7 */ def({
  id: 'liczenie', name: 'Rachmistrz', icon: '🍎', time: 40, cat: 'pamiec',
  goal: 'Policz same JABŁKA 🍎 (bez pomidorów!).',
  desc: 'Owoce pokazują się na 2 sekundy. Potem wpisz, ile było jabłek. 5 rund: idealnie +10 pkt, każda pomyłka o 1 to −3 pkt.',
  ctrl: '👆 klawiatura na ekranie · ⌨️ cyfry + Enter',
  play(c) {
    const R = 5; let r = 0, total = 0, n = 0;
    const hd = hud({ r: `Runda 1/${R}`, pts: '0 pkt' });
    const area = h('div', { class: 'arena small-arena' }); const bar = h('div', { class: 'mem-bar' }, h('div'));
    const np = numpad(c, { maxLen: 2, hint: 'ile jabłek?', onSubmit: (v) => submit(+v) });
    c.el.append(h('div', { class: 'col center' }, hd.el, area, bar, np.el));
    const submit = (v) => {
      if (!c.alive) return; np.enable(false);
      const d = Math.abs(v - n); const p = Math.max(0, 10 - d * 3); total += p; c.score(total, `${total} pkt`); hd.set('pts', `${total} pkt`);
      area.replaceChildren(h('div', { class: 'arena-msg' }, d === 0 ? `🎯 Idealnie! Było ${n} 🍎  +10` : `Było ${n} 🍎, wpisano ${v}  +${p}`));
      sfx(d === 0 ? 'win' : p > 0 ? 'ok' : 'bad');
      c.after(round, 1500);
    };
    const round = () => {
      if (r >= R) { c.done(); return; }
      r++; np.clear(); np.enable(false); hd.set('r', `Runda ${r}/${R}`);
      n = ri(c.rng, 5, 15); const m = ri(c.rng, 3, 9);
      area.replaceChildren();
      const items = shuffle(c.rng, [...Array(n).fill('🍎'), ...Array(m).fill('🍅')]);
      const cells = shuffle(c.rng, Array.from({ length: 30 }, (_, i) => i));
      items.forEach((e, k) => {
        const cell = cells[k]; const x = ((cell % 6) + 0.5) / 6 * 100 + ri(c.rng, -4, 4); const y = (Math.floor(cell / 6) + 0.5) / 5 * 100 + ri(c.rng, -5, 5);
        area.append(h('span', { class: 'item', style: { left: x + '%', top: y + '%' } }, e));
      });
      const fill = bar.firstChild; fill.style.transition = 'none'; fill.style.width = '100%'; void fill.offsetWidth;
      fill.style.transition = 'width 2000ms linear'; fill.style.width = '0%';
      c.after(() => { area.replaceChildren(h('div', { class: 'arena-msg' }, 'Ile było jabłek 🍎?')); np.enable(true); }, 2000);
    };
    c.score(0, '0 pkt'); round();
  },
});

/* 8 */ def({
  id: 'pisanie', name: 'Szybkie palce', icon: '⌨️', time: 30, cat: 'wiedza',
  goal: 'Przepisuj słowa najszybciej, jak umiesz.',
  desc: 'Wpisz pokazane słowo — zalicza się samo, bez Entera. Polskie znaki nie są wymagane (zolw = żółw). Każde słowo +1.',
  ctrl: '⌨️ klawiatura (na telefonie wyskoczy sama)',
  play(c) {
    let pts = 0, i = 0; const list = shuffle(c.rng, WORDS);
    const hd = hud({ pts: '0 słów' });
    const w = h('div', { class: 'big-q type-word' }); const nx = h('div', { class: 'muted small' });
    const inp = h('input', { class: 'inp wide', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', placeholder: 'pisz tutaj…' });
    const word = () => list[i % list.length];
    const show = () => {
      const target = word(), typed = norm(inp.value), tn = norm(target);
      let k = 0; while (k < typed.length && k < tn.length && typed[k] === tn[k]) k++;
      const wrong = typed.length > k;
      w.replaceChildren(h('span', { class: 'typed' }, target.slice(0, k)), h('span', { class: wrong ? 'typo' : '' }, target.slice(k)));
      inp.classList.toggle('bad', wrong);
      nx.textContent = `następne: ${list[(i + 1) % list.length]}`;
    };
    c.on(inp, 'input', () => {
      if (norm(inp.value) === norm(word())) { pts++; i++; inp.value = ''; c.score(pts, `${pts} słów`); hd.set('pts', `${pts} słów`); sfx('ok'); pop(w, '+1', 'ok'); }
      else sfx('tap');
      show();
    });
    c.el.append(h('div', { class: 'col center' }, hd.el, w, inp, nx));
    show(); c.score(0, '0 słów'); setTimeout(() => inp.focus(), 50);
  },
});

/* 9 */ def({
  id: 'memo', name: 'Memory', icon: '🃏', time: 45, cat: 'pamiec',
  goal: 'Znajdź wszystkie 8 par kart.',
  desc: 'Odkrywaj po dwie karty. Para zostaje odkryta (+10), inne się zakrywają. Za ukończenie wszystkich par: +80 i bonus za pozostały czas.',
  ctrl: '👆 klik w karty',
  play(c) {
    const em = shuffle(c.rng, MEMO).slice(0, 8); const deck = shuffle(c.rng, [...em, ...em]);
    let open = [], pairs = 0, lock = false, moves = 0;
    const hd = hud({ p: '0/8 par', m: 'ruchy: 0' });
    const flip = (i) => {
      if (lock || !c.alive) return;
      const cd = cards[i]; if (cd.classList.contains('up')) return;
      cd.classList.add('up'); open.push(i); sfx('flip');
      if (open.length < 2) return;
      const [a, b] = open; open = []; moves++; hd.set('m', `ruchy: ${moves}`);
      if (deck[a] === deck[b]) {
        cards[a].classList.add('done'); cards[b].classList.add('done'); pairs++; sfx('ok'); pop(cards[b], '+10', 'ok');
        hd.set('p', `${pairs}/8 par`); hd.bump('p');
        if (pairs === 8) { const bonus = Math.ceil(c.timeLeft() / 1000); c.score(80 + bonus, `8/8 par +${bonus} bonus`); sfx('win'); c.after(() => c.done(), 600); }
        else c.score(pairs * 10, `${pairs}/8 par`);
      } else {
        lock = true; cards[a].classList.add('miss'); cards[b].classList.add('miss');
        c.after(() => { [a, b].forEach((k) => cards[k].classList.remove('up', 'miss')); lock = false; }, 700);
      }
    };
    const cards = deck.map((e, i) => h('button', { class: 'mcard', onpointerdown: (ev) => { ev.preventDefault(); flip(i); } }, h('span', {}, e)));
    c.el.append(h('div', { class: 'col center' }, hd.el, h('div', { class: 'memo' }, ...cards))); c.score(0, '0/8 par');
  },
});

/* 10 */ def({
  id: 'odmieniec', name: 'Znajdź intruza', icon: '🔍', time: 30, cat: 'pamiec',
  goal: 'Znajdź jeden symbol, który jest inny niż reszta.',
  desc: 'Każde trafienie +1 i większa plansza. Pomyłka = 1 s blokady.',
  ctrl: '👆 klik w inny symbol',
  play(c) {
    let lvl = 0, lock = false;
    const hd = hud({ l: '0 znalezionych' });
    const fb = h('div', { class: 'fb' });
    const grid = h('div', { class: 'odd-grid' });
    const choose = (ok, el) => {
      if (lock || !c.alive) return;
      if (ok) { lvl++; c.score(lvl, `${lvl} znalezionych`); hd.set('l', `${lvl} znalezionych`); sfx('ok'); pop(el, '+1', 'ok'); gen(); }
      else {
        lock = true; shake(grid); flash(fb, 'Pudło! 1 s kary', 'bad', false); el.classList.add('wrong');
        c.after(() => { lock = false; fb.textContent = ''; }, 1000);
      }
    };
    const gen = () => {
      const n = Math.min(3 + Math.floor(lvl / 2), 7); let [a, b] = pick(c.rng, ODD); if (c.rng() < 0.5) [a, b] = [b, a];
      const odd = ri(c.rng, 0, n * n - 1);
      grid.style.gridTemplateColumns = `repeat(${n},1fr)`; grid.style.fontSize = `calc(min(86vw, 50vh) / ${n} * 0.55)`;
      grid.replaceChildren(...Array.from({ length: n * n }, (_, i) => h('button', { class: 'odd-cell', onpointerdown: (e) => { e.preventDefault(); choose(i === odd, e.currentTarget); } }, i === odd ? b : a)));
    };
    c.el.append(h('div', { class: 'col center' }, hd.el, grid, fb));
    gen(); c.score(0, '0 znalezionych');
  },
});

/* 11 */ def({
  id: 'stoper', name: 'Wyczucie czasu', icon: '⏱️', time: 40, cat: 'szybkosc',
  goal: 'Zatrzymaj stoper dokładnie na 5,000 s.',
  desc: 'Po 1,5 s cyfry znikają — odliczaj w głowie! 3 próby, wygrywa najmniejsza średnia odchyłka od 5 s.',
  ctrl: '👆 przycisk START/STOP · ⌨️ spacja',
  play(c) {
    const diffs = []; let st = 'idle', t0 = 0;
    const hd = hud({ 0: '#1 —', 1: '#2 —', 2: '#3 —' });
    const disp = h('div', { class: 'big-num mono stopwatch' }, '0.000');
    const info = h('div', { class: 'muted' }, 'Wciśnij START i zatrzymaj na 5.000 s');
    const report = () => {
      const sum = diffs.reduce((a, b) => a + b, 0);
      c.score(-Math.round((sum + (3 - diffs.length) * 5000) / 3), `śr. odchyłka ${Math.round(sum / diffs.length)} ms`);
    };
    const act = () => {
      if (!c.alive) return;
      if (st === 'idle') { st = 'run'; t0 = performance.now(); btn.textContent = 'STOP'; sfx('tap'); disp.classList.remove('done'); }
      else if (st === 'run') {
        const el = performance.now() - t0; const d = Math.round(Math.abs(el - 5000)); diffs.push(d); st = 'pause';
        hd.set(diffs.length - 1, `#${diffs.length} ±${d} ms`, d < 100 ? 'good' : d > 500 ? 'warn' : '');
        disp.textContent = (el / 1000).toFixed(3); disp.classList.add('done');
        info.textContent = d < 50 ? `🎯 Rewelacja! Odchyłka ${d} ms` : `Odchyłka: ${d} ms ${el < 5000 ? '(za wcześnie)' : '(za późno)'}`;
        sfx(d < 100 ? 'win' : d < 400 ? 'ok' : 'bad'); report(); btn.textContent = '…';
        c.after(() => {
          if (diffs.length >= 3) { c.done(); return; }
          st = 'idle'; btn.textContent = 'START'; disp.textContent = '0.000'; info.textContent = `Próba ${diffs.length + 1}/3 — cel: 5.000 s`;
        }, 1600);
      }
    };
    const btn = h('button', { class: 'mega-btn small', onpointerdown: (e) => { e.preventDefault(); act(); } }, 'START');
    c.loop(() => { if (st === 'run') { const el = performance.now() - t0; disp.textContent = el < 1500 ? (el / 1000).toFixed(3) : '?.???'; } });
    c.keys((k) => { if (k === 'space' || k === 'enter') act(); });
    c.el.append(h('div', { class: 'col center' }, hd.el, info, disp, btn));
  },
});

/* 12 */ const AR = { up: '⬆️', down: '⬇️', left: '⬅️', right: '➡️' }; const DIRS = ['up', 'down', 'left', 'right'];
def({
  id: 'strzalki', name: 'Strzałkowy szał', icon: '⬆️', time: 25, cat: 'szybkosc',
  goal: 'Wciskaj strzałki w pokazanej kolejności.',
  desc: 'Cała sekwencja = +1. Pomyłka cofa na początek sekwencji. Sekwencje są coraz dłuższe.',
  ctrl: '⌨️ strzałki / WASD · 👆 przyciski na ekranie',
  play(c) {
    let pts = 0, seq = [], pos = 0; const row = h('div', { class: 'arrows' });
    const hd = hud({ p: '0 sekwencji' });
    const render = () => row.replaceChildren(...seq.map((d, i) => h('span', { class: 'arrow' + (i < pos ? ' ok' : i === pos ? ' cur' : '') }, AR[d])));
    const gen = () => { const len = Math.min(4 + Math.floor(pts / 3), 8); seq = Array.from({ length: len }, () => pick(c.rng, DIRS)); pos = 0; render(); };
    const press = (d) => {
      if (!c.alive) return;
      if (seq[pos] === d) {
        pos++; sfx('tap');
        if (pos === seq.length) { pts++; c.score(pts, `${pts} sekwencji`); hd.set('p', `${pts} sekwencji`); sfx('ok'); pop(row, '+1', 'ok'); gen(); } else render();
      } else { pos = 0; render(); shake(row); }
    };
    c.keys((k) => { if (DIRS.includes(k)) press(k); });
    c.el.append(h('div', { class: 'col center' }, hd.el, row, c.dpad(press)));
    gen(); c.score(0, '0 sekwencji');
  },
});

/* 13 */ def({
  id: 'wyzejnizej', name: 'Wyżej czy niżej?', icon: '↕️', time: 30, cat: 'szybkosc',
  goal: 'Zgadnij, czy następna liczba (1–100) będzie wyższa, czy niższa.',
  desc: 'Trafienie +1, pudło −1. Ta sama liczba liczy się jako trafienie. Wskazówka: przy 20 raczej „wyżej”, przy 80 raczej „niżej”.',
  ctrl: '👆 przyciski · ⌨️ ↑ / ↓',
  play(c) {
    let cur = ri(c.rng, 1, 100), pts = 0, streak = 0;
    const hd = hud({ pts: '0 pkt', st: '🔥 0' });
    const num = h('div', { class: 'big-num' }, cur); const fb = h('div', { class: 'fb' }, '');
    const guess = (up) => {
      if (!c.alive) return;
      const nx = ri(c.rng, 1, 100); const ok = nx === cur || (up ? nx > cur : nx < cur);
      if (ok) { pts++; streak++; } else { pts--; streak = 0; }
      flash(fb, `${cur} → ${nx} ${ok ? '✔' : '✘'}`, ok ? 'ok' : 'bad');
      pop(num, ok ? '+1' : '−1', ok ? 'ok' : 'bad');
      cur = nx; num.textContent = cur; c.score(pts, `${pts} pkt`);
      hd.set('pts', `${pts} pkt`); hd.set('st', `🔥 ${streak}`, streak >= 4 ? 'gold' : '');
    };
    c.keys((k) => { if (k === 'up') guess(true); if (k === 'down') guess(false); });
    c.el.append(h('div', { class: 'col center' }, hd.el, h('div', { class: 'muted' }, 'Następna liczba będzie…'), num, fb, h('div', { class: 'row center' },
      h('button', { class: 'btn big', onpointerdown: (e) => { e.preventDefault(); guess(true); } }, '⬆ Wyżej', kbd('↑')),
      h('button', { class: 'btn big', onpointerdown: (e) => { e.preventDefault(); guess(false); } }, '⬇ Niżej', kbd('↓')))));
    c.score(0, '0 pkt');
  },
});

/* 14 */ def({
  id: 'kolejnosc', name: 'Po kolei', icon: '🔢', time: 40, cat: 'szybkosc',
  goal: 'Klikaj liczby od 1 do 16 po kolei.',
  desc: 'Jak najszybciej znajdź i kliknij 1, 2, 3… aż do 16. Wynik = czas ukończenia (albo ile liczb zdążysz).',
  ctrl: '👆 klik w liczby',
  play(c) {
    const nums = shuffle(c.rng, Array.from({ length: 16 }, (_, i) => i + 1)); let next = 1; const t0 = performance.now();
    const hd = hud({ n: 'Szukaj: 1' });
    const grid = h('div', { class: 'num-grid' }, ...nums.map((n) => {
      const b = h('button', { class: 'num-cell' }, n);
      c.on(b, 'pointerdown', (e) => {
        e.preventDefault(); if (!c.alive) return;
        if (n === next) {
          b.classList.add('done'); next++; sfx('tap');
          if (next > 16) { const t = (performance.now() - t0) / 1000; c.score(1000 - Math.round(t * 10), `${t.toFixed(1)} s`); hd.set('n', `✔ ${t.toFixed(1)} s`, 'good'); sfx('win'); c.after(() => c.done(), 500); }
          else { c.score((next - 1) * 10, `${next - 1}/16`); hd.set('n', `Szukaj: ${next}`); }
        } else if (n > next) { b.classList.add('bad'); sfx('bad'); c.after(() => b.classList.remove('bad'), 300); }
      });
      return b;
    }));
    c.el.append(h('div', { class: 'col center' }, hd.el, grid)); c.score(0, '0/16');
  },
});

/* 15 */ def({
  id: 'balon', name: 'Balonowe ryzyko', icon: '🎈', time: 40, cat: 'szybkosc',
  goal: 'Pompuj balon i zbierz punkty, zanim pęknie!',
  desc: '5 balonów. Każde pompnięcie dodaje +1 do puli balonu. „Zbierz” dopisuje pulę do wyniku. Jeśli balon pęknie — pula przepada. Każdy balon pęka w innym momencie (3–22 pompnięć).',
  ctrl: '👆 przyciski · ⌨️ spacja/↑ = pompuj, Enter/↓ = zbierz',
  play(c) {
    const N = 5; const th = Array.from({ length: N }, () => ri(c.rng, 3, 22)); let b = 0, pumps = 0, total = 0, lock = false;
    const hd = hud({ b: `Balon 1/${N}`, bank: '💰 0 pkt' });
    const hist = h('div', { class: 'hud' });
    const bal = h('div', { class: 'balloon' }, '🎈'); const pot = h('div', { class: 'big-num small' });
    const upd = () => {
      hd.set('b', `Balon ${Math.min(b + 1, N)}/${N}`); hd.set('bank', `💰 ${total} pkt`);
      pot.textContent = `pula: +${pumps}`;
      bal.style.transform = `scale(${Math.min(2.6, 1 + pumps * 0.08)})`;
      bal.style.filter = `hue-rotate(${-pumps * 4}deg) saturate(${1 + pumps * 0.05})`;
    };
    const nextB = () => { b++; pumps = 0; lock = false; if (b >= N) { c.done(); return; } bal.textContent = '🎈'; upd(); };
    const pump = () => {
      if (lock || !c.alive) return; pumps++;
      if (pumps >= th[b]) {
        lock = true; bal.textContent = '💥'; bal.style.transform = 'scale(1.6)'; pot.textContent = `BUM! przepadło +${pumps - 1}`; sfx('boom');
        hist.append(h('span', { class: 'hud-chip warn' }, '💥 0')); c.after(nextB, 1000);
      } else { sfx('pop'); upd(); }
    };
    const cash = () => {
      if (lock || !c.alive || pumps === 0) return; lock = true; total += pumps; c.score(total, `${total} pkt`);
      pot.textContent = `Zebrano +${pumps}!`; sfx('coin'); pop(pot, `+${pumps}`, 'gold');
      hist.append(h('span', { class: 'hud-chip good' }, `✔ +${pumps}`)); hd.set('bank', `💰 ${total} pkt`); c.after(nextB, 800);
    };
    c.keys((k) => { if (k === 'space' || k === 'up') pump(); if (k === 'enter' || k === 'down') cash(); });
    c.el.append(h('div', { class: 'col center' }, hd.el, h('div', { class: 'balloon-box' }, bal), pot, h('div', { class: 'row center' },
      h('button', { class: 'btn big', onpointerdown: (e) => { e.preventDefault(); pump(); } }, '💨 Pompuj', kbd('␣')),
      h('button', { class: 'btn big primary', onpointerdown: (e) => { e.preventDefault(); cash(); } }, '💰 Zbierz', kbd('⏎'))), hist));
    upd(); c.score(0, '0 pkt');
  },
});

/* 16 */ def({
  id: 'flappy', name: 'Fruwający ptak', icon: '🐤', time: 30, cat: 'zrecznosc',
  goal: 'Przelatuj przez szczeliny między rurami.',
  desc: 'Każde stuknięcie to podfrunięcie w górę. Każda minięta rura +1. Uderzenie nie kończy gry — ptak wraca na środek z chwilą nietykalności.',
  ctrl: '👆 klik/stuknięcie w planszę · ⌨️ spacja / ↑',
  play(c) {
    const W = 360, H = 540, GAP = 150, BX = 80, GROUND = H - 40; const [cv, g] = c.canvas(W, H); c.el.append(cv);
    let y = H / 2, vy = -250, passed = 0, inv = 0, t = 0, nextSpawn = 1.2, scroll = 0; const pipes = [];
    const clouds = Array.from({ length: 5 }, (_, i) => ({ x: i * 90 + ri(c.rng, 0, 50), y: ri(c.rng, 30, 220), s: 0.6 + c.rng() * 0.6 }));
    const flap = () => { if (!c.alive) return; vy = -380; sfx('whoosh'); };
    c.on(cv, 'pointerdown', (e) => { e.preventDefault(); flap(); }); c.keys((k) => { if (k === 'space' || k === 'up') flap(); });
    c.loop((dt) => {
      t += dt; scroll += 150 * dt; vy += 1300 * dt; y += vy * dt; inv = Math.max(0, inv - dt);
      if (t >= nextSpawn) { nextSpawn += 1.45; pipes.push({ x: W + 30, gy: ri(c.rng, 110, GROUND - 100), done: false, dead: false }); }
      for (const p of pipes) {
        p.x -= 150 * dt;
        if (!p.done && !p.dead && p.x + 30 < BX - 12) { p.done = true; passed++; c.score(passed, `${passed} rur`); sfx('coin'); }
      }
      while (pipes.length && pipes[0].x < -60) pipes.shift();
      if (inv) y = clamp(y, 14, GROUND - 14);
      let hit = y < 12 || y > GROUND - 12;
      for (const p of pipes) if (!p.dead && BX + 12 > p.x - 30 && BX - 12 < p.x + 30 && (y - 12 < p.gy - GAP / 2 || y + 12 > p.gy + GAP / 2)) hit = true;
      if (hit && !inv) { inv = 1.5; y = H / 2; vy = -200; sfx('bad'); pipes.forEach((p) => { if (p.x < 260 && !p.done) p.dead = true; }); }
      // rysowanie
      const sky = g.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, '#5ec8ff'); sky.addColorStop(1, '#c8f0ff');
      g.fillStyle = sky; g.fillRect(0, 0, W, H);
      g.fillStyle = 'rgba(255,255,255,.8)';
      for (const cl of clouds) { const x = ((cl.x - scroll * 0.2 * cl.s) % (W + 120) + W + 120) % (W + 120) - 60; g.beginPath(); g.ellipse(x, cl.y, 34 * cl.s, 14 * cl.s, 0, 0, Math.PI * 2); g.ellipse(x + 18 * cl.s, cl.y - 8 * cl.s, 22 * cl.s, 12 * cl.s, 0, 0, Math.PI * 2); g.fill(); }
      for (const p of pipes) {
        const top = p.gy - GAP / 2, bot = p.gy + GAP / 2;
        const pg = g.createLinearGradient(p.x - 30, 0, p.x + 30, 0); pg.addColorStop(0, p.dead ? 'rgba(60,160,60,.3)' : '#2f9e44'); pg.addColorStop(0.5, p.dead ? 'rgba(120,220,120,.3)' : '#69db7c'); pg.addColorStop(1, p.dead ? 'rgba(60,160,60,.3)' : '#2b8a3e');
        g.fillStyle = pg; g.fillRect(p.x - 26, 0, 52, top); g.fillRect(p.x - 26, bot, 52, GROUND - bot);
        g.fillRect(p.x - 32, top - 18, 64, 18); g.fillRect(p.x - 32, bot, 64, 18);
      }
      g.fillStyle = '#d9a066'; g.fillRect(0, GROUND, W, H - GROUND);
      g.fillStyle = '#8ce99a'; g.fillRect(0, GROUND, W, 8);
      g.fillStyle = 'rgba(0,0,0,.08)'; for (let x = -(scroll % 24); x < W; x += 24) g.fillRect(x, GROUND + 14, 12, 4);
      if (!inv || Math.floor(t * 10) % 2) {
        g.save(); g.translate(BX, y); g.rotate(clamp(vy / 700, -0.5, 0.9));
        g.fillStyle = '#ffd43b'; g.beginPath(); g.arc(0, 0, 13, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#fab005'; g.beginPath(); g.ellipse(-4, 2 + Math.sin(t * 25) * 3, 7, 4, 0, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#fff'; g.beginPath(); g.arc(5, -4, 4, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#222'; g.beginPath(); g.arc(6, -4, 2, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#ff922b'; g.beginPath(); g.moveTo(11, -1); g.lineTo(19, 2); g.lineTo(11, 5); g.fill();
        g.restore();
      }
      g.fillStyle = '#fff'; g.strokeStyle = '#123'; g.lineWidth = 5; g.font = 'bold 40px sans-serif'; g.textAlign = 'center';
      g.strokeText(passed, W / 2, 60); g.fillText(passed, W / 2, 60);
      if (t < 1.5) { g.font = 'bold 18px sans-serif'; g.fillStyle = '#123'; g.fillText('Stukaj, by lecieć w górę!', W / 2, H / 2 + 60); }
    });
    c.score(0, '0 rur');
  },
});

/* 17 */ def({
  id: 'unik', name: 'Deszcz bloków', icon: '🧱', time: 30, cat: 'zrecznosc',
  goal: 'Unikaj spadających bloków jak najdłużej.',
  desc: 'Masz 3 życia. Bloki spadają coraz szybciej. Wynik = czas przetrwania (przy remisie liczy się liczba żyć).',
  ctrl: '⌨️ ← → / A D · 🖱️ ruch myszą · 👆 przeciąganie palcem',
  play(c) {
    const W = 360, H = 540, PY = H - 50; const [cv, g] = c.canvas(W, H); c.el.append(cv);
    let px = W / 2, tx = null, lives = 3, inv = 0, t = 0, spawn = 0.5, acc = 0, over = false; const blocks = []; const kd = {};
    c.on(window, 'keydown', (e) => { if (['ArrowLeft', 'ArrowRight', 'a', 'd', 'A', 'D'].includes(e.key)) { kd[e.key.toLowerCase()] = true; e.preventDefault(); } });
    c.on(window, 'keyup', (e) => { kd[e.key.toLowerCase()] = false; });
    c.on(cv, 'pointerdown', (e) => { tx = c.pos(e, cv).x; });
    c.on(cv, 'pointermove', (e) => { if (e.pointerType === 'mouse' || e.buttons) tx = c.pos(e, cv).x; });
    const sc = () => c.score(Math.round(t * 10) * 10 + lives, `${t.toFixed(1)} s · ${'❤'.repeat(lives) || '💀'}`);
    c.loop((dt) => {
      if (!over) {
        t += dt; inv = Math.max(0, inv - dt);
        const L = kd.arrowleft || kd.a, R = kd.arrowright || kd.d;
        if (L) { px -= 330 * dt; tx = null; } if (R) { px += 330 * dt; tx = null; }
        if (tx != null) px += Math.sign(tx - px) * Math.min(Math.abs(tx - px), 420 * dt);
        px = clamp(px, 18, W - 18);
        if (t >= spawn) {
          const lv = Math.min(t / 30, 1); spawn += 0.55 - 0.3 * lv;
          const w = ri(c.rng, 28, 80); blocks.push({ x: ri(c.rng, 0, W - w), y: -30, w, v: 170 + 200 * lv + ri(c.rng, 0, 60) });
        }
        for (let i = blocks.length - 1; i >= 0; i--) {
          const b = blocks[i]; b.y += b.v * dt;
          if (b.y > H) { blocks.splice(i, 1); continue; }
          if (!inv && b.y + 22 > PY - 15 && b.y < PY + 15 && b.x < px + 15 && b.x + b.w > px - 15) {
            lives--; inv = 1.2; blocks.splice(i, 1); sfx('bad');
            if (lives <= 0) { over = true; sc(); sfx('boom'); c.after(() => c.done(), 700); }
          }
        }
        acc += dt; if (acc > 0.25) { acc = 0; sc(); }
      }
      g.fillStyle = '#1b1438'; g.fillRect(0, 0, W, H);
      g.fillStyle = 'rgba(255,255,255,.04)'; for (let x = 0; x < W; x += 30) g.fillRect(x, 0, 1, H);
      blocks.forEach((b) => { g.fillStyle = '#ff6b6b'; g.fillRect(b.x, b.y, b.w, 22); g.fillStyle = 'rgba(255,255,255,.3)'; g.fillRect(b.x, b.y, b.w, 4); g.fillStyle = 'rgba(255,107,107,.15)'; g.fillRect(b.x, PY + 18, b.w, 3); });
      if (!over && (!inv || Math.floor(t * 12) % 2)) {
        g.fillStyle = c.me.color || '#4dabf7'; g.fillRect(px - 15, PY - 15, 30, 30);
        g.fillStyle = '#fff'; g.fillRect(px - 8, PY - 7, 6, 6); g.fillRect(px + 2, PY - 7, 6, 6);
      }
      g.fillStyle = '#fff'; g.font = 'bold 20px sans-serif'; g.textAlign = 'left'; g.fillText('❤'.repeat(lives), 10, 28);
      g.textAlign = 'right'; g.fillText(t.toFixed(1) + ' s', W - 10, 28);
      if (over) { g.textAlign = 'center'; g.font = 'bold 28px sans-serif'; g.fillText(`Przetrwano ${t.toFixed(1)} s`, W / 2, H / 2); }
    });
    sc();
  },
});

/* 18 */ def({
  id: 'lapacz', name: 'Łapacz owoców', icon: '🧺', time: 30, cat: 'zrecznosc',
  goal: 'Łap owoce koszykiem, unikaj bomb.',
  desc: 'Owoc +1, gwiazdka +3, bomba −3. Przedmioty spadają coraz szybciej.',
  ctrl: '⌨️ ← → / A D · 🖱️ ruch myszą · 👆 przeciąganie palcem',
  play(c) {
    const W = 360, H = 540, BY = H - 40; const [cv, g] = c.canvas(W, H);
    let px = W / 2, tx = null, t = 0, spawn = 0.3, pts = 0; const items = []; const kd = {}; const pops = [];
    c.on(window, 'keydown', (e) => { const k = { ArrowLeft: 'l', a: 'l', A: 'l', ArrowRight: 'r', d: 'r', D: 'r' }[e.key]; if (k) { kd[k] = true; e.preventDefault(); } });
    c.on(window, 'keyup', (e) => { const k = { ArrowLeft: 'l', a: 'l', A: 'l', ArrowRight: 'r', d: 'r', D: 'r' }[e.key]; if (k) kd[k] = false; });
    c.on(cv, 'pointerdown', (e) => { tx = c.pos(e, cv).x; });
    c.on(cv, 'pointermove', (e) => { if (e.pointerType === 'mouse' || e.buttons) tx = c.pos(e, cv).x; });
    c.loop((dt) => {
      t += dt;
      if (kd.l) { px -= 380 * dt; tx = null; } if (kd.r) { px += 380 * dt; tx = null; }
      if (tx != null) px += Math.sign(tx - px) * Math.min(Math.abs(tx - px), 480 * dt);
      px = clamp(px, 35, W - 35);
      if (t >= spawn) {
        spawn += 0.42; const r = c.rng();
        const it = r < 0.2 ? { e: '💣', p: -3 } : r < 0.28 ? { e: '⭐', p: 3 } : { e: pick(c.rng, ['🍎', '🍌', '🍇', '🍐']), p: 1 };
        items.push({ ...it, x: ri(c.rng, 20, W - 20), y: -20, v: 180 + t * 6 + ri(c.rng, 0, 80) });
      }
      for (let i = items.length - 1; i >= 0; i--) {
        const it = items[i]; it.y += it.v * dt;
        if (it.y > BY - 22 && it.y < BY + 8 && Math.abs(it.x - px) < 42) {
          pts += it.p; c.score(pts, `${pts} pkt`); sfx(it.p < 0 ? 'boom' : it.p > 1 ? 'coin' : 'tap');
          pops.push({ x: it.x, y: BY - 30, txt: (it.p > 0 ? '+' : '') + it.p, a: 1, col: it.p < 0 ? '255,107,107' : it.p > 1 ? '255,212,59' : '140,233,154' }); items.splice(i, 1);
        } else if (it.y > H + 20) items.splice(i, 1);
      }
      g.fillStyle = '#20163f'; g.fillRect(0, 0, W, H);
      g.fillStyle = '#2d2158'; g.fillRect(0, BY + 22, W, H - BY);
      g.font = '28px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      items.forEach((it) => g.fillText(it.e, it.x, it.y));
      g.font = '44px sans-serif'; g.fillText('🧺', px, BY);
      g.font = 'bold 20px sans-serif';
      pops.forEach((p) => { p.y -= 40 * dt; p.a -= dt; g.fillStyle = `rgba(${p.col},${Math.max(0, p.a)})`; g.fillText(p.txt, p.x, p.y); });
      while (pops.length && pops[0].a <= 0) pops.shift();
      g.fillStyle = '#fff'; g.font = 'bold 26px sans-serif'; g.fillText(pts, W / 2, 26);
    });
    c.el.append(h('div', { class: 'col center' }, cv, legend([['🍎', '+1', 'ok'], ['⭐', '+3', 'gold'], ['💣', '−3', 'bad']])));
    c.score(0, '0 pkt');
  },
});

/* 19 */ def({
  id: 'waz', name: 'Wąż', icon: '🐍', time: 45, cat: 'zrecznosc',
  goal: 'Zbieraj jabłka i nie wjeżdżaj w ścianę ani w ogon.',
  desc: 'Jabłko 🍎 +1, złota gwiazdka ⭐ +3 (szybko znika!). Ściana albo własny ogon = −3 pkt i start od nowa. Im dłuższy wąż, tym szybszy.',
  ctrl: '⌨️ strzałki / WASD · 👆 przesuwanie palcem po planszy · przyciski',
  play(c) {
    const N = 17, CS = 24, W = N * CS; const [cv, g] = c.canvas(W, W);
    const V = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
    let snake, prev, dir, queue, food = null, gold = null, pts = 0, eaten = 0, acc = 0, state = 'ready', stT = 1.2, t = 0;
    const pops = [];
    const col = c.me.color || '#51cf66';
    const occupied = (p) => snake.some((s) => s.x === p.x && s.y === p.y) || (food && food.x === p.x && food.y === p.y) || (gold && gold.x === p.x && gold.y === p.y);
    const free = () => { let p, k = 0; do { p = { x: ri(c.rng, 0, N - 1), y: ri(c.rng, 0, N - 1) }; } while (occupied(p) && ++k < 500); return p; };
    const reset = () => { const m = N >> 1; snake = [{ x: m, y: m }, { x: m - 1, y: m }, { x: m - 2, y: m }]; prev = snake.map((s) => ({ ...s })); dir = 'right'; queue = []; acc = 0; };
    const interval = () => Math.max(0.065, 0.135 - (snake.length - 3) * 0.0035);
    const report = () => c.score(pts, `${pts} pkt · dł. ${snake.length}`);
    const pp = (p, txt, color) => pops.push({ x: (p.x + 0.5) * CS, y: (p.y + 0.5) * CS, txt, color, a: 1 });
    // kolejka skrętów: szybkie dwa naciśnięcia (np. góra+lewo) nie gubią się
    const turn = (d) => {
      if (!V[d] || !c.alive) return;
      if (state === 'ready') { const [ax, ay] = V[dir], [bx, by] = V[d]; if (ax !== -bx || ay !== -by) dir = d; state = 'run'; return; }
      if (state !== 'run') return;
      const last = queue.length ? queue[queue.length - 1] : dir;
      const [ax, ay] = V[last], [bx, by] = V[d];
      if (d === last || (ax === -bx && ay === -by) || queue.length >= 3) return;
      queue.push(d);
    };
    const crash = () => { state = 'dead'; stT = 0.9; pts = Math.max(0, pts - 3); pp(snake[0], '−3', '#ff6b6b'); sfx('bad'); report(); };
    const tick = () => {
      if (queue.length) dir = queue.shift();
      const [dx, dy] = V[dir]; const hd = { x: snake[0].x + dx, y: snake[0].y + dy };
      const onFood = hd.x === food.x && hd.y === food.y, onGold = gold && hd.x === gold.x && hd.y === gold.y;
      const body = onFood || onGold ? snake : snake.slice(0, -1); // ogon zdąży się odsunąć
      if (hd.x < 0 || hd.y < 0 || hd.x >= N || hd.y >= N || body.some((s) => s.x === hd.x && s.y === hd.y)) { crash(); return; }
      prev = snake.map((s) => ({ ...s }));
      snake.unshift(hd);
      if (onFood) { pts++; eaten++; pp(hd, '+1', '#fff'); sfx('tap'); food = free(); if (!gold && eaten % 4 === 0) gold = { ...free(), t: 5 }; }
      else if (onGold) { pts += 3; pp(hd, '+3', '#ffd43b'); sfx('coin'); gold = null; }
      else snake.pop();
      report();
    };
    reset(); food = free();
    c.keys(turn);
    // przesuwanie palcem: działa też w trakcie jednego ruchu palca (kilka skrętów pod rząd)
    let sw = null;
    c.on(cv, 'pointerdown', (e) => { e.preventDefault(); sw = { x: e.clientX, y: e.clientY }; });
    c.on(cv, 'pointermove', (e) => {
      if (!sw) return; const dx = e.clientX - sw.x, dy = e.clientY - sw.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 18) return;
      turn(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
      sw = { x: e.clientX, y: e.clientY };
    });
    c.on(window, 'pointerup', () => { sw = null; });
    c.loop((dt) => {
      t += dt;
      if (state === 'dead') { stT -= dt; if (stT <= 0) { reset(); state = 'ready'; stT = 1.2; } }
      else if (state === 'ready') { stT -= dt; if (stT <= 0) state = 'run'; }
      else { acc += dt; let k = 0; while (acc >= interval() && k++ < 3) { acc -= interval(); tick(); if (state !== 'run') break; } }
      if (gold) { gold.t -= dt; if (gold.t <= 0) gold = null; }
      const f = state === 'run' ? Math.min(1, acc / interval()) : 1;
      g.fillStyle = '#120d2a'; g.fillRect(0, 0, W, W);
      g.fillStyle = 'rgba(255,255,255,.035)';
      for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) if ((i + j) % 2) g.fillRect(i * CS, j * CS, CS, CS);
      g.strokeStyle = state === 'dead' ? '#ff6b6b' : 'rgba(177,151,252,.5)'; g.lineWidth = 3; g.strokeRect(1.5, 1.5, W - 3, W - 3);
      g.textAlign = 'center'; g.textBaseline = 'middle';
      const bob = 1 + Math.sin(t * 6) * 0.06;
      const fx = (food.x + 0.5) * CS, fy = (food.y + 0.5) * CS, fr = CS * 0.36 * bob;
      g.fillStyle = '#ff4d4d'; g.beginPath(); g.arc(fx, fy + 1, fr, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(255,255,255,.55)'; g.beginPath(); g.arc(fx - fr * 0.35, fy - fr * 0.25, fr * 0.28, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#7a4a1f'; g.lineWidth = 2; g.beginPath(); g.moveTo(fx, fy - fr + 1); g.lineTo(fx + 1, fy - fr - 4); g.stroke();
      g.fillStyle = '#51cf66'; g.beginPath(); g.ellipse(fx + 4, fy - fr - 2, 4, 2.2, -0.5, 0, Math.PI * 2); g.fill();
      if (gold) {
        const gx = (gold.x + 0.5) * CS, gy = (gold.y + 0.5) * CS;
        g.strokeStyle = '#ffd43b'; g.lineWidth = 2.5; g.beginPath(); g.arc(gx, gy, CS * 0.62, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (gold.t / 5)); g.stroke();
        if (gold.t > 1.2 || Math.floor(t * 8) % 2) {
          g.fillStyle = '#ffd43b'; g.beginPath();
          for (let k = 0; k < 10; k++) { const r = k % 2 ? CS * 0.2 : CS * 0.46, a = -Math.PI / 2 + (k * Math.PI) / 5 + t * 1.5; g.lineTo(gx + Math.cos(a) * r, gy + Math.sin(a) * r); }
          g.closePath(); g.fill();
        }
      }
      const P = snake.map((s, i) => { const p = prev[i] || s; return [(p.x + (s.x - p.x) * f + 0.5) * CS, (p.y + (s.y - p.y) * f + 0.5) * CS]; });
      const dead = state === 'dead';
      const blink = state === 'ready' && Math.floor(t * 6) % 2;
      if (!blink) {
        g.lineCap = 'round'; g.lineJoin = 'round';
        const path = () => { g.beginPath(); P.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); };
        path(); g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = CS * 0.86; g.stroke();
        path(); g.strokeStyle = dead ? '#8a8a8a' : col; g.lineWidth = CS * 0.7; g.stroke();
        path(); g.strokeStyle = 'rgba(255,255,255,.18)'; g.lineWidth = CS * 0.22; g.stroke();
        const [hx, hy] = P[0]; const [vx, vy] = V[dir];
        g.fillStyle = dead ? '#8a8a8a' : col; g.beginPath(); g.arc(hx, hy, CS * 0.46, 0, Math.PI * 2); g.fill();
        for (const s of [-1, 1]) {
          const ex = hx + vx * CS * 0.14 + -vy * s * CS * 0.2, ey = hy + vy * CS * 0.14 + vx * s * CS * 0.2;
          g.fillStyle = '#fff'; g.beginPath(); g.arc(ex, ey, CS * 0.13, 0, Math.PI * 2); g.fill();
          g.fillStyle = '#111'; g.beginPath(); g.arc(ex + vx * 2, ey + vy * 2, dead ? 1 : CS * 0.07, 0, Math.PI * 2); g.fill();
        }
      }
      g.font = 'bold 18px sans-serif';
      for (const p of pops) { p.y -= 30 * dt; p.a -= dt * 1.2; g.globalAlpha = Math.max(0, p.a); g.fillStyle = p.color; g.fillText(p.txt, p.x, p.y - 14); }
      g.globalAlpha = 1; while (pops.length && pops[0].a <= 0) pops.shift();
      if (state === 'ready') { g.fillStyle = 'rgba(255,255,255,.85)'; g.font = 'bold 20px sans-serif'; g.fillText('Ruszaj! (dowolny kierunek)', W / 2, W * 0.25); }
    });
    c.el.append(h('div', { class: 'col center' }, cv, c.dpad(turn)));
    report();
  },
});

/* 20 */ def({
  id: 'kret', name: 'Łap chomika', icon: '🐹', time: 25, cat: 'szybkosc',
  goal: 'Klikaj wyskakujące chomiki, omijaj bomby.',
  desc: 'Chomik +1, korona +3, bomba −2. Każdy wyskakuje tylko na chwilę.',
  ctrl: '👆 klik w dziurę z chomikiem',
  play(c) {
    const EM = { mole: '🐹', gold: '👑', bomb: '💣' }, PT = { mole: 1, gold: 3, bomb: -2 }; let pts = 0;
    const ev = []; let t = 700;
    while (t < c.duration - 400) { const r = c.rng(); ev.push({ t, hole: ri(c.rng, 0, 8), type: r < 0.1 ? 'gold' : r < 0.22 ? 'bomb' : 'mole', dur: ri(c.rng, 700, 1100), hit: false }); t += ri(c.rng, 350, 650); }
    const holes = Array.from({ length: 9 }, () => h('button', { class: 'hole' }, h('span', { class: 'mole' })));
    const hd = hud({ pts: '0 pkt' });
    const t0 = performance.now();
    holes.forEach((ho) => c.on(ho, 'pointerdown', (e) => {
      e.preventDefault(); const x = ho._e; if (!x || x.hit || !c.alive) return;
      x.hit = true; pts += PT[x.type]; c.score(pts, `${pts} pkt`); hd.set('pts', `${pts} pkt`);
      pop(ho, (PT[x.type] > 0 ? '+' : '') + PT[x.type], x.type === 'bomb' ? 'bad' : x.type === 'gold' ? 'gold' : 'ok');
      sfx(x.type === 'bomb' ? 'boom' : x.type === 'gold' ? 'coin' : 'pop');
      ho.classList.add(x.type === 'bomb' ? 'boom' : 'whack'); c.after(() => ho.classList.remove('boom', 'whack'), 250);
    }));
    c.loop(() => {
      const el = performance.now() - t0; const act = Array(9).fill(null);
      for (const x of ev) { if (x.t > el) break; if (!x.hit && el < x.t + x.dur) act[x.hole] = x; }
      holes.forEach((ho, i) => { const x = act[i]; const s = x ? EM[x.type] : ''; if (ho._s !== s) { ho._s = s; ho.firstChild.textContent = s; ho.classList.toggle('up', !!x); } ho._e = x; });
    });
    c.el.append(h('div', { class: 'col center' }, hd.el, h('div', { class: 'holes' }, ...holes), legend([['🐹', '+1', 'ok'], ['👑', '+3', 'gold'], ['💣', '−2', 'bad']]))); c.score(0, '0 pkt');
  },
});

/* 21 */ def({
  id: 'oko', name: 'Sokole oko', icon: '👁️', time: 30, cat: 'pamiec',
  goal: 'Znajdź kwadrat o odrobinę innym odcieniu.',
  desc: 'Każde trafienie to kolejny poziom: więcej kwadratów i mniejsza różnica koloru. Pomyłka = 1 s blokady.',
  ctrl: '👆 klik w inny kwadrat',
  play(c) {
    let lvl = 0, lock = false; const grid = h('div', { class: 'hue-grid' }); const fb = h('div', { class: 'fb' });
    const hd = hud({ l: 'Poziom 0' });
    const choose = (ok, el) => {
      if (lock || !c.alive) return;
      if (ok) { lvl++; c.score(lvl, `Poziom ${lvl}`); hd.set('l', `Poziom ${lvl}`); sfx('ok'); pop(el, '+1', 'ok'); gen(); }
      else { lock = true; shake(grid); flash(fb, 'Pudło! 1 s kary', 'bad', false); c.after(() => { lock = false; fb.textContent = ''; }, 1000); }
    };
    const gen = () => {
      const n = Math.min(3 + Math.floor(lvl / 3), 7); const hue = ri(c.rng, 0, 359), sat = ri(c.rng, 50, 75), lig = ri(c.rng, 42, 58);
      const delta = Math.max(3, 22 - lvl * 1.3) * (c.rng() < 0.5 ? 1 : -1); const odd = ri(c.rng, 0, n * n - 1);
      grid.style.gridTemplateColumns = `repeat(${n},1fr)`;
      grid.replaceChildren(...Array.from({ length: n * n }, (_, i) => h('button', {
        class: 'hue-cell', style: { background: `hsl(${hue},${sat}%,${i === odd ? lig + delta : lig}%)` },
        onpointerdown: (e) => { e.preventDefault(); choose(i === odd, e.currentTarget); },
      })));
    };
    c.el.append(h('div', { class: 'col center' }, hd.el, grid, fb)); gen(); c.score(0, 'Poziom 0');
  },
});

/* 22 */ def({
  id: 'srodek', name: 'W sam środek', icon: '🎚️', time: 25, cat: 'zrecznosc',
  goal: 'Zatrzymaj jeżdżący znacznik jak najbliżej środka.',
  desc: '5 prób, każda szybsza od poprzedniej. Środek = 100%, krawędź = 0%. Wynik = suma procentów.',
  ctrl: '👆 przycisk STOP · ⌨️ spacja / Enter',
  play(c) {
    const T = 5; let i = 0, total = 0, st = 'run', p = 0, t0 = performance.now() - c.rng() * 2000;
    const mk = h('div', { class: 'aim-mark' }); const bar = h('div', { class: 'aim-bar' }, h('div', { class: 'aim-center' }), mk);
    const hd = hud(Object.fromEntries(Array.from({ length: T }, (_, k) => [k, `#${k + 1} —`])));
    const res = h('div', { class: 'big-num small' }, ''); const tot = h('div', { class: 'muted' }, 'Suma: 0 pkt');
    c.loop(() => {
      if (st !== 'run') return;
      const tt = (performance.now() - t0) / 1000; const ph = (tt * (0.7 + i * 0.35)) % 2; p = ph < 1 ? ph : 2 - ph; mk.style.left = (p * 100) + '%';
    });
    const stop = () => {
      if (st !== 'run' || !c.alive) return; st = 'pause';
      const acc = Math.max(0, Math.round(100 - Math.abs(p - 0.5) * 200)); total += acc;
      hd.set(i, `#${i + 1} ${acc}%`, acc >= 90 ? 'good' : acc < 50 ? 'warn' : ''); i++;
      c.score(total, `${total} pkt`); res.textContent = acc >= 97 ? `🎯 ${acc}%!` : `${acc}%`; tot.textContent = `Suma: ${total} pkt`;
      sfx(acc >= 90 ? 'win' : acc >= 60 ? 'ok' : 'bad');
      c.after(() => { if (i >= T) { c.done(); return; } st = 'run'; t0 = performance.now() - c.rng() * 2000; res.textContent = ''; }, 900);
    };
    c.keys((k) => { if (k === 'space' || k === 'enter') stop(); });
    c.el.append(h('div', { class: 'col center' }, hd.el, bar, res, tot, h('button', { class: 'mega-btn small', onpointerdown: (e) => { e.preventDefault(); stop(); } }, 'STOP')));
    c.score(0, '0 pkt');
  },
});

/* 24 */ def({
  id: 'quiz', name: 'Quiz wiedzy', icon: '🧠', time: 45, cat: 'wiedza',
  goal: 'Odpowiedz na 8 pytań — szybko i poprawnie.',
  desc: 'Dobra odpowiedź = 100 pkt + bonus za szybkość (do 50, maleje przez 5 s). Zła odpowiedź = 0.',
  ctrl: '👆 klik w odpowiedź · ⌨️ klawisze 1–4',
  play(c) {
    const qs = shuffle(c.rng, QUIZ).slice(0, 8).map((q) => ({ q: q[0], ok: q[1], opts: shuffle(c.rng, q.slice(1)) }));
    let i = 0, pts = 0, good = 0, qt = 0, lock = false;
    const hd = hud({ n: `Pytanie 1/${qs.length}`, g: '✔ 0', p: '0 pkt' });
    const qEl = h('div', { class: 'big-q quiz-q' }); const opts = h('div', { class: 'grid2' });
    const bonus = h('div', { class: 'mem-bar' }, h('div'));
    const show = () => {
      if (i >= qs.length) { c.done(); return; }
      lock = false; qt = performance.now(); const q = qs[i];
      hd.set('n', `Pytanie ${i + 1}/${qs.length}`); qEl.textContent = q.q;
      opts.replaceChildren(...q.opts.map((o, k) => h('button', { class: 'opt', onpointerdown: (e) => { e.preventDefault(); answer(o, e.currentTarget); } }, o, kbd(k + 1))));
      const f = bonus.firstChild; f.style.transition = 'none'; f.style.width = '100%'; void f.offsetWidth; f.style.transition = 'width 5000ms linear'; f.style.width = '0%';
    };
    const answer = (o, btn) => {
      if (lock || !c.alive) return; lock = true; const q = qs[i]; const ok = o === q.ok;
      if (ok) { good++; const b = Math.max(0, Math.round(50 - (performance.now() - qt) / 100)); pts += 100 + b; pop(btn, `+${100 + b}`, 'gold'); sfx('ok'); }
      else sfx('bad');
      btn.classList.add(ok ? 'right' : 'wrong');
      if (!ok) [...opts.children].find((b) => b.firstChild.textContent === q.ok)?.classList.add('right');
      const f = bonus.firstChild; f.style.transition = 'none'; f.style.width = getComputedStyle(f).width;
      c.score(pts, `${good}/${qs.length} (${pts} pkt)`); hd.set('g', `✔ ${good}`); hd.set('p', `${pts} pkt`); i++; c.after(show, ok ? 700 : 1300);
    };
    c.on(window, 'keydown', (e) => { const k = +e.key - 1; if (k >= 0 && k < 4 && opts.children[k]) answer(opts.children[k].firstChild.textContent, opts.children[k]); });
    c.el.append(h('div', { class: 'col center' }, hd.el, qEl, bonus, opts)); show(); c.score(0, `0/${qs.length}`);
  },
});

/* 25 */ def({
  id: 'labirynt', name: 'Labirynt', icon: '🌀', time: 45, cat: 'logika',
  goal: 'Doprowadź kulkę do mety 🏁.',
  desc: 'Wszyscy mają ten sam labirynt. Wynik = czas dojścia do mety, a jeśli nie zdążysz — jak blisko mety jesteś.',
  ctrl: '⌨️ strzałki / WASD · 👆 przesunięcie palcem lub przyciski',
  play(c) {
    const N = 10, CS = 36, W = N * CS; const [cv, g] = c.canvas(W, W);
    const DX = [[0, -1, 1, 4], [1, 0, 2, 8], [0, 1, 4, 1], [-1, 0, 8, 2]]; // dx,dy,ściana tu,ściana tam (1=N 2=E 4=S 8=W)
    const walls = new Array(N * N).fill(15), vis = new Array(N * N).fill(false); const st = [0]; vis[0] = true;
    while (st.length) {
      const cur = st[st.length - 1], x = cur % N, y = Math.floor(cur / N);
      const opts = DX.filter(([dx, dy]) => { const nx = x + dx, ny = y + dy; return nx >= 0 && ny >= 0 && nx < N && ny < N && !vis[ny * N + nx]; });
      if (!opts.length) { st.pop(); continue; }
      const [dx, dy, a, b] = pick(c.rng, opts); const nb = (y + dy) * N + x + dx;
      walls[cur] &= ~a; walls[nb] &= ~b; vis[nb] = true; st.push(nb);
    }
    const dist = new Array(N * N).fill(-1); const q = [N * N - 1]; dist[N * N - 1] = 0;
    while (q.length) { const cur = q.shift(), x = cur % N, y = Math.floor(cur / N); for (const [dx, dy, a] of DX) { if (walls[cur] & a) continue; const nb = (y + dy) * N + x + dx; if (dist[nb] < 0) { dist[nb] = dist[cur] + 1; q.push(nb); } } }
    let px = 0, py = 0; const t0 = performance.now(); const trail = new Set([0]); let won = false;
    const hd = hud({ d: `${dist[0]} kroków do mety` });
    const draw = () => {
      g.fillStyle = '#15102e'; g.fillRect(0, 0, W, W);
      g.fillStyle = 'rgba(255,212,59,.12)'; trail.forEach((k) => g.fillRect((k % N) * CS + 4, Math.floor(k / N) * CS + 4, CS - 8, CS - 8));
      g.fillStyle = 'rgba(81,207,102,.25)'; g.fillRect(W - CS, W - CS, CS, CS);
      g.font = '24px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('🏁', W - CS / 2, W - CS / 2);
      g.strokeStyle = '#b197fc'; g.lineWidth = 3; g.lineCap = 'round'; g.beginPath();
      for (let i = 0; i < N * N; i++) {
        const x = (i % N) * CS, y = Math.floor(i / N) * CS, w = walls[i];
        if (w & 1) { g.moveTo(x, y); g.lineTo(x + CS, y); } if (w & 2) { g.moveTo(x + CS, y); g.lineTo(x + CS, y + CS); }
        if (w & 4) { g.moveTo(x, y + CS); g.lineTo(x + CS, y + CS); } if (w & 8) { g.moveTo(x, y); g.lineTo(x, y + CS); }
      }
      g.stroke();
      g.fillStyle = c.me.color || '#ffd43b'; g.beginPath(); g.arc(px * CS + CS / 2, py * CS + CS / 2, CS * 0.32, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#fff'; g.lineWidth = 2; g.stroke();
    };
    const move = (d) => {
      if (!c.alive || won) return; const m = { up: 0, right: 1, down: 2, left: 3 }[d]; if (m == null) return;
      const [dx, dy, a] = DX[m]; if (walls[py * N + px] & a) { sfx('bad'); return; } px += dx; py += dy;
      const k = py * N + px; trail.add(k); sfx('tap'); draw();
      if (k === N * N - 1) { won = true; const t = (performance.now() - t0) / 1000; c.score(1000 - Math.round(t * 10), `Meta w ${t.toFixed(1)} s`); hd.set('d', `🏁 Meta w ${t.toFixed(1)} s`, 'good'); sfx('win'); c.after(() => c.done(), 600); }
      else { c.score(-dist[k], `${dist[k]} kroków do mety`); hd.set('d', `${dist[k]} kroków do mety`); }
    };
    c.keys(move); c.swipe(cv, move);
    c.el.append(h('div', { class: 'col center' }, hd.el, cv, c.dpad(move))); draw(); c.score(-dist[0], `${dist[0]} kroków do mety`);
  },
});

/* 26 */ def({
  id: 'unikalna', name: 'Najwyższa unikalna', icon: '🎲', time: 15, min: 3, shared: true, cat: 'wspolne',
  goal: 'Wybierz najwyższą liczbę, której NIKT inny nie wybierze.',
  desc: 'Każdy wybiera liczbę 1–10. Wygrywa najwyższa liczba wybrana tylko przez jedną osobę. Powtórzone liczby odpadają. Wybór jest tajny do końca — możesz go zmieniać.',
  ctrl: '👆 klik w liczbę · ⌨️ klawisze 1–9, 0 = 10',
  play(c) {
    const cnt = h('div', { class: 'muted' }); const mine = h('div', { class: 'big-num small' }, '?');
    const choose = (n) => {
      if (!c.alive) return; btns.forEach((b, i) => b.classList.toggle('sel', i + 1 === n));
      // etykieta NIE zawiera liczby — inaczej inni zobaczyliby ją w panelu bocznym
      c.live.set(`picks/${c.me.uid}`, n); c.score(0, 'wybrano ✓'); mine.textContent = n; sfx('tap');
    };
    const btns = Array.from({ length: 10 }, (_, i) => h('button', { class: 'opt num', onpointerdown: (e) => { e.preventDefault(); choose(i + 1); } }, i + 1));
    c.on(window, 'keydown', (e) => { if (/^[0-9]$/.test(e.key)) choose(e.key === '0' ? 10 : +e.key); });
    c.live.watch('picks', (v) => { cnt.textContent = `Wybrało: ${Object.values(v || {}).filter((x) => x != null).length}/${c.players.length} graczy`; });
    c.el.append(h('div', { class: 'col center' }, h('div', { class: 'big-q' }, 'Twoja liczba?'), h('div', { class: 'num-pick' }, ...btns),
      h('div', { class: 'row center' }, h('span', { class: 'muted' }, 'Twój tajny wybór:'), mine), cnt,
      h('div', { class: 'muted small' }, '💡 Przykład: wybory 10, 10, 9, 7 → wygrywa 9 (dziesiątki się znoszą).')));
    c.score(0, 'brak wyboru');
  },
  resolve(live, scores, players) {
    const picks = live.picks || {}; const cnt = {};
    players.forEach((p) => { const n = picks[p.uid]; if (n != null) cnt[n] = (cnt[n] || 0) + 1; });
    const out = {};
    players.forEach((p) => {
      const n = picks[p.uid];
      out[p.uid] = n == null ? { s: -1, l: 'brak wyboru' } : cnt[n] === 1 ? { s: 100 + n, l: `${n} — unikalna ✓` } : { s: 0, l: `${n} — powtórzona ✗` };
    });
    return out;
  },
});

/* 27 */ def({
  id: 'wieza', name: 'Wieża', icon: '🏗️', time: 40, cat: 'zrecznosc',
  goal: 'Zbuduj jak najwyższą wieżę z klocków.',
  desc: 'Klocek jeździ w poziomie — upuść go na wieżę. Wystające części odpadają, więc kolejne klocki są węższe. Idealne trafienie nie ucina nic. Pudło kończy grę.',
  ctrl: '👆 klik/stuknięcie · ⌨️ spacja / Enter',
  play(c) {
    const W = 360, H = 540, BH = 26; const [cv, g] = c.canvas(W, H); c.el.append(cv);
    const tower = [{ x: 80, w: 200 }]; let cur = { x: 0, w: 200, dir: 1 }, height = 0, over = false, cam = 0, fall = null, perfect = 0, msg = null; const chips = [];
    const drop = () => {
      if (over || !c.alive) return;
      const top = tower[tower.length - 1];
      let perf = false;
      if (Math.abs(cur.x - top.x) < 5) { cur.x = top.x; perf = true; } // idealne trafienie
      const l = Math.max(cur.x, top.x), r = Math.min(cur.x + cur.w, top.x + top.w), ov = r - l;
      if (ov <= 0) { over = true; fall = { ...cur, y: H - (tower.length + 1) * BH + cam }; sfx('boom'); c.after(() => c.done(), 1000); return; }
      if (!perf) chips.push({ x: cur.x < top.x ? cur.x : r, w: cur.w - ov, y: H - (tower.length + 1) * BH + cam, vy: 0 });
      tower.push({ x: l, w: ov }); height++; c.score(height, `${height} pięter`);
      if (perf) { perfect++; msg = { t: 'IDEALNIE!', a: 1 }; sfx('coin'); } else sfx('tap');
      cur = height % 2 ? { x: W - ov, w: ov, dir: -1 } : { x: 0, w: ov, dir: 1 };
    };
    c.on(cv, 'pointerdown', (e) => { e.preventDefault(); drop(); }); c.keys((k) => { if (k === 'space' || k === 'enter') drop(); });
    c.loop((dt) => {
      if (!over) {
        cur.x += cur.dir * (150 + height * 14) * dt;
        if (cur.x < 0) { cur.x = 0; cur.dir = 1; } if (cur.x + cur.w > W) { cur.x = W - cur.w; cur.dir = -1; }
      }
      const target = Math.max(0, (tower.length + 2) * BH - H * 0.6); cam += (target - cam) * Math.min(1, dt * 5);
      const sky = g.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, '#0f0a26'); sky.addColorStop(1, '#2b1d66'); g.fillStyle = sky; g.fillRect(0, 0, W, H);
      tower.forEach((b, i) => { g.fillStyle = `hsl(${(i * 23) % 360},70%,60%)`; g.fillRect(b.x, H - (i + 1) * BH + cam, b.w, BH - 2); g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(b.x, H - (i + 1) * BH + cam, b.w, 4); });
      if (!over) {
        const top = tower[tower.length - 1];
        g.strokeStyle = 'rgba(255,255,255,.18)'; g.setLineDash([4, 4]); g.strokeRect(top.x, H - (tower.length + 1) * BH + cam, top.w, BH - 2); g.setLineDash([]);
        g.fillStyle = `hsl(${(tower.length * 23) % 360},70%,60%)`; g.fillRect(cur.x, H - (tower.length + 1) * BH + cam, cur.w, BH - 2);
      }
      for (const ch of chips) { ch.vy += 900 * dt; ch.y += ch.vy * dt; g.fillStyle = 'rgba(255,107,107,.8)'; g.fillRect(ch.x, ch.y, ch.w, BH - 2); }
      while (chips.length && chips[0].y > H + 50) chips.shift();
      if (fall) { fall.y += 400 * dt; g.fillStyle = '#ff6b6b'; g.fillRect(fall.x, fall.y, fall.w, BH - 2); }
      g.fillStyle = '#fff'; g.font = 'bold 30px sans-serif'; g.textAlign = 'center'; g.fillText(over ? `Koniec! ${height} pięter` : height, W / 2, 44);
      if (msg && msg.a > 0) { msg.a -= dt; g.globalAlpha = Math.max(0, msg.a); g.fillStyle = '#ffd43b'; g.font = 'bold 24px sans-serif'; g.fillText(msg.t, W / 2, 80); g.globalAlpha = 1; }
      if (perfect) { g.font = '14px sans-serif'; g.fillStyle = 'rgba(255,255,255,.6)'; g.fillText(`idealnych: ${perfect}`, W / 2, 104); }
    });
    c.score(0, '0 pięter');
  },
});

/* 28 */ def({
  id: 'gwiazdy', name: 'Łowcy gwiazd', icon: '⭐', time: 25, min: 2, shared: true, cat: 'wspolne',
  goal: 'Klikaj gwiazdki szybciej niż inni!',
  desc: 'Wspólne niebo — gwiazdki pojawiają się u wszystkich w tym samym miejscu. Kto pierwszy kliknie, ten ją ma (zmienia się na kolor gracza). Najwięcej gwiazdek wygrywa.',
  ctrl: '👆 klik w gwiazdkę',
  play(c) {
    const area = h('div', { class: 'arena sky' }); const LIFE = 2200; let owners = {}, mine = 0;
    const hd = hud({ m: '⭐ 0' });
    const ev = []; let t = 600;
    while (t < c.duration - 800) { ev.push({ i: ev.length, t, x: ri(c.rng, 6, 94), y: ri(c.rng, 8, 90), el: null, gone: false }); t += ri(c.rng, 300, 650); }
    c.live.watch('stars', (v) => { owners = v || {}; });
    const grab = (e) => {
      if (owners[e.i] || !c.alive) return;
      c.live.tx(`stars/${e.i}`, (cur) => (cur == null ? c.me.uid : undefined)).then((r) => {
        if (r.committed && r.value === c.me.uid) { mine++; c.score(mine, `${mine} ⭐`); hd.set('m', `⭐ ${mine}`); hd.bump('m'); sfx('coin'); if (e.el) pop(e.el, '+1', 'gold'); }
        else sfx('bad');
      }).catch(() => {});
    };
    const t0 = performance.now();
    c.loop(() => {
      const el = performance.now() - t0;
      for (const e of ev) {
        if (e.t > el) break; if (e.gone) continue;
        if (!e.el) {
          e.el = h('div', { class: 'star', style: { left: e.x + '%', top: e.y + '%' } }, '⭐');
          c.on(e.el, 'pointerdown', (pe) => { pe.preventDefault(); grab(e); }); area.append(e.el);
        }
        if (owners[e.i]) {
          e.gone = true; e.el.classList.add('taken'); e.el.textContent = '★'; e.el.style.color = c.colorOf(owners[e.i]);
          const x = e.el; c.after(() => x.remove(), 600);
        } else if (el >= e.t + LIFE) { e.gone = true; e.el.remove(); }
      }
    });
    c.el.append(h('div', { class: 'col center' }, hd.el, area)); c.score(0, '0 ⭐');
  },
  resolve(live, scores, players) {
    const cnt = {}; Object.values(live.stars || {}).forEach((u) => { if (u) cnt[u] = (cnt[u] || 0) + 1; });
    return Object.fromEntries(players.map((p) => [p.uid, { s: cnt[p.uid] || 0, l: `${cnt[p.uid] || 0} ⭐` }]));
  },
});

/* 29 */ def({
  id: 'terytorium', name: 'Malowanie terytorium', icon: '🖌️', time: 30, min: 2, shared: true, cat: 'wspolne',
  goal: 'Pomaluj swoim kolorem jak najwięcej pól.',
  desc: 'Wspólna plansza dla wszystkich. Możesz przemalowywać pola innych graczy. Liczy się stan na koniec czasu — kto ma najwięcej pól, wygrywa.',
  ctrl: '👆 klik lub przeciąganie po polach',
  play(c) {
    const N = c.players.length > 4 ? 10 : 8; const cells = []; let state = {}, last = 0, down = false;
    const grid = h('div', { class: 'terr', style: { gridTemplateColumns: `repeat(${N},1fr)` } });
    const bar = h('div', { class: 'terr-bar' });
    for (let i = 0; i < N * N; i++) { const d = h('div', { class: 'tcell' }); d.dataset.i = i; cells.push(d); grid.append(d); }
    const render = () => {
      let mine = 0; const cnt = {};
      cells.forEach((d, i) => { const o = state[i]; const bg = o ? c.colorOf(o) : ''; if (d._bg !== bg) { d._bg = bg; d.style.background = bg; } if (o) cnt[o] = (cnt[o] || 0) + 1; if (o === c.me.uid) mine++; });
      bar.replaceChildren(...Object.entries(cnt).sort((a, b) => b[1] - a[1]).map(([u, k]) => h('div', { style: { background: c.colorOf(u), flex: k }, title: `${c.nameOf(u)}: ${k}` }, u === c.me.uid ? `Ty ${k}` : k)));
      c.score(mine, `${mine} pól`);
    };
    const paint = (i) => {
      if (!c.alive || i == null || state[i] === c.me.uid) return;
      const now = performance.now(); if (now - last < 110) return; last = now;
      state[i] = c.me.uid; sfx('tap'); render(); c.live.set(`cells/${i}`, c.me.uid);
    };
    const cellAt = (e) => { const el = document.elementFromPoint(e.clientX, e.clientY); return el && el.parentNode === grid ? +el.dataset.i : null; };
    c.on(grid, 'pointerdown', (e) => { e.preventDefault(); down = true; paint(cellAt(e)); });
    c.on(grid, 'pointermove', (e) => { if (down) paint(cellAt(e)); });
    c.on(window, 'pointerup', () => { down = false; });
    c.live.watch('cells', (v) => { state = { ...(v || {}) }; render(); });
    c.el.append(h('div', { class: 'col center' }, h('div', { class: 'team-badge', style: { background: c.me.color } }, 'Twój kolor'), bar, grid));
  },
  resolve(live, scores, players) {
    const cnt = {}; Object.values(live.cells || {}).forEach((u) => { if (u) cnt[u] = (cnt[u] || 0) + 1; });
    return Object.fromEntries(players.map((p) => [p.uid, { s: cnt[p.uid] || 0, l: `${cnt[p.uid] || 0} pól` }]));
  },
});

/* 30 */ const TN = ['Czerwoni', 'Niebiescy'], TC = ['#ff4d6d', '#4dabf7'];
const teamAvg = (pull, teams) => [0, 1].map((t) => {
  const m = Object.keys(teams).filter((u) => teams[u] === t);
  return m.reduce((a, u) => a + ((pull || {})[u] || 0), 0) / Math.max(1, m.length);
});
def({
  id: 'lina', name: 'Przeciąganie liny', icon: '🪢', time: 20, min: 4, team: true, shared: true, cat: 'wspolne',
  goal: 'Klikaj jak szalony, by przeciągnąć linę na stronę swojej drużyny!',
  desc: 'Drużyny są losowane. Liczy się ŚREDNIA kliknięć drużyny (więc mniejsza drużyna nie jest stratna). Cała zwycięska drużyna wygrywa rundę.',
  ctrl: '👆 przycisk CIĄGNIJ · ⌨️ spacja (każde osobne wciśnięcie)',
  play(c) {
    const my = c.teams[c.me.uid] ?? 0; let n = 0, pending = false; const t0 = performance.now();
    const knot = h('div', { class: 'knot' }, '🎀'); const lead = h('div', { class: 'fb' }, 'Remis');
    const hd = hud({ n: 'Ty: 0 szarpnięć', cps: '0.0/s' });
    const rope = h('div', { class: 'rope' }, h('div', { class: 'rope-end l', style: { background: TC[0] } }, TN[0]), h('div', { class: 'rope-line' }), knot, h('div', { class: 'rope-end r', style: { background: TC[1] } }, TN[1]));
    const btn = h('button', { class: 'mega-btn', style: { background: TC[my] } }, 'CIĄGNIJ!');
    const pull = () => {
      if (!c.alive) return;
      n++; c.score(n, `${n} szarpnięć`); hd.set('n', `Ty: ${n} szarpnięć`); sfx('tap');
      btn.classList.remove('pop'); void btn.offsetWidth; btn.classList.add('pop');
      if (!pending) { pending = true; c.after(() => { pending = false; c.live.set(`pull/${c.me.uid}`, n); }, 150); }
    };
    c.on(btn, 'pointerdown', (e) => { e.preventDefault(); pull(); });
    c.keys((k) => { if (k === 'space' || k === 'enter') pull(); });
    c.every(() => hd.set('cps', `${(n / Math.max(0.5, (performance.now() - t0) / 1000)).toFixed(1)}/s`), 300);
    c.live.watch('pull', (v) => {
      const [a, b] = teamAvg(v, c.teams); const d = a - b;
      knot.style.left = `${50 - clamp(d * 1.2, -42, 42)}%`;
      lead.textContent = Math.abs(d) < 0.5 ? 'Remis!' : `Prowadzą: ${TN[d > 0 ? 0 : 1]} (+${Math.abs(d).toFixed(1)})`;
      lead.className = 'fb ' + (Math.abs(d) < 0.5 ? '' : (d > 0) === (my === 0) ? 'ok' : 'bad');
    });
    c.el.append(h('div', { class: 'col center' }, h('div', { class: 'team-badge', style: { background: TC[my] } }, `Twoja drużyna: ${TN[my]}`), hd.el, rope, lead, btn));
    c.score(0, '0 szarpnięć');
  },
  resolve(live, scores, players, teams) {
    const [a, b] = teamAvg(live.pull, teams); const d = a - b;
    return Object.fromEntries(players.map((p) => {
      const t = teams[p.uid] ?? 0; const won = Math.abs(d) < 0.01 ? null : (d > 0) === (t === 0);
      return [p.uid, { s: won === null ? 0.5 : won ? 1 : 0, l: `${TN[t]} — ${won === null ? 'remis' : won ? 'wygrana! 🏆' : 'przegrana'}` }];
    }));
  },
});

register(def); // minigry z games-extra.js
registerNew(def); // nowe minigry z games-new.js
GAMES.forEach((g) => { if (!CATS[g.cat]) g.cat = 'szybkosc'; });

export const GAME_BY_ID = Object.fromEntries(GAMES.map((g) => [g.id, g]));
