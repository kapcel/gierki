// Dodatkowe minigry. Ta sama konwencja co w games.js:
// ctx.score(liczba, etykieta) — WIĘKSZA liczba = lepiej; c.rng() ma ten sam seed u wszystkich graczy.
import { h, ri, pick, shuffle, clamp } from './util.js';
import { flash, shake, win, pop, hud, legend, numpad } from './ui.js';
import { sfx } from './sfx.js';

const kbd = (k) => h('span', { class: 'kbd' }, k);

export function register(def) {
  /* ---------- Saper na czas ---------- */
  def({
    id: 'saper', name: 'Saper na czas', icon: '💣', time: 60, cat: 'logika',
    goal: 'Odkryj wszystkie pola bez min.',
    desc: 'Plansza 9×9 z 10 minami. Cyfra = ile min dotyka tego pola. Pierwszy klik jest zawsze bezpieczny. Czysta plansza +100 pkt i nowa plansza; mina = plansza od nowa (bez punktów za nią).',
    ctrl: '👆 klik = odkryj · przytrzymaj / prawy przycisk = flaga 🚩 · klik w cyfrę z kompletem flag = odkryj sąsiadów',
    play(c) {
      const N = 9, M = 10, SAFE = N * N - M;
      let mines, open, flag, started, opened = 0, boards = 0, lock = false, flagMode = false;
      const grid = h('div', { class: 'mine-grid', style: { gridTemplateColumns: `repeat(${N},1fr)` } });
      const hd = hud({ b: '✔ 0 plansz', o: `0/${SAFE} pól`, f: `🚩 0/${M}` });
      const cells = Array.from({ length: N * N }, () => h('button', { class: 'mcell' })); grid.append(...cells);
      const nb = (i) => { const x = i % N, y = (i / N) | 0, r = []; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { if (!dx && !dy) continue; const nx = x + dx, ny = y + dy; if (nx >= 0 && ny >= 0 && nx < N && ny < N) r.push(ny * N + nx); } return r; };
      const cnt = (i) => nb(i).filter((j) => mines[j]).length;
      const report = () => {
        c.score(boards * 100 + opened, `${boards} plansz · ${opened}/${SAFE}`);
        hd.set('b', `✔ ${boards} plansz`); hd.set('o', `${opened}/${SAFE} pól`); hd.set('f', `🚩 ${flag.filter(Boolean).length}/${M}`);
      };
      const reset = () => {
        mines = Array(N * N).fill(false); open = Array(N * N).fill(false); flag = Array(N * N).fill(false);
        started = false; opened = 0; lock = false; cells.forEach((b) => { b.className = 'mcell'; b.textContent = ''; }); report();
      };
      const layMines = (safe) => { // pierwszy klik zawsze bezpieczny
        const forb = new Set([safe, ...nb(safe)]); let k = 0;
        while (k < M) { const i = Math.floor(c.rng() * N * N); if (!mines[i] && !forb.has(i)) { mines[i] = true; k++; } }
        started = true;
      };
      const reveal = (i) => {
        const st = [i];
        while (st.length) {
          const j = st.pop(); if (open[j] || flag[j]) continue;
          open[j] = true; opened++; const n = cnt(j);
          cells[j].className = 'mcell open n' + n; cells[j].textContent = n || '';
          if (n === 0) nb(j).forEach((k) => { if (!open[k]) st.push(k); });
        }
      };
      const boom = (i) => {
        lock = true; mines.forEach((m, j) => { if (m) { cells[j].textContent = '💣'; cells[j].classList.add('open'); } });
        cells[i].classList.add('hit'); shake(grid, false); sfx('boom'); pop(cells[i], 'BUM!', 'bad'); opened = 0; report(); c.after(reset, 1200);
      };
      const doReveal = (i) => {
        if (lock || !c.alive || flag[i]) return;
        if (!started) layMines(i);
        const before = opened;
        if (open[i]) { // "akord": cyfra z kompletem flag odkrywa resztę sąsiadów
          const ns = nb(i); if (ns.filter((j) => flag[j]).length !== cnt(i)) return;
          for (const j of ns) if (!open[j] && !flag[j]) { if (mines[j]) { boom(j); return; } reveal(j); }
        } else { if (mines[i]) { boom(i); return; } reveal(i); }
        if (opened > before) sfx(opened - before > 3 ? 'whoosh' : 'tap');
        if (opened === SAFE) { boards++; lock = true; report(); pop(grid, '+100', 'gold'); win(grid, c, reset, 800); return; }
        report();
      };
      const toggleFlag = (i) => {
        if (lock || !c.alive || open[i]) return;
        flag[i] = !flag[i]; cells[i].classList.toggle('flag', flag[i]); cells[i].textContent = flag[i] ? '🚩' : ''; sfx('flip'); report();
      };
      cells.forEach((b, i) => {
        let tm = null, long = false;
        c.on(b, 'contextmenu', (e) => e.preventDefault());
        c.on(b, 'pointerdown', (e) => {
          e.preventDefault(); if (e.button === 2) { toggleFlag(i); return; }
          long = false; clearTimeout(tm);
          tm = setTimeout(() => { long = true; toggleFlag(i); if (navigator.vibrate) navigator.vibrate(25); }, 380);
        });
        c.on(b, 'pointerup', (e) => { if (e.button === 2) return; clearTimeout(tm); if (!long) (flagMode ? toggleFlag(i) : doReveal(i)); long = true; });
        c.on(b, 'pointerleave', () => clearTimeout(tm));
      });
      const fBtn = h('button', { class: 'btn' }, '⛏️ Tryb: kopanie');
      fBtn.onclick = () => { flagMode = !flagMode; fBtn.textContent = flagMode ? '🚩 Tryb: flagi' : '⛏️ Tryb: kopanie'; fBtn.classList.toggle('primary', flagMode); sfx('tap'); };
      c.el.append(h('div', { class: 'col center' }, hd.el, grid, h('div', { class: 'row center' }, fBtn, h('span', { class: 'muted small' }, 'przełącz, jeśli wolisz stawiać flagi zwykłym klikiem'))));
      reset();
    },
  });

  /* ---------- 2048 ---------- */
  def({
    id: 'g2048', name: '2048', icon: '🔢', time: 60, cat: 'logika',
    goal: 'Łącz takie same kafelki, by uzyskać jak największe liczby.',
    desc: 'Przesunięcie przesuwa wszystkie kafelki. Dwa takie same łączą się w jeden (2+2=4, 4+4=8…). Po każdym ruchu pojawia się nowy kafelek. Punkty = suma wszystkich połączeń.',
    ctrl: '⌨️ strzałki / WASD · 👆 przesunięcie palcem po planszy',
    play(c) {
      const b = Array(16).fill(0); let pts = 0, mx = 2;
      const hd = hud({ p: '0 pkt', m: 'max 2' });
      const grid = h('div', { class: 'g2048' }); const cells = Array.from({ length: 16 }, () => h('div', { class: 'tile2048' })); grid.append(...cells);
      const spawn = () => { const e = b.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0); if (!e.length) return -1; const i = e[Math.floor(c.rng() * e.length)]; b[i] = c.rng() < 0.9 ? 2 : 4; return i; };
      const render = (fresh, merged) => cells.forEach((el, i) => { const v = b[i]; el.textContent = v || ''; el.className = 'tile2048 v' + Math.min(v, 4096) + (i === fresh ? ' new' : '') + (merged.has(i) ? ' merged' : ''); });
      const LINES = { left: [], right: [], up: [], down: [] };
      for (let r = 0; r < 4; r++) {
        const row = [0, 1, 2, 3].map((k) => r * 4 + k), col = [0, 1, 2, 3].map((k) => k * 4 + r);
        LINES.left.push(row); LINES.right.push([...row].reverse()); LINES.up.push(col); LINES.down.push([...col].reverse());
      }
      const canMove = () => b.some((v, i) => !v || (i % 4 < 3 && v === b[i + 1]) || (i < 12 && v === b[i + 4]));
      const move = (d) => {
        if (!c.alive || !LINES[d]) return; let moved = false; const merged = new Set(); let gain = 0;
        for (const line of LINES[d]) {
          const vals = line.map((i) => b[i]).filter(Boolean); const out = [], mpos = [];
          for (let k = 0; k < vals.length; k++) {
            if (vals[k] === vals[k + 1]) { out.push(vals[k] * 2); gain += vals[k] * 2; mx = Math.max(mx, vals[k] * 2); mpos.push(out.length - 1); k++; } else out.push(vals[k]);
          }
          while (out.length < 4) out.push(0);
          line.forEach((i, k) => { if (b[i] !== out[k]) moved = true; b[i] = out[k]; });
          mpos.forEach((k) => merged.add(line[k]));
        }
        if (!moved) { shake(grid, false); return; }
        pts += gain; sfx(gain >= 64 ? 'coin' : gain ? 'ok' : 'tap'); if (gain) pop(grid, `+${gain}`, gain >= 64 ? 'gold' : 'ok');
        render(spawn(), merged); c.score(pts, `${pts} pkt · max ${mx}`); hd.set('p', `${pts} pkt`); hd.set('m', `max ${mx}`, mx >= 256 ? 'gold' : '');
        if (!canMove()) { hd.set('m', 'Brak ruchów!', 'warn'); c.after(() => c.done(), 900); }
      };
      c.keys(move); c.swipe(grid, move);
      spawn(); spawn(); render(-1, new Set());
      c.el.append(h('div', { class: 'col center' }, hd.el, grid));
      c.score(0, '0 pkt');
    },
  });

  /* ---------- Rozbijacz cegieł ---------- */
  def({
    id: 'cegly', name: 'Rozbijacz cegieł', icon: '🧱', time: 45, cat: 'zrecznosc',
    goal: 'Odbijaj piłkę paletką i rozbijaj cegły.',
    desc: 'Każda cegła +1. Masz 3 piłki. Kąt odbicia zależy od miejsca uderzenia w paletkę (brzeg = ostro w bok). Po rozbiciu wszystkich cegieł pojawia się nowa, szybsza ściana.',
    ctrl: '🖱️ ruch myszą · 👆 przeciąganie palcem · ⌨️ ← →',
    play(c) {
      const W = 360, H = 540, PW = 76, PY = H - 36, R = 7; const [cv, g] = c.canvas(W, H); c.el.append(cv);
      let px = W / 2, tx = null, bx = 0, by = 0, vx = 0, vy = 0, lives = 3, pts = 0, stuck = 1, wall = 0, bricks = [], over = false; const kd = {}; const parts = [];
      const COLS = ['#ff6b6b', '#ff922b', '#ffd43b', '#51cf66', '#4dabf7', '#cc5de8'];
      const build = () => { bricks = []; const bw = (W - 16) / 8; for (let r = 0; r < 6; r++) for (let k = 0; k < 8; k++) bricks.push({ x: 8 + k * bw + 2, y: 70 + r * 22, w: bw - 4, h: 17, r }); };
      const sp = () => Math.min(560, 330 + wall * 50 + pts * 2);
      const report = () => c.score(pts * 10 + lives, `${pts} cegieł · ${'●'.repeat(lives) || '—'}`);
      c.on(window, 'keydown', (e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { kd[e.key] = true; e.preventDefault(); } });
      c.on(window, 'keyup', (e) => { kd[e.key] = false; });
      c.on(cv, 'pointerdown', (e) => { e.preventDefault(); tx = c.pos(e, cv).x; });
      c.on(cv, 'pointermove', (e) => { if (e.pointerType === 'mouse' || e.buttons) tx = c.pos(e, cv).x; });
      build();
      c.loop((dt) => {
        if (kd.ArrowLeft) { px -= 420 * dt; tx = null; } if (kd.ArrowRight) { px += 420 * dt; tx = null; }
        if (tx != null) px += Math.sign(tx - px) * Math.min(Math.abs(tx - px), 900 * dt);
        px = clamp(px, PW / 2, W - PW / 2);
        if (!over) {
          if (stuck > 0) {
            stuck -= dt; bx = px; by = PY - R - 1;
            if (stuck <= 0) { const a = (c.rng() - 0.5) * 0.8; vx = sp() * Math.sin(a); vy = -sp() * Math.cos(a); }
          } else for (let s = 0; s < 3; s++) {
            const sdt = dt / 3, ox = bx, oy = by; bx += vx * sdt; by += vy * sdt;
            if (bx < R) { bx = R; vx = Math.abs(vx); } if (bx > W - R) { bx = W - R; vx = -Math.abs(vx); } if (by < R) { by = R; vy = Math.abs(vy); }
            if (vy > 0 && by + R >= PY && oy + R <= PY + 6 && Math.abs(bx - px) <= PW / 2 + R) {
              const off = clamp((bx - px) / (PW / 2), -1, 1) * 1.05; const v = sp(); vx = v * Math.sin(off); vy = -v * Math.cos(off); by = PY - R; sfx('tap');
            }
            for (let i = 0; i < bricks.length; i++) {
              const k = bricks[i]; const cx = clamp(bx, k.x, k.x + k.w), cy = clamp(by, k.y, k.y + k.h);
              if ((bx - cx) ** 2 + (by - cy) ** 2 > R * R) continue;
              bricks.splice(i, 1); pts++; report(); sfx('note' + (5 - k.r));
              for (let p = 0; p < 6; p++) parts.push({ x: k.x + k.w / 2, y: k.y + k.h / 2, vx: (Math.random() - 0.5) * 200, vy: (Math.random() - 0.5) * 200, a: 1, c: COLS[k.r] });
              if (ox + R <= k.x || ox - R >= k.x + k.w) vx = -vx; else vy = -vy;
              break;
            }
            if (!bricks.length) { wall++; build(); stuck = 0.8; sfx('win'); break; }
            if (by > H + R) { lives--; report(); sfx('bad'); if (lives <= 0) { over = true; c.after(() => c.done(), 700); } else stuck = 0.9; break; }
          }
        }
        g.fillStyle = '#140f2e'; g.fillRect(0, 0, W, H);
        bricks.forEach((k) => { g.fillStyle = COLS[k.r]; g.fillRect(k.x, k.y, k.w, k.h); g.fillStyle = 'rgba(255,255,255,.28)'; g.fillRect(k.x, k.y, k.w, 3); });
        for (const p of parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.a -= dt * 2; g.globalAlpha = Math.max(0, p.a); g.fillStyle = p.c; g.fillRect(p.x, p.y, 4, 4); }
        g.globalAlpha = 1; while (parts.length && parts[0].a <= 0) parts.shift();
        g.fillStyle = c.me.color || '#4dabf7'; g.fillRect(px - PW / 2, PY, PW, 10); g.fillStyle = 'rgba(255,255,255,.4)'; g.fillRect(px - PW / 2, PY, PW, 3);
        if (!over) { g.fillStyle = '#fff'; g.beginPath(); g.arc(bx, by, R, 0, Math.PI * 2); g.fill(); }
        g.fillStyle = '#fff'; g.font = 'bold 20px sans-serif'; g.textAlign = 'left'; g.fillText(`🧱 ${pts}`, 10, 34);
        g.textAlign = 'right'; g.fillText('●'.repeat(lives), W - 10, 34);
        if (stuck > 0 && !over) { g.textAlign = 'center'; g.font = '16px sans-serif'; g.fillStyle = 'rgba(255,255,255,.7)'; g.fillText('Piłka zaraz wystartuje…', W / 2, PY - 40); }
        if (over) { g.textAlign = 'center'; g.font = 'bold 30px sans-serif'; g.fillStyle = '#fff'; g.fillText('Koniec piłek!', W / 2, H / 2); }
      });
      report();
    },
  });

  /* ---------- Przesuwanka ---------- */
  def({
    id: 'przesuwanka', name: 'Przesuwanka', icon: '🧩', time: 60, cat: 'logika',
    goal: 'Ułóż kafelki po kolei: 1–8, puste pole na końcu.',
    desc: 'Kliknij kafelek obok pustego pola, by go przesunąć (można też cały rząd naraz). Kafelek na dobrym miejscu robi się zielony. Każda ułożona plansza +100 pkt.',
    ctrl: '👆 klik w kafelek · ⌨️ strzałki (przesuwają kafelek w stronę pustego pola)',
    play(c) {
      let b, solved = 0, lock = false, moves = 0;
      const grid = h('div', { class: 'slide-grid' });
      const hd = hud({ s: '✔ 0 ułożonych', ok: '0/8 na miejscu', m: 'ruchy: 0' });
      const nbs = (i) => { const r = [], x = i % 3, y = (i / 3) | 0; if (x > 0) r.push(i - 1); if (x < 2) r.push(i + 1); if (y > 0) r.push(i - 3); if (y < 2) r.push(i + 3); return r; };
      const inPlace = () => b.filter((v, i) => v && v === i + 1).length;
      const report = () => { c.score(solved * 100 + inPlace(), `${solved} ułożonych · ${inPlace()}/8`); hd.set('s', `✔ ${solved} ułożonych`); hd.set('ok', `${inPlace()}/8 na miejscu`); hd.set('m', `ruchy: ${moves}`); };
      const render = () => grid.replaceChildren(...b.map((v, i) => (v
        ? h('button', { class: 'slide-tile' + (v === i + 1 ? ' ok' : ''), onpointerdown: (e) => { e.preventDefault(); tap(i); } }, v)
        : h('div', { class: 'slide-empty' }))));
      const gen = () => {
        b = [1, 2, 3, 4, 5, 6, 7, 8, 0]; let e = 8, last = -1;
        for (let k = 0; (k < 80 || inPlace() > 3) && k < 400; k++) { const o = nbs(e).filter((j) => j !== last); const j = o[Math.floor(c.rng() * o.length)]; b[e] = b[j]; b[j] = 0; last = e; e = j; }
        lock = false; moves = 0; render(); report();
      };
      const tap = (i) => {
        if (lock || !c.alive) return;
        const e = b.indexOf(0); const ex = e % 3, ey = (e / 3) | 0, x = i % 3, y = (i / 3) | 0;
        if (i === e || (x !== ex && y !== ey)) { sfx('bad'); return; }
        const st = x === ex ? (y < ey ? -3 : 3) : (x < ex ? -1 : 1);
        for (let p = e; p !== i; p += st) { b[p] = b[p + st]; b[p + st] = 0; }
        moves++; sfx('tap'); render(); report();
        if (inPlace() === 8) { solved++; lock = true; report(); pop(grid, '+100', 'gold'); win(grid, c, gen); }
      };
      c.keys((d) => {
        const e = b.indexOf(0); const t = { up: e + 3, down: e - 3, left: e + 1, right: e - 1 }[d];
        if (t == null || t < 0 || t > 8) return;
        if ((d === 'left' || d === 'right') && Math.floor(t / 3) !== Math.floor(e / 3)) return;
        tap(t);
      });
      c.el.append(h('div', { class: 'col center' }, hd.el, grid, h('div', { class: 'muted small' }, 'Cel: 1 2 3 / 4 5 6 / 7 8 ▢'))); gen();
    },
  });

  /* ---------- Czarne klawisze ---------- */
  def({
    id: 'klawisze', name: 'Czarne klawisze', icon: '🎹', time: 30, cat: 'szybkosc',
    goal: 'Stukaj czarny klawisz w podświetlonym, dolnym rzędzie.',
    desc: 'Po każdym trafieniu plansza zjeżdża o rząd w dół. Każdy klawisz +1. Pomyłka (biały klawisz) = 1 s blokady.',
    ctrl: '👆 stukanie w dolny rząd · ⌨️ D F J K (albo 1 2 3 4)',
    play(c) {
      const rows = Array.from({ length: 5 }, () => ri(c.rng, 0, 3)); let pts = 0, lock = false;
      const hd = hud({ p: '0 klawiszy' });
      const board = h('div', { class: 'piano' });
      const KEYS = ['D', 'F', 'J', 'K'];
      const render = () => board.replaceChildren(...rows.slice(0, 5).reverse().map((col, idx) => {
        const active = idx === 4;
        return h('div', { class: 'prow' + (active ? ' active' : '') }, ...[0, 1, 2, 3].map((k) => h('button', {
          class: 'pkey' + (k === col ? ' black' : ''), onpointerdown: (e) => { e.preventDefault(); if (active) hit(k); },
        }, active ? kbd(KEYS[k]) : null)));
      }));
      const hit = (k) => {
        if (lock || !c.alive) return;
        if (k === rows[0]) { pts++; sfx('note' + (pts % 8)); rows.shift(); rows.push(ri(c.rng, 0, 3)); c.score(pts, `${pts} klawiszy`); hd.set('p', `${pts} klawiszy`); render(); }
        else { lock = true; shake(board); board.classList.add('wrong'); c.after(() => { lock = false; board.classList.remove('wrong'); }, 1000); }
      };
      c.on(window, 'keydown', (e) => { if (e.repeat) return; const m = { d: 0, f: 1, j: 2, k: 3, 1: 0, 2: 1, 3: 2, 4: 3 }[e.key.toLowerCase()]; if (m != null) { e.preventDefault(); hit(m); } });
      c.el.append(h('div', { class: 'col center' }, hd.el, board));
      render(); c.score(0, '0 klawiszy');
    },
  });

  /* ---------- Zgaś światła ---------- */
  def({
    id: 'swiatla', name: 'Zgaś światła', icon: '💡', time: 60, cat: 'logika',
    goal: 'Zgaś wszystkie lampki na planszy.',
    desc: 'Kliknięcie przełącza lampkę ORAZ jej sąsiadów (góra, dół, lewo, prawo). Każda zgaszona plansza = +1 poziom; kolejne są większe. „Od nowa” przywraca planszę z początku poziomu.',
    ctrl: '👆 klik w lampkę',
    play(c) {
      let lvl = 0, n = 3, b = [], start = [], moves = 0, lock = false;
      const grid = h('div', { class: 'lights' });
      const hd = hud({ l: 'Poziom 1', m: 'ruchy: 0', on: '💡 0' });
      const press = (arr, i) => { const x = i % n, y = (i / n) | 0; arr[i] ^= 1; if (x > 0) arr[i - 1] ^= 1; if (x < n - 1) arr[i + 1] ^= 1; if (y > 0) arr[i - n] ^= 1; if (y < n - 1) arr[i + n] ^= 1; };
      const render = () => {
        grid.style.gridTemplateColumns = `repeat(${n},1fr)`;
        grid.replaceChildren(...b.map((v, i) => h('button', { class: 'lamp' + (v ? ' on' : ''), onpointerdown: (e) => { e.preventDefault(); tap(i); } })));
        hd.set('l', `Poziom ${lvl + 1}`); hd.set('m', `ruchy: ${moves}`); hd.set('on', `💡 ${b.filter(Boolean).length} świeci`);
      };
      const gen = () => {
        n = lvl < 2 ? 3 : lvl < 4 ? 4 : 5; b = Array(n * n).fill(0);
        const k = Math.min(2 + lvl, n * n - 1);
        do { b.fill(0); const used = new Set(); while (used.size < k) used.add(ri(c.rng, 0, n * n - 1)); used.forEach((i) => press(b, i)); } while (!b.some(Boolean));
        start = [...b]; moves = 0; lock = false; render();
      };
      const tap = (i) => {
        if (lock || !c.alive) return; press(b, i); moves++; sfx('flip'); render();
        if (!b.some(Boolean)) { lvl++; c.score(lvl, `${lvl} poziomów`); lock = true; pop(grid, '+1 poziom', 'gold'); win(grid, c, gen); }
      };
      const again = h('button', { class: 'btn ghost', onclick: () => { if (lock || !c.alive) return; b = [...start]; moves = 0; sfx('whoosh'); render(); } }, '↺ Od nowa');
      c.el.append(h('div', { class: 'col center' }, hd.el, grid, again)); gen(); c.score(0, '0 poziomów');
    },
  });

  /* ---------- Łamacz kodów ---------- */
  def({
    id: 'kody', name: 'Łamacz kodów', icon: '🔐', time: 60, cat: 'logika',
    goal: 'Odgadnij tajny kod z 4 kolorów.',
    desc: 'Ułóż 4 kolory (mogą się powtarzać) i sprawdź. ⚫ = dobry kolor na dobrym miejscu, ⚪ = dobry kolor na złym miejscu. 7 prób na kod. Złamany kod = 100 pkt + 10 za każdą niewykorzystaną próbę.',
    ctrl: '👆 klik w kolory, potem „Sprawdź” · ⌨️ 1–5, Backspace, Enter',
    play(c) {
      const COL = ['#ff4d6d', '#4dabf7', '#51cf66', '#ffd43b', '#cc5de8']; const L = 4, MAXT = 7;
      let code, guess = [], tries = 0, solved = 0, bonus = 0, best = 0, lock = false;
      const hist = h('div', { class: 'mm-hist' }); const cur = h('div', { class: 'mm-row cur' });
      const hd = hud({ s: '🔓 0 kodów', t: `próba 1/${MAXT}` });
      const peg = (ci, cls = '') => h('span', { class: 'mm-peg ' + cls, style: { background: ci == null ? 'transparent' : COL[ci] } });
      const report = () => { c.score(solved * 100 + bonus + best * 10, `${solved} kodów · ${best}⚫`); hd.set('s', `🔓 ${solved} kodów`); hd.set('t', `próba ${Math.min(tries + 1, MAXT)}/${MAXT}`, MAXT - tries <= 2 ? 'warn' : ''); };
      const drawCur = () => cur.replaceChildren(...Array.from({ length: L }, (_, i) => peg(guess[i], guess[i] == null ? 'empty' : '')));
      const newCode = () => { code = Array.from({ length: L }, () => ri(c.rng, 0, COL.length - 1)); guess = []; tries = 0; best = 0; lock = false; hist.replaceChildren(); drawCur(); report(); };
      const evalG = (gs) => {
        let bl = 0, wh = 0; const cc = Array(COL.length).fill(0), gc = Array(COL.length).fill(0);
        for (let i = 0; i < L; i++) { if (gs[i] === code[i]) bl++; else { cc[code[i]]++; gc[gs[i]]++; } }
        for (let k = 0; k < COL.length; k++) wh += Math.min(cc[k], gc[k]);
        return [bl, wh];
      };
      const add = (k) => { if (lock || !c.alive || guess.length >= L) return; guess.push(k); sfx('tap'); drawCur(); };
      const back = () => { if (lock) return; guess.pop(); drawCur(); };
      const submit = () => {
        if (lock || !c.alive) return;
        if (guess.length < L) { shake(cur); return; }
        const [bl, wh] = evalG(guess); tries++; best = Math.max(best, bl);
        hist.prepend(h('div', { class: 'mm-row' }, h('span', { class: 'mm-n' }, `${tries}.`), ...guess.map((x) => peg(x)), h('span', { class: 'mm-fb' }, '⚫'.repeat(bl) + '⚪'.repeat(wh) || '— nic')));
        guess = []; drawCur();
        if (bl === L) { solved++; bonus += (MAXT - tries) * 10; best = 0; lock = true; report(); pop(cur, `+${100 + (MAXT - tries) * 10}`, 'gold'); win(cur, c, newCode, 900); }
        else if (tries >= MAXT) { lock = true; best = 0; sfx('bad'); hist.prepend(h('div', { class: 'mm-row reveal' }, 'Kod był: ', ...code.map((x) => peg(x)))); report(); c.after(newCode, 1800); }
        else { sfx(bl ? 'ok' : 'tap'); report(); }
      };
      c.on(window, 'keydown', (e) => {
        if (e.key >= '1' && e.key <= String(COL.length)) add(+e.key - 1);
        else if (e.key === 'Backspace') { e.preventDefault(); back(); } else if (e.key === 'Enter') submit();
      });
      const pal = h('div', { class: 'row center mm-pal' }, ...COL.map((col, k) => h('button', { style: { background: col }, onpointerdown: (e) => { e.preventDefault(); add(k); } }, kbd(k + 1))));
      c.el.append(h('div', { class: 'col center' }, hd.el, cur, pal, h('div', { class: 'row center' },
        h('button', { class: 'btn', onclick: back }, '⌫ Cofnij'), h('button', { class: 'btn primary', onclick: submit }, '✔ Sprawdź')),
      legend([['⚫', 'dobry kolor i miejsce'], ['⚪', 'dobry kolor, złe miejsce']]), hist));
      newCode();
    },
  });

  /* ---------- Pamięć liczb ---------- */
  def({
    id: 'pamiec', name: 'Pamięć liczb', icon: '🔟', time: 60, cat: 'pamiec',
    goal: 'Zapamiętaj liczbę i wpisz ją, gdy zniknie.',
    desc: 'Zaczynasz od 3 cyfr. Każdy sukces = liczba dłuższa o jedną cyfrę. Pomyłka zabiera 1 z 3 żyć (długość zostaje). Wynik = najdłuższa poprawnie wpisana liczba.',
    ctrl: '👆 klawiatura na ekranie · ⌨️ cyfry + Enter',
    play(c) {
      let len = 3, best = 0, lives = 3, num = '';
      const disp = h('div', { class: 'big-num mono mem-num' });
      const hd = hud({ len: 'Długość: 3', best: 'Rekord: 0', hp: '❤❤❤' });
      const fill = h('div'); const bar = h('div', { class: 'mem-bar' }, fill);
      const np = numpad(c, { maxLen: 14, hint: 'wpisz liczbę', onSubmit: (v) => submit(v) });
      const report = () => {
        c.score(best * 10 + lives, `${best} cyfr · ${'❤'.repeat(lives) || '💀'}`);
        hd.set('len', `Długość: ${len}`); hd.set('best', `Rekord: ${best}`); hd.set('hp', '❤'.repeat(lives) || '💀', lives <= 1 ? 'warn' : '');
      };
      const show = () => {
        if (lives <= 0) { c.done(); return; }
        num = Array.from({ length: len }, (_, i) => ri(c.rng, i ? 0 : 1, 9)).join('');
        disp.textContent = num; disp.classList.remove('hidden'); np.clear(); np.enable(false); report();
        const ms = 900 + len * 450;
        fill.style.transition = 'none'; fill.style.width = '100%'; void fill.offsetWidth;
        fill.style.transition = `width ${ms}ms linear`; fill.style.width = '0%';
        c.after(() => { disp.textContent = '•'.repeat(len); disp.classList.add('hidden'); np.enable(true); }, ms);
      };
      const submit = (v) => {
        if (!c.alive) return; np.enable(false);
        if (v === num) { best = Math.max(best, len); len++; disp.textContent = `✔ ${num}`; sfx('ok'); pop(disp, '+1 cyfra', 'ok'); }
        else { lives--; disp.textContent = `✘ ${num}`; sfx('bad'); shake(disp, false); }
        disp.classList.remove('hidden'); report(); c.after(show, 1300);
      };
      c.el.append(h('div', { class: 'col center' }, hd.el, disp, bar, np.el)); show();
    },
  });

  /* ---------- Skoczek ---------- */
  def({
    id: 'skoczek', name: 'Skoczek', icon: '🦘', time: 30, cat: 'zrecznosc',
    goal: 'Przeskakuj przeszkody i biegnij jak najdalej.',
    desc: 'Biegniesz sam, coraz szybciej — ty tylko skaczesz. 3 życia, każde zderzenie zabiera jedno. Wynik = przebiegnięte metry.',
    ctrl: '👆 klik/stuknięcie · ⌨️ spacja / ↑',
    play(c) {
      const W = 480, H = 270, GY = 222, PX = 70; const [cv, g] = c.canvas(W, H); c.el.append(cv);
      const plan = []; { let tt = 1.4; while (tt < 60) { plan.push({ t: tt, w: ri(c.rng, 16, 30), h: ri(c.rng, 24, 52), w2: c.rng() < 0.25 ? ri(c.rng, 14, 22) : 0 }); tt += 0.8 + c.rng() * 1.1; } }
      const obs = []; let t = 0, pi = 0, dist = 0, y = 0, vy = 0, lives = 3, inv = 0, over = false, acc = 0;
      const jump = () => { if (!over && y === 0 && c.alive) { vy = 650; sfx('whoosh'); } };
      c.on(cv, 'pointerdown', (e) => { e.preventDefault(); jump(); }); c.keys((k) => { if (k === 'space' || k === 'up') jump(); });
      const report = () => c.score(Math.floor(dist / 10) * 10 + lives, `${Math.floor(dist / 10)} m · ${'❤'.repeat(lives) || '💀'}`);
      c.loop((dt) => {
        if (!over) {
          t += dt; const v = 280 + t * 9; dist += v * dt; inv = Math.max(0, inv - dt);
          vy -= 1900 * dt; y += vy * dt; if (y <= 0) { y = 0; vy = 0; }
          while (pi < plan.length && plan[pi].t <= t) { const p = plan[pi++]; obs.push({ x: W + 10, w: p.w, h: p.h }); if (p.w2) obs.push({ x: W + 14 + p.w, w: p.w2, h: Math.max(20, p.h - 14) }); }
          for (const o of obs) o.x -= v * dt;
          while (obs.length && obs[0].x + obs[0].w < -20) obs.shift();
          if (!inv) for (const o of obs) if (PX + 11 > o.x && PX - 11 < o.x + o.w && y < o.h - 2) {
            lives--; inv = 1.2; sfx('bad'); report(); if (lives <= 0) { over = true; sfx('boom'); c.after(() => c.done(), 800); } break;
          }
          acc += dt; if (acc > 0.25) { acc = 0; report(); }
        }
        const sky = g.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, '#2b1d66'); sky.addColorStop(1, '#ff8fab'); g.fillStyle = sky; g.fillRect(0, 0, W, H);
        g.fillStyle = 'rgba(255,255,255,.12)'; for (let i = 0; i < 6; i++) { const hx = ((i * 97 - dist * 0.2) % (W + 100) + W + 100) % (W + 100) - 50; g.beginPath(); g.arc(hx, 150, 60, Math.PI, 0); g.fill(); }
        g.fillStyle = '#1b1438'; g.fillRect(0, GY, W, H - GY);
        g.fillStyle = 'rgba(255,255,255,.08)'; for (let x = -(dist % 40); x < W; x += 40) g.fillRect(x, GY + 10, 20, 3);
        for (const o of obs) { g.fillStyle = '#51cf66'; g.fillRect(o.x, GY - o.h, o.w, o.h); g.fillStyle = '#2f9e44'; g.fillRect(o.x, GY - o.h, o.w, 4); }
        if (!inv || Math.floor(t * 12) % 2) {
          const top = GY - y - 28; g.fillStyle = c.me.color || '#ffd43b'; g.fillRect(PX - 11, top, 22, 28);
          g.fillStyle = '#fff'; g.fillRect(PX + 2, top + 6, 6, 6); g.fillStyle = '#111'; g.fillRect(PX + 5, top + 8, 3, 3);
          if (y === 0 && !over) { g.fillStyle = c.me.color || '#ffd43b'; const s = Math.sin(t * 20) * 4; g.fillRect(PX - 9 + s, GY - 2, 6, 2); g.fillRect(PX + 3 - s, GY - 2, 6, 2); }
        }
        g.fillStyle = '#fff'; g.font = 'bold 20px sans-serif'; g.textAlign = 'left'; g.fillText(`${Math.floor(dist / 10)} m`, 12, 28);
        g.textAlign = 'right'; g.fillText('❤'.repeat(lives), W - 12, 28);
        if (t < 1.4 && !over) { g.textAlign = 'center'; g.font = 'bold 18px sans-serif'; g.fillText('Stukaj, by skakać!', W / 2, 90); }
        if (over) { g.textAlign = 'center'; g.font = 'bold 28px sans-serif'; g.fillText('Auć! Koniec biegu', W / 2, H / 2 - 20); }
      });
      report();
    },
  });

  /* ---------- Deszcz meteorów ---------- */
  def({
    id: 'meteory', name: 'Deszcz meteorów', icon: '☄️', time: 30, cat: 'zrecznosc',
    goal: 'Klikaj meteory, zanim uderzą w miasto.',
    desc: 'Każdy zestrzelony meteor +1. Miasto wytrzyma 5 uderzeń — potem koniec gry. Meteory spadają coraz gęściej.',
    ctrl: '👆 klik/stuknięcie w meteor',
    play(c) {
      const W = 360, H = 540, GY = H - 46; const [cv, g] = c.canvas(W, H); c.el.append(cv);
      const plan = []; { let tt = 0.4; while (tt < 60) { plan.push({ t: tt, x: ri(c.rng, 24, W - 24), dx: (c.rng() - 0.5) * 70, r: ri(c.rng, 13, 22) }); tt += Math.max(0.28, 0.9 - tt * 0.022) * (0.6 + c.rng() * 0.8); } }
      const bld = Array.from({ length: 9 }, () => ri(c.rng, 14, 40));
      const stars = Array.from({ length: 40 }, () => [Math.random() * W, Math.random() * GY, Math.random()]);
      let t = 0, pi = 0, pts = 0, hp = 5, over = false; const ms = [], fx = [];
      const report = () => c.score(pts * 10 + hp, `${pts} ☄️ · miasto ${hp}/5`);
      c.on(cv, 'pointerdown', (e) => {
        e.preventDefault(); if (over || !c.alive) return; const p = c.pos(e, cv); let best = -1, bd = 1e9;
        ms.forEach((m, i) => { const d = (m.x - p.x) ** 2 + (m.y - p.y) ** 2; if (d < (m.r + 16) ** 2 && d < bd) { bd = d; best = i; } });
        if (best >= 0) { const m = ms.splice(best, 1)[0]; pts++; fx.push({ x: m.x, y: m.y, a: 1, k: 'pop' }); sfx('pop'); report(); }
        else fx.push({ x: p.x, y: p.y, a: 0.6, k: 'miss' });
      });
      c.loop((dt) => {
        if (!over) {
          t += dt;
          while (pi < plan.length && plan[pi].t <= t) { const p = plan[pi++]; ms.push({ x: p.x, y: -24, dx: p.dx, r: p.r, v: 90 + p.t * 5 }); }
          for (let i = ms.length - 1; i >= 0; i--) {
            const m = ms[i]; m.y += m.v * dt; m.x = clamp(m.x + m.dx * dt, 12, W - 12);
            if (m.y + m.r * 0.5 >= GY) { ms.splice(i, 1); hp--; fx.push({ x: m.x, y: GY, a: 1, k: 'boom' }); sfx('boom'); report(); if (hp <= 0) { over = true; c.after(() => c.done(), 800); } }
          }
        }
        const sky = g.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, '#07051a'); sky.addColorStop(1, '#2b1d66'); g.fillStyle = sky; g.fillRect(0, 0, W, H);
        for (const [sx, sy, sa] of stars) { g.fillStyle = `rgba(255,255,255,${0.3 + 0.5 * Math.abs(Math.sin(t + sa * 6))})`; g.fillRect(sx, sy, 2, 2); }
        for (const m of ms) {
          const tr = g.createLinearGradient(m.x, m.y, m.x - m.dx * 0.6, m.y - m.v * 0.6); tr.addColorStop(0, 'rgba(255,170,80,.7)'); tr.addColorStop(1, 'rgba(255,170,80,0)');
          g.strokeStyle = tr; g.lineWidth = m.r; g.lineCap = 'round'; g.beginPath(); g.moveTo(m.x, m.y); g.lineTo(m.x - m.dx * 0.6, m.y - m.v * 0.6); g.stroke();
          g.fillStyle = '#8d6e63'; g.beginPath(); g.arc(m.x, m.y, m.r, 0, Math.PI * 2); g.fill();
          g.fillStyle = '#5d4037'; g.beginPath(); g.arc(m.x - m.r * 0.3, m.y - m.r * 0.2, m.r * 0.3, 0, Math.PI * 2); g.fill();
          if (m.y > GY - 120) { g.strokeStyle = 'rgba(255,80,80,.6)'; g.lineWidth = 2; g.beginPath(); g.arc(m.x, m.y, m.r + 6, 0, Math.PI * 2); g.stroke(); }
        }
        const bw = W / bld.length; bld.forEach((bh, i) => {
          g.fillStyle = hp > 0 ? `hsl(${250 + i * 8},40%,${28 + hp * 4}%)` : '#333'; g.fillRect(i * bw + 2, GY - bh, bw - 4, bh + 46);
          g.fillStyle = hp > 0 ? 'rgba(255,224,102,.7)' : 'rgba(0,0,0,0)'; for (let wy = GY - bh + 6; wy < GY - 4; wy += 9) g.fillRect(i * bw + 8, wy, 4, 4);
        });
        g.fillStyle = '#1b1438'; g.fillRect(0, GY, W, H - GY);
        for (const f of fx) {
          f.a -= dt * 2; if (f.a <= 0) continue;
          g.fillStyle = f.k === 'boom' ? `rgba(255,90,60,${f.a})` : f.k === 'miss' ? `rgba(255,255,255,${f.a * 0.3})` : `rgba(255,255,255,${f.a})`;
          g.beginPath(); g.arc(f.x, f.y, (1 - f.a) * (f.k === 'boom' ? 60 : 30) + 6, 0, Math.PI * 2); g.fill();
        }
        while (fx.length && fx[0].a <= 0) fx.shift();
        g.fillStyle = '#fff'; g.font = 'bold 20px sans-serif'; g.textAlign = 'left'; g.fillText(`☄️ ${pts}`, 10, 30);
        g.textAlign = 'right'; g.fillText(`🏙️ ${'■'.repeat(hp)}`, W - 10, 30);
        if (over) { g.textAlign = 'center'; g.font = 'bold 28px sans-serif'; g.fillText('Miasto zniszczone!', W / 2, H / 2); }
      });
      report();
    },
  });

  /* ---------- Mini sudoku ---------- */
  def({
    id: 'sudoku', name: 'Mini sudoku', icon: '🔲', time: 60, cat: 'logika',
    goal: 'Wypełnij planszę 4×4 cyframi 1–4.',
    desc: 'W każdym wierszu, kolumnie i kwadracie 2×2 każda cyfra może wystąpić tylko raz. Konflikty świecą na czerwono. Rozwiązana plansza +100 pkt i nowa, trudniejsza.',
    ctrl: '👆 wybierz pole, potem cyfrę z przycisków (ponowne stuknięcie w pole zmienia cyfrę) · ⌨️ strzałki + 1–4',
    play(c) {
      let sol, given, b, solved = 0, lock = false, sel = -1;
      const grid = h('div', { class: 'sudoku' });
      const hd = hud({ s: '✔ 0 rozwiązanych', f: 'puste: 0' });
      const conflict = (i) => {
        const v = b[i]; if (!v) return false; const r = i >> 2, k = i % 4;
        for (let j = 0; j < 16; j++) { if (j === i || b[j] !== v) continue; const rj = j >> 2, kj = j % 4; if (rj === r || kj === k || ((rj >> 1) === (r >> 1) && (kj >> 1) === (k >> 1))) return true; }
        return false;
      };
      const filledOk = () => b.filter((v, i) => !given[i] && v === sol[i]).length;
      const report = () => { c.score(solved * 100 + filledOk(), `${solved} rozwiązanych`); hd.set('s', `✔ ${solved} rozwiązanych`); hd.set('f', `puste: ${b.filter((v) => !v).length}`); };
      const render = () => grid.replaceChildren(...b.map((v, i) => h('button', {
        class: 'scell' + (given[i] ? ' given' : '') + (conflict(i) ? ' bad' : '') + (i === sel ? ' sel' : '') + (i % 4 === 1 ? ' br' : '') + ((i >> 2) === 1 ? ' bb' : ''),
        onpointerdown: (e) => { e.preventDefault(); if (given[i]) return; if (sel === i) setV(i, (b[i] % 4) + 1); else { sel = i; sfx('tap'); render(); } },
      }, v || '')));
      const gen = () => {
        const base = [[1, 2, 3, 4], [3, 4, 1, 2], [2, 1, 4, 3], [4, 3, 2, 1]];
        const dig = shuffle(c.rng, [1, 2, 3, 4]);
        const rows = shuffle(c.rng, [0, 1]).flatMap((bd) => shuffle(c.rng, [0, 1]).map((r) => bd * 2 + r));
        const cols = shuffle(c.rng, [0, 1]).flatMap((st) => shuffle(c.rng, [0, 1]).map((k) => st * 2 + k));
        const tr = c.rng() < 0.5; sol = [];
        for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) sol.push(dig[(tr ? base[cols[k]][rows[r]] : base[rows[r]][cols[k]]) - 1]);
        const holes = new Set(shuffle(c.rng, [...Array(16).keys()]).slice(0, 9 + Math.min(solved, 2)));
        given = sol.map((_, i) => !holes.has(i)); b = sol.map((v, i) => (given[i] ? v : 0));
        sel = b.indexOf(0); lock = false; render(); report();
      };
      const setV = (i, v) => {
        if (lock || !c.alive || i < 0 || given[i]) return; b[i] = v; sel = i; sfx(v ? 'tap' : 'flip'); render(); report();
        if (b.every(Boolean) && b.every((_, j) => !conflict(j))) { solved++; lock = true; report(); pop(grid, '+100', 'gold'); win(grid, c, gen, 700); }
        else if (v && conflict(i)) sfx('bad');
      };
      const pad = h('div', { class: 'row center sd-pad' }, ...[1, 2, 3, 4].map((v) => h('button', { class: 'btn big', onpointerdown: (e) => { e.preventDefault(); setV(sel, v); } }, String(v))),
        h('button', { class: 'btn big ghost', onpointerdown: (e) => { e.preventDefault(); setV(sel, 0); } }, '⌫'));
      c.on(window, 'keydown', (e) => {
        if (sel < 0) return;
        if (['1', '2', '3', '4'].includes(e.key)) setV(sel, +e.key);
        else if (e.key === 'Backspace' || e.key === '0') setV(sel, 0);
        else { const d = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -4, ArrowDown: 4 }[e.key]; if (d) { e.preventDefault(); sel = (sel + d + 16) % 16; render(); } }
      });
      c.el.append(h('div', { class: 'col center' }, hd.el, grid, pad)); gen();
    },
  });

  /* ---------- Do dziesięciu ---------- */
  def({
    id: 'dziesiec', name: 'Do dziesięciu', icon: '➕', time: 40, cat: 'wiedza',
    goal: 'Klikaj PARY liczb, które razem dają 10.',
    desc: 'Kliknij jedną liczbę, potem drugą. Suma 10 = +1 i oba pola się odnawiają. Zła para = −1. Ponowne kliknięcie zaznaczonej liczby odznacza ją.',
    ctrl: '👆 klik w dwie liczby',
    play(c) {
      const b = Array.from({ length: 25 }, () => ri(c.rng, 1, 9)); let sel = -1, pts = 0;
      const grid = h('div', { class: 'ten-grid' }); const fb = h('div', { class: 'fb' });
      const hd = hud({ p: '0 par', need: 'Wybierz pierwszą liczbę' });
      const ensure = () => {
        if (b.some((v, i) => b.some((w, j) => j !== i && v + w === 10))) return;
        const i = ri(c.rng, 0, 24); let j = ri(c.rng, 0, 23); if (j >= i) j++; b[j] = 10 - b[i];
      };
      const render = (fresh = []) => {
        grid.replaceChildren(...b.map((v, i) => h('button', {
          class: 'ten-cell' + (i === sel ? ' sel' : '') + (fresh.includes(i) ? ' new' : ''), onpointerdown: (e) => { e.preventDefault(); tap(i); },
        }, v)));
        hd.set('need', sel < 0 ? 'Wybierz pierwszą liczbę' : `Szukaj: ${10 - b[sel]}`, sel < 0 ? '' : 'gold');
      };
      const tap = (i) => {
        if (!c.alive) return;
        if (sel < 0 || sel === i) { sel = sel === i ? -1 : i; sfx('tap'); render(); return; }
        if (b[sel] + b[i] === 10) { pts++; flash(fb, `✔ ${b[sel]} + ${b[i]} = 10`, 'ok'); pop(grid.children[i], '+1', 'ok'); const f = [sel, i]; f.forEach((k) => { b[k] = ri(c.rng, 1, 9); }); sel = -1; ensure(); render(f); }
        else { pts--; flash(fb, `✘ ${b[sel]} + ${b[i]} = ${b[sel] + b[i]}`, 'bad'); sel = -1; shake(grid, false); render(); }
        c.score(pts, `${pts} par`); hd.set('p', `${pts} par`);
      };
      ensure(); render(); c.el.append(h('div', { class: 'col center' }, hd.el, grid, fb)); c.score(0, '0 par');
    },
  });

  /* ---------- Zgadnij liczbę ---------- */
  def({
    id: 'zgadnij', name: 'Zgadnij liczbę', icon: '🤔', time: 45, cat: 'logika',
    goal: 'Odgadnij ukrytą liczbę od 1 do 100.',
    desc: 'Po każdej próbie dowiesz się „więcej” albo „mniej”, a zakres się zawęża. Mniej prób = więcej punktów (1. próba 10 pkt, 2. — 9 pkt…, min. 1). Potem kolejna liczba. Podpowiedź: strzelaj w środek zakresu!',
    ctrl: '👆 klawiatura na ekranie · ⌨️ cyfry + Enter',
    play(c) {
      let target, tries, lo, hi, pts = 0, found = 0;
      const hd = hud({ f: '🎯 0 liczb', p: '0 pkt', t: 'próby: 0' });
      const range = h('div', { class: 'range-bar' }); const rTxt = h('div', { class: 'big-num small mono' }); const fb = h('div', { class: 'fb' });
      const np = numpad(c, { maxLen: 3, hint: '1–100', onSubmit: (v) => submit(+v) });
      const upd = () => {
        rTxt.textContent = `${lo} … ${hi}`;
        range.replaceChildren(h('div', { class: 'range-in', style: { left: `${lo - 1}%`, width: `${hi - lo + 1}%` } }));
        hd.set('f', `🎯 ${found} liczb`); hd.set('p', `${pts} pkt`); hd.set('t', `próby: ${tries}`);
      };
      const newT = () => { target = ri(c.rng, 1, 100); tries = 0; lo = 1; hi = 100; upd(); };
      const submit = (v) => {
        np.clear(); if (!c.alive || !(v >= 1 && v <= 100)) { flash(fb, 'Liczba musi być od 1 do 100', 'bad'); return; }
        tries++;
        if (v === target) { const p = Math.max(1, 11 - tries); pts += p; found++; flash(fb, `🎯 ${v}! +${p} pkt`, 'ok'); pop(rTxt, `+${p}`, 'gold'); c.score(pts, `${found} liczb · ${pts} pkt`); newT(); return; }
        if (v < target) { lo = Math.max(lo, v + 1); flash(fb, `${v} → WIĘCEJ ⬆`, 'info'); } else { hi = Math.min(hi, v - 1); flash(fb, `${v} → MNIEJ ⬇`, 'info'); }
        upd();
      };
      c.el.append(h('div', { class: 'col center' }, hd.el, rTxt, range, fb, np.el));
      newT(); c.score(0, '0 liczb');
    },
  });

  /* ---------- Idealne koło ---------- */
  def({
    id: 'kolo', name: 'Idealne koło', icon: '⭕', time: 30, cat: 'zrecznosc',
    goal: 'Narysuj jak najdoskonalsze koło wokół kropki.',
    desc: '3 próby, liczy się najlepsza. Koło musi okrążyć żółtą kropkę i być zamknięte. Ocena w % (100% = idealne).',
    ctrl: '🖱️ rysuj z wciśniętym przyciskiem · 👆 rysuj palcem',
    play(c) {
      const S = 360, CX = S / 2, CY = S / 2; const [cv, g] = c.canvas(S, S);
      let pts = [], drawing = false, tries = 0, best = 0, lastAcc = null;
      const hd = hud({ t: 'Próba 1/3', b: 'Najlepsze: —' }); const res = h('div', { class: 'big-num small' }, 'Rysuj!');
      const evalC = () => {
        if (pts.length < 20) return [0, 'Za krótko!'];
        const rs = pts.map(([x, y]) => Math.hypot(x - CX, y - CY)); const mean = rs.reduce((a, b) => a + b, 0) / rs.length;
        if (mean < 40) return [0, 'Za małe koło!'];
        let ang = 0;
        for (let i = 1; i < pts.length; i++) { let d = Math.atan2(pts[i][1] - CY, pts[i][0] - CX) - Math.atan2(pts[i - 1][1] - CY, pts[i - 1][0] - CX); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; ang += d; }
        if (Math.abs(ang) < Math.PI * 1.8) return [0, 'Zamknij koło!'];
        const sd = Math.sqrt(rs.reduce((a, r) => a + (r - mean) ** 2, 0) / rs.length);
        const gap = Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) / mean;
        return [clamp(100 - (sd / mean) * 220 - Math.max(0, gap - 0.15) * 30, 0, 100), null];
      };
      const draw = () => {
        g.fillStyle = '#140f2e'; g.fillRect(0, 0, S, S);
        g.strokeStyle = 'rgba(255,255,255,.06)'; g.lineWidth = 1; for (let r = 40; r < S / 2; r += 40) { g.beginPath(); g.arc(CX, CY, r, 0, Math.PI * 2); g.stroke(); }
        g.fillStyle = '#ffd43b'; g.beginPath(); g.arc(CX, CY, 6, 0, Math.PI * 2); g.fill();
        if (pts.length > 1) {
          g.strokeStyle = lastAcc == null ? (c.me.color || '#4dabf7') : `hsl(${lastAcc * 1.2},80%,60%)`; g.lineWidth = 5; g.lineCap = 'round'; g.lineJoin = 'round';
          g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke();
        }
      };
      c.on(cv, 'pointerdown', (e) => { e.preventDefault(); if (tries >= 3 || !c.alive) return; drawing = true; lastAcc = null; const p = c.pos(e, cv); pts = [[p.x, p.y]]; res.textContent = '…'; draw(); });
      c.on(cv, 'pointermove', (e) => { if (!drawing) return; const p = c.pos(e, cv); const l = pts[pts.length - 1]; if (Math.hypot(p.x - l[0], p.y - l[1]) > 2) { pts.push([p.x, p.y]); draw(); } });
      c.on(window, 'pointerup', () => {
        if (!drawing) return; drawing = false; tries++;
        const [acc, msg] = evalC(); lastAcc = acc; best = Math.max(best, acc); draw();
        res.textContent = msg || `${acc.toFixed(1)}%`; sfx(msg ? 'bad' : acc > 90 ? 'win' : 'ok');
        c.score(Math.round(best * 10), `najlepsze ${best.toFixed(1)}%`); hd.set('b', `Najlepsze: ${best.toFixed(1)}%`, best > 90 ? 'gold' : '');
        hd.set('t', tries < 3 ? `Próba ${tries + 1}/3` : 'Koniec prób');
        if (tries >= 3) c.after(() => c.done(), 1500);
      });
      c.el.append(h('div', { class: 'col center' }, hd.el, cv, res)); draw(); c.score(0, 'brak koła');
    },
  });

  /* ---------- Strzałka w środku ---------- */
  def({
    id: 'flanker', name: 'Strzałka w środku', icon: '🏹', time: 30, cat: 'szybkosc',
    goal: 'Wskaż kierunek ŚRODKOWEJ strzałki.',
    desc: 'Patrz tylko na strzałkę w samym środku — boczne strzałki chcą cię zmylić. Dobrze +1, źle −1.',
    ctrl: '⌨️ ← / → · 👆 przyciski',
    play(c) {
      let pts = 0, mid = 'left'; const row = h('div', { class: 'flank' }); const fb = h('div', { class: 'fb' });
      const hd = hud({ p: '0 pkt' });
      const ch = (d) => (d === 'left' ? '◀' : '▶');
      const gen = () => {
        mid = c.rng() < 0.5 ? 'left' : 'right'; const side = c.rng() < 0.5 ? mid : (mid === 'left' ? 'right' : 'left');
        const n = pick(c.rng, [2, 3]);
        row.replaceChildren(...[...Array(n).fill(side), mid, ...Array(n).fill(side)].map((d, i) => h('span', { class: i === n ? 'mid' : '' }, ch(d))));
        row.style.transform = `translateY(${ri(c.rng, -30, 30)}px)`;
      };
      const answer = (d) => { if (!c.alive) return; if (d === mid) { pts++; flash(fb, '✔', 'ok'); } else { pts--; flash(fb, '✘', 'bad'); } c.score(pts, `${pts} pkt`); hd.set('p', `${pts} pkt`); gen(); };
      c.keys((k) => { if (k === 'left' || k === 'right') answer(k); });
      c.el.append(h('div', { class: 'col center' }, hd.el, h('div', { class: 'flank-box' }, row), fb, h('div', { class: 'row center' },
        h('button', { class: 'btn big', onpointerdown: (e) => { e.preventDefault(); answer('left'); } }, '◀ W lewo', kbd('←')),
        h('button', { class: 'btn big', onpointerdown: (e) => { e.preventDefault(); answer('right'); } }, 'W prawo ▶', kbd('→')))));
      gen(); c.score(0, '0 pkt');
    },
  });

  /* ---------- Prawda czy fałsz ---------- */
  def({
    id: 'pf', name: 'Prawda czy fałsz?', icon: '✅', time: 30, cat: 'wiedza',
    goal: 'Oceń błyskawicznie, czy działanie jest poprawne.',
    desc: 'Dobrze +1, źle −1. Uwaga na pułapki: wynik może różnić się tylko o 1 albo o 10!',
    ctrl: '👆 przyciski · ⌨️ ← = prawda, → = fałsz',
    play(c) {
      let pts = 0, truth = true; const q = h('div', { class: 'big-q' }); const fb = h('div', { class: 'fb' });
      const hd = hud({ p: '0 pkt' });
      const gen = () => {
        const op = pick(c.rng, ['+', '−', '×', '÷']); let a, b, r;
        if (op === '+') { a = ri(c.rng, 3, 60); b = ri(c.rng, 3, 60); r = a + b; }
        else if (op === '−') { a = ri(c.rng, 10, 90); b = ri(c.rng, 1, a); r = a - b; }
        else if (op === '×') { a = ri(c.rng, 2, 12); b = ri(c.rng, 2, 12); r = a * b; }
        else { b = ri(c.rng, 2, 10); r = ri(c.rng, 2, 12); a = b * r; }
        truth = c.rng() < 0.5; let shown = r;
        if (!truth) { let k = 0; do { shown = r + pick(c.rng, [-10, -2, -1, 1, 2, 10, op === '×' ? b : 3, op === '×' ? -b : -3]); } while ((shown === r || shown < 0) && ++k < 20); if (shown === r) shown = r + 1; }
        q.textContent = `${a} ${op} ${b} = ${shown}`;
      };
      const answer = (v) => { if (!c.alive) return; if (v === truth) { pts++; flash(fb, '✔', 'ok'); } else { pts--; flash(fb, '✘', 'bad'); } c.score(pts, `${pts} pkt`); hd.set('p', `${pts} pkt`); gen(); };
      c.keys((k) => { if (k === 'left') answer(true); if (k === 'right') answer(false); });
      c.el.append(h('div', { class: 'col center' }, hd.el, q, fb, h('div', { class: 'row center' },
        h('button', { class: 'btn big tf-yes', onpointerdown: (e) => { e.preventDefault(); answer(true); } }, '✔ Prawda', kbd('←')),
        h('button', { class: 'btn big tf-no', onpointerdown: (e) => { e.preventDefault(); answer(false); } }, '✘ Fałsz', kbd('→')))));
      gen(); c.score(0, '0 pkt');
    },
  });

  /* ---------- Zalewanie ---------- */
  def({
    id: 'zalewanie', name: 'Zalewanie', icon: '🌊', time: 60, cat: 'logika',
    goal: 'Zalej całą planszę jednym kolorem w max 16 ruchach.',
    desc: 'Twój obszar (obrysowany) zaczyna się w lewym górnym rogu. Wybór koloru przemalowuje obszar i wchłania sąsiednie pola tego koloru. Zalana plansza +100 pkt; brak ruchów = nowa plansza.',
    ctrl: '👆 klik w kolor z palety (albo w dowolne pole tego koloru) · ⌨️ 1–5',
    play(c) {
      const N = 8, LIM = 16, COLS = ['#ff4d6d', '#4dabf7', '#51cf66', '#ffd43b', '#cc5de8']; let b, moves = 0, boards = 0, lock = false;
      const grid = h('div', { class: 'flood', style: { gridTemplateColumns: `repeat(${N},1fr)` } });
      const cells = Array.from({ length: N * N }, (_, i) => h('div', { class: 'fcell', onpointerdown: (e) => { e.preventDefault(); choose(b[i]); } })); grid.append(...cells);
      const hd = hud({ m: `ruchy: 0/${LIM}`, pct: '0%', b: '✔ 0 plansz' });
      const region = () => {
        const col = b[0], seen = new Set([0]), st = [0];
        while (st.length) { const i = st.pop(), x = i % N, y = (i / N) | 0; for (const j of [x > 0 ? i - 1 : -1, x < N - 1 ? i + 1 : -1, y > 0 ? i - N : -1, y < N - 1 ? i + N : -1]) if (j >= 0 && !seen.has(j) && b[j] === col) { seen.add(j); st.push(j); } }
        return seen;
      };
      const report = () => {
        const pct = Math.floor((region().size / (N * N)) * 100); c.score(boards * 100 + Math.min(99, pct), `${boards} plansz · ${pct}%`);
        hd.set('m', `ruchy: ${moves}/${LIM}`, LIM - moves <= 3 ? 'warn' : ''); hd.set('pct', `zalane: ${pct}%`); hd.set('b', `✔ ${boards} plansz`);
      };
      const render = () => { const reg = region(); cells.forEach((el, i) => { el.style.background = COLS[b[i]]; el.classList.toggle('mine', reg.has(i)); }); };
      const gen = () => { b = Array.from({ length: N * N }, () => ri(c.rng, 0, COLS.length - 1)); moves = 0; lock = false; render(); report(); };
      const choose = (k) => {
        if (lock || !c.alive || k === b[0]) return;
        region().forEach((i) => { b[i] = k; }); moves++; sfx('note' + k); render();
        if (region().size === N * N) { boards++; lock = true; report(); pop(grid, '+100', 'gold'); win(grid, c, gen, 700); return; }
        if (moves >= LIM) { lock = true; report(); shake(grid); hd.set('m', 'Koniec ruchów — nowa plansza', 'warn'); c.after(gen, 1200); return; }
        report();
      };
      c.on(window, 'keydown', (e) => { const k = ['1', '2', '3', '4', '5'].indexOf(e.key); if (k >= 0) choose(k); });
      const pal = h('div', { class: 'row center' }, ...COLS.map((col, k) => h('button', { class: 'fpick', style: { background: col }, onpointerdown: (e) => { e.preventDefault(); choose(k); } }, kbd(k + 1))));
      c.el.append(h('div', { class: 'col center' }, hd.el, grid, pal)); gen();
    },
  });
}
