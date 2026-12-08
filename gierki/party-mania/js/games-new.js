// Nowe minigry Party Mania. Konwencja jak w games.js:
// ctx.score(liczba, etykieta) — WIĘKSZA liczba = lepiej; c.rng() ma ten sam seed u wszystkich graczy.
// Gry wspólne (shared) używają c.live (Firebase albo lokalnie w treningu) i c.elapsed() — zegara serwera,
// więc fazy (np. „OGNIA!”) wypadają u wszystkich w tej samej chwili.
import { h, ri, pick, shuffle, clamp } from './util.js';
import { flash, shake, win, pop, hud, legend } from './ui.js';
import { sfx } from './sfx.js';
import { DILEMMAS, SORT_SETS, INGREDIENTS, ANAGRAMS } from './data.js';

const kbd = (k) => h('span', { class: 'kbd' }, k);
const dot = (color) => h('span', { class: 'dot', style: { background: color } });
const TN = ['Czerwoni', 'Niebiescy'], TC = ['#ff4d6d', '#4dabf7'];

export function registerNew(def) {
  /* ======================================================================
     WSPÓLNE (shared) — jedna rozgrywka dla wszystkich graczy
     ====================================================================== */

  /* ---------- Szybki strzał ---------- */
  def({
    id: 'kowboj', name: 'Szybki strzał', icon: '🤠', time: 40, min: 2, shared: true, cat: 'wspolne',
    goal: 'Strzel po haśle „OGNIA!” szybciej niż wszyscy inni.',
    desc: 'Kilka pojedynków. „OGNIA!” pojawia się u wszystkich w tej samej chwili, ale za każdym razem po innym czasie. Najszybszy strzał wygrywa pojedynek (+1). Strzał przed hasłem = falstart, odpadasz z tego pojedynku. Przy remisie wygranych decyduje najlepszy czas.',
    ctrl: '👆 klik w duże pole · ⌨️ spacja',
    play(c) {
      // harmonogram pojedynków (ten sam u wszystkich dzięki wspólnemu seedowi)
      const duels = []; let t = 1500;
      for (;;) {
        const fire = t + 1500 + Math.floor(c.rng() * 3000), end = fire + 1800, res = end + 1600;
        if (res > c.duration - 300) break;
        duels.push({ start: t, fire, end, res }); t = res + 400;
      }
      let rt = {}, wins = 0, best = 9999, cur = -1, phase = '', shot = {};
      const hd = hud({ d: `Pojedynek 1/${duels.length}`, w: '🏆 0', b: 'najlepszy: —' });
      const pad = h('div', { class: 'duel-pad' }, h('div', { class: 'duel-big' }, '🤠'), h('div', { class: 'duel-txt' }, 'Przygotuj się…'));
      const board = h('div', { class: 'duel-board' });
      const setPad = (cls, big, txt) => { pad.className = 'duel-pad ' + cls; pad.firstChild.textContent = big; pad.lastChild.textContent = txt; };
      const winnerOf = (k) => {
        const r = rt[k] || {}; let wu = null, wt = Infinity;
        for (const [u, v] of Object.entries(r)) if (v >= 0 && v < wt) { wt = v; wu = u; }
        return wu ? { u: wu, t: wt } : null;
      };
      const renderBoard = (k, reveal) => {
        const r = rt[k] || {};
        board.replaceChildren(...c.players.map((p) => {
          const v = r[p.uid];
          const st = v == null ? '⏳' : v < 0 ? '❌ falstart' : reveal ? `💥 ${v} ms` : '💥';
          return h('span', { class: 'duel-chip' + (p.uid === c.me.uid ? ' me' : '') }, dot(p.color), ` ${p.name} `, h('b', {}, st));
        }));
      };
      const report = () => c.score(wins * 10000 + (2000 - Math.min(best, 2000)), `${wins} wygr.${best < 9999 ? ` · ${best} ms` : ''}`);
      const shoot = () => {
        if (!c.alive || cur < 0 || shot[cur]) return;
        const d = duels[cur]; const e = c.elapsed();
        if (e < d.start) return;
        if (e < d.fire) { shot[cur] = true; c.live.set(`rt/${cur}/${c.me.uid}`, -1); setPad('bad', '🙈', 'Falstart! Czekaj na następny pojedynek'); sfx('bad'); return; }
        if (e < d.end) {
          shot[cur] = true; const ms = Math.round(e - d.fire); c.live.set(`rt/${cur}/${c.me.uid}`, ms);
          setPad('shot', '💥', `Strzał! ${ms} ms`); sfx('boom'); best = Math.min(best, ms); hd.set('b', `najlepszy: ${best} ms`); report();
        }
      };
      c.live.watch('rt', (v) => { rt = v || {}; if (cur >= 0) renderBoard(cur, phase === 'res'); });
      c.on(pad, 'pointerdown', (e) => { e.preventDefault(); shoot(); });
      c.keys((k) => { if (k === 'space' || k === 'enter') shoot(); });
      c.loop(() => {
        const e = c.elapsed();
        const k = duels.findIndex((d) => e < d.res + 400);
        if (k < 0) { if (phase !== 'end') { phase = 'end'; setPad('', '🏁', `Koniec! Wygrane pojedynki: ${wins}`); } return; }
        const d = duels[k];
        if (k !== cur) { cur = k; phase = ''; hd.set('d', `Pojedynek ${k + 1}/${duels.length}`); }
        const ph = e < d.start ? 'pre' : e < d.fire ? 'wait' : e < d.end ? 'fire' : e < d.res ? 'res' : 'gap';
        if (ph === phase) return;
        phase = ph;
        if (ph === 'pre') setPad('', '🤠', `Pojedynek ${k + 1} zaraz się zacznie…`);
        else if (ph === 'wait') { if (!shot[k]) setPad('wait', '✋', 'Czekaj… NIE strzelaj jeszcze!'); renderBoard(k, false); sfx('tick'); }
        else if (ph === 'fire') { if (!shot[k]) { setPad('fire', '🔫', 'OGNIA!'); sfx('go'); } }
        else if (ph === 'res') {
          const w = winnerOf(k); renderBoard(k, true);
          if (!w) setPad('', '🌵', 'Nikt nie trafił…');
          else if (w.u === c.me.uid) { wins++; hd.set('w', `🏆 ${wins}`); hd.bump('w'); report(); setPad('won', '🏆', `Wygrywasz pojedynek! (${w.t} ms)`); sfx('win'); }
          else { setPad('lost', '💀', `Wygrywa ${c.nameOf(w.u)} (${w.t} ms)`); sfx('bad'); }
        }
      });
      c.el.append(h('div', { class: 'col center' }, hd.el, pad, board));
      report();
    },
    resolve(live, scores, players) {
      const rt = live.rt || {}; const wins = {}, best = {}, played = {};
      for (const r of Object.values(rt)) {
        let wu = null, wt = Infinity;
        for (const [u, v] of Object.entries(r || {})) {
          played[u] = true;
          if (v >= 0) { best[u] = Math.min(best[u] ?? 9999, v); if (v < wt) { wt = v; wu = u; } }
        }
        if (wu) wins[wu] = (wins[wu] || 0) + 1;
      }
      return Object.fromEntries(players.map((p) => {
        const w = wins[p.uid] || 0, b = best[p.uid];
        if (!played[p.uid]) return [p.uid, { l: 'ani jednego strzału' }]; // nieobecny = brak wyniku, nie remis
        return [p.uid, { s: w * 10000 + (2000 - Math.min(b ?? 2000, 2000)), l: `${w} wygr.${b != null ? ` · ${b} ms` : ''}` }];
      }));
    },
  });

  /* ---------- Nerwy ze stali ---------- */
  def({
    id: 'nerwy', name: 'Nerwy ze stali', icon: '😬', time: 45, shared: true, cat: 'wspolne',
    goal: 'Trzymaj przycisk, ile się odważysz — puść, zanim wybuchnie!',
    desc: '3 rundy. Złap i trzymaj przycisk przed startem. Pula rośnie coraz szybciej; puszczając przycisk zgarniasz aktualną pulę. Bomba wybucha w losowej chwili (3–9 s) — kto wtedy trzyma, dostaje 0. Widzisz na żywo, kto jeszcze trzyma.',
    ctrl: '👆 przytrzymaj przycisk palcem/myszą · ⌨️ przytrzymaj spację',
    play(c) {
      const R = 3, GRAB = 2500, SHOW = 2600; const rounds = []; let t = 1200;
      for (let k = 0; k < R; k++) { const boom = 3000 + Math.floor(c.rng() * 6000); rounds.push({ grab: t, go: t + GRAB, boom: t + GRAB + boom, end: t + GRAB + boom + SHOW }); t += GRAB + boom + SHOW + 300; }
      const potAt = (ms) => { const x = ms / 1000; return Math.floor(6 * x + 3 * x * x); };
      let holding = false, total = 0, cur = -1, phase = '', st = {}, mine = null, data = {};
      const hd = hud({ r: `Runda 1/${R}`, t: '💰 0 pkt' });
      const potEl = h('div', { class: 'nerve-pot' }, '0');
      const btn = h('button', { class: 'nerve-btn' }, h('div', { class: 'nerve-lbl' }, 'TRZYMAJ'), potEl);
      const msg = h('div', { class: 'fb' }, '');
      const board = h('div', { class: 'duel-board' });
      const report = () => { c.score(total, `${total} pkt`); hd.set('t', `💰 ${total} pkt`); };
      const write = (v) => { if (cur >= 0) c.live.set(`r/${cur}/${c.me.uid}`, v); };
      const renderBoard = () => {
        const r = data[cur] || {}; const boomed = phase === 'show';
        board.replaceChildren(...c.players.map((p) => {
          const v = r[p.uid];
          const s = v == null ? '—' : v === 'h' ? (boomed ? '💥 0' : '✊ trzyma') : v === 'x' ? '😴 nie złapał' : `💰 ${v}`;
          return h('span', { class: 'duel-chip' + (p.uid === c.me.uid ? ' me' : '') + (v === 'h' && boomed ? ' dead' : '') }, dot(p.color), ` ${p.name} `, h('b', {}, s));
        }));
      };
      const release = () => {
        if (!holding) return; holding = false; btn.classList.remove('held');
        if (phase === 'grow' && mine === 'in') {
          const r = rounds[cur]; const pot = potAt(c.elapsed() - r.go);
          mine = pot; total += pot; report(); write(pot); sfx('coin'); pop(btn, `+${pot}`, 'gold'); msg.textContent = `Zgarnięte: ${pot} pkt. Uff!`; msg.className = 'fb ok';
        }
      };
      const press = () => { if (!c.alive || holding) return; holding = true; btn.classList.add('held'); sfx('tap'); if (phase === 'grow' && mine === null) { msg.textContent = 'Za późno — trzeba trzymać PRZED startem'; msg.className = 'fb bad'; } };
      c.on(btn, 'pointerdown', (e) => { e.preventDefault(); try { btn.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ } press(); });
      c.on(btn, 'pointerup', release); c.on(btn, 'pointercancel', release); c.on(btn, 'lostpointercapture', release);
      c.on(window, 'keydown', (e) => { if (e.key === ' ' && !e.repeat) { e.preventDefault(); press(); } });
      c.on(window, 'keyup', (e) => { if (e.key === ' ') release(); });
      c.on(btn, 'contextmenu', (e) => e.preventDefault());
      c.live.watch('r', (v) => { data = v || {}; if (cur >= 0) renderBoard(); });
      c.loop(() => {
        const e = c.elapsed();
        const k = rounds.findIndex((r) => e < r.end);
        if (k < 0) { if (phase !== 'over') { phase = 'over'; btn.classList.add('off'); potEl.textContent = total; msg.textContent = `Koniec! Razem: ${total} pkt`; msg.className = 'fb'; } return; }
        const r = rounds[k];
        if (k !== cur) { cur = k; mine = null; phase = ''; hd.set('r', `Runda ${k + 1}/${R}`); }
        const ph = e < r.grab ? 'pre' : e < r.go ? 'grab' : e < r.boom ? 'grow' : 'show';
        if (ph === 'grow' && mine === 'in') { const pot = potAt(e - r.go); potEl.textContent = pot; btn.style.setProperty('--heat', Math.min(1, (e - r.go) / 9000)); }
        if (ph === phase) return;
        phase = ph; renderBoard();
        if (ph === 'pre' || ph === 'grab') { potEl.textContent = '0'; btn.style.setProperty('--heat', 0); btn.classList.remove('boom'); msg.textContent = 'Złap i TRZYMAJ przycisk — start za chwilę!'; msg.className = 'fb'; }
        else if (ph === 'grow') {
          if (holding) { mine = 'in'; write('h'); msg.textContent = 'Pula rośnie… puść, by zgarnąć!'; msg.className = 'fb'; sfx('go'); }
          else { mine = 'x'; write('x'); msg.textContent = 'Nie trzymałeś na starcie — ta runda bez punktów'; msg.className = 'fb bad'; }
        } else if (ph === 'show') {
          btn.classList.add('boom'); sfx('boom');
          if (mine === 'in') { mine = 0; holding = false; btn.classList.remove('held'); msg.textContent = '💥 BUM! Trzymałeś za długo — 0 pkt'; msg.className = 'fb bad'; potEl.textContent = '💥'; }
          else potEl.textContent = typeof mine === 'number' ? `+${mine}` : '—';
        }
      });
      c.el.append(h('div', { class: 'col center' }, hd.el, btn, msg, board, h('div', { class: 'muted small' }, 'Bomba wybucha losowo między 3. a 9. sekundą rundy.')));
      report();
    },
  });

  /* ---------- Sprint z płotkami ---------- */
  def({
    id: 'sprint', name: 'Sprint z płotkami', icon: '🏃', time: 30, shared: true, cat: 'wspolne',
    goal: 'Przebiegnij 100 m szybciej niż inni.',
    desc: 'Biegniesz, naciskając NA ZMIANĘ lewy i prawy przycisk (to samo dwa razy = potknięcie). Przy płotku (25, 50, 75 m) zatrzymujesz się — wciśnij SKOK. Na torze widzisz wszystkich rywali na żywo. Wynik = czas na mecie, a bez mety — przebiegnięte metry.',
    ctrl: '⌨️ ← → (albo A D) na zmianę, ↑ / spacja = skok · 👆 przyciski na ekranie',
    play(c) {
      const LEN = 100, STEP = 1.25, HURD = [25, 50, 75];
      const ps = c.players.slice(0, 8); const W = 480, LH = 38, H = 40 + ps.length * LH;
      const [cv, g] = c.canvas(W, Math.max(H, 96));
      let m = 0, last = null, blocked = false, fin = null, sendT = 0, others = {}, trip = 0; const t0 = performance.now();
      const hd = hud({ m: '0 m', s: 'naciskaj ◀ ▶ na zmianę!' });
      const report = () => (fin != null ? c.score(100000 - fin, `Meta: ${(fin / 1000).toFixed(2)} s`) : c.score(Math.round(m * 10), `${Math.floor(m)} m`));
      const send = (force) => { const now = performance.now(); if (!force && now - sendT < 200) return; sendT = now; c.live.set(`pos/${c.me.uid}`, fin != null ? { m: LEN, f: fin } : { m: Math.round(m * 10) / 10 }); };
      const step = (side) => {
        if (!c.alive || fin != null) return;
        if (blocked) { shake(jumpB, false); sfx('bad'); return; }
        if (side === last) { trip = 0.25; sfx('bad'); hd.set('s', 'potknięcie! naciskaj NA ZMIANĘ', 'warn'); return; }
        if (trip > 0) return;
        last = side; sfx('tap');
        const hNext = HURD.find((x) => x > m && x <= m + STEP);
        if (hNext != null) { m = hNext - 0.3; blocked = true; hd.set('s', '🚧 PŁOTEK! wciśnij SKOK', 'gold'); jumpB.classList.add('pulse'); }
        else m = Math.min(LEN, m + STEP);
        if (m >= LEN) { fin = Math.round(performance.now() - t0); hd.set('s', `🏁 Meta! ${(fin / 1000).toFixed(2)} s`, 'good'); sfx('win'); send(true); report(); return; }
        hd.set('m', `${Math.floor(m)} m`); if (!blocked) hd.set('s', 'biegnij!', ''); report(); send();
      };
      const jump = () => {
        if (!c.alive || fin != null) return;
        if (!blocked) return;
        blocked = false; m += 1.3; jumpB.classList.remove('pulse'); sfx('whoosh'); hd.set('s', 'hop! biegnij dalej', 'good'); report(); send();
      };
      c.keys((k) => { if (k === 'left') step('L'); else if (k === 'right') step('R'); else if (k === 'up' || k === 'space') jump(); });
      const bL = h('button', { class: 'btn big run-btn', onpointerdown: (e) => { e.preventDefault(); step('L'); } }, '◀ Lewa', kbd('←'));
      const bR = h('button', { class: 'btn big run-btn', onpointerdown: (e) => { e.preventDefault(); step('R'); } }, 'Prawa ▶', kbd('→'));
      const jumpB = h('button', { class: 'btn big primary', onpointerdown: (e) => { e.preventDefault(); jump(); } }, '⬆ SKOK', kbd('↑'));
      c.live.watch('pos', (v) => { others = v || {}; });
      const shown = {};
      let tt = 0;
      c.loop((dt) => {
        tt += dt; trip = Math.max(0, trip - dt);
        g.fillStyle = '#1d3b1f'; g.fillRect(0, 0, W, Math.max(H, 96));
        const X0 = 70, X1 = W - 24, xs = (mm) => X0 + (X1 - X0) * (mm / LEN);
        g.fillStyle = '#fff'; g.font = 'bold 12px sans-serif'; g.textAlign = 'center';
        [0, 25, 50, 75, 100].forEach((mm) => g.fillText(`${mm} m`, xs(mm), 16));
        ps.forEach((p, i) => {
          const y = 28 + i * LH;
          g.fillStyle = i % 2 ? '#b5523b' : '#c2603f'; g.fillRect(X0 - 10, y, X1 - X0 + 20, LH - 4);
          g.fillStyle = 'rgba(255,255,255,.5)'; g.fillRect(X0 - 10, y + LH - 5, X1 - X0 + 20, 1);
          HURD.forEach((hx) => { g.fillStyle = '#eee'; g.fillRect(xs(hx) - 2, y + 4, 4, LH - 12); g.fillStyle = '#ff6b6b'; g.fillRect(xs(hx) - 2, y + 4, 4, 4); });
          g.fillStyle = 'rgba(255,255,255,.9)'; for (let k = 0; k < 4; k++) g.fillRect(xs(LEN) + (k % 2) * 4, y + k * ((LH - 4) / 4), 4, (LH - 4) / 4);
          const isMe = p.uid === c.me.uid; const o = isMe ? { m, f: fin } : (others[p.uid] || { m: 0 });
          shown[p.uid] = shown[p.uid] == null ? o.m : shown[p.uid] + (o.m - shown[p.uid]) * Math.min(1, dt * (isMe ? 30 : 8));
          const rx = xs(shown[p.uid]), ry = y + (LH - 4) / 2 + (o.m < LEN && o.m > 0 ? Math.sin(tt * 18 + i) * 2 : 0);
          g.fillStyle = p.color; g.beginPath(); g.arc(rx, ry, 11, 0, Math.PI * 2); g.fill();
          if (isMe) { g.strokeStyle = '#fff'; g.lineWidth = 3; g.stroke(); }
          g.fillStyle = '#fff'; g.textAlign = 'right'; g.font = (isMe ? 'bold ' : '') + '12px sans-serif';
          g.fillText(p.name.slice(0, 9), X0 - 14, ry + 4);
          if (o.f != null) { g.textAlign = 'left'; g.fillStyle = '#ffd43b'; g.fillText(`${(o.f / 1000).toFixed(1)}s`, Math.min(rx + 14, W - 34), ry + 4); }
        });
        if (blocked && Math.floor(tt * 4) % 2) { g.fillStyle = '#ffd43b'; g.font = 'bold 20px sans-serif'; g.textAlign = 'center'; g.fillText('SKACZ!', W / 2, Math.max(H, 96) - 6); }
      });
      c.el.append(h('div', { class: 'col center' }, hd.el, cv, h('div', { class: 'row center run-row' }, bL, jumpB, bR)));
      report(); send(true);
    },
  });

  /* ---------- Mniejszość wygrywa ---------- */
  def({
    id: 'mniejszosc', name: 'Mniejszość wygrywa', icon: '⚖️', time: 45, min: 3, shared: true, cat: 'wspolne',
    goal: 'Wybierz opcję, którą wybierze MNIEJ graczy.',
    desc: '6 pytań „to czy tamto?”. Na każde masz 5 s, potem odsłona wyników. Punkt dostają tylko ci, którzy byli w mniejszości. Przy remisie albo jednomyślności nikt nie punktuje. Zgadnij, co wybiorą inni!',
    ctrl: '👆 klik w jedną z dwóch opcji · ⌨️ ← / →',
    play(c) {
      const Q = 6, CH = 5000, SH = 2000, T0 = 800;
      const qs = shuffle(c.rng, DILEMMAS).slice(0, Q);
      const bots = c.players.length === 1; // w treningu udajemy 4 rywali
      const botPicks = qs.map(() => Array.from({ length: 4 }, () => (c.rng() < 0.5 ? 0 : 1)));
      let cur = -1, phase = '', picks = {}, myPick = null, pts = 0; const scored = {};
      const hd = hud({ q: `Pytanie 1/${Q}`, p: '0 pkt' });
      const title = h('div', { class: 'big-q quiz-q' }, 'Co wybierze mniejszość?');
      const opts = [0, 1].map((i) => h('button', { class: 'dilemma', onpointerdown: (e) => { e.preventDefault(); choose(i); } }));
      const res = h('div', { class: 'fb' });
      const countsFor = (k) => {
        const r = { ...(picks[k] || {}) };
        if (bots) botPicks[k].forEach((v, i) => { r['bot' + i] = v; });
        const n = [0, 0]; const who = [[], []];
        for (const [u, v] of Object.entries(r)) if (v === 0 || v === 1) { n[v]++; who[v].push(u); }
        return { n, who };
      };
      const choose = (i) => {
        if (!c.alive || phase !== 'pick') return;
        myPick = i; opts.forEach((o, j) => o.classList.toggle('sel', j === i)); sfx('tap');
        c.live.set(`p/${cur}/${c.me.uid}`, i);
      };
      c.keys((k) => { if (k === 'left') choose(0); if (k === 'right') choose(1); });
      c.live.watch('p', (v) => { picks = v || {}; });
      c.loop(() => {
        const e = c.elapsed() - T0;
        const k = Math.floor(e / (CH + SH));
        if (e < 0) return;
        if (k >= Q) { if (phase !== 'end') { phase = 'end'; title.textContent = `Koniec! Twój wynik: ${pts} pkt`; opts.forEach((o) => o.classList.add('off')); } return; }
        if (k !== cur) {
          cur = k; myPick = null; phase = '';
          hd.set('q', `Pytanie ${k + 1}/${Q}`); title.textContent = 'Co wybierze mniejszość?';
          opts.forEach((o, i) => { o.className = 'dilemma'; o.replaceChildren(h('div', { class: 'dl-txt' }, qs[k][i]), kbd(i ? '→' : '←')); });
          res.textContent = ''; res.className = 'fb';
        }
        const inK = e - k * (CH + SH); const ph = inK < CH ? 'pick' : 'show';
        if (ph === 'pick') { const s = Math.ceil((CH - inK) / 1000); const tx = `Wybierz! ${s} s`; if (res.textContent !== tx) res.textContent = tx; }
        if (ph === phase) return;
        phase = ph;
        if (ph === 'show') {
          const { n, who } = countsFor(k);
          const minority = n[0] === n[1] || n[0] === 0 || n[1] === 0 ? -1 : n[0] < n[1] ? 0 : 1;
          opts.forEach((o, i) => {
            o.classList.add(i === minority ? 'win' : 'lose');
            o.append(h('div', { class: 'dl-count' }, `${n[i]} ${n[i] === 1 ? 'osoba' : n[i] >= 2 && n[i] <= 4 ? 'osoby' : 'osób'}`),
              h('div', { class: 'dl-who' }, ...who[i].map((u) => dot(u.startsWith('bot') ? '#868e96' : c.colorOf(u)))));
          });
          if (!scored[k]) {
            scored[k] = true;
            if (myPick != null && myPick === minority) { pts++; c.score(pts, `${pts} pkt`); hd.set('p', `${pts} pkt`); flash(res, '✔ Byłeś w mniejszości! +1', 'ok'); sfx('win'); }
            else if (myPick == null) flash(res, 'Nie wybrano — 0 pkt', 'bad');
            else if (minority < 0) flash(res, n[0] === n[1] ? 'Remis — nikt nie punktuje' : 'Wszyscy tak samo — nikt nie punktuje', 'info');
            else flash(res, '✘ Byłeś w większości', 'bad');
          }
        }
      });
      c.el.append(h('div', { class: 'col center' }, hd.el, title, h('div', { class: 'dilemmas' }, ...opts), res,
        bots ? h('div', { class: 'muted small' }, '🤖 Trening: grasz z 4 losowymi botami (szare kropki).') : null));
      c.score(0, '0 pkt');
    },
    resolve(live, scores, players) {
      const P = live.p || {}; const pts = {}, played = {};
      for (const r of Object.values(P)) {
        const n = [0, 0]; for (const [u, v] of Object.entries(r || {})) if (v === 0 || v === 1) { n[v]++; played[u] = true; }
        if (n[0] === n[1] || !n[0] || !n[1]) continue;
        const mi = n[0] < n[1] ? 0 : 1;
        for (const [u, v] of Object.entries(r)) if (v === mi) pts[u] = (pts[u] || 0) + 1;
      }
      return Object.fromEntries(players.map((p) => [p.uid, played[p.uid] ? { s: pts[p.uid] || 0, l: `${pts[p.uid] || 0} pkt` } : { l: 'nic nie wybrał' }]));
    },
  });

  /* ---------- Poszukiwacze skarbów ---------- */
  def({
    id: 'skarby', name: 'Poszukiwacze skarbów', icon: '💎', time: 30, shared: true, cat: 'wspolne',
    goal: 'Kop pola na wspólnej mapie i zbierz najwięcej skarbów.',
    desc: 'Wszyscy kopią na tej samej mapie — pole wykopane przez kogoś znika dla reszty. 💎 +5, 🪙 +1, 💣 −3 i chwila ogłuszenia. Pusta dziura pokazuje cyfrę: tyle bomb jest wokół (uważaj!).',
    ctrl: '👆 klik w pole piasku',
    play(c) {
      const N = 7, NN = N * N;
      const content = shuffle(c.rng, [...Array(4).fill('gem'), ...Array(12).fill('coin'), ...Array(6).fill('bomb'), ...Array(NN - 22).fill('')]);
      const VAL = { gem: 5, coin: 1, bomb: -3, '': 0 }, EM = { gem: '💎', coin: '🪙', bomb: '💣' };
      const nb = (i) => { const x = i % N, y = (i / N) | 0, r = []; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { if (!dx && !dy) continue; const nx = x + dx, ny = y + dy; if (nx >= 0 && ny >= 0 && nx < N && ny < N) r.push(ny * N + nx); } return r; };
      const bombsNear = (i) => nb(i).filter((j) => content[j] === 'bomb').length;
      let dug = {}, mine = 0, stun = 0, coolUntil = 0;
      const hd = hud({ p: '💰 0 pkt', left: `${16} skarbów zostało` });
      const grid = h('div', { class: 'treasure', style: { gridTemplateColumns: `repeat(${N},1fr)` } });
      const cells = Array.from({ length: NN }, (_, i) => h('button', { class: 'tcell2', onpointerdown: (e) => { e.preventDefault(); dig(i); } }));
      grid.append(...cells);
      const render = () => {
        let left = 0;
        cells.forEach((el, i) => {
          const d = dug[i]; const k = content[i];
          if (!d) { if (k === 'gem' || k === 'coin') left++; if (el._st !== 'sand') { el._st = 'sand'; el.className = 'tcell2'; el.textContent = ''; } return; }
          const key = 'dug' + d.u; if (el._st === key) return; el._st = key;
          el.className = 'tcell2 dug' + (d.u === c.me.uid ? ' mine' : '') + (k === 'bomb' ? ' bomb' : '');
          el.style.setProperty('--own', c.colorOf(d.u));
          el.replaceChildren(k ? EM[k] : h('span', { class: 'near n' + bombsNear(i) }, bombsNear(i) || ''));
        });
        hd.set('left', `${left} skarbów zostało`, left <= 3 ? 'warn' : '');
      };
      const dig = (i) => {
        if (!c.alive || dug[i]) return;
        const now = performance.now(); if (now < stun || now < coolUntil) { if (now < stun) shake(grid, false); return; }
        coolUntil = now + 220; cells[i].classList.add('digging');
        const v = VAL[content[i]];
        c.live.tx(`dig/${i}`, (cur) => (cur == null ? { u: c.me.uid, v } : undefined)).then((r) => {
          cells[i].classList.remove('digging');
          if (!r.committed || !r.value || r.value.u !== c.me.uid) { sfx('bad'); return; }
          mine += v; c.score(mine, `${mine} pkt`); hd.set('p', `💰 ${mine} pkt`);
          const k = content[i];
          if (k === 'bomb') { stun = performance.now() + 1200; sfx('boom'); pop(cells[i], '−3', 'bad'); shake(grid, false); grid.classList.add('stunned'); c.after(() => grid.classList.remove('stunned'), 1200); }
          else if (k === 'gem') { sfx('win'); pop(cells[i], '+5', 'gold'); }
          else if (k === 'coin') { sfx('coin'); pop(cells[i], '+1', 'ok'); }
          else sfx('tap');
        }).catch(() => cells[i].classList.remove('digging'));
      };
      c.live.watch('dig', (v) => { dug = v || {}; render(); });
      c.el.append(h('div', { class: 'col center' }, hd.el, grid, legend([['💎', '+5', 'gold'], ['🪙', '+1', 'ok'], ['💣', '−3', 'bad'], ['3', '= bomby obok']])));
      render(); c.score(0, '0 pkt');
    },
    resolve(live, scores, players) {
      const sum = {}; Object.values(live.dig || {}).forEach((d) => { if (d && d.u) sum[d.u] = (sum[d.u] || 0) + (Number(d.v) || 0); });
      return Object.fromEntries(players.map((p) => [p.uid, p.uid in sum ? { s: sum[p.uid], l: `${sum[p.uid]} pkt` } : { l: 'nic nie wykopał' }]));
    },
  });

  /* ---------- Drużynowe malowanie ---------- */
  def({
    id: 'farba', name: 'Wojna na farby', icon: '🎨', time: 30, min: 4, team: true, shared: true, cat: 'wspolne',
    goal: 'Pomaluj planszę kolorem swojej drużyny!',
    desc: 'Dwie losowe drużyny malują tę samą planszę. Można przemalowywać pola rywali. Wygrywa drużyna, która na koniec ma więcej pól — punkty dostaje cała drużyna.',
    ctrl: '👆 klik lub przeciąganie po polach',
    play(c) {
      const N = 10, my = c.teams[c.me.uid] ?? 0; let state = {}, last = 0, down = false, painted = 0;
      const grid = h('div', { class: 'terr', style: { gridTemplateColumns: `repeat(${N},1fr)` } });
      const cells = Array.from({ length: N * N }, (_, i) => { const d = h('div', { class: 'tcell' }); d.dataset.i = i; return d; });
      grid.append(...cells);
      const bar = h('div', { class: 'terr-bar' });
      const render = () => {
        const n = [0, 0];
        cells.forEach((d, i) => { const t = state[i]; const bg = t === 0 || t === 1 ? TC[t] : ''; if (d._bg !== bg) { d._bg = bg; d.style.background = bg; } if (t === 0 || t === 1) n[t]++; });
        bar.replaceChildren(h('div', { style: { background: TC[0], flex: n[0] || 0.001 } }, `${TN[0]} ${n[0]}`), h('div', { style: { background: 'rgba(255,255,255,.08)', flex: N * N - n[0] - n[1] || 0.001 } }, ''), h('div', { style: { background: TC[1], flex: n[1] || 0.001 } }, `${n[1]} ${TN[1]}`));
      };
      const paint = (i) => {
        if (!c.alive || i == null || state[i] === my) return;
        const now = performance.now(); if (now - last < 110) return; last = now;
        state[i] = my; painted++; c.score(painted, `${painted} pociągnięć`); sfx('tap'); render(); c.live.set(`cells/${i}`, my);
      };
      const cellAt = (e) => { const el = document.elementFromPoint(e.clientX, e.clientY); return el && el.parentNode === grid ? +el.dataset.i : null; };
      c.on(grid, 'pointerdown', (e) => { e.preventDefault(); down = true; paint(cellAt(e)); });
      c.on(grid, 'pointermove', (e) => { if (down) paint(cellAt(e)); });
      c.on(window, 'pointerup', () => { down = false; });
      c.live.watch('cells', (v) => { state = { ...(v || {}) }; render(); });
      c.el.append(h('div', { class: 'col center' }, h('div', { class: 'team-badge', style: { background: TC[my] } }, `Twoja drużyna: ${TN[my]}`), bar, grid));
      c.score(0, '0 pociągnięć');
    },
    resolve(live, scores, players, teams) {
      const n = [0, 0]; Object.values(live.cells || {}).forEach((t) => { if (t === 0 || t === 1) n[t]++; });
      return Object.fromEntries(players.map((p) => {
        const t = teams[p.uid] ?? 0; const won = n[0] === n[1] ? null : (n[0] > n[1]) === (t === 0);
        return [p.uid, { s: won === null ? 0.5 : won ? 1 : 0, l: `${TN[t]} ${n[t]}:${n[1 - t]} — ${won === null ? 'remis' : won ? 'wygrana! 🏆' : 'przegrana'}` }];
      }));
    },
  });

  /* ======================================================================
     SOLO (każdy gra u siebie, ten sam seed = te same plansze)
     ====================================================================== */

  /* ---------- Burgerownia ---------- */
  def({
    id: 'burger', name: 'Burgerownia', icon: '🍔', time: 45, cat: 'pamiec',
    goal: 'Składaj burgery dokładnie według zamówień.',
    desc: 'Zamówienie pokazuje składniki od DOŁU do GÓRY. Klikaj je w tej kolejności — bułki dokładają się same. Gotowy burger = +1 pkt za każdy składnik. Pomyłka = burger do kosza (−1) i składasz od nowa. Zamówienia są coraz dłuższe.',
    ctrl: '👆 klik w składnik · ⌨️ klawisze 1–6',
    play(c) {
      let order = [], built = [], served = 0, pts = 0, n = 0, lock = false;
      const CUST = ['🧔', '👩', '👴', '👧', '🧑‍🚀', '🧛', '🤠', '👸', '🧙', '🐻'];
      const hd = hud({ s: '🍔 0 wydanych', p: '0 pkt' });
      const ticket = h('div', { class: 'ticket' }); const plate = h('div', { class: 'plate' });
      const layer = (ing, cls = '') => h('div', { class: 'blayer ' + cls, style: { background: ing.c, height: ing.hgt * 2.2 + 'px' } }, ing.e);
      const bun = (top) => h('div', { class: 'blayer bun' + (top ? ' top' : '') }, top ? '' : '');
      const render = () => {
        ticket.replaceChildren(h('div', { class: 'tk-head' }, `${CUST[n % CUST.length]} Zamówienie #${n}`),
          h('div', { class: 'tk-list' }, h('div', { class: 'tk-row muted' }, '🍞 bułka (góra)'),
            ...[...order].reverse().map((ing, ri2) => { const i = order.length - 1 - ri2; return h('div', { class: 'tk-row' + (i < built.length ? ' done' : i === built.length ? ' next' : '') }, `${i + 1}. ${ing.e} ${ing.n}`); }),
            h('div', { class: 'tk-row muted' }, '🍞 bułka (dół)')));
        plate.replaceChildren(...[...built].reverse().map((ing) => layer(ing)), bun(false));
        if (built.length === order.length && order.length) plate.prepend(bun(true));
      };
      const newOrder = () => {
        n++; const len = Math.min(2 + Math.floor(served / 2), 7);
        order = Array.from({ length: len }, () => pick(c.rng, INGREDIENTS)); built = []; lock = false; render();
      };
      const add = (k) => {
        if (lock || !c.alive) return; const ing = INGREDIENTS[k];
        if (order[built.length].id === ing.id) {
          built.push(ing); sfx('tap'); render();
          if (built.length === order.length) {
            lock = true; served++; pts += order.length; c.score(pts, `${served} burgerów · ${pts} pkt`);
            hd.set('s', `🍔 ${served} wydanych`); hd.set('p', `${pts} pkt`); pop(plate, `+${order.length}`, 'gold'); win(plate, c, newOrder, 700);
          }
        } else {
          lock = true; pts--; c.score(pts, `${served} burgerów · ${pts} pkt`); hd.set('p', `${pts} pkt`);
          pop(plate, '🗑️ −1', 'bad'); shake(plate); plate.classList.add('trash');
          c.after(() => { plate.classList.remove('trash'); built = []; lock = false; render(); }, 800);
        }
      };
      const btns = h('div', { class: 'ing-btns' }, ...INGREDIENTS.map((ing, k) => h('button', { class: 'ing-btn', onpointerdown: (e) => { e.preventDefault(); add(k); } }, h('span', { class: 'ing-e' }, ing.e), h('span', {}, ing.n), kbd(k + 1))));
      c.on(window, 'keydown', (e) => { const k = +e.key - 1; if (k >= 0 && k < INGREDIENTS.length) add(k); });
      c.el.append(h('div', { class: 'col center' }, hd.el, h('div', { class: 'kitchen' }, ticket, h('div', { class: 'plate-box' }, plate)), btns));
      newOrder(); c.score(0, '0 burgerów');
    },
  });

  /* ---------- Sortownia ---------- */
  def({
    id: 'sortownia', name: 'Sortownia', icon: '📦', time: 30, cat: 'szybkosc',
    goal: 'Wrzucaj rzeczy do właściwego kosza: lewy albo prawy.',
    desc: 'Nad koszami są kategorie (np. Owoce / Warzywa) — co 8 rzeczy się zmieniają! Dobrze +1, od serii 5 dobrych +2. Źle −1 i seria od zera.',
    ctrl: '⌨️ ← / → · 👆 klik w kosz',
    play(c) {
      const sets = shuffle(c.rng, SORT_SETS); let si = 0, k = 0, pts = 0, streak = 0, item = null, lock = false;
      const hd = hud({ p: '0 pkt', st: '🔥 0' });
      const itemEl = h('div', { class: 'sort-item' });
      const note = h('div', { class: 'fb' });
      const bins = [0, 1].map((i) => h('button', { class: 'bin bin' + i, onpointerdown: (e) => { e.preventDefault(); choose(i); } }));
      const setBins = () => { const s = sets[si % sets.length]; bins[0].replaceChildren(h('div', { class: 'bin-lbl' }, s.l), h('div', { class: 'bin-ico' }, '🗑️'), kbd('←')); bins[1].replaceChildren(h('div', { class: 'bin-lbl' }, s.r), h('div', { class: 'bin-ico' }, '🗑️'), kbd('→')); };
      const next = () => {
        if (k > 0 && k % 8 === 0) { si++; setBins(); flash(note, '🔄 Nowe kategorie!', 'info'); bins.forEach((b) => { b.classList.remove('flash'); void b.offsetWidth; b.classList.add('flash'); }); }
        const s = sets[si % sets.length]; const side = c.rng() < 0.5 ? 0 : 1;
        if (s.num) { let v = ri(c.rng, 1, 99); if ((v % 2 === 0) !== (side === 0)) v++; item = { e: String(v), side }; }
        else item = { e: pick(c.rng, side ? s.R : s.L), side };
        itemEl.textContent = item.e; itemEl.className = 'sort-item in' + (s.num ? ' num' : ''); lock = false;
      };
      const choose = (i) => {
        if (lock || !c.alive || !item) return; lock = true; k++;
        if (i === item.side) { streak++; const p = streak >= 5 ? 2 : 1; pts += p; sfx(p > 1 ? 'coin' : 'ok'); pop(bins[i], `+${p}`, p > 1 ? 'gold' : 'ok'); }
        else { streak = 0; pts--; sfx('bad'); pop(bins[i], '−1', 'bad'); shake(itemEl, false); }
        itemEl.className = 'sort-item out' + i; c.score(pts, `${pts} pkt`); hd.set('p', `${pts} pkt`); hd.set('st', `🔥 ${streak}`, streak >= 5 ? 'gold' : '');
        c.after(next, 160);
      };
      c.keys((d) => { if (d === 'left') choose(0); if (d === 'right') choose(1); });
      setBins();
      c.el.append(h('div', { class: 'col center' }, hd.el, h('div', { class: 'sort-stage' }, itemEl), note, h('div', { class: 'bins' }, ...bins)));
      next(); c.score(0, '0 pkt');
    },
  });

  /* ---------- Odbijanka ---------- */
  def({
    id: 'odbijanka', name: 'Odbijanka', icon: '🎈', time: 30, cat: 'zrecznosc',
    goal: 'Podbijaj balony, żeby nie spadły na ziemię.',
    desc: 'Stuknięcie w balon podbija go do góry (+1). Gdzie stukniesz, tam poleci: stuknięcie z boku pcha balon w drugą stronę. Balon na ziemi = −3 i wraca na górę. Co kilka sekund dochodzi kolejny balon (max 4).',
    ctrl: '👆 stuknięcie / 🖱️ klik w balon',
    play(c) {
      const W = 360, H = 540, GND = H - 30, R = 30; const [cv, g] = c.canvas(W, H);
      const COLS = ['#ff4d6d', '#4dabf7', '#51cf66', '#ffd43b'];
      const spawnX = Array.from({ length: 20 }, () => ri(c.rng, 50, W - 50)); let si = 0;
      const balls = []; let pts = 0, t = 0, nextAdd = 0; const fx = [];
      const add = () => { const i = balls.length; balls.push({ x: spawnX[si++ % spawnX.length], y: -R, vx: 0, vy: 40, c: COLS[i % 4], wait: 0 }); };
      const report = () => c.score(pts, `${pts} pkt`);
      c.on(cv, 'pointerdown', (e) => {
        e.preventDefault(); if (!c.alive) return; const p = c.pos(e, cv);
        let best = null, bd = 1e9;
        for (const b of balls) { if (b.wait > 0) continue; const d = Math.hypot(b.x - p.x, b.y - p.y); if (d < R + 18 && d < bd) { bd = d; best = b; } }
        if (!best) return;
        best.vy = -430 - Math.random() * 20; best.vx = clamp(best.vx + (best.x - p.x) * 7, -260, 260);
        pts++; report(); sfx('pop'); fx.push({ x: best.x, y: best.y - R, t: '+1', a: 1, col: '140,233,154' });
      });
      c.loop((dt) => {
        t += dt;
        if (t >= nextAdd && balls.length < 4) { add(); nextAdd = t + (balls.length === 1 ? 6 : 7); }
        for (const b of balls) {
          if (b.wait > 0) { b.wait -= dt; if (b.wait <= 0) { b.x = spawnX[si++ % spawnX.length]; b.y = -R; b.vx = 0; b.vy = 40; } continue; }
          b.vy += 260 * dt; b.vx *= 1 - 0.6 * dt; b.x += b.vx * dt; b.y += b.vy * dt;
          if (b.x < R) { b.x = R; b.vx = Math.abs(b.vx) * 0.8; } if (b.x > W - R) { b.x = W - R; b.vx = -Math.abs(b.vx) * 0.8; }
          if (b.y < R && b.vy < 0) { b.y = R; b.vy = Math.abs(b.vy) * 0.3; }
          if (b.y + R >= GND) { pts -= 3; report(); sfx('bad'); fx.push({ x: b.x, y: GND - 20, t: '−3', a: 1, col: '255,107,107' }); b.wait = 1; }
        }
        // rysowanie
        const sky = g.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, '#1b1450'); sky.addColorStop(1, '#4b2a9b'); g.fillStyle = sky; g.fillRect(0, 0, W, H);
        g.fillStyle = '#2b8a3e'; g.fillRect(0, GND, W, H - GND); g.fillStyle = '#69db7c'; g.fillRect(0, GND, W, 5);
        for (const b of balls) {
          if (b.wait > 0) continue;
          const sh = clamp(1 - (GND - b.y) / 400, 0.1, 1); g.fillStyle = `rgba(0,0,0,${0.35 * sh})`; g.beginPath(); g.ellipse(b.x, GND + 4, R * sh, 5 * sh, 0, 0, Math.PI * 2); g.fill();
          if (b.y > GND - 160) { g.strokeStyle = 'rgba(255,80,80,.7)'; g.lineWidth = 3; g.beginPath(); g.arc(b.x, b.y, R + 5, 0, Math.PI * 2); g.stroke(); }
          g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(b.x, b.y + R); g.quadraticCurveTo(b.x + 6, b.y + R + 14, b.x, b.y + R + 26); g.stroke();
          g.fillStyle = b.c; g.beginPath(); g.ellipse(b.x, b.y, R * 0.9, R, 0, 0, Math.PI * 2); g.fill();
          g.beginPath(); g.moveTo(b.x - 5, b.y + R + 4); g.lineTo(b.x + 5, b.y + R + 4); g.lineTo(b.x, b.y + R - 2); g.fill();
          g.fillStyle = 'rgba(255,255,255,.45)'; g.beginPath(); g.ellipse(b.x - 9, b.y - 11, 7, 11, -0.4, 0, Math.PI * 2); g.fill();
        }
        g.font = 'bold 22px sans-serif'; g.textAlign = 'center';
        for (const f of fx) { f.y -= 50 * dt; f.a -= dt * 1.3; g.fillStyle = `rgba(${f.col},${Math.max(0, f.a)})`; g.fillText(f.t, f.x, f.y); }
        while (fx.length && fx[0].a <= 0) fx.shift();
        g.fillStyle = '#fff'; g.font = 'bold 28px sans-serif'; g.fillText(pts, W / 2, 40);
        if (t < 2) { g.font = 'bold 18px sans-serif'; g.fillText('Stukaj w balon, by go podbić!', W / 2, H / 2); }
      });
      c.el.append(cv); report();
    },
  });

  /* ---------- Rzut kapciem ---------- */
  def({
    id: 'kapec', name: 'Rzut kapciem', icon: '🩴', time: 45, cat: 'zrecznosc',
    goal: 'Wrzuć kapeć do wiadra — uwaga na wiatr!',
    desc: '5 rzutów. Najpierw zatrzymaj wskazówkę KĄTA, potem pasek SIŁY. Wiatr (strzałka u góry) znosi kapeć. W wiadrze = 100 pkt (w sam środek 150), obok — tym więcej, im bliżej (max 50).',
    ctrl: '👆 stuknięcie w planszę / przycisk · ⌨️ spacja (2× na rzut)',
    play(c) {
      const W = 480, H = 300, GY = 260, X0 = 40; const [cv, g] = c.canvas(W, H);
      const throws = Array.from({ length: 5 }, () => ({ bx: ri(c.rng, 230, 430), wind: Math.round((c.rng() * 2 - 1) * 90) }));
      let ti = 0, st = 'angle', t0 = performance.now(), ang = 45, pow = 0.5, sh = null, total = 0, msg = '', msgA = 0; const marks = [];
      const hd = hud({ n: 'Rzut 1/5', p: '0 pkt', w: '' });
      const BW = 46, BH = 34;
      const cur = () => throws[Math.min(ti, throws.length - 1)];
      const updHud = () => { const w = cur().wind; hd.set('n', `Rzut ${Math.min(ti + 1, 5)}/5`); hd.set('p', `${total} pkt`); hd.set('w', `💨 wiatr ${w === 0 ? '0' : (w > 0 ? '→ ' : '← ') + Math.abs(w)}`, Math.abs(w) > 50 ? 'warn' : ''); };
      const act = () => {
        if (!c.alive) return;
        if (st === 'angle') { st = 'power'; t0 = performance.now(); sfx('tap'); }
        else if (st === 'power') {
          st = 'fly'; sfx('whoosh');
          const v = 260 + pow * 380, a = ang * Math.PI / 180;
          sh = { x: X0 + 10, y: GY - 30, vx: v * Math.cos(a), vy: -v * Math.sin(a), r: 0 };
        }
      };
      const land = (pts, text) => {
        total += pts; c.score(total, `${total} pkt`); msg = text; msgA = 1.6; st = 'done';
        sfx(pts >= 100 ? 'win' : pts > 20 ? 'ok' : 'bad'); updHud();
        c.after(() => { ti++; if (ti >= throws.length) { st = 'over'; c.after(() => c.done(), 800); return; } st = 'angle'; t0 = performance.now(); sh = null; updHud(); }, 1500);
      };
      c.on(cv, 'pointerdown', (e) => { e.preventDefault(); act(); });
      c.keys((k) => { if (k === 'space' || k === 'enter') act(); });
      c.loop((dt) => {
        const tt = (performance.now() - t0) / 1000; const th = throws[Math.min(ti, throws.length - 1)];
        if (st === 'angle') { const p = (tt * 0.65) % 2; ang = 15 + 65 * (p < 1 ? p : 2 - p); }
        if (st === 'power') { const p = (tt * 0.85) % 2; pow = p < 1 ? p : 2 - p; }
        if (st === 'fly' && sh) {
          for (let s = 0; s < 4; s++) {
            const d = dt / 4; const oy = sh.y;
            sh.vx += th.wind * d; sh.vy += 520 * d; sh.x += sh.vx * d; sh.y += sh.vy * d; sh.r += 12 * d;
            const top = GY - BH;
            if (oy < top && sh.y >= top && Math.abs(sh.x - th.bx) <= BW / 2 - 4) {
              const off = Math.abs(sh.x - th.bx); const p = off < 7 ? 150 : 100; marks.push({ x: th.bx, ok: true });
              land(p, p === 150 ? '🎯 W SAM ŚRODEK! +150' : '🪣 W wiadrze! +100'); break;
            }
            if (sh.y >= GY || sh.x > W + 40 || sh.x < -40) {
              const dx = Math.abs(sh.x - th.bx); const p = Math.max(0, Math.round(50 - dx / 3));
              marks.push({ x: clamp(sh.x, 0, W), ok: false }); land(p, p ? `${(dx / 20).toFixed(1).replace('.', ',')} m od wiadra · +${p}` : 'Pudło! +0'); break;
            }
          }
        }
        // rysowanie
        const sky = g.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, '#74c0fc'); sky.addColorStop(1, '#d0ebff'); g.fillStyle = sky; g.fillRect(0, 0, W, H);
        g.fillStyle = '#8ce99a'; g.fillRect(0, GY, W, H - GY); g.fillStyle = '#51cf66'; g.fillRect(0, GY, W, 4);
        // wiatr
        const wv = th.wind; g.fillStyle = '#1c3d5a'; g.font = 'bold 14px sans-serif'; g.textAlign = 'center';
        g.fillText('WIATR', W / 2, 20);
        g.strokeStyle = '#1c3d5a'; g.lineWidth = 4; g.beginPath(); g.moveTo(W / 2, 32); g.lineTo(W / 2 + wv * 0.8, 32); g.stroke();
        if (wv) { const d = Math.sign(wv); g.beginPath(); g.moveTo(W / 2 + wv * 0.8 + d * 8, 32); g.lineTo(W / 2 + wv * 0.8 - d * 2, 25); g.lineTo(W / 2 + wv * 0.8 - d * 2, 39); g.closePath(); g.fillStyle = '#1c3d5a'; g.fill(); }
        // ślady
        for (const m of marks) { g.fillStyle = m.ok ? '#2b8a3e' : 'rgba(0,0,0,.25)'; g.beginPath(); g.arc(m.x, GY + 8, 3, 0, Math.PI * 2); g.fill(); }
        // wiadro
        g.fillStyle = '#868e96'; g.beginPath(); g.moveTo(th.bx - BW / 2, GY - BH); g.lineTo(th.bx + BW / 2, GY - BH); g.lineTo(th.bx + BW / 2 - 6, GY); g.lineTo(th.bx - BW / 2 + 6, GY); g.closePath(); g.fill();
        g.fillStyle = '#495057'; g.fillRect(th.bx - BW / 2 - 2, GY - BH - 3, BW + 4, 5);
        g.fillStyle = '#212529'; g.fillRect(th.bx - BW / 2 + 3, GY - BH + 2, BW - 6, 4);
        // rzucający
        g.font = '34px sans-serif'; g.textAlign = 'center'; g.fillText('🧍', X0, GY - 4);
        // celownik
        if (st === 'angle' || st === 'power') {
          const a = ang * Math.PI / 180, L = 40 + (st === 'power' ? pow * 60 : 30);
          g.strokeStyle = st === 'angle' ? '#e8590c' : '#fff'; g.lineWidth = 4; g.setLineDash(st === 'angle' ? [] : [6, 5]);
          g.beginPath(); g.moveTo(X0 + 10, GY - 30); g.lineTo(X0 + 10 + Math.cos(a) * L, GY - 30 - Math.sin(a) * L); g.stroke(); g.setLineDash([]);
          g.fillStyle = '#212529'; g.font = 'bold 13px sans-serif'; g.textAlign = 'left'; g.fillText(`${Math.round(ang)}°`, X0 + 18, GY - 90);
        }
        if (st === 'power') {
          g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(12, 60, 14, 150);
          const pg = g.createLinearGradient(0, 210, 0, 60); pg.addColorStop(0, '#51cf66'); pg.addColorStop(0.6, '#ffd43b'); pg.addColorStop(1, '#ff6b6b');
          g.fillStyle = pg; g.fillRect(12, 210 - pow * 150, 14, pow * 150);
          g.fillStyle = '#212529'; g.font = 'bold 12px sans-serif'; g.textAlign = 'left'; g.fillText('SIŁA', 8, 54);
        }
        if (sh && (st === 'fly' || st === 'done')) { g.save(); g.translate(sh.x, sh.y); g.rotate(sh.r); g.font = '26px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('🩴', 0, 0); g.restore(); g.textBaseline = 'alphabetic'; }
        g.fillStyle = '#212529'; g.font = 'bold 16px sans-serif'; g.textAlign = 'center';
        const hint = st === 'angle' ? '① Stuknij, by ustawić KĄT' : st === 'power' ? '② Stuknij, by ustawić SIŁĘ' : '';
        if (hint) g.fillText(hint, W / 2, 62);
        if (msgA > 0) { msgA -= dt; g.globalAlpha = Math.min(1, msgA); g.fillStyle = '#c92a2a'; g.font = 'bold 22px sans-serif'; g.fillText(msg, W / 2, 110); g.globalAlpha = 1; }
      });
      c.el.append(h('div', { class: 'col center' }, hd.el, cv, h('button', { class: 'btn big primary', onpointerdown: (e) => { e.preventDefault(); act(); } }, '🎯 Stop!', kbd('␣'))));
      updHud(); c.score(0, '0 pkt');
    },
  });

  /* ---------- Anagramy ---------- */
  def({
    id: 'anagram', name: 'Anagramy', icon: '🔤', time: 45, cat: 'wiedza',
    goal: 'Ułóż słowo z pomieszanych liter.',
    desc: 'Klikaj litery w dobrej kolejności (albo pisz na klawiaturze). Ułożone słowo = +1 pkt za każdą literę. Złe słowo — litery wracają. „Pomiń” pokazuje odpowiedź i daje nowe słowo (bez punktów).',
    ctrl: '👆 klik w litery · ⌨️ pisanie, Backspace = cofnij',
    play(c) {
      const words = shuffle(c.rng, ANAGRAMS.filter((w) => w.length >= 4 && w.length <= 8)); let wi = 0, word = '', tiles = [], used = [], pts = 0, solved = 0, lock = false;
      const hd = hud({ s: '✔ 0 słów', p: '0 pkt' });
      const slots = h('div', { class: 'ana-slots' }); const pool = h('div', { class: 'ana-pool' }); const fb = h('div', { class: 'fb' });
      const sorted = (s) => s.split('').sort().join('');
      const render = () => {
        slots.replaceChildren(...Array.from({ length: word.length }, (_, i) => h('div', { class: 'ana-slot' + (used[i] != null ? ' full' : '') }, used[i] != null ? tiles[used[i]].toUpperCase() : '')));
        pool.replaceChildren(...tiles.map((ch, i) => h('button', { class: 'ana-tile' + (used.includes(i) ? ' used' : ''), onpointerdown: (e) => { e.preventDefault(); take(i); } }, ch.toUpperCase())));
      };
      const next = () => {
        word = words[wi++ % words.length]; let s;
        do { s = shuffle(c.rng, word.split('')).join(''); } while (s === word && word.length > 1 && new Set(word).size > 1);
        tiles = s.split(''); used = []; lock = false; render();
      };
      const check = () => {
        const guess = used.map((i) => tiles[i]).join('');
        if (guess === word || (sorted(guess) === sorted(word) && ANAGRAMS.includes(guess))) {
          lock = true; solved++; pts += word.length; c.score(pts, `${solved} słów · ${pts} pkt`); hd.set('s', `✔ ${solved} słów`); hd.set('p', `${pts} pkt`);
          pop(slots, `+${word.length}`, 'gold'); win(slots, c, next, 650);
        } else { shake(slots); flash(fb, 'To nie to słowo — spróbuj inaczej', 'bad', false); c.after(() => { used = []; render(); }, 450); }
      };
      const take = (i) => { if (lock || !c.alive || used.includes(i)) return; used.push(i); sfx('tap'); render(); if (used.length === word.length) check(); };
      const back = () => { if (lock || !used.length) return; used.pop(); render(); };
      const skip = () => { if (lock || !c.alive) return; lock = true; flash(fb, `Słowo: ${word.toUpperCase()}`, 'info'); c.after(next, 1100); };
      c.on(window, 'keydown', (e) => {
        if (e.key === 'Backspace') { e.preventDefault(); back(); return; }
        const ch = e.key.toLowerCase(); if (ch.length !== 1) return;
        const i = tiles.findIndex((t, k) => t === ch && !used.includes(k)); if (i >= 0) take(i);
      });
      c.el.append(h('div', { class: 'col center' }, hd.el, slots, pool, fb, h('div', { class: 'row center' },
        h('button', { class: 'btn', onclick: back }, '⌫ Cofnij'), h('button', { class: 'btn ghost', onclick: skip }, '⏭ Pomiń'))));
      next(); c.score(0, '0 słów');
    },
  });

  /* ---------- Lustro ---------- */
  def({
    id: 'lustro', name: 'Lustro', icon: '🪞', time: 45, cat: 'logika',
    goal: 'Odbij wzór z lewej planszy w lustrze po prawej.',
    desc: 'Prawa plansza ma być LUSTRZANYM odbiciem lewej (jak w lustrze stojącym pośrodku). Klikaj pola, które powinny świecić. Złe pole = krótka blokada. Ukończony wzór +1 poziom; wzory rosną.',
    ctrl: '👆 klik w pola prawej planszy',
    play(c) {
      let lvl = 0, n = 3, pat = new Set(), got = new Set(), lock = false;
      const hd = hud({ l: 'Poziom 1', r: 'zostało: 0' });
      const L = h('div', { class: 'mirror-grid src' }), Rg = h('div', { class: 'mirror-grid dst' });
      const mir = (i) => { const x = i % n, y = (i / n) | 0; return y * n + (n - 1 - x); };
      const report = () => { c.score(lvl * 100 + got.size, `${lvl} wzorów`); hd.set('l', `Poziom ${lvl + 1}`); hd.set('r', `zostało: ${pat.size - got.size}`); };
      const render = () => {
        [L, Rg].forEach((gr) => { gr.style.gridTemplateColumns = `repeat(${n},1fr)`; });
        L.replaceChildren(...Array.from({ length: n * n }, (_, i) => h('div', { class: 'mc' + (pat.has(mir(i)) ? ' on' : '') })));
        Rg.replaceChildren(...Array.from({ length: n * n }, (_, i) => h('button', { class: 'mc' + (got.has(i) ? ' on' : ''), onpointerdown: (e) => { e.preventDefault(); tap(i, e.currentTarget); } })));
      };
      const gen = () => {
        n = lvl < 2 ? 3 : lvl < 5 ? 4 : 5; const k = Math.min(3 + lvl, Math.floor(n * n * 0.6));
        pat = new Set(); while (pat.size < k) pat.add(ri(c.rng, 0, n * n - 1)); // pat = indeksy po stronie PRAWEJ
        got = new Set(); lock = false; render(); report();
      };
      const tap = (i, el) => {
        if (lock || !c.alive || got.has(i)) return;
        if (pat.has(i)) {
          got.add(i); sfx('tap'); render(); report();
          if (got.size === pat.size) { lvl++; lock = true; report(); pop(Rg, '+1 poziom', 'gold'); win(Rg, c, gen, 700); }
        } else { lock = true; el.classList.add('wrong'); shake(Rg); c.after(() => { lock = false; render(); }, 600); }
      };
      c.el.append(h('div', { class: 'col center' }, hd.el, h('div', { class: 'mirror' }, h('div', { class: 'mirror-side' }, h('div', { class: 'muted small' }, 'WZÓR'), L), h('div', { class: 'mirror-line' }), h('div', { class: 'mirror-side' }, h('div', { class: 'muted small' }, 'ODBICIE (klikaj)'), Rg))));
      gen();
    },
  });

  /* ---------- Na oko ---------- */
  def({
    id: 'naoko', name: 'Na oko', icon: '📏', time: 50, cat: 'pamiec',
    goal: 'Oszacuj na oko: ile kropek, jaki kąt, ile procent.',
    desc: '6 zadań. Obrazek widać przez 2,5 s, potem ustaw suwak i zatwierdź. Każde zadanie daje do 100 pkt — im mniejszy błąd, tym więcej.',
    ctrl: '👆 suwak + przyciski −/+ i OK · ⌨️ ← → (zmiana o 1), Enter',
    play(c) {
      const TYPES = shuffle(c.rng, ['dots', 'bar', 'angle', 'pie', 'dots', 'angle']);
      const S = 300; const [cv, g] = c.canvas(S, S * 0.7); cv.style.width = 'min(86vw, 34vh * 1.43, 340px)';
      let i = -1, task = null, total = 0, st = 'show';
      const hd = hud({ n: 'Zadanie 1/6', p: '0 pkt' });
      const q = h('div', { class: 'big-q quiz-q' });
      const val = h('div', { class: 'big-num small mono' }, '50');
      const range = h('input', { type: 'range', class: 'slider', min: 0, max: 100, value: 50 });
      const fb = h('div', { class: 'fb' });
      const fmt = (v) => (task.unit === '%' ? `${v}%` : task.unit === '°' ? `${v}°` : String(v));
      const setV = (v) => { range.value = clamp(v, +range.min, +range.max); val.textContent = fmt(+range.value); };
      const draw = (hide) => {
        const W = S, H = S * 0.7; g.fillStyle = '#140f2e'; g.fillRect(0, 0, W, H);
        if (hide) { g.fillStyle = 'rgba(255,255,255,.5)'; g.font = 'bold 60px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('?', W / 2, H / 2); g.textBaseline = 'alphabetic'; return; }
        if (task.t === 'dots') { g.fillStyle = '#ffd43b'; task.pts.forEach(([x, y]) => { g.beginPath(); g.arc(x, y, 4.5, 0, Math.PI * 2); g.fill(); }); }
        else if (task.t === 'bar') { g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(30, H / 2 - 22, W - 60, 44); g.fillStyle = '#4dabf7'; g.fillRect(30, H / 2 - 22, (W - 60) * task.ans / 100, 44); }
        else if (task.t === 'pie') { g.fillStyle = 'rgba(255,255,255,.12)'; g.beginPath(); g.arc(W / 2, H / 2, 80, 0, Math.PI * 2); g.fill(); g.fillStyle = '#ff922b'; g.beginPath(); g.moveTo(W / 2, H / 2); g.arc(W / 2, H / 2, 80, task.rot, task.rot + Math.PI * 2 * task.ans / 100); g.closePath(); g.fill(); }
        else if (task.t === 'angle') {
          const cx = W / 2 - 20, cy = H - 40, a1 = task.rot, a2 = task.rot - task.ans * Math.PI / 180;
          g.strokeStyle = '#69db7c'; g.lineWidth = 5; g.lineCap = 'round'; g.beginPath(); g.moveTo(cx + Math.cos(a1) * 120, cy + Math.sin(a1) * 120); g.lineTo(cx, cy); g.lineTo(cx + Math.cos(a2) * 120, cy + Math.sin(a2) * 120); g.stroke();
        }
      };
      const next = () => {
        i++; if (i >= TYPES.length) { st = 'over'; c.after(() => c.done(), 600); return; }
        const t = TYPES[i]; hd.set('n', `Zadanie ${i + 1}/6`);
        if (t === 'dots') { const n = ri(c.rng, 12, 90); task = { t, ans: n, max: 100, unit: '', q: 'Ile było kropek?', pts: Array.from({ length: n }, () => [ri(c.rng, 12, S - 12), ri(c.rng, 12, S * 0.7 - 12)]) }; }
        else if (t === 'bar') task = { t, ans: ri(c.rng, 5, 95), max: 100, unit: '%', q: 'Jaka część paska była wypełniona?' };
        else if (t === 'pie') task = { t, ans: ri(c.rng, 5, 95), max: 100, unit: '%', q: 'Jaki procent koła był pomarańczowy?', rot: c.rng() * Math.PI * 2 };
        else task = { t, ans: ri(c.rng, 10, 170), max: 180, unit: '°', q: 'Jaki był kąt między ramionami?', rot: (c.rng() - 0.5) * 0.6 };
        range.max = task.max; setV(Math.round(task.max / 2)); range.disabled = true; okB.disabled = true;
        q.textContent = `👀 Patrz uważnie… (${task.q})`; fb.textContent = ''; st = 'show'; draw(false); sfx('flip');
        c.after(() => { st = 'ask'; draw(true); q.textContent = task.q; range.disabled = false; okB.disabled = false; }, 2500);
      };
      const submit = () => {
        if (st !== 'ask' || !c.alive) return; st = 'fb';
        const v = +range.value, err = Math.abs(v - task.ans);
        const p = Math.max(0, Math.round(100 - (400 * err) / task.max)); total += p;
        c.score(total, `${total} pkt`); hd.set('p', `${total} pkt`); draw(false);
        flash(fb, `Prawidłowo: ${fmt(task.ans)} · Ty: ${fmt(v)} → +${p}`, p >= 80 ? 'ok' : p >= 40 ? 'info' : 'bad');
        if (p >= 90) pop(val, `+${p}`, 'gold');
        c.after(next, 1800);
      };
      const okB = h('button', { class: 'btn big primary', onclick: submit }, 'OK ✔', kbd('⏎'));
      c.on(range, 'input', () => setV(+range.value));
      c.on(window, 'keydown', (e) => {
        if (st !== 'ask') return;
        if (e.key === 'ArrowLeft') { e.preventDefault(); setV(+range.value - 1); } else if (e.key === 'ArrowRight') { e.preventDefault(); setV(+range.value + 1); } else if (e.key === 'Enter') submit();
      });
      const step = (d) => h('button', { class: 'btn', onpointerdown: (e) => { e.preventDefault(); if (st === 'ask') { setV(+range.value + d); sfx('tap'); } } }, d > 0 ? `+${d}` : `${d}`);
      c.el.append(h('div', { class: 'col center' }, hd.el, q, cv, val, range, h('div', { class: 'row center naoko-btns' }, step(-5), step(-1), okB, step(1), step(5)), fb));
      c.score(0, '0 pkt'); next();
    },
  });

  /* ---------- Rytm ---------- */
  def({
    id: 'rytm', name: 'Rytm', icon: '🥁', time: 30, cat: 'szybkosc',
    goal: 'Uderzaj w nuty dokładnie, gdy dotkną linii.',
    desc: 'Nuty spadają w 4 torach. Uderz właściwy tor, gdy nuta jest na linii: idealnie +3, dobrze +1. Przegapiona nuta albo uderzenie w pusty tor przerywa serię. Co 10 nut w serii każde trafienie daje +1 więcej.',
    ctrl: '⌨️ D F J K · 👆 stukanie w tor na dole planszy',
    play(c) {
      const W = 360, H = 540, HY = 460, SPD = 320, LW = W / 4; const [cv, g] = c.canvas(W, H);
      const COLS = ['#ff6b6b', '#ffd43b', '#51cf66', '#4dabf7'];
      const notes = []; { let t = 1.6, beat = 0.5; while (t < c.duration / 1000 + 2) { notes.push({ t, lane: ri(c.rng, 0, 3), st: 0 }); if (c.rng() < 0.25 + t / 120) notes.push({ t: t + beat / 2, lane: ri(c.rng, 0, 3), st: 0 }); t += beat * (c.rng() < 0.3 ? 2 : 1); beat = Math.max(0.3, 0.5 - t / 200); } }
      let t = 0, pts = 0, combo = 0, best = 0, judge = null; const flashL = [0, 0, 0, 0];
      const report = () => c.score(pts, `${pts} pkt · seria ${best}`);
      const hit = (lane) => {
        if (!c.alive) return; flashL[lane] = 0.15;
        let bestN = null, bd = 1e9;
        for (const n of notes) { if (n.st || n.lane !== lane) continue; const d = Math.abs((t - n.t) * SPD); if (d < bd) { bd = d; bestN = n; } if (n.t > t + 1) break; }
        if (bestN && bd <= 55) {
          bestN.st = 1; combo++; best = Math.max(best, combo);
          const base = bd <= 22 ? 3 : 1; const p = base + Math.floor(combo / 10); pts += p;
          judge = { txt: bd <= 22 ? `IDEALNIE +${p}` : `DOBRZE +${p}`, col: bd <= 22 ? '#ffd43b' : '#8ce99a', a: 1 }; sfx('note' + [0, 2, 4, 7][lane]);
        } else { combo = 0; judge = { txt: 'PUDŁO', col: '#ff8787', a: 1 }; sfx('bad'); }
        report();
      };
      c.on(window, 'keydown', (e) => { if (e.repeat) return; const m = { d: 0, f: 1, j: 2, k: 3 }[e.key.toLowerCase()]; if (m != null) { e.preventDefault(); hit(m); } });
      c.on(cv, 'pointerdown', (e) => { e.preventDefault(); const p = c.pos(e, cv); hit(clamp(Math.floor(p.x / LW), 0, 3)); });
      c.loop((dt) => {
        t += dt;
        for (const n of notes) if (!n.st && (t - n.t) * SPD > 60) { n.st = 2; if (combo) { combo = 0; judge = { txt: 'PRZEGAPIONE', col: '#ff8787', a: 1 }; } }
        g.fillStyle = '#120d2a'; g.fillRect(0, 0, W, H);
        for (let l = 0; l < 4; l++) {
          g.fillStyle = l % 2 ? 'rgba(255,255,255,.03)' : 'rgba(255,255,255,.06)'; g.fillRect(l * LW, 0, LW, H);
          if (flashL[l] > 0) { flashL[l] -= dt; g.fillStyle = COLS[l] + '44'; g.fillRect(l * LW, 0, LW, H); }
        }
        g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(0, HY - 2, W, 4);
        for (let l = 0; l < 4; l++) { g.strokeStyle = COLS[l]; g.lineWidth = 3; g.beginPath(); g.arc(l * LW + LW / 2, HY, 22, 0, Math.PI * 2); g.stroke(); g.fillStyle = 'rgba(255,255,255,.6)'; g.font = 'bold 16px sans-serif'; g.textAlign = 'center'; g.fillText('DFJK'[l], l * LW + LW / 2, H - 22); }
        for (const n of notes) {
          if (n.st === 1) continue; const y = HY - (n.t - t) * SPD; if (y < -30 || y > H + 30) continue;
          g.fillStyle = n.st === 2 ? 'rgba(120,120,120,.5)' : COLS[n.lane]; g.beginPath(); g.arc(n.lane * LW + LW / 2, y, 19, 0, Math.PI * 2); g.fill();
          g.fillStyle = 'rgba(255,255,255,.4)'; g.beginPath(); g.arc(n.lane * LW + LW / 2 - 5, y - 6, 6, 0, Math.PI * 2); g.fill();
        }
        g.fillStyle = '#fff'; g.font = 'bold 26px sans-serif'; g.textAlign = 'center'; g.fillText(pts, W / 2, 40);
        if (combo >= 3) { g.font = 'bold 16px sans-serif'; g.fillStyle = '#ffd43b'; g.fillText(`seria ×${combo}`, W / 2, 64); }
        if (judge && judge.a > 0) { judge.a -= dt * 1.5; g.globalAlpha = Math.max(0, judge.a); g.fillStyle = judge.col; g.font = 'bold 24px sans-serif'; g.fillText(judge.txt, W / 2, HY - 80); g.globalAlpha = 1; }
        if (t < 1.6) { g.fillStyle = '#fff'; g.font = 'bold 18px sans-serif'; g.fillText('Uderzaj, gdy nuta dotknie linii!', W / 2, H / 2); }
      });
      c.el.append(cv); report();
    },
  });
}
