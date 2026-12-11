// Ekran gry: mapa + panele (DEFCON, tempo, wyniki, dziennik, czat, rozkazy), skróty klawiszowe, ekran końca.
import { h, fmt, toast } from './util.js';
import { TERR, NAME, MODE_NAME, DEFCON_TXT, PHASES, U, PLACE_ORDER, SPEEDS, TEAMS, STRUCT, AIR, SCORE_MODES } from './rules.js';
import { score, standings, nukesLeft, canMove, airCapable, TICK_MS } from './sim.js';
import { MapView, colorOf } from './render.js';
import { sfx, setMuted, audio, humStart, humStop } from './audio.js';

const ICON = { silo: '▲', radar: '◠', base: '▭', bship: '◆', carrier: '▬', sub: '⬮' };
const KEYS = { silo: '1', radar: '2', base: '3', bship: '4', carrier: '5', sub: '6' };
const SEG_COL = { 5: '#5aa9ff', 4: '#5ce0c0', 3: '#ffe14d', 2: '#ff9f40', 1: '#ff3b3b' };
const KIND_INFO = {
  silo: `obrona plot. ${U.silo.ad}° albo ${U.silo.ammo} rakiet`, radar: `wykrywa w promieniu ${U.radar.sense}°`, base: `${U.base.f} myśliwców, ${U.base.b} bombowców`,
  bship: `działa ${U.bship.rng}°, niszczy okręty i samoloty`, carrier: `${U.carrier.f} myśliwce, ${U.carrier.b} bombowce, sonar`, sub: `${U.sub.ammo} rakiet (zasięg ${U.sub.nuke}°), torpedy`,
};

export class Hud {
  // o: { session, local, mySlot, isHost(), canPause(), onQuit(), onLobby(), onAgain(), lobbyName }
  constructor(o) {
    Object.assign(this, o);
    this.log = []; this.chatMsgs = []; this.alerts = []; this.panelKey = ''; this.lastUi = 0; this.launchSeen = {}; this.icptN = 0; this.icptT = 0;
    this.endShown = false; this.reclaimed = false; this.helpOpen = false;
    this.session.onEvents = (evs, quiet) => this.onEvents(evs, quiet);
    this.build();
  }
  get sim() { return this.session.sim; }
  build() {
    const cv = h('canvas', { class: 'map' });
    const ui = this.ui = {
      dc: h('div', { class: 'dc' }), spd: h('div', { class: 'spd' }), board: h('div', { class: 'board' }), log: h('div', { class: 'log' }),
      cmd: h('div', { class: 'cmd' }), chat: h('div', { class: 'chat' }), alert: h('div', { class: 'alert' }), tip: h('div', { class: 'tip', style: { display: 'none' } }),
      start: h('div', { class: 'ov clear' }), sync: h('div', { class: 'ov', style: { display: 'none' } }), end: h('div', { class: 'ov', style: { display: 'none' } }),
      help: h('div', { class: 'ov', style: { display: 'none' } }), paused: h('div', { class: 'ov clear', style: { display: 'none' } }, h('div', { class: 'bigtext' }, 'PAUZA')),
      desync: h('div', { class: 'banner', style: { display: 'none' } }), side: null,
    };
    ui.chatMsgs = h('div', { class: 'msgs' });
    ui.chatIn = h('input', { class: 'inp', maxlength: 160, placeholder: 'Wiadomość… (Enter wysyła, Esc zamyka)' });
    ui.chatIn.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') { const m = ui.chatIn.value.trim(); if (m) this.session.send({ t: 'chat', m, n: this.myName }); ui.chatIn.value = ''; this.closeChat(); }
      if (e.key === 'Escape') this.closeChat();
    });
    ui.chat.append(ui.chatMsgs, ui.chatIn);
    if (this.local) ui.chat.style.display = 'none';
    const mute = h('button', { class: 'btn sm ghost', title: 'Dźwięk (M)' }, audio.muted ? '🔇' : '🔊');
    mute.onclick = () => { setMuted(!audio.muted); mute.textContent = audio.muted ? '🔇' : '🔊'; };
    this.ui.mute = mute;
    this.ui.pauseBtn = h('button', { class: 'btn sm', title: 'Pauza (P)', onclick: () => this.togglePause() }, '❚❚');
    ui.side = h('div', { class: 'side' }, ui.board, ui.log);
    const top = h('div', { class: 'hudtr' }, ui.spd, this.ui.pauseBtn,
      h('button', { class: 'btn sm mobbar', onclick: () => ui.side.classList.toggle('show') }, '☰'),
      h('button', { class: 'btn sm ghost opt', title: 'Cała mapa (F)', onclick: () => this.view.fit() }, '🌍'),
      h('button', { class: 'btn sm ghost opt', title: 'Twoje terytorium (H)', onclick: () => this.view.focusTerr(this.mySlot) }, '⌂'),
      mute, h('button', { class: 'btn sm ghost', title: 'Pomoc (F1)', onclick: () => this.toggleHelp() }, '?'),
      h('button', { class: 'btn sm red', onclick: () => this.quit() }, 'Wyjdź'));
    this.root = h('div', { class: 'game' }, cv, h('div', { class: 'hudtl' }, h('div', { class: 'brand' }, 'STREFA ZERO'), ui.dc), top, ui.side, ui.chat, ui.cmd, ui.alert, ui.tip,
      ui.desync, ui.start, ui.sync, ui.paused, ui.end, ui.help);
    document.getElementById('app').replaceChildren(this.root);
    this.view = new MapView(cv, {
      sim: () => this.session.sim, me: () => this.mySlot, alpha: () => Math.min(1, (performance.now() - this.session.lastStepAt) / TICK_MS),
      send: (c) => this.session.send(c), hint: (t) => this.alert(t, 'amber', 2200), changed: () => { this.panelKey = ''; this.updatePanel(); },
      sound: (k) => sfx(k), keepSel: () => false,
    });
    this.view.focusTerr(this.mySlot);
    cv.addEventListener('pointermove', (e) => this.tooltip(e));
    cv.addEventListener('pointerleave', () => { ui.tip.style.display = 'none'; });
    this._kd = (e) => this.key(e); window.addEventListener('keydown', this._kd);
    this.buildHelp();
    this.raf = requestAnimationFrame(() => this.frame());
    this.bg = setInterval(() => { if (performance.now() - (this.lastFrame || 0) > 400) this.tick(); }, 250); // karta w tle
  }
  destroy() { cancelAnimationFrame(this.raf); clearInterval(this.bg); window.removeEventListener('keydown', this._kd); this.view.destroy(); humStop(); this.dead = true; }
  get myName() { return this.mySlot >= 0 ? this.sim.players[this.mySlot].name : (this.specName || 'widz'); }

  /* ---------- pętla ---------- */
  tick() {
    if (this.dead) return false;
    const catching = this.session.pump();
    const sim = this.sim;
    if (!catching && this.mySlot >= 0 && !this.local && !this.reclaimed && sim.players[this.mySlot].bot) { this.reclaimed = true; this.session.send({ t: 'human' }); }
    if (sim.ended && !this.endShown) { this.endShown = true; setTimeout(() => this.showEnd(), 1800); }
    return catching;
  }
  frame() {
    if (this.dead) return;
    this.lastFrame = performance.now();
    let catching = false;
    try { catching = this.tick(); this.view.draw(); } catch (e) { console.error(e); }
    const now = performance.now();
    if (now - this.lastUi > 200) { this.lastUi = now; try { this.updateUi(catching); } catch (e) { console.error(e); } }
    this.raf = requestAnimationFrame(() => this.frame());
  }

  /* ---------- zdarzenia symulacji ---------- */
  onEvents(evs, quiet) {
    const sim = this.sim, me = this.mySlot, P = (o) => sim.players[o];
    for (const e of evs) {
      switch (e.k) {
        case 'defcon':
          this.addLog(`DEFCON ${e.d} — ${DEFCON_TXT[e.d]}`, e.d === 1 ? 'd1' : 'lvl');
          if (!quiet) { this.alert(`DEFCON ${e.d}`, e.d === 1 ? 'red big' : 'amber big', 3500); this.alert(DEFCON_TXT[e.d], '', 3500); sfx(e.d === 1 ? 'defcon1' : 'defcon'); if (e.d === 1) humStart(); }
          break;
        case 'launch':
          if (me >= 0 && P(e.o).team && P(me).team === P(e.o).team && e.o !== me) break;
          if (e.o === me) { if (!quiet) sfx('launch'); break; }
          if (sim.t - (this.launchSeen[e.o] || -99) > 10) {
            this.launchSeen[e.o] = sim.t; this.addLog(`⚠ Wykryto start rakiet: ${P(e.o).name}`, 'warn');
            if (!quiet) { this.alert(`WYKRYTO START RAKIET — ${TERR[e.o].name.toUpperCase()}`, 'red', 3000); sfx('alarm'); }
          }
          break;
        case 'city': {
          const c = sim.cities[e.i]; if (!P(c.t).active || e.kill < 0.15) break;
          if (c.t === me) this.addLog(`☢ ${c.n}: −${e.kill.toFixed(1)} mln${e.o !== me ? ` (${P(e.o).name})` : ''}`, 'bad');
          else if (e.o === me) this.addLog(`☢ ${c.n} (${TERR[c.t].name}): −${e.kill.toFixed(1)} mln`, 'good');
          else if (me < 0) this.addLog(`☢ ${c.n}: −${e.kill.toFixed(1)} mln (${P(e.o).name})`, '');
          break;
        }
        case 'boom': if (!quiet) sfx('boom'); break;
        case 'icpt': if (e.o === me) { this.icptN++; if (!quiet) sfx('icpt'); if (sim.t - this.icptT > 8) { this.addLog(`✓ Obrona przechwyciła rakiety: ${this.icptN}`, 'good'); this.icptN = 0; this.icptT = sim.t; } } break;
        case 'dead':
          if (e.why === 'land') break;
          if (e.o === me) this.addLog(`✝ Stracono: ${NAME[e.uk]}${e.why === 'fuel' ? ' (brak paliwa)' : ''}`, 'bad');
          else if (e.by === me) this.addLog(`✓ Zniszczono: ${NAME[e.uk]} (${P(e.o).name})`, 'good');
          break;
        case 'shot': if (!quiet && (e.o === me) && e.w !== 'ad') sfx('shot'); break;
        case 'chat': this.addChat(e.n, e.m, e.p); if (!quiet) sfx('chat'); break;
        case 'pause': this.addLog(e.v ? 'Gra wstrzymana' : 'Gra wznowiona', 'lvl'); break;
        case 'botctl': if (!this.local) this.addLog(e.bot ? `${P(e.p).name} — rozłączony, steruje bot` : `${P(e.p).name} wraca do gry`, 'warn'); break;
        case 'endsoon': this.addLog('Arsenały niemal wyczerpane — wojna dobiega końca', 'warn'); if (!quiet) this.alert('KONIEC WOJNY ZA CHWILĘ', 'amber', 4000); break;
        case 'end': if (!quiet) sfx('end'); humStop(); break;
      }
    }
    this.view.consume(evs, quiet);
  }
  addLog(txt, cls = '') { this.log.unshift({ txt, cls, t: this.sim.t }); if (this.log.length > 80) this.log.length = 80; this.logDirty = true; }
  addChat(n, m, p) {
    const col = p >= 0 ? TERR[p].color : '#9fb3c8';
    const el = h('div', { class: 'msg' }, h('b', { style: { color: col } }, n + ': '), m);
    this.ui.chatMsgs.append(el); while (this.ui.chatMsgs.children.length > 8) this.ui.chatMsgs.firstChild.remove();
    setTimeout(() => el.classList.add('old'), 12000);
    this.log.unshift({ txt: `${n}: ${m}`, cls: 'chat', t: this.sim.t }); this.logDirty = true;
  }
  alert(txt, cls = '', ms = 2500) {
    const el = h('div', { class: 'al ' + cls }, txt); this.ui.alert.append(el);
    while (this.ui.alert.children.length > 4) this.ui.alert.firstChild.remove();
    setTimeout(() => el.remove(), ms);
  }
  openChat() { if (this.local) return; this.ui.chat.classList.add('open'); this.ui.chatIn.focus(); }
  closeChat() { this.ui.chat.classList.remove('open'); this.ui.chatIn.blur(); }
  togglePause() {
    if (!this.canPause()) { this.alert('Pauzę może włączyć tylko host', 'amber'); return; }
    this.session.send({ t: 'pause', v: !this.sim.paused });
  }

  /* ---------- klawiatura ---------- */
  key(e) {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA')) return;
    const k = e.key, v = this.view, sim = this.sim;
    if (k === 'F1' || k === '?') { e.preventDefault(); this.toggleHelp(); return; }
    if (k === 'Escape') { if (this.helpOpen) this.toggleHelp(); else v.cancel(); return; }
    if (k === 'Enter') { e.preventDefault(); this.openChat(); return; }
    const lk = k.toLowerCase();
    if (lk === 'f') v.fit(); else if (lk === 'h') v.focusTerr(this.mySlot);
    else if (lk === 'p') this.togglePause();
    else if (lk === 'm') this.ui.mute.click();
    else if (k === '+' || k === '=') v.zoomAt(v.W / 2, v.H / 2, 1.25); else if (k === '-' || k === '_') v.zoomAt(v.W / 2, v.H / 2, 0.8);
    else if (k.startsWith('Arrow')) { const d = 60 / v.cam.z; if (k === 'ArrowLeft') v.cam.x -= d; if (k === 'ArrowRight') v.cam.x += d; if (k === 'ArrowUp') v.cam.y -= d; if (k === 'ArrowDown') v.cam.y += d; v.clampCam(); e.preventDefault(); }
    else if (this.mySlot >= 0) {
      const btn = this.ui.cmd.querySelector(`[data-key="${lk}"]`);
      if (btn && !btn.disabled) { btn.click(); e.preventDefault(); }
    }
    void sim;
  }

  /* ---------- panele ---------- */
  updateUi(catching) {
    const sim = this.sim, ui = this.ui, me = this.mySlot, s = this.session;
    const pre = s.now() < s.startAt;
    ui.start.replaceChildren(...(pre ? [h('div', { class: 'bigtext' }, `START ZA ${Math.ceil((s.startAt - s.now()) / 1000)}`)] : []));
    ui.sync.style.display = catching ? '' : 'none';
    if (catching) ui.sync.replaceChildren(h('div', { class: 'card', style: { maxWidth: '360px', textAlign: 'center' } }, h('h3', {}, 'Synchronizacja'), h('p', { class: 'mut' }, `Odtwarzanie przebiegu gry… ${Math.round(s.catchPct * 100)}%`)));
    else if (!s.ready) { ui.sync.style.display = ''; ui.sync.replaceChildren(h('div', { class: 'card' }, 'Łączenie…')); }
    ui.paused.style.display = sim.paused ? '' : 'none';
    ui.pauseBtn.style.display = this.canPause() ? '' : 'none'; ui.pauseBtn.classList.toggle('on', sim.paused);
    if (s.desync && ui.desync.style.display === 'none') {
      ui.desync.replaceChildren('⚠ Twoja symulacja rozjechała się z hostem.', h('button', { class: 'btn sm pri', onclick: async () => { ui.desync.style.display = 'none'; const ok = await s.resync(); toast(ok ? 'Wczytano stan od hosta' : 'Brak zapisu stanu — odśwież stronę'); } }, 'Wczytaj stan hosta'));
      ui.desync.style.display = '';
    }
    // DEFCON
    const d = sim.defcon, next = PHASES[6 - d];
    let timer;
    if (sim.endAt) timer = `KONIEC ZA ${fmt((sim.endAt - sim.t) / sim.speed)}`;
    else if (next != null) timer = `DEFCON ${d - 1} ZA ${fmt((next - sim.t) / sim.speed)}`;
    else timer = `WOJNA · ${fmt((sim.t - sim.d1At) / sim.speed)} · ☢ ${nukesLeft(sim)}`;
    ui.dc.className = 'dc d' + d;
    ui.dc.replaceChildren(
      h('div', { class: 'dc-top' }, h('span', { class: 'dc-n', style: { color: SEG_COL[d] } }, `DEFCON ${d}`),
        h('div', { class: 'segs' }, ...[5, 4, 3, 2, 1].map((n) => h('span', { class: 'seg' + (n >= d ? ' on' : ''), style: n >= d ? { background: SEG_COL[n] } : {} }, n)))),
      h('div', { class: 'dc-t' }, timer), h('div', { class: 'dc-p' }, DEFCON_TXT[d]));
    // tempo
    const myVote = me >= 0 ? sim.players[me].vote : null;
    ui.spd.replaceChildren(h('span', { class: 'lab', title: 'Tempo gry = najniższy głos spośród graczy' }, `TEMPO ×${sim.speed}`),
      ...(me >= 0 && !sim.players[me].bot ? SPEEDS.map((v) => h('button', { class: 'btn' + (v === myVote ? ' on' : ''), title: this.local ? '' : 'Twój głos', onclick: () => this.session.send({ t: 'speed', v }) }, '×' + v)) : []));
    this.updateBoard();
    if (this.logDirty || !ui.log.firstChild) {
      this.logDirty = false;
      ui.log.replaceChildren(h('div', { class: 'bt' }, h('span', {}, 'DZIENNIK')), ...this.log.slice(0, 40).map((l) => h('div', { class: 'll ' + l.cls }, h('span', { class: 'tm' }, fmt(l.t)), l.txt)));
    }
    this.updatePanel();
  }
  updateBoard() {
    const sim = this.sim, me = this.mySlot;
    const st = standings(sim), teams = st.some((t) => t.team);
    const rows = [h('div', { class: 'bt' }, h('span', {}, 'WYNIKI'), h('span', {}, SCORE_MODES[sim.cfg.score].split(':')[0].toUpperCase()))];
    for (const t of st) {
      if (teams && t.team) rows.push(h('div', { class: 'teamh' }, h('span', {}, TEAMS[t.team]), h('span', {}, t.score)));
      for (const p of [...t.players].sort((a, b) => score(sim, b) - score(sim, a))) {
        const pct = p.pop0 ? Math.max(0, p.pop / p.pop0) : 0;
        rows.push(h('div', { class: 'br' + (p.slot === me ? ' me' : ''), style: { '--c': TERR[p.slot].color } },
          h('span', { class: 'sw' }), h('span', { class: 'bn', title: p.name }, (p.bot ? '🤖 ' : '') + p.name + (p.slot === me ? ' (ty)' : '')), h('span', { class: 'bs' }, score(sim, p)),
          h('div', { class: 'bb' }, h('span', { class: 'bar', title: 'Ocalała ludność' }, h('i', { style: { width: (pct * 100).toFixed(1) + '%' } })), `${Math.max(0, p.pop).toFixed(0)}/${p.pop0.toFixed(0)} mln`)));
      }
    }
    this.ui.board.replaceChildren(...rows);
  }
  updatePanel() {
    const sim = this.sim, me = this.mySlot, v = this.view, ui = this.ui;
    if (me < 0) {
      const sel = [...v.sel].map((id) => sim.units.find((u) => u.id === id)).filter(Boolean);
      const k = 'spec' + sel.map((u) => u.id).join(','); if (k === this.panelKey) return; this.panelKey = k;
      ui.cmd.replaceChildren(h('div', { class: 'hintline' }, '👁 Tryb obserwatora — widzisz wszystko. Kółko = przybliżenie, przeciąganie = przesuwanie, F = cała mapa.'));
      return;
    }
    const p = sim.players[me];
    if (p.bot && !this.local) { if (this.panelKey !== 'bot') { this.panelKey = 'bot'; ui.cmd.replaceChildren(h('div', { class: 'hintline' }, '🤖 Twoim terytorium tymczasowo steruje bot — odzyskiwanie kontroli…')); } return; }
    const sel = v.selUnits();
    const pend = (k) => v.pending.filter((q) => q.k === k).length;
    const stock = sim.defcon >= 4 ? PLACE_ORDER.filter((k) => (p.stock[k] || 0) - pend(k) > 0) : [];
    const key = JSON.stringify([sim.defcon, v.mode, stock.map((k) => p.stock[k] - pend(k)), sel.map((u) => [u.id, u.mode, u.ammo, u.f, u.b, u.bn, u.sw > 0, u.q && u.q.length, u.path && u.path.length > 0, u.hp])]);
    if (key === this.panelKey) return; this.panelKey = key;
    const parts = [];
    const B = (label, key, on, cls, fn, title, dis) => h('button', { class: 'btn sm ' + (cls || '') + (on ? ' on' : ''), 'data-key': key || null, title: title || null, disabled: !!dis, onclick: fn }, label, key ? h('kbd', {}, key.toUpperCase()) : null);
    if (stock.length) {
      parts.push(h('div', { class: 'grp' }, h('span', { class: 'gl' }, 'ROZMIEŚĆ'),
        ...stock.map((k) => h('button', { class: 'btn sm unitbtn' + (v.mode === 'place:' + k ? ' on' : ''), 'data-key': KEYS[k], title: KIND_INFO[k], onclick: () => v.setMode(v.mode === 'place:' + k ? null : 'place:' + k) },
          h('span', { style: { color: TERR[me].color } }, ICON[k]), NAME[k], h('span', { class: 'cnt' }, '×' + (p.stock[k] - pend(k))), h('kbd', {}, KEYS[k]))),
        B('Rozmieść resztę', null, false, 'ghost', () => { this.session.send({ t: 'auto' }); v.setMode(null); }, 'Ustaw automatycznie wszystkie nierozmieszczone jednostki')));
    }
    if (sel.length) {
      const by = {}; for (const u of sel) (by[u.k] ||= []).push(u);
      const ids = (a) => a.map((u) => u.id);
      const sw = (a) => { const t = Math.max(...a.map((u) => u.sw || 0)); return t > 0 ? h('span', { class: 'mut' }, ` · zmiana trybu ${Math.ceil(t / sim.speed)} s`) : null; };
      if (by.silo) {
        const a = by.silo, ammo = a.reduce((s, u) => s + u.ammo, 0), q = a.reduce((s, u) => s + u.q.length, 0), atk = a.filter((u) => u.mode === 'nuke').length;
        parts.push(h('div', { class: 'grp' }, h('span', { class: 'gl' }, `▲ Silosy ×${a.length} · ☢ ${ammo}${q ? ` (w kolejce ${q})` : ''} · atak ${atk}/${a.length}`, sw(a)),
          B('🛡 Obrona', 'q', atk === 0, '', () => this.session.send({ t: 'mode', ids: ids(a), m: 'air' }), 'Zestrzeliwuje rakiety i samoloty w promieniu ' + U.silo.ad + '°'),
          B('☢ Tryb ataku', 'e', atk === a.length, 'red', () => this.session.send({ t: 'mode', ids: ids(a), m: 'nuke' }), `Przełączenie trwa ${U.silo.sw} s gry. Silos w trybie ataku nie broni.`),
          B('🎯 Wyznacz cele', 't', v.mode === 'target', 'red', () => v.setMode(v.mode === 'target' ? null : 'target'), 'Klik = 1 rakieta, Shift+klik = rakieta z każdego silosu. Odpalenie przy DEFCON 1.', sim.defcon > 3 || ammo - q <= 0),
          q ? B('✕ Wyczyść cele', 'x', false, 'ghost', () => this.session.send({ t: 'clear', ids: ids(a) })) : null));
      }
      if (by.sub) {
        const a = by.sub, ammo = a.reduce((s, u) => s + u.ammo, 0), q = a.reduce((s, u) => s + u.q.length, 0), up = a.filter((u) => u.mode === 'nuke').length;
        parts.push(h('div', { class: 'grp' }, h('span', { class: 'gl' }, `⬮ Okręty podw. ×${a.length} · ☢ ${ammo} · zasięg ${U.sub.nuke}°`, sw(a)),
          B('🌊 Zanurz', 'q', up === 0, '', () => this.session.send({ t: 'mode', ids: ids(a), m: 'move' }), 'Ukryty, może płynąć i atakować torpedami'),
          B('☢ Wynurz do ataku', 'e', up === a.length, 'red', () => this.session.send({ t: 'mode', ids: ids(a), m: 'nuke' }), 'Staje i staje się widoczny; potem może odpalać rakiety'),
          B('🎯 Wyznacz cele', 't', v.mode === 'target', 'red', () => v.setMode(v.mode === 'target' ? null : 'target'), null, sim.defcon > 3 || ammo - q <= 0),
          a.some((u) => u.path.length) ? B('■ Stop', 's', false, 'ghost', () => this.session.send({ t: 'stop', ids: ids(a) })) : null));
      }
      const air = [...(by.base || []), ...(by.carrier || [])];
      if (by.carrier) {
        const a = by.carrier, aswN = a.filter((u) => u.mode === 'asw').length;
        parts.push(h('div', { class: 'grp' }, h('span', { class: 'gl' }, `▬ Lotniskowce ×${a.length} · ✈ ${a.reduce((s, u) => s + u.f, 0)} · 💣 ${a.reduce((s, u) => s + u.b, 0)} (☢ ${a.reduce((s, u) => s + u.bn, 0)})`, sw(a)),
          B('✈ Lotnictwo', 'q', aswN === 0, '', () => this.session.send({ t: 'mode', ids: ids(a), m: 'air' }), 'Startują samoloty, lekka obrona plot.'),
          B('🔊 Zwalczanie OP', 'e', aswN === a.length, '', () => this.session.send({ t: 'mode', ids: ids(a), m: 'asw' }), `Sonar ${U.carrier.asw}° i bomby głębinowe przeciw okrętom podwodnym`),
          a.some((u) => u.path.length) ? B('■ Stop', 's', false, 'ghost', () => this.session.send({ t: 'stop', ids: ids(a) })) : null));
      }
      if (by.base) parts.push(h('div', { class: 'grp' }, h('span', { class: 'gl' }, `▭ Lotniska ×${by.base.length} · ✈ ${by.base.reduce((s, u) => s + u.f, 0)} · 💣 ${by.base.reduce((s, u) => s + u.b, 0)} (☢ ${by.base.reduce((s, u) => s + u.bn, 0)})`)));
      if (air.length) {
        const f = air.some((u) => airCapable(u, 'fighter')), b = air.some((u) => airCapable(u, 'bomber'));
        parts.push(h('div', { class: 'grp' }, h('span', { class: 'gl' }, 'Start samolotów:'),
          B('✈ Myśliwiec', 'g', v.mode === 'fighter', '', () => v.setMode(v.mode === 'fighter' ? null : 'fighter'), `Zwiad i przechwytywanie samolotów, zasięg ${U.fighter.fuel / 2 - 1}°`, sim.defcon > 3 || !f),
          B('💣 Bombowiec', 'b', v.mode === 'bomber', 'red', () => v.setMode(v.mode === 'bomber' ? null : 'bomber'), `Przy DEFCON 1 zrzuca bombę jądrową (zasięg ${U.bomber.fuel / 2 - 1}°); wcześniej atakuje okręty`, sim.defcon > 3 || !b)));
      }
      if (by.bship) parts.push(h('div', { class: 'grp' }, h('span', { class: 'gl' }, `◆ Pancerniki ×${by.bship.length} · strzelają do ${U.bship.rng}°`),
        by.bship.some((u) => u.path.length) ? B('■ Stop', 's', false, 'ghost', () => this.session.send({ t: 'stop', ids: ids(by.bship) })) : null));
      if (by.radar) parts.push(h('div', { class: 'grp' }, h('span', { class: 'gl' }, `◠ Radary ×${by.radar.length} · zasięg ${U.radar.sense}°`)));
    }
    let hint;
    if (v.mode === 'target') hint = 'Kliknij cel: 1 rakieta (Shift+klik = z każdej wyrzutni). Rakiety polecą przy DEFCON 1, gdy wyrzutnia jest w trybie ataku. Esc = koniec.';
    else if (v.mode === 'fighter' || v.mode === 'bomber') hint = 'Kliknij cel lotu w zasięgu (przerywany okrąg). Esc = koniec.';
    else if (v.mode && v.mode.startsWith('place:')) hint = 'Kliknij na swoim terytorium (budowle) albo wodach (okręty). Prawy przycisk / Esc = anuluj.';
    else if (sel.some(canMove)) hint = 'Kliknij morze (albo prawy przycisk), by płynąć. Shift+przeciągnij = zaznacz wiele, dwuklik = wszystkie tego typu.';
    else if (!sel.length && !stock.length) hint = sim.defcon >= 4 ? 'Wszystko rozmieszczone. Zaznacz jednostki, by wydać rozkazy.' : 'Kliknij swoją jednostkę · Shift+przeciągnij = zaznacz wiele · dwuklik = wszystkie danego typu · Enter = czat';
    if (hint) parts.push(h('div', { class: 'hintline' }, hint));
    ui.cmd.replaceChildren(...parts);
  }
  tooltip(e) {
    const ui = this.ui, x = this.view.hover, sim = this.sim;
    if (!x) { ui.tip.style.display = 'none'; return; }
    ui.tip.style.display = ''; ui.tip.style.left = Math.min(innerWidth - 290, e.clientX + 14) + 'px'; ui.tip.style.top = e.clientY + 16 + 'px';
    if (x.pop0 != null) { ui.tip.replaceChildren(h('b', {}, x.n), h('br'), `${TERR[x.t].name} · ${x.pop.toFixed(2)} / ${x.pop0.toFixed(2)} mln`); return; }
    const own = sim.players[x.o].name, lines = [`${own}`];
    if (x.k === 'silo') lines.push(`tryb: ${MODE_NAME[x.mode]}${x.sw > 0 ? ' (przełączanie)' : ''}`, x.o === this.mySlot || this.mySlot < 0 ? `☢ ${x.ammo} rakiet` : '');
    if (x.k === 'sub') lines.push(x.mode === 'nuke' ? 'wynurzony' : 'zanurzony', x.o === this.mySlot || this.mySlot < 0 ? `☢ ${x.ammo} rakiet` : '');
    if (x.k === 'carrier') lines.push(`tryb: ${MODE_NAME[x.mode]}`, `✈ ${x.f} · 💣 ${x.b}`);
    if (x.k === 'base') lines.push(`✈ ${x.f} · 💣 ${x.b}`);
    if (AIR.includes(x.k)) lines.push(`paliwo ${Math.round(x.fuel)}°${x.nuke ? ' · ☢ bomba' : ''}`);
    if (U[x.k] && U[x.k].hp > 1) lines.push(`wytrzymałość ${x.hp}/${U[x.k].hp}`);
    ui.tip.replaceChildren(h('b', {}, NAME[x.k]), ...lines.filter(Boolean).flatMap((l) => [h('br'), l]));
  }

  /* ---------- pomoc i koniec ---------- */
  buildHelp() {
    const li = (...a) => h('li', {}, ...a);
    this.ui.help.replaceChildren(h('div', { class: 'card help' }, h('div', { class: 'row between' }, h('h2', {}, 'Jak grać'), h('button', { class: 'btn sm', onclick: () => this.toggleHelp() }, 'Zamknij')),
      h('h3', {}, 'Przebieg'), h('ul', {},
        li(h('b', {}, 'DEFCON 5–4: '), 'rozmieść jednostki na swoim lądzie i wodach (klawisze 1–6). Czego nie rozmieścisz, ustawi się samo przy DEFCON 3.'),
        li(h('b', {}, 'DEFCON 3–2: '), 'flota i lotnictwo walczą. Wpływanie na obce wody jest dozwolone od DEFCON 3.'),
        li(h('b', {}, 'DEFCON 1: '), 'broń jądrowa. Przełącz silosy w tryb ataku (E), wyznacz cele (T) i patrz, jak lecą rakiety. Okręty podwodne wynurzają się do ataku, bombowce niosą bomby.'),
        li(h('b', {}, 'Koniec: '), 'gdy zostanie 20% arsenału — 90 s gry później. Wynik: ', SCORE_MODES[this.sim.cfg.score])),
      h('h3', {}, 'Sterowanie'), h('ul', {},
        li('Klik — zaznacz jednostkę · Shift+klik — dodaj · Shift+przeciągnij — zaznacz obszar · dwuklik — wszystkie tego typu na ekranie'),
        li('Klik na morze / prawy przycisk — płyń zaznaczonymi okrętami · S — stop'),
        li('Q / E — tryby (obrona/atak, zanurzenie/wynurzenie, lotnictwo/zwalczanie OP) · T — cele rakiet · G — myśliwiec · B — bombowiec · X — wyczyść cele'),
        li('Kółko / szczypanie — przybliżenie · przeciąganie — przesuwanie · strzałki · F — cała mapa · H — twoje terytorium · P — pauza · M — dźwięk · Enter — czat')),
      h('h3', {}, 'Wskazówki'), h('ul', {},
        li('Silos w obronie strąca rakiety z szansą ok. 1/3 na strzał — kilka silosów obok wielkich miast to najlepsza tarcza. Silos w trybie ataku nie broni.'),
        li('Odpalenie rakiety zdradza położenie silosu. Okręty podwodne widać tylko z bliska (sonar) albo po ataku.'),
        li('Zmasowana salwa przebija obronę łatwiej niż pojedyncze rakiety. Radary pokazują nadlatujące zagrożenia.'))));
  }
  toggleHelp() { this.helpOpen = !this.helpOpen; this.ui.help.style.display = this.helpOpen ? '' : 'none'; }
  quit() { if (confirm(this.local ? 'Zakończyć grę?' : 'Opuścić grę? Twoje terytorium przejmie bot.')) this.onQuit(); }
  showEnd() {
    const sim = this.sim, me = this.mySlot, st = standings(sim), teams = st.some((t) => t.team);
    const win = st[0]; const winName = win ? (win.team ? TEAMS[win.team] : win.players[0].name) : '—';
    const rows = [];
    for (const t of st) {
      if (teams && t.team) rows.push(h('tr', { class: 'team' }, h('td', {}, TEAMS[t.team]), h('td', {}, t.score), h('td', {}, ''), h('td', {}, ''), h('td', {}, ''), h('td', {}, ''), h('td', {}, '')));
      for (const p of t.players) rows.push(h('tr', { class: p.slot === me ? 'me' : '' },
        h('td', {}, h('span', { class: 'sw', style: { '--c': TERR[p.slot].color, marginRight: '6px' } }), (p.bot ? '🤖 ' : '') + p.name),
        h('td', {}, score(sim, p)), h('td', {}, p.killed.toFixed(1)), h('td', {}, p.lost.toFixed(1)), h('td', {}, Math.round(100 * Math.max(0, p.pop) / (p.pop0 || 1)) + '%'),
        h('td', {}, p.st.fired), h('td', {}, p.st.icpt)));
    }
    const btns = [];
    if (this.local) btns.push(h('button', { class: 'btn pri', onclick: () => this.onAgain() }, '↺ Zagraj ponownie'), h('button', { class: 'btn', onclick: () => this.onQuit() }, 'Menu'));
    else {
      if (this.isHost()) btns.push(h('button', { class: 'btn pri', onclick: () => this.onLobby() }, '↺ Wróć do lobby'));
      else btns.push(h('span', { class: 'mut' }, 'Host może wrócić do lobby i zacząć kolejną grę.'));
      btns.push(h('button', { class: 'btn', onclick: () => this.onQuit() }, 'Wyjdź'));
    }
    btns.push(h('button', { class: 'btn ghost', onclick: () => { this.ui.end.style.display = 'none'; } }, 'Pokaż mapę'));
    this.ui.end.replaceChildren(h('div', { class: 'card endcard' }, h('h2', {}, 'KONIEC WOJNY'),
      h('p', { class: 'mut', style: { textAlign: 'center' } }, `Zwycięża: ${winName}. Zginęło ${sim.players.reduce((s, p) => s + p.lost, 0).toFixed(0)} mln ludzi.`),
      h('table', { class: 'endt' }, h('tr', {}, h('th', {}, 'Gracz'), h('th', {}, 'Wynik'), h('th', {}, 'Zabici'), h('th', {}, 'Straty'), h('th', {}, 'Ocaleni'), h('th', {}, 'Rakiety'), h('th', {}, 'Przechwyc.')), ...rows),
      h('div', { class: 'row' }, ...btns)));
    this.ui.end.style.display = '';
    if (this.onEnded) this.onEnded(st);
  }
}
