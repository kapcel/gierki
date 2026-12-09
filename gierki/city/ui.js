// Interfejs w stylu OpenTTD: pasek narzędzi, okna, narzędzia budowy, minimapa, sterowanie.
import {
  N, NV, IND, HOUSES, CARGO, CARGOS, FREIGHT, VEH, WAGON, KIND, COST, RADIUS, TOWN_NEEDS, COLORS, COLOR_NAMES, MON, DPY, DPM,
  START_YEAR, tilesPerDay, DX, DY, MAXH,
} from './data.js';
import {
  W, G, ti, tx, ty, K, KI, kToI, parseK, inMap, objAt, indAt, slope, isWater, gameNow, dateOf, yearOf, idx, accepts,
  acceptList, supplyList, stTilesOf, stFacilities, capOf, vehValue, vehCostOf, runCostOf, ageYears, vehName, model, money,
  fmt, esc, cargoName, coColor, coName, isAdmin, SET, hostAlive, now, KIND_BIT, vehPos, indOutputs, roadMask, railMask,
} from './world.js';
import * as PL from './plan.js';
import { cam, view, zoom, zoomAt, centerOn, pickTile, pickVertex, vehAt, ZL } from './render.js';
import { send, net } from './sync.js';
import { host, subName, airportCenter } from './sim.js';
import { adminWin } from './admin.js';

const $ = (id) => document.getElementById(id);
export const ui = { tool: 'info', it: null, flip: false, free: false, ordering: null, drag: null, menu: null };

// ---------- narzędzia ----------
export const TOOLS = {
  info: { ic: '🔍', n: 'Informacje', d: 'Kliknij pole, budynek albo pojazd, by zobaczyć szczegóły. Przeciągnij, by przesunąć mapę.' },
  road: { ic: '🛣️', n: 'Droga', drag: 'line', c: COST.road, d: 'Przeciągnij, by zbudować odcinek (Shift = inne załamanie). Przez wodę powstanie most.' },
  stop: { ic: '🚏', n: 'Przystanek', c: COST.stop, d: 'Na prostym, płaskim odcinku drogi (także miejskiej). Autobusy i ciężarówki. Zasięg 3 pola.' },
  rdepot: { ic: '🏚️', n: 'Zajezdnia', c: COST.roadDepot, d: 'Obok drogi. Tu kupujesz autobusy i ciężarówki.' },
  rail: { ic: '🛤️', n: 'Tor', drag: 'line', c: COST.rail, d: 'Przeciągnij, by położyć tor. Przez drogę powstaje przejazd, przez wodę most.' },
  station: { ic: '🚉', n: 'Dworzec', drag: 'line', c: COST.station, d: 'Przeciągnij wzdłuż prostego, płaskiego toru — każde pole to peron. Zasięg 4 pola.' },
  ldepot: { ic: '🚂', n: 'Lokomotywownia', c: COST.railDepot, d: 'Na końcu własnego toru. Tu kupujesz pociągi.' },
  dock: { ic: '⚓', n: 'Port', c: COST.dock, d: 'Na brzegu przy wolnej wodzie. Zasięg 4 pola.' },
  sdepot: { ic: '🛠️', n: 'Stocznia', c: COST.shipDepot, d: 'Na wolnej wodzie. Tu kupujesz statki.' },
  airport: { ic: '✈️', n: 'Lotnisko 3×3', c: COST.airport, area: [3, 3], d: 'Wolny teren 3×3 (zostanie wyrównany). Ma wbudowany hangar. Zasięg 5 pól.' },
  raise: { ic: '⬆️', n: 'Podnieś narożnik', vertex: true, c: COST.terra, d: 'Kliknij narożnik pola, by go podnieść (sąsiedzi dopasują się sami).' },
  lower: { ic: '⬇️', n: 'Obniż narożnik', vertex: true, c: COST.terra, d: 'Kliknij narożnik pola, by go obniżyć.' },
  level: { ic: '▭', n: 'Wyrównaj teren', drag: 'area', c: COST.terra, d: 'Przeciągnij obszar — wyrówna się do wysokości pierwszego narożnika.' },
  trees: { ic: '🌳', n: 'Posadź drzewa', drag: 'area', c: COST.plant, d: 'Przeciągnij obszar. Drzewa przy lasach pomagają leśnictwom.' },
  demolish: { ic: '💥', n: 'Burzenie', drag: 'area', d: 'Kliknij albo przeciągnij obszar. Burzenie domów obniża ocenę firmy w mieście.' },
  hq: { ic: '🏢', n: 'Siedziba firmy', c: COST.hq, d: 'Jedna na firmę. Pokazuje, gdzie jest twoje imperium.' },
  fund: { ic: '🏗️', n: 'Sfinansuj zakład', d: 'Wybierz typ zakładu i kliknij miejsce (z dala od miast i innych zakładów).' },
  orders: { ic: '📋', n: 'Rozkazy', d: 'Klikaj stacje na mapie, by dodać je do rozkazów pojazdu. Esc kończy.' },
};
const MENUS = [
  { id: 'info', ic: '🔍', n: 'Informacje (Esc)', tools: ['info'] },
  { id: 'road', ic: '🛣️', n: 'Drogi', tools: ['road', 'stop', 'rdepot'] },
  { id: 'rail', ic: '🛤️', n: 'Kolej', tools: ['rail', 'station', 'ldepot'] },
  { id: 'water', ic: '⚓', n: 'Żegluga', tools: ['dock', 'sdepot'] },
  { id: 'air', ic: '✈️', n: 'Lotnictwo', tools: ['airport'] },
  { id: 'land', ic: '⛰️', n: 'Teren', tools: ['raise', 'lower', 'level', 'trees', 'hq'] },
  { id: 'ind', ic: '🏗️', n: 'Zakłady', tools: 'fund' },
  { id: 'demolish', ic: '💥', n: 'Burzenie', tools: ['demolish'] },
];
const WINBTN = [
  ['vehs', '🚌', 'Pojazdy'], ['stations', '🚉', 'Stacje'], ['towns', '🏘️', 'Miasta'], ['inds', '🏭', 'Zakłady'], ['subs', '📜', 'Dotacje'],
  ['fin', '💼', 'Finanse'], ['company', '🏢', 'Firma'], ['graphs', '📈', 'Wykresy'], ['league', '🏆', 'Ranking'], ['news', '📰', 'Wiadomości'],
  ['help', '❓', 'Pomoc'], ['settings', '⚙️', 'Ustawienia'], ['admin', '🛡️', 'Administrator'],
];
const C = (n) => Math.round(n * SET().cost);

export function buildToolbar() {
  const tb = $('toolbar'); tb.innerHTML = '';
  for (const m of MENUS) {
    const b = document.createElement('button'); b.textContent = m.ic; b.title = m.n; b.dataset.menu = m.id;
    const on = Array.isArray(m.tools) ? m.tools.includes(ui.tool) : ui.tool === 'fund';
    if (on && ui.tool !== 'info' || (m.id === 'info' && ui.tool === 'info')) b.classList.add('on');
    b.onclick = () => {
      if (Array.isArray(m.tools) && m.tools.length === 1) { setTool(m.tools[0]); closeMenu(); return; }
      ui.menu === m.id ? closeMenu() : openMenu(m, b);
    };
    tb.appendChild(b);
  }
  tb.appendChild(Object.assign(document.createElement('span'), { className: 'sep' }));
  for (const [w, ic, n] of WINBTN) {
    if (w === 'admin' && !isAdmin() && !(W.admins && !Object.keys(W.admins).length)) continue;
    const b = document.createElement('button'); b.textContent = ic; b.title = n; b.onclick = () => openNamed(w); tb.appendChild(b);
  }
}
function openMenu(m, btn) {
  closeMenu(); ui.menu = m.id;
  const el = $('menu'), r = btn.getBoundingClientRect();
  const list = m.tools === 'fund' ? Object.keys(IND) : m.tools;
  el.innerHTML = `<div class="mh">${esc(m.n)}</div>` + list.map((t) => {
    if (m.tools === 'fund') { const T = IND[t]; return `<button class="mi ${ui.tool === 'fund' && ui.it === t ? 'on' : ''}" data-t="fund:${t}"><span class="ic">${T.ic}</span><span class="tt"><b>${T.n}</b><small>${T.out ? 'produkuje: ' + Object.keys(T.out).map(cargoName).join(', ') : 'przyjmuje: ' + Object.keys(T.inp).map(cargoName).join(', ')} · ${T.w}×${T.h}</small></span><span class="pr">${money(PL.fundCost(t))}</span></button>`; }
    const T = TOOLS[t]; return `<button class="mi ${ui.tool === t ? 'on' : ''}" data-t="${t}"><span class="ic">${T.ic}</span><span class="tt"><b>${T.n}</b><small>${T.d}</small></span>${T.c ? `<span class="pr">${money(C(T.c))}</span>` : ''}</button>`;
  }).join('');
  el.style.left = Math.min(innerWidth - 330, r.left) + 'px'; el.style.top = r.bottom + 4 + 'px'; el.style.display = 'block';
  el.querySelectorAll('[data-t]').forEach((b) => (b.onclick = () => { const [t, it] = b.dataset.t.split(':'); setTool(t, it); closeMenu(); }));
}
function closeMenu() { ui.menu = null; $('menu').style.display = 'none'; }
export function setTool(t, it) {
  ui.tool = t; ui.it = it || null; ui.drag = null; view.ov.preview = null; view.ov.vtx = null; view.ov.hoverArea = null;
  if (t !== 'orders') ui.ordering = null;
  buildToolbar();
  const T = TOOLS[t]; if (T && t !== 'info') say(`${T.ic} ${T.n}: ${T.d}`);
  if (t === 'fund' && it) { const I = IND[it]; view.ov.hoverArea = { w: I.w, h: I.h }; say(`🏗️ ${I.n}: kliknij miejsce (${I.w}×${I.h}). Koszt ${money(PL.fundCost(it))}.`); }
  if (t === 'airport') view.ov.hoverArea = { w: 3, h: 3 };
  document.body.style.cursor = t === 'info' ? '' : 'crosshair';
}

// ---------- komunikaty ----------
let sayUntil = 0;
export function say(t, bad) { const s = $('tip'); s.textContent = t; s.className = bad ? 'bad' : ''; sayUntil = performance.now() + 5000; }
export function toast(m, k) {
  const d = document.createElement('div'); d.className = 'toast ' + (k || ''); d.innerHTML = m; $('toasts').prepend(d);
  while ($('toasts').children.length > 5) $('toasts').lastChild.remove();
  setTimeout(() => { d.style.opacity = 0; setTimeout(() => d.remove(), 500); }, k === 'bad' ? 7000 : 5000);
}
export function newsItem(n) {
  const el = $('ticker'); el.innerHTML = esc(n.m); el.dataset.x = n.x ?? ''; el.dataset.y = n.y ?? '';
  el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
  if (wins.has('news')) refresh('news');
}
async function cmd(a, payload, okMsg) {
  const r = await send(a, payload);
  if (!r.ok) toast('⚠ ' + esc(r.m || 'Nie udało się.'), 'bad');
  else if (r.m || okMsg) toast(esc(r.m || okMsg), 'ok');
  return r;
}

// ---------- okna ----------
const wins = new Map();
let zTop = 10, cascade = 0;
export function openWin(key, title, render, opt = {}) {
  let w = wins.get(key);
  if (!w) {
    const el = document.createElement('div'); el.className = 'win'; el.style.zIndex = ++zTop;
    el.innerHTML = `<div class="wh"><b></b><button class="wx" title="Zamknij">✕</button></div><div class="wb"></div>`;
    $('wins').appendChild(el);
    const wdt = opt.w || 360; el.style.width = wdt + 'px';
    const small = innerWidth < 760;
    if (!small) { const n = wins.size % 6; el.style.left = Math.max(60, innerWidth - wdt - 16 - n * 36) + 'px'; el.style.top = 56 + n * 34 + 'px'; cascade++; }
    w = { el, body: el.querySelector('.wb'), render, key };
    wins.set(key, w);
    el.querySelector('.wx').onclick = () => closeWin(key);
    el.addEventListener('pointerdown', () => { el.style.zIndex = ++zTop; });
    dragWin(el, el.querySelector('.wh'));
    w.body.addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (b && !b.disabled) onAction(b.dataset.a, b, w); });
    w.body.addEventListener('change', (e) => { const b = e.target.closest('[data-c]'); if (b) onAction(b.dataset.c, b, w); });
  }
  w.render = render; w.title = title; w.static = !!opt.static; w.el.querySelector('.wh b').textContent = typeof title === 'function' ? title() : title;
  w.el.style.zIndex = ++zTop;
  refresh(key);
  return w;
}
export function closeWin(key) { const w = wins.get(key); if (!w) return; w.el.remove(); wins.delete(key); if (key.startsWith('st:') && view.ov.catchKey === key) { view.ov.catch = null; view.ov.catchKey = null; } if (key.startsWith('veh:') && ui.ordering === key.slice(4)) setTool('info'); if (key.startsWith('veh:') && view.ov.routeKey === key) { view.ov.route = null; view.ov.selVeh = null; } }
function refresh(key) {
  const w = wins.get(key); if (!w) return;
  const focus = document.activeElement && w.el.contains(document.activeElement) && document.activeElement.tagName !== 'BUTTON';
  if (focus) return;                                          // nie przerywaj pisania
  const sc = w.body.scrollTop;
  try { w.body.innerHTML = w.render(); } catch (e) { console.error(e); w.body.innerHTML = '<div class="neg">Błąd okna: ' + esc(e.message) + '</div>'; }
  if (typeof w.title === 'function') w.el.querySelector('.wh b').textContent = w.title();
  w.body.scrollTop = sc;
  if (w.after) w.after();
}
function dragWin(el, h) {
  let d = null;
  h.addEventListener('pointerdown', (e) => { if (e.target.closest('button')) return; d = { x: e.clientX - el.offsetLeft, y: e.clientY - el.offsetTop }; h.setPointerCapture(e.pointerId); });
  h.addEventListener('pointermove', (e) => { if (!d) return; el.style.left = Math.max(0, Math.min(innerWidth - 80, e.clientX - d.x)) + 'px'; el.style.top = Math.max(44, Math.min(innerHeight - 40, e.clientY - d.y)) + 'px'; });
  h.addEventListener('pointerup', () => { d = null; });
}
setInterval(() => { for (const [k, w] of wins) if (!w.static) refresh(k); }, 1000);

// ---------- elementy pomocnicze ----------
const chip = (c, n) => `<span class="chip"><i style="background:${(CARGO[c] || {}).c || '#888'}"></i>${esc(cargoName(c))}${n != null ? ' <b>' + fmt(n) + '</b>' : ''}</span>`;
const bar = (f, col) => `<span class="bar"><i style="width:${Math.max(0, Math.min(100, f * 100)) | 0}%;${col ? 'background:' + col : ''}"></i></span>`;
const ratingCol = (r) => (r >= 0.6 ? '#7dffa0' : r >= 0.35 ? '#f0b24a' : '#ff7a7a');
const go = (x, y, label = '📍') => `<button class="btn sm" data-a="go:${x}:${y}" title="Pokaż na mapie">${label}</button>`;
const dateStr = (d) => { const q = dateOf(d); return `${q.dd} ${MON[q.m]} ${q.y}`; };
const ago = (d) => { const n = Math.floor(gameNow() - d); return n <= 0 ? 'dziś' : n === 1 ? 'wczoraj' : n + ' dni temu'; };
const me = () => W.co[W.uid];
const KIND_STOP = { road: 'przystanki', rail: 'dworce', ship: 'porty', air: 'lotniska' };

// ---------- okna szczegółów ----------
export function openTile(x, y) {
  const i = ti(x, y), o = W.obj.get(i), ind = indAt(x, y);
  if (ind) return openInd(ind);
  if (o && o.t === 's') return openStation(o.s);
  if (o && o.t === 'd') return openDepot(K(x, y));
  if (o && (o.t === 'h' || o.t === 'c') && o.w) return openTown(o.w);
  openWin('tile', 'Informacje o polu', () => {
    const o2 = W.obj.get(i), sl = slope(x, y), gr = ['Woda', 'Łąka', 'Las', 'Piasek', 'Skały', 'Pole uprawne', 'Łąka z drzewami'][W.G[i]];
    let h = `<div class="card"><div>${gr} · pole (${x}, ${y}) · wysokość ${sl.lo}${sl.s ? '–' + sl.hi + ' (zbocze)' : ''}</div>`;
    if (o2) {
      const names = { r: 'Droga', l: 'Tor', x: 'Przejazd kolejowy', q: 'Siedziba firmy' };
      h += `<div><b>${names[o2.t] || o2.t}${o2.b ? ' (most)' : ''}</b> · właściciel: <span class="chip"><i style="background:${coColor(o2.o)}"></i>${esc(coName(o2.o))}</span></div>`;
      if (o2.w && W.towns[o2.w]) h += `<div class="mut">Należy do miasta ${esc(W.towns[o2.w].n)} <button class="btn sm" data-a="town:${o2.w}">otwórz</button></div>`;
    }
    const tw = nearestTownName(x, y); if (tw) h += `<div class="mut">Najbliższe miasto: ${esc(tw)}</div>`;
    return h + '</div>';
  });
}
function nearestTownName(x, y) { let b = null, bd = 1e9; for (const T of Object.values(W.towns)) { const d = Math.hypot(T.x - x, T.y - y); if (d < bd) { bd = d; b = T; } } return b && bd < 40 ? b.n : null; }
export function openStation(sid) {
  const key = 'st:' + sid;
  openWin(key, () => (W.st[sid] ? '🚉 ' + W.st[sid].n : 'Stacja'), () => {
    const S = W.st[sid]; if (!S) return '<div class="mut">Stacja została zburzona.</div>';
    const mine = S.o === W.uid, f = stFacilities(sid), T = gameNow();
    const fac = [['🚏', 1, 'drogowa'], ['🚉', 2, 'kolejowa'], ['⚓', 4, 'port'], ['✈️', 8, 'lotnisko']].filter(([, b]) => f & b).map(([i, , n]) => `${i} ${n}`).join(' · ');
    let h = `<div class="card"><div class="row"><span class="chip"><i style="background:${coColor(S.o)}"></i>${esc(coName(S.o))}</span><span class="mut">${fac}</span>${go(S.x, S.y)}${mine ? `<button class="btn sm" data-a="rename:st:${sid}">✏</button>` : ''}<button class="btn sm ${view.ov.catchKey === key ? 'pri' : ''}" data-a="catch:${sid}">Zasięg</button></div></div>`;
    const c = S.c || {}, rows = Object.entries(c).filter(([, s]) => s.e);
    h += `<div class="sec">Ładunki czekające</div>`;
    if (!rows.length) h += `<div class="mut">Ładunek zacznie spływać po pierwszym postoju pojazdu, który może go zabrać.</div>`;
    else h += `<table><tr><th>Ładunek</th><th class="r">Czeka</th><th>Ocena</th><th class="r">Ost. odbiór</th></tr>` + rows.map(([k, s]) => `<tr><td>${chip(k)}</td><td class="r">${fmt(s.w || 0)}</td><td>${bar((s.r || 0) / 255, ratingCol((s.r || 0) / 255))} ${Math.round((s.r || 0) / 2.55)}%</td><td class="r mut">${ago(s.l ?? T)}</td></tr>`).join('') + `</table>`;
    const acc = acceptList(sid), sup = supplyList(sid);
    h += `<div class="sec">Przyjmuje</div><div>${acc.length ? acc.map((k) => chip(k)).join('') : '<span class="mut">nic — zasięg nie obejmuje odbiorców</span>'}</div>`;
    h += `<div class="sec">Może zabierać</div><div>${sup.length ? sup.map((k) => chip(k)).join('') : '<span class="mut">nic</span>'}</div>`;
    const I = idx(), tw = I.stTown[sid];
    if (tw && W.towns[tw]) h += `<div class="mut" style="margin-top:6px">Obsługuje miasto <a data-a="town:${tw}">${esc(W.towns[tw].n)}</a></div>`;
    const inds = (I.stInd[sid] || []).filter((id) => W.ind[id]);
    if (inds.length) h += `<div class="mut">Zakłady w zasięgu: ${inds.map((id) => `<a data-a="ind:${id}">${esc(W.ind[id].n)}</a>`).join(', ')}</div>`;
    const vs = Object.entries(W.veh).filter(([, v]) => (v.or || []).some((o) => o.s === sid));
    if (vs.length) h += `<div class="sec">Pojazdy (${vs.length})</div>` + vs.slice(0, 12).map(([id, v]) => `<div><a data-a="veh:${id}">${model(v).ic} ${esc(vehName(v, id))}</a> <span class="mut">${esc(coName(v.o))}</span></div>`).join('');
    if (mine && (f & 8)) h += `<button class="btn pri wide" data-a="depot:air:${sid}">✈️ Hangar — kup samolot</button>`;
    return h;
  }, { w: 380 });
}
export function openInd(id) {
  openWin('ind:' + id, () => (W.ind[id] ? `${IND[W.ind[id].t].ic} ${W.ind[id].n}` : 'Zakład'), () => {
    const d = W.ind[id]; if (!d) return '<div class="mut">Zakład został zamknięty.</div>';
    const T = IND[d.t];
    let h = `<div class="card"><div class="row"><b>${T.n}</b>${go(d.x + 1, d.y + 1)}</div>`;
    if (T.pw) h += `<div>⚡ Zasilanie: ${bar(d.pw || 0, '#ffd34a')} ${Math.round((d.pw || 0) * 100)}% <span class="mut">(wydajność ${Math.round((0.6 + 0.4 * (d.pw || 0)) * 100)}%)</span></div>`;
    else if (T.out) h += `<div>⚡ Zasilanie: ${Math.round((d.pw || 0) * 100)}% <span class="mut">(produkcja ${Math.round((0.85 + 0.3 * (d.pw || 0)) * 100)}%)</span></div>`;
    if (T.power) h += `<div>⚡ Moc: <b>${fmt(((d.lci || {}).coal || 0) * 2)} MW</b> <span class="mut">(węgiel z ostatniego miesiąca ×2) · zasila zakłady i miasta w promieniu 40 pól</span></div>`;
    h += '</div>';
    const outs = indOutputs(d.t);
    if (outs.length) {
      h += `<div class="sec">Produkcja w zeszłym miesiącu</div><table><tr><th>Ładunek</th><th class="r">Wyprodukowano</th><th class="r">Przewieziono</th></tr>`;
      for (const c of outs) { const p = (d.lm || {})[c] || 0, t = (d.lt || {})[c] || 0; h += `<tr><td>${chip(c)}</td><td class="r">${fmt(p)}</td><td class="r">${p ? Math.round(t / p * 100) : 0}% ${bar(p ? t / p : 0)}</td></tr>`; }
      h += '</table>';
      if (T.out) h += `<div class="mut">Wydajność bazowa: ${Object.entries(d.p || {}).map(([c, n]) => `${cargoName(c)} ${fmt(n)}/mies.`).join(', ')}. Dobrze obsłużone zakłady zwiększają produkcję; zaniedbane mogą się zamknąć.</div>`;
    }
    if (T.inp) {
      h += `<div class="sec">Przyjmuje</div><table><tr><th>Ładunek</th><th class="r">Dostarczono (mies.)</th><th></th></tr>`;
      for (const [c, rec] of Object.entries(T.inp)) h += `<tr><td>${chip(c)}</td><td class="r">${fmt((d.lci || {})[c] || 0)}</td><td class="mut">${rec === 'boost' ? '+60% stali (paliwo pieca)' : T.power ? 'spalany na prąd' : '→ ' + Object.keys(rec).map(cargoName).join(', ')}</td></tr>`;
      h += '</table>';
    }
    const st = idx().indSt[id] || [];
    h += `<div class="sec">Stacje w zasięgu</div>` + (st.length ? st.filter((s) => W.st[s]).map((s) => `<div><a data-a="st:${s}">${esc(W.st[s].n)}</a> <span class="mut">${esc(coName(W.st[s].o))}</span></div>`).join('') : '<div class="mut">Brak — postaw stację tak, by jej zasięg objął zakład.</div>');
    return h;
  });
}
export function openTown(tid) {
  openWin('town:' + tid, () => (W.towns[tid] ? '🏘️ ' + W.towns[tid].n : 'Miasto'), () => {
    const T = W.towns[tid]; if (!T) return '';
    const pop = T.pop || 0, r = (T.r || {})[W.uid] ?? 50;
    let h = `<div class="card"><div class="row"><b style="font-size:16px">${fmt(pop)} mieszkańców</b><span class="mut">${T.hc || 0} budynków</span>${go(T.x, T.y)}</div>`;
    h += `<div>Rozwój: ${T.gd ? `nowy budynek co ~<b>${T.gd}</b> dni` : '<span class="neg">miasto nie rośnie</span>'} · stacje z kursami: ${T.ns || 0}${(T.fund || 0) > 0 ? ' · <b class="pos">rozbudowa finansowana</b>' : ''}</div>`;
    h += `<div>⚡ Zasilanie: ${bar(T.pw || 0, '#ffd34a')} ${Math.round((T.pw || 0) * 100)}% · 🧱 zapas materiałów: ${fmt(T.mat || 0)} t</div>`;
    h += `<div>Twoja ocena w mieście: ${bar(r / 100, ratingCol(r / 100))} ${Math.round(r)}%</div></div>`;
    h += `<div class="sec">Ostatni miesiąc</div><table><tr><th></th><th class="r">Wytworzono</th><th class="r">Przewieziono</th></tr>
      <tr><td>${chip('pass')}</td><td class="r">${fmt(T.lpg || 0)}</td><td class="r">${fmt(T.lpt || 0)}</td></tr>
      <tr><td>${chip('mail')}</td><td class="r">${fmt(T.lmg || 0)}</td><td class="r">${fmt(T.lmt || 0)}</td></tr></table>`;
    h += `<div class="sec">Potrzeby miasta</div><table><tr><th>Ładunek</th><th class="r">Potrzeba/mies.</th><th class="r">Dostarczono</th><th></th></tr>`;
    for (const [c, nd] of Object.entries(TOWN_NEEDS)) {
      const need = Math.max(5, pop / nd.per), got = (T.ld || {})[c] || 0, active = pop >= nd.from;
      h += `<tr class="${active ? '' : 'mut'}"><td>${chip(c)}</td><td class="r">${active ? fmt(need) : 'od ' + fmt(nd.from) + ' mieszk.'}</td><td class="r">${fmt(got)}</td><td>${active ? bar(Math.min(1, got / need), ratingCol(Math.min(1, got / need))) : ''}</td></tr>`;
    }
    h += `</table><div class="mut" style="font-size:11.5px">Dostawy przyspieszają rozwój (+25% za każdą spełnioną potrzebę), braki go spowalniają. Materiały budowlane są zużywane na większe budynki — bez nich miasto buduje tylko domki.</div>`;
    const sts = (idx().townSt[tid] || []).filter((s) => W.st[s]);
    if (sts.length) h += `<div class="sec">Stacje w mieście</div>` + sts.map((s) => `<div><a data-a="st:${s}">${esc(W.st[s].n)}</a> <span class="mut">${esc(coName(W.st[s].o))}</span></div>`).join('');
    if (me()) {
      const advC = C(3000 + pop * 2), fundC = C(15000 + pop * 12);
      h += `<div class="sec">Władze lokalne</div><div class="row"><button class="btn" data-a="townact:${tid}:adv">📣 Kampania reklamowa (${money(advC)})</button><button class="btn" data-a="townact:${tid}:fund">🏗️ Sfinansuj rozbudowę (${money(fundC)})</button></div>
      <div class="mut" style="font-size:11.5px">Reklama: przez 3 miesiące wyższe oceny twoich stacji w mieście (więcej ładunku). Rozbudowa: 3 miesiące szybszego wzrostu i darmowe materiały.</div>`;
    }
    if (isAdmin()) h += `<div class="row"><button class="btn sm" data-a="adm-grow:${tid}">🛡️ +20 budynków</button><button class="btn sm" data-a="rename:town:${tid}">🛡️ zmień nazwę</button></div>`;
    return h;
  }, { w: 390 });
}
// ---------- pojazd ----------
const STATE = { go: 'jedzie', ld: 'ładuje / rozładowuje', fl: 'czeka na pełny załadunek', stop: 'w zajezdni (zatrzymany)', halt: 'zatrzymany', lost: '⚠ nie może dojechać' };
export function openVeh(id) {
  const key = 'veh:' + id;
  const w = openWin(key, () => (W.veh[id] ? `${model(W.veh[id]).ic} ${vehName(W.veh[id], id)}` : 'Pojazd'), () => {
    const v = W.veh[id]; if (!v) return '<div class="mut">Pojazd sprzedany.</div>';
    const M = model(v), mine = v.o === W.uid, cap = capOf(v);
    let where = STATE[v.st] || v.st;
    if (v.st === 'go' && v.tg && W.st[v.tg]) where = `jedzie do: ${esc(W.st[v.tg].n)}`;
    if (v.st === 'go' && v.dp) where = 'jedzie do zajezdni';
    let h = `<div class="card"><div class="row"><b>${esc(M.n)}</b><span class="chip"><i style="background:${coColor(v.o)}"></i>${esc(coName(v.o))}</span></div>
      <div>${where}</div>
      <div>Ładunek: ${Object.keys(cap).length ? Object.entries(cap).map(([c, n]) => chip(c, ((v.ld || {})[c] || {}).n || 0) + `<span class="mut">/${n}</span>`).join(' ') : '<span class="neg">brak ładowności — przebuduj</span>'}</div>
      <div class="mut">${M.kmh} km/h · wiek ${ageYears(v).toFixed(1)} / ${M.life} lat${v.old ? ' <b class="neg">(stary)</b>' : ''} · wartość ${money(vehValue(v))} · utrzymanie ${money(runCostOf(v))}/rok</div>
      <div>Zysk w tym roku: <b class="${(v.py || 0) >= 0 ? 'pos' : 'neg'}">${money(v.py || 0)}</b> <span class="mut">· w zeszłym: ${money(v.pl || 0)}</span></div></div>`;
    if (mine) {
      const stopped = v.st === 'stop' || v.st === 'halt';
      h += `<div class="row">${stopped ? `<button class="btn pri" data-a="vstart:${id}">▶ Start</button>` : `<button class="btn" data-a="vstop:${id}">⏸ Stop</button>`}
        <button class="btn" data-a="follow:${id}">📍 Śledź</button><button class="btn" data-a="vdepot:${id}">🔧 Do zajezdni</button>
        <button class="btn" data-a="vclone:${id}">⧉ Klonuj</button><button class="btn" data-a="rename:veh:${id}">✏</button><button class="btn red" data-a="vsell:${id}">💰 Sprzedaj</button></div>`;
      if (v.st === 'stop' && (M.cap && M.cap.f || v.wf)) h += `<div class="row">Przebuduj na: <select data-c="vrefit:${id}">${FREIGHT.map((c) => `<option value="${c}" ${v.cg === c ? 'selected' : ''}>${cargoName(c)}</option>`).join('')}</select></div>`;
    }
    h += `<div class="sec">Rozkazy ${mine ? `<button class="btn sm ${ui.ordering === id ? 'pri' : ''}" data-a="ordmode:${id}">${ui.ordering === id ? '✔ Gotowe' : '＋ Dodaj stacje z mapy'}</button>` : ''}</div>`;
    const or = v.or || [];
    if (!or.length) h += `<div class="mut">Brak rozkazów. Kliknij „Dodaj stacje z mapy” i wskaż co najmniej dwie stacje (${KIND_STOP[v.k]}).</div>`;
    h += or.map((o, k) => { const S = W.st[o.s]; return `<div class="order ${k === v.ci ? 'cur' : ''}"><span class="no">${k + 1}</span><a data-a="st:${o.s}">${S ? esc(S.n) : '<span class="neg">(zburzona)</span>'}</a>
      ${mine ? `<label class="mut"><input type="checkbox" data-c="ofull:${id}:${k}" ${o.f & 1 ? 'checked' : ''}> pełny załadunek</label><label class="mut"><input type="checkbox" data-c="ounl:${id}:${k}" ${o.f & 2 ? 'checked' : ''}> tylko rozładuj</label>
      <button class="btn sm" data-a="oup:${id}:${k}" title="W górę">↑</button><button class="btn sm red" data-a="odel:${id}:${k}" title="Usuń">✕</button>` : ''}</div>`; }).join('');
    return h;
  }, { w: 400 });
  view.ov.selVeh = id; view.ov.routeKey = key;
  const v = W.veh[id]; view.ov.route = v ? (v.or || []).filter((o) => W.st[o.s]).map((o) => [W.st[o.s].x, W.st[o.s].y]) : null; view.ov.loop = true;
  w.after = () => { const v2 = W.veh[id]; if (v2 && view.ov.routeKey === key) view.ov.route = (v2.or || []).filter((o) => W.st[o.s]).map((o) => [W.st[o.s].x, W.st[o.s].y]); };
}
// ---------- zajezdnia i zakup ----------
const buy = { m: null, wp: 2, wm: 0, wf: 0, cg: 'coal' };
export function openDepot(key) {
  const air = key.startsWith('air:'), sid = air ? key.slice(4) : null;
  let kind = 'air';
  if (!air) { const [x, y] = parseK(key), o = objAt(x, y); if (!o || o.t !== 'd') return; kind = o.k; }
  const vk = kind === 'ship' ? 'ship' : kind;
  openWin('depot:' + key, air ? `✈️ Hangar: ${W.st[sid] ? W.st[sid].n : ''}` : `${{ road: '🏚️ Zajezdnia', rail: '🚂 Lokomotywownia', ship: '🛠️ Stocznia' }[kind]}`, () => {
    let o = null; if (!air) { const [x, y] = parseK(key); o = objAt(x, y); if (!o) return '<div class="mut">Zajezdnia zburzona.</div>'; }
    const owner = air ? (W.st[sid] || {}).o : o.o, mine = owner === W.uid;
    const inside = Object.entries(W.veh).filter(([, v]) => v.st === 'stop' && v.dep === (air ? sid : key));
    let h = `<div class="sec">W środku (${inside.length})</div>` + (inside.length ? inside.map(([id, v]) => `<div class="row"><a data-a="veh:${id}">${model(v).ic} ${esc(vehName(v, id))}</a>${mine ? `<button class="btn sm" data-a="vstart:${id}">▶</button><button class="btn sm red" data-a="vsell:${id}">💰</button>` : ''}</div>`).join('') : '<div class="mut">pusto</div>');
    if (!mine) return h;
    const y = yearOf(gameNow());
    const models = Object.entries(VEH).filter(([, M]) => M.k === vk && (M.yr <= y || ui.free));
    if (!buy.m || !models.some(([k]) => k === buy.m)) buy.m = (models.slice().reverse().find(([, M]) => !M.cap || !M.cap.mail) || models[0] || [null])[0];
    h += `<div class="sec">Kup nowy pojazd</div>`;
    for (const [k, M] of models) {
      const capS = M.k === 'rail' ? `do ${M.maxw} wagonów` : Object.entries(M.cap).map(([c, n]) => `${n} ${c === 'f' ? 't (dowolny ładunek)' : CARGO[c].u}`).join(' + ');
      h += `<button class="mbtn ${buy.m === k ? 'on' : ''}" data-a="bm:${k}">${M.ic} <b>${esc(M.n)}</b> — ${money(C(M.cost))}${M.yr > y ? ' <span class="neg">(od ' + M.yr + ')</span>' : ''}<br><small>${M.kmh} km/h · ${capS} · utrzymanie ${money(M.run)}/rok · ${M.life} lat</small></button>`;
    }
    const M = VEH[buy.m];
    if (M) {
      if (M.k === 'rail') {
        h += `<div class="sec">Wagony (maks. ${M.maxw})</div>`;
        for (const [w, n] of [['wp', 'p'], ['wm', 'm'], ['wf', 'f']]) h += `<div class="row"><button class="btn sm" data-a="bw-:${w}">−</button><b style="width:20px;text-align:center">${buy[w]}</b><button class="btn sm" data-a="bw+:${w}">+</button><span>${WAGON[n].n} <span class="mut">(${WAGON[n].cap} ${n === 'p' ? 'pas.' : n === 'm' ? 'worków' : 't'}, ${money(C(WAGON[n].cost))})</span></span></div>`;
      }
      if ((M.cap && M.cap.f) || (M.k === 'rail' && buy.wf)) h += `<div class="row">Ładunek: <select data-c="bcg">${FREIGHT.map((c) => `<option value="${c}" ${buy.cg === c ? 'selected' : ''}>${cargoName(c)}</option>`).join('')}</select></div>`;
      const cost = C(vehCostOf(buy.m, M.k === 'rail' ? buy.wp : 0, M.k === 'rail' ? buy.wm : 0, M.k === 'rail' ? buy.wf : 0));
      const tooMany = M.k === 'rail' && buy.wp + buy.wm + buy.wf > M.maxw, none = M.k === 'rail' && !(buy.wp + buy.wm + buy.wf);
      h += `<button class="btn pri wide" data-a="buy:${key}" ${cost > (me() ? me().cash : 0) && !ui.free || tooMany || none ? 'disabled' : ''}>Kup za ${money(cost)}</button>`;
      if (tooMany) h += `<div class="neg">Za dużo wagonów.</div>`;
    }
    return h;
  }, { w: 400 });
}

// ---------- listy ----------
function listVehs() {
  const mine = Object.entries(W.veh).filter(([, v]) => v.o === W.uid);
  if (!mine.length) return `<div class="mut">Nie masz jeszcze pojazdów. Zbuduj dwie stacje połączone drogą lub torem, postaw zajezdnię i kup w niej pojazd.</div>`;
  const by = {}; for (const [id, v] of mine) (by[v.k] = by[v.k] || []).push([id, v]);
  let h = '';
  for (const k of ['road', 'rail', 'ship', 'air']) {
    if (!by[k]) continue;
    h += `<div class="sec">${KIND[k].ic} ${KIND[k].n} (${by[k].length})</div><table>`;
    for (const [id, v] of by[k].sort((a, b) => (b[1].py || 0) - (a[1].py || 0))) h += `<tr><td><a data-a="veh:${id}">${esc(vehName(v, id))}</a><br><small class="mut">${STATE[v.st] || v.st}</small></td><td class="r ${(v.py || 0) >= 0 ? 'pos' : 'neg'}">${money(v.py || 0)}</td><td class="r mut">${money(v.pl || 0)}</td></tr>`;
    h += '</table>';
  }
  return `<div class="mut" style="font-size:11.5px">Zysk w tym roku / w zeszłym</div>` + h;
}
function listStations() {
  const mine = Object.entries(W.st).filter(([, s]) => s.o === W.uid);
  if (!mine.length) return `<div class="mut">Brak stacji. Postaw przystanek (🛣️), dworzec (🛤️), port (⚓) albo lotnisko (✈️).</div>`;
  return mine.map(([sid, S]) => `<div class="card"><div class="row"><a data-a="st:${sid}"><b>${esc(S.n)}</b></a>${go(S.x, S.y)}</div><div>${Object.entries(S.c || {}).filter(([, s]) => s.e).map(([c, s]) => chip(c, s.w || 0) + ` <span class="mut">${Math.round((s.r || 0) / 2.55)}%</span>`).join(' ') || '<span class="mut">brak ruchu</span>'}</div></div>`).join('');
}
let townSort = 'pop';
function listTowns() {
  const list = Object.entries(W.towns).sort((a, b) => (townSort === 'n' ? a[1].n.localeCompare(b[1].n) : (b[1].pop || 0) - (a[1].pop || 0)));
  const tot = list.reduce((a, [, t]) => a + (t.pop || 0), 0);
  return `<div class="row"><span class="mut">Razem ${fmt(tot)} mieszkańców</span><button class="btn sm" data-a="tsort:pop">wg ludności</button><button class="btn sm" data-a="tsort:n">wg nazwy</button></div><table>` + list.map(([id, T]) => `<tr><td><a data-a="town:${id}">${esc(T.n)}</a></td><td class="r">${fmt(T.pop || 0)}</td><td class="mut">${T.ns ? '🚏' + T.ns : ''} ${T.pw > 0 ? '⚡' : ''}</td><td>${go(T.x, T.y)}</td></tr>`).join('') + '</table>';
}
let indFilter = '';
function listInds() {
  let h = `<div class="row"><select data-c="indf"><option value="">Wszystkie zakłady</option>${Object.entries(IND).map(([k, T]) => `<option value="${k}" ${indFilter === k ? 'selected' : ''}>${T.ic} ${T.n}</option>`).join('')}</select></div><table>`;
  for (const [id, d] of Object.entries(W.ind).filter(([, d]) => !indFilter || d.t === indFilter).sort((a, b) => a[1].n.localeCompare(b[1].n))) {
    const outs = indOutputs(d.t), p = outs.reduce((a, c) => a + ((d.lm || {})[c] || 0), 0), t = outs.reduce((a, c) => a + ((d.lt || {})[c] || 0), 0);
    h += `<tr><td>${IND[d.t].ic} <a data-a="ind:${id}">${esc(d.n)}</a></td><td class="r">${outs.length ? fmt(p) : ''}</td><td class="r mut">${p ? Math.round(t / p * 100) + '%' : ''}</td><td>${go(d.x + 1, d.y + 1)}</td></tr>`;
  }
  return h + '</table><div class="mut" style="font-size:11.5px">Produkcja w zeszłym miesiącu i jaki procent przewieziono.</div>';
}
function listSubs() {
  const subs = Object.entries(W.sub || {});
  let h = `<div class="mut">Dotacja: pierwsza firma, która przewiezie wskazany ładunek z jednego miejsca do drugiego, przez rok dostaje podwójną zapłatę na tej trasie.</div>`;
  const open = subs.filter(([, s]) => !s.co), won = subs.filter(([, s]) => s.co);
  h += `<div class="sec">Oferty</div>` + (open.length ? open.map(([, s]) => `<div class="card">${chip(s.c)} z <b>${esc(subName(s, 'src'))}</b> do <b>${esc(subName(s, 'dst'))}</b><div class="mut">oferta ważna do ${dateStr(s.until)}</div></div>`).join('') : '<div class="mut">Brak ofert — nowe pojawiają się co kilka miesięcy.</div>');
  h += `<div class="sec">Przyznane</div>` + (won.length ? won.map(([, s]) => `<div class="card">${chip(s.c)} ${esc(subName(s, 'src'))} → ${esc(subName(s, 'dst'))}<div><span class="chip"><i style="background:${coColor(s.co)}"></i>${esc(coName(s.co))}</span> <span class="mut">do ${dateStr(s.until)}</span></div></div>`).join('') : '<div class="mut">brak</div>');
  return h;
}
// ---------- finanse, firma, ranking, wykresy ----------
const FIN_IN = [['dr', '🚌 Przychody — drogowe'], ['kol', '🚂 Przychody — kolej'], ['wod', '🛳️ Przychody — żegluga'], ['lot', '✈️ Przychody — lotnictwo']];
const FIN_OUT = [['bud', '🏗️ Budowa'], ['poj', '🚆 Zakup pojazdów'], ['ut', '🔧 Utrzymanie pojazdów'], ['inf', '🛤️ Utrzymanie infrastruktury'], ['ods', '🏦 Odsetki od kredytu'], ['inn', '📣 Inne (reklama, dotacje miastom)']];
function finWin() {
  const c = me(); if (!c) return '';
  const set = SET(), f = c.fin || {}, lf = c.lfin || {}, y = yearOf(gameNow());
  const sumIn = (x) => FIN_IN.reduce((a, [k]) => a + (x[k] || 0), 0), sumOut = (x) => FIN_OUT.reduce((a, [k]) => a + (x[k] || 0), 0);
  let h = `<div class="card"><div class="row"><b>Gotówka</b><span class="${c.cash < 0 ? 'neg' : 'pos'}" style="margin-left:auto">${money(c.cash)}</span></div>
    <div class="row"><b>Kredyt</b><span style="margin-left:auto">${money(c.loan || 0)} / ${money(set.loan)}</span></div>
    <div class="row"><button class="btn" data-a="loan:1">Pożycz 10 000 $</button><button class="btn" data-a="loan:-1">Spłać 10 000 $</button><button class="btn sm" data-a="loan:-9">Spłać wszystko</button></div>
    <div class="mut">Oprocentowanie ${set.interest}% rocznie, płatne co miesiąc. Gdy zabraknie gotówki, bank sam dopisze kredyt; bez kredytu przez 6 miesięcy — bankructwo.</div></div>
    <div class="card"><div class="row"><b>Wartość firmy</b><span class="pos" style="margin-left:auto">${money(c.val || 0)}</span></div>
    <div class="row"><b>⛽ Cena paliwa</b><span style="margin-left:auto">${Math.round(((W.meta && W.meta.fuel) || 1) * 100)}%</span></div>
    <div class="mut" style="font-size:11.5px">Cena paliwa wpływa na utrzymanie pojazdów wszystkich firm. Spada, gdy ktoś dowozi paliwo z rafinerii do miast.</div></div>
    <table><tr><th></th><th class="r">${y}</th><th class="r">${lf.y || y - 1}</th></tr>`;
  for (const [k, n] of FIN_IN) h += `<tr><td>${n}</td><td class="r pos">${money(f[k] || 0)}</td><td class="r mut">${money(lf[k] || 0)}</td></tr>`;
  for (const [k, n] of FIN_OUT) h += `<tr><td>${n}</td><td class="r neg">${money(-(f[k] || 0))}</td><td class="r mut">${money(-(lf[k] || 0))}</td></tr>`;
  const r1 = sumIn(f) - sumOut(f), r2 = sumIn(lf) - sumOut(lf);
  h += `<tr><th>Wynik</th><th class="r ${r1 >= 0 ? 'pos' : 'neg'}">${money(r1)}</th><th class="r mut">${money(r2)}</th></tr></table>`;
  return h;
}
function companyWin() {
  const c = me(); if (!c) return '<button class="btn pri" data-a="join">Załóż firmę</button>';
  const used = new Set(Object.entries(W.co).filter(([k]) => k !== W.uid).map(([, x]) => x.c));
  let h = `<div class="card"><div class="row"><b style="font-size:16px">${esc(c.n)}</b><button class="btn sm" data-a="rename:co:">✏ zmień nazwę</button></div>
    <div class="mut">Założona ${dateStr(c.born || 0)} · wartość ${money(c.val || 0)}</div>
    <div class="row" style="margin-top:6px">${COLORS.map((col, k) => `<button class="sw ${c.c === k ? 'on' : ''}" title="${COLOR_NAMES[k]}" style="background:${col}" data-a="color:${k}" ${used.has(k) ? 'disabled' : ''}></button>`).join('')}</div>
    <label class="row"><input type="checkbox" data-c="autorenew" ${c.ar ? 'checked' : ''}> Automatycznie wymieniaj zużyte pojazdy (co roku, gdy masz ponad 20 000 $ rezerwy)</label>
    <div class="row">${c.hq ? `${go(...parseK(c.hq), '📍 Siedziba')}` : '<span class="mut">Brak siedziby.</span>'}<button class="btn sm" data-a="tool:hq">🏢 ${c.hq ? 'Przenieś' : 'Zbuduj'} siedzibę</button></div></div>`;
  h += `<div class="sec">Wszystkie firmy</div>` + Object.entries(W.co).map(([u, x]) => `<div><span class="chip"><i style="background:${coColor(u)}"></i>${esc(x.n)}</span>${online(u) ? ' 🟢' : ''}${u === W.uid ? ' <b>(Ty)</b>' : ''}${W.host && W.host.u === u && hostAlive() ? ' <span class="mut">host</span>' : ''}</div>`).join('');
  return h;
}
const online = (u) => { const p = W.pres[u]; return !!(p && now() - (p.hb || 0) < 30000); };
function leagueWin() {
  const list = Object.entries(W.co).map(([u, c]) => ({ u, ...c })).sort((a, b) => (b.val || 0) - (a.val || 0));
  return `<table><tr><th>#</th><th>Firma</th><th class="r">Wartość</th><th class="r">Pojazdy</th></tr>` + list.map((c, i) => `<tr><td>${i + 1}</td><td><span class="chip"><i style="background:${coColor(c.u)}"></i>${esc(c.n)}</span>${online(c.u) ? ' 🟢' : ''}${c.u === W.uid ? ' <b>(Ty)</b>' : ''}</td><td class="r">${money(c.val || 0)}</td><td class="r">${Object.values(W.veh).filter((v) => v.o === c.u).length}</td></tr>`).join('') + '</table>';
}
function graphsWin() { return `<div class="mut">Wartość firm (ostatnie 24 miesiące)</div><canvas id="gv" width="430" height="190"></canvas><div class="mut">Twoje przychody (zielone) i wydatki (czerwone) miesięcznie</div><canvas id="gi" width="430" height="150"></canvas>`; }
function drawGraphs() {
  const gv = $('gv'), gi = $('gi'); if (!gv) return;
  const g = gv.getContext('2d'); g.clearRect(0, 0, gv.width, gv.height);
  const series = Object.entries(W.co).map(([u, c]) => [u, (c.hist || []).map((h) => h.v)]).filter(([, s]) => s.length);
  const all = series.flatMap(([, s]) => s); if (!all.length) { g.fillStyle = '#9fbac2'; g.font = '13px sans-serif'; g.fillText('Dane pojawią się po pierwszym miesiącu.', 20, 90); return; }
  const lo = Math.min(0, ...all), hi = Math.max(1, ...all), W0 = gv.width - 50, H0 = gv.height - 20;
  g.strokeStyle = '#ffffff22'; g.beginPath(); g.moveTo(45, 5); g.lineTo(45, H0); g.lineTo(gv.width, H0); g.stroke();
  g.fillStyle = '#9fbac2'; g.font = '10px sans-serif'; g.fillText(fmt(hi), 2, 12); g.fillText(fmt(lo), 2, H0);
  for (const [u, s] of series) { g.strokeStyle = coColor(u); g.lineWidth = u === W.uid ? 2.5 : 1.5; g.beginPath(); s.forEach((v, i) => { const x = 45 + W0 * (i / Math.max(1, 23)), y = H0 - (v - lo) / (hi - lo) * (H0 - 8); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.stroke(); }
  const c = me(); const h2 = (c && c.hist) || []; const g2 = gi.getContext('2d'); g2.clearRect(0, 0, gi.width, gi.height);
  const mx = Math.max(1, ...h2.map((h) => Math.max(h.i || 0, h.e || 0))), bw = (gi.width - 20) / 24;
  h2.forEach((h, i) => { const a = (h.i || 0) / mx * (gi.height - 20), b = (h.e || 0) / mx * (gi.height - 20); g2.fillStyle = '#7dffa0'; g2.fillRect(10 + i * bw, gi.height - 10 - a, bw * 0.42, a); g2.fillStyle = '#ff7a7a'; g2.fillRect(10 + i * bw + bw * 0.45, gi.height - 10 - b, bw * 0.42, b); });
}
function newsWin() {
  return W.news.slice().reverse().map((n) => `<div class="card news"><span class="mut">${dateStr(n.t || 0)}</span> ${esc(n.m)} ${n.x != null ? go(n.x, n.y) : ''}</div>`).join('') || '<div class="mut">Brak wiadomości.</div>';
}
function helpWin() {
  return `<p><b>Jeden świat dla wszystkich graczy.</b> Każdy gracz prowadzi firmę transportową. Zakłady produkują, miasta rosną, a ty zarabiasz na przewozach. Świat działa, dopóki ktokolwiek gra — także twoje pojazdy, gdy jesteś offline.</p>
  <div class="sec">Pierwsze kroki</div><ol>
  <li>Otwórz 🏘️ Miasta albo 🏭 Zakłady i znajdź dwa cele blisko siebie (np. dwa miasta albo kopalnię węgla i elektrownię).</li>
  <li>Połącz je drogą 🛣️ (przeciągnij myszą) i postaw na obu końcach 🚏 przystanki tak, by niebieski zasięg objął domy lub zakład.</li>
  <li>Postaw 🏚️ zajezdnię przy drodze, kliknij ją i kup pojazd (dla ładunków wybierz rodzaj, np. węgiel).</li>
  <li>W oknie pojazdu kliknij „Dodaj stacje z mapy”, wskaż obie stacje i naciśnij ▶ Start.</li>
  <li>Na stacji z surowcem zaznacz „pełny załadunek”, żeby nie wozić pustych kursów.</li></ol>
  <div class="sec">Łańcuchy dostaw</div>
  <div class="chain">⛏️ węgiel → ⚡ elektrownia → prąd dla zakładów i miast w promieniu 40 pól<br>⛏️ węgiel → 🔥 huta (+60% stali)<br>⛰️ ruda → 🔥 huta → stal → 🏭 fabryka → towary → 🏙️ miasta<br>🌲 drewno → 🪚 tartak → materiały budowlane → 🏙️ miasta (budowa większych domów)<br>🌾 zboże + żywiec → 🥫 przetwórnia → żywność → 🏙️ miasta<br>🛢️ ropa → 🏗️ rafineria → paliwo → 🏙️ miasta (niższa cena paliwa dla wszystkich)<br>🏙️ miasta ⇄ pasażerowie i poczta</div>
  <div class="sec">Jak działa ekonomia</div><ul>
  <li><b>Stacje</b>: ładunek czeka na stacji. Ocena stacji (częste kursy, szybkie i nowe pojazdy, mało czekającego ładunku) decyduje, jaką część produkcji dostaniesz. Gdy dwie firmy obsługują ten sam zakład, lepsza ocena zabiera więcej.</li>
  <li><b>Zapłata</b> rośnie z odległością i spada, gdy ładunek jedzie za długo (żywność i pasażerowie najszybciej).</li>
  <li><b>Miasta</b> rosną dzięki kursom pasażerskim, a większe potrzebują żywności, towarów, materiałów i paliwa. Prąd przyspiesza rozwój.</li>
  <li><b>Zakłady</b> dobrze obsłużone zwiększają produkcję; nieobsłużone latami mogą się zamknąć. Powstają też nowe.</li>
  <li><b>Koszty</b>: utrzymanie pojazdów (rośnie po przekroczeniu wieku) i infrastruktury, odsetki od kredytu. Ujemna gotówka przez 6 miesięcy bez możliwości kredytu = bankructwo.</li>
  <li><b>Dotacje</b> 📜: podwójna zapłata przez rok za wskazaną trasę.</li></ul>
  <div class="sec">Sterowanie</div><div>Lewy przycisk – akcja / przeciąganie · prawy przycisk albo 🔍 + przeciągnij – przesuwanie · kółko, + / − – zoom · WASD / strzałki – kamera · Shift – zmiana załamania linii · Esc – anuluj · klik na pojazd – szczegóły.</div>`;
}
function settingsWin() {
  return `<label class="row"><input type="checkbox" data-c="night" ${view.night ? 'checked' : ''}> Cykl dnia i nocy</label>
  <label class="row"><input type="checkbox" data-c="names" ${view.names ? 'checked' : ''}> Nazwy miast, stacji i zakładów</label>
  <div class="card"><div>Tryb: <b>${net.store && net.store.mode === 'local' ? 'gra lokalna (zapis w przeglądarce)' : 'online — wspólny świat'}</b></div>
  <div class="mut">Twój identyfikator: <code>${esc(W.uid)}</code></div>
  <div class="mut">Host świata: ${W.host ? esc(coName(W.host.u)) + (W.host.u === W.uid ? ' (Ty)' : '') : '—'} ${hostAlive() ? '' : '<span class="neg">(brak — czas stoi)</span>'}</div></div>
  <button class="btn" data-a="switchmode">Zmień tryb gry (online / lokalny)</button>`;
}
export function openNamed(w) {
  const map = {
    vehs: ['🚌 Twoje pojazdy', listVehs, 420], stations: ['🚉 Twoje stacje', listStations, 380], towns: ['🏘️ Miasta', listTowns, 360], inds: ['🏭 Zakłady', listInds, 420],
    subs: ['📜 Dotacje', listSubs, 400], fin: ['💼 Finanse', finWin, 430], company: ['🏢 Firma', companyWin, 400], graphs: ['📈 Wykresy', graphsWin, 470],
    league: ['🏆 Ranking firm', leagueWin, 400], news: ['📰 Wiadomości', newsWin, 440], help: ['❓ Jak grać', helpWin, 480], settings: ['⚙️ Ustawienia', settingsWin, 380],
    admin: ['🛡️ Panel administratora', () => adminWin(ui), 480],
  };
  if (wins.has(w)) { closeWin(w); return; }
  const [t, r, wd] = map[w]; const win = openWin(w, t, r, { w: wd, static: w === 'admin' || w === 'settings' || w === 'help' });
  if (w === 'graphs') win.after = drawGraphs;
}

// ---------- akcje w oknach ----------
async function onAction(a, el, w) {
  const [k, ...args] = a.split(':');
  const arg = args[0];
  switch (k) {
    case 'go': { centerOn(+args[0], +args[1]); view.follow = null; return; }
    case 'st': return openStation(arg);
    case 'ind': return openInd(arg);
    case 'town': return openTown(arg);
    case 'veh': return openVeh(arg);
    case 'depot': return openDepot(args.join(':'));
    case 'catch': { const key = 'st:' + arg; if (view.ov.catchKey === key) { view.ov.catch = null; view.ov.catchKey = null; } else { view.ov.catch = { tiles: [...(idx().catchSet[arg] || [])] }; view.ov.catchKey = key; } refresh(key); return; }
    case 'follow': view.follow = arg; say('Śledzenie pojazdu — przesuń mapę, by przestać.'); return;
    case 'tool': setTool(arg); return;
    case 'tsort': townSort = arg; refresh('towns'); return;
    case 'join': return askJoin();
    case 'rename': {
      const what = args[0], id = args[1];
      const cur = what === 'co' ? (me() || {}).n : what === 'st' ? (W.st[id] || {}).n : what === 'veh' ? vehName(W.veh[id], id) : (W.towns[id] || {}).n;
      const n = prompt('Nowa nazwa:', cur || ''); if (n) await cmd('rename', { what, id, n });
      return;
    }
    case 'color': await cmd('color', { c: +arg }); return;
    case 'autorenew': await cmd('autorenew', { on: el.checked ? 1 : 0 }); return;
    case 'loan': await cmd('loan', { d: +arg > 0 ? 1 : -1, max: Math.abs(+arg) > 1 ? 1 : 0 }); return;
    case 'townact': await cmd('townact', { w: args[0], act: args[1], free: ui.free }); return;
    case 'adm-grow': await cmd('adm', { op: 'grow', w: arg, n: 20 }); return;
    case 'vstart': await cmd('vstart', { v: arg }); return;
    case 'vstop': await cmd('vstop', { v: arg }); return;
    case 'vdepot': await cmd('vdepot', { v: arg }, 'Pojazd jedzie do zajezdni.'); return;
    case 'vclone': { const r = await cmd('vclone', { v: arg, free: ui.free }); if (r.ok && r.ref) openVeh(r.ref); return; }
    case 'vsell': { const v = W.veh[arg]; if (v && confirm(`Sprzedać ${vehName(v, arg)} za ${money(vehValue(v))}?`)) await cmd('vsell', { v: arg }); return; }
    case 'vrefit': await cmd('vrefit', { v: arg, cg: el.value }); return;
    case 'ordmode': { if (ui.ordering === arg) setTool('info'); else { setTool('orders'); ui.ordering = arg; say(`📋 Klikaj ${KIND_STOP[W.veh[arg].k]} na mapie, by dodać je do rozkazów. Esc kończy.`); } refresh('veh:' + arg); return; }
    case 'ofull': case 'ounl': { const v = W.veh[args[0]]; if (!v) return; const or = (v.or || []).map((o) => ({ ...o })); const bit = k === 'ofull' ? 1 : 2; or[+args[1]].f = el.checked ? (or[+args[1]].f | bit) : (or[+args[1]].f & ~bit); await cmd('orders', { v: args[0], or }); return; }
    case 'odel': { const v = W.veh[args[0]]; if (!v) return; const or = (v.or || []).filter((_, i) => i !== +args[1]); await cmd('orders', { v: args[0], or }); return; }
    case 'oup': { const v = W.veh[args[0]]; if (!v) return; const or = (v.or || []).slice(), i = +args[1]; if (i > 0) { [or[i - 1], or[i]] = [or[i], or[i - 1]]; await cmd('orders', { v: args[0], or }); } return; }
    case 'bm': buy.m = arg; if (VEH[arg].k === 'rail' && !(buy.wp + buy.wm + buy.wf)) buy.wp = 2; refresh(w.key); return;
    case 'bw+': case 'bw-': { buy[arg] = Math.max(0, buy[arg] + (k === 'bw+' ? 1 : -1)); refresh(w.key); return; }
    case 'bcg': buy.cg = el.value; return;
    case 'buy': {
      const key = args.join(':'), M = VEH[buy.m], air = key.startsWith('air:');
      const payload = { m: buy.m, dep: air ? key.slice(4) : key, cg: buy.cg, free: ui.free };
      if (M.k === 'rail') Object.assign(payload, { wp: buy.wp, wm: buy.wm, wf: buy.wf });
      const r = await cmd('buy', payload);
      if (r.ok && r.ref) { openVeh(r.ref); setTool('orders'); ui.ordering = r.ref; say(`📋 Teraz klikaj ${KIND_STOP[M.k]} na mapie, by ustawić trasę, potem ▶ Start.`); }
      return;
    }
    case 'indf': indFilter = el.value; refresh('inds'); return;
    case 'night': view.night = el.checked; return;
    case 'names': view.names = el.checked; return;
    case 'switchmode': localStorage.removeItem('ttd_mode'); location.reload(); return;
    default: { const { adminAction } = await import('./admin.js'); adminAction(k, args, el, { cmd, refresh: () => refresh('admin'), ui, toast }); }
  }
}

// ---------- tworzenie firmy ----------
export function askJoin() {
  const m = $('modal'); const used = new Set(Object.values(W.co).map((c) => c.c));
  let col = [...COLORS.keys()].find((k) => !used.has(k)) ?? 0;
  m.innerHTML = `<div class="dlg"><h2>Załóż firmę transportową</h2><p class="mut">Rok ${yearOf(gameNow())}. Dostajesz ${money(SET().cash)} na start i możesz wziąć kredyt do ${money(SET().loan)}.</p>
    <input id="jn" maxlength="28" placeholder="Nazwa firmy" value="${esc(localStorage.getItem('ttd_name') || '')}">
    <div class="row" id="jc">${COLORS.map((c, k) => `<button class="sw ${k === col ? 'on' : ''}" data-k="${k}" style="background:${c}" ${used.has(k) ? 'disabled' : ''} title="${COLOR_NAMES[k]}"></button>`).join('')}</div>
    <button class="btn pri wide" id="jgo">Zaczynamy!</button></div>`;
  m.style.display = 'flex';
  m.querySelectorAll('#jc .sw').forEach((b) => (b.onclick = () => { col = +b.dataset.k; m.querySelectorAll('#jc .sw').forEach((q) => q.classList.toggle('on', q === b)); }));
  $('jgo').onclick = async () => {
    const n = $('jn').value.trim() || 'Firma ' + W.uid.slice(0, 4); localStorage.setItem('ttd_name', n); W.myName = n;
    $('jgo').disabled = true; const r = await cmd('join', { n, c: col });
    if (r.ok) { m.style.display = 'none'; openNamed('help'); } else $('jgo').disabled = false;
  };
  setTimeout(() => $('jn').focus(), 50);
}

// ---------- podgląd budowy ----------
function planFor(tool, a, b) {
  const admin = isAdmin();
  switch (tool) {
    case 'road': case 'rail': return PL.planLine(tool, a, b, ui.flip, W.uid, admin);
    case 'stop': return PL.planStation('road', a, b, false, W.uid, admin);
    case 'station': return PL.planStation('rail', a, b, ui.flip, W.uid, admin);
    case 'dock': return PL.planStation('dock', a, b, false, W.uid, admin);
    case 'airport': return PL.planStation('air', a, b, false, W.uid, admin);
    case 'rdepot': return PL.planDepot('road', a.x, a.y, W.uid, admin);
    case 'ldepot': return PL.planDepot('rail', a.x, a.y, W.uid, admin);
    case 'sdepot': return PL.planDepot('ship', a.x, a.y, W.uid, admin);
    case 'hq': return PL.planHQ(a.x, a.y, W.uid);
    case 'demolish': return PL.planDemolish(a, b, W.uid, admin);
    case 'level': return PL.planTerra('level', a, b);
    case 'trees': return PL.planTrees(a, b);
    case 'fund': return PL.planFund(ui.it, a.x, a.y, W.uid, admin);
  }
  return null;
}
function showPreview(p, end) {
  if (!p) { view.ov.preview = null; return; }
  const cost = ui.free ? 0 : p.cost, ok = !p.err && (cost <= ((me() || {}).cash ?? 0) || cost <= 0);
  view.ov.preview = { tiles: p.tiles, blocked: p.blocked, ok };
  say(p.err ? '⚠ ' + p.err : `${p.tiles.length} pól · koszt ${money(cost)}${ok ? '' : ' — za mało pieniędzy'}`, !!p.err || !ok);
}
async function build(tool, a, b) {
  const payload = { tool, a1: a, b1: b, flip: ui.flip ? 1 : 0, free: ui.free ? 1 : 0 };
  if (tool === 'fund') payload.it = ui.it;
  if (tool === 'raise' || tool === 'lower') payload.tool = tool;
  const r = await cmd('build', payload);
  if (r.ok && tool === 'hq') setTool('info');
}

// ---------- mysz, dotyk, klawiatura ----------
export function bindInput(canvas) {
  const pts = new Map(); let pinch = null, drag = null;
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointerdown', (e) => {
    closeMenu();
    canvas.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2) { const [p, q] = [...pts.values()]; pinch = { d: Math.hypot(p.x - q.x, p.y - q.y) }; drag = null; view.ov.preview = null; return; }
    const T = TOOLS[ui.tool] || {};
    const pan = e.button !== 0 || ui.tool === 'info' || ui.tool === 'orders' || (!T.drag && e.pointerType !== 'mouse' && false);
    drag = { sx: e.clientX, sy: e.clientY, cx: cam.x, cy: cam.y, moved: false, pan, start: pickTile(e.clientX, e.clientY) };
  });
  canvas.addEventListener('pointermove', (e) => {
    if (pts.has(e.pointerId)) pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && pts.size === 2) {
      const [p, q] = [...pts.values()], d = Math.hypot(p.x - q.x, p.y - q.y);
      if (d / pinch.d > 1.35) { zoomAt((p.x + q.x) / 2, (p.y + q.y) / 2, 1); pinch.d = d; } else if (d / pinch.d < 0.74) { zoomAt((p.x + q.x) / 2, (p.y + q.y) / 2, -1); pinch.d = d; }
      return;
    }
    const t = pickTile(e.clientX, e.clientY);
    view.ov.hover = t;
    const T = TOOLS[ui.tool] || {};
    if (T.vertex) view.ov.vtx = pickVertex(e.clientX, e.clientY);
    if (!drag) {
      if (ui.tool !== 'info' && ui.tool !== 'orders' && !T.drag && !T.vertex) { const p = planFor(ui.tool, t, t); view.ov.hoverOk = p ? !p.err : null; if (p && performance.now() > sayUntil) say(p.err ? '⚠ ' + p.err : `${T.n}: ${money(ui.free ? 0 : p.cost)}`, !!p.err); }
      else view.ov.hoverOk = null;
      hoverTip(t);
      return;
    }
    const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
    if (Math.abs(dx) + Math.abs(dy) > 6) drag.moved = true;
    if (!drag.moved) return;
    if (drag.pan) { view.follow = null; cam.x = drag.cx + dx; cam.y = drag.cy + dy; return; }
    if (T.drag) { drag.end = t; showPreview(planFor(ui.tool, drag.start, t)); }
  });
  const end = (e) => {
    pts.delete(e.pointerId);
    if (pinch) { if (pts.size < 2) pinch = null; drag = null; return; }
    if (!drag) return;
    const t = pickTile(e.clientX, e.clientY), T = TOOLS[ui.tool] || {};
    if (!drag.moved && e.button === 0) click(e, t);
    else if (drag.moved && !drag.pan && T.drag) { build(ui.tool, drag.start, drag.end || t); }
    drag = null; view.ov.preview = null;
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('pointerleave', () => { view.ov.hover = null; view.ov.vtx = null; });
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); wheelAcc += e.deltaY; if (Math.abs(wheelAcc) > 40) { zoomAt(e.clientX, e.clientY, wheelAcc < 0 ? 1 : -1); wheelAcc = 0; } }, { passive: false });
  let wheelAcc = 0;
  addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') return;
    keys[e.key.toLowerCase()] = true;
    if (e.key === 'Shift') { ui.flip = !ui.flip; }
    if (e.key === 'Escape') { setTool('info'); closeMenu(); $('modal').style.display = $('modal').dataset.sticky ? 'flex' : 'none'; }
    if (e.key === '+' || e.key === '=') zoomAt(innerWidth / 2, innerHeight / 2, 1);
    if (e.key === '-') zoomAt(innerWidth / 2, innerHeight / 2, -1);
  });
  addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });
  addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
}
const keys = {};
export function panKeys() {
  const s = 16; let dx = 0, dy = 0;
  if (keys.a || keys.arrowleft) dx += s; if (keys.d || keys.arrowright) dx -= s; if (keys.w || keys.arrowup) dy += s; if (keys.s || keys.arrowdown) dy -= s;
  if (dx || dy) { view.follow = null; cam.x += dx; cam.y += dy; }
}
function click(e, t) {
  if (!inMap(t.x, t.y)) return;
  if (ui.tool === 'info') {
    const vid = vehAt(e.clientX, e.clientY); if (vid) return openVeh(vid);
    return openTile(t.x, t.y);
  }
  if (ui.tool === 'orders') {
    const v = W.veh[ui.ordering]; if (!v) return setTool('info');
    const o = objAt(t.x, t.y); let sid = o && o.t === 's' ? o.s : null;
    if (!sid) { const vid = vehAt(e.clientX, e.clientY); if (vid) return openVeh(vid); return say('Kliknij stację (przystanek, dworzec, port lub lotnisko).', true); }
    if (!(stFacilities(sid) & KIND_BIT[v.k])) return say(`${W.st[sid].n} nie obsługuje tego pojazdu — wybierz ${KIND_STOP[v.k]}.`, true);
    const or = (v.or || []).map((x) => ({ ...x })); if (or.length && or[or.length - 1].s === sid) return;
    or.push({ s: sid, f: 0 });
    cmd('orders', { v: ui.ordering, or }); return;
  }
  const T = TOOLS[ui.tool] || {};
  if (T.vertex) { const vx = pickVertex(e.clientX, e.clientY); if (vx) build(ui.tool, vx, vx); return; }
  build(ui.tool, t, t);
}
function hoverTip(t) {
  if (performance.now() < sayUntil || !inMap(t.x, t.y)) return;
  const o = objAt(t.x, t.y), ind = indAt(t.x, t.y);
  let s = '';
  if (ind && W.ind[ind]) s = `${IND[W.ind[ind].t].ic} ${W.ind[ind].n}`;
  else if (o) {
    if (o.t === 's' && W.st[o.s]) s = `🚉 ${W.st[o.s].n} · ${coName(o.o)}`;
    else if (o.t === 'h') s = `🏠 ${(HOUSES[o.k] || HOUSES[0]).n}${W.towns[o.w] ? ' · ' + W.towns[o.w].n : ''}`;
    else if (o.t === 'c') s = `🏛️ Ratusz · ${(W.towns[o.w] || {}).n || ''}`;
    else s = ({ r: '🛣️ Droga', l: '🛤️ Tor', x: '🚸 Przejazd', d: '🏚️ Zajezdnia', q: '🏢 Siedziba' }[o.t] || '') + ' · ' + coName(o.o);
  } else s = `${['🌊 Woda', '🌿 Łąka', '🌲 Las', '🏖️ Piasek', '🪨 Skały', '🌾 Pole', '🌳 Zadrzewienie'][W.G[ti(t.x, t.y)]]} · (${t.x}, ${t.y}) · wys. ${slope(t.x, t.y).lo}`;
  const el = $('tip'); if (el.textContent !== s) { el.textContent = s; el.className = ''; }
}

// ---------- pasek stanu ----------
export function hud() {
  const c = me(), d = dateOf(gameNow());
  $('date').textContent = `${d.dd} ${MON[d.m]} ${d.y}`;
  $('cash').textContent = c ? money(c.cash) : '—'; $('cash').className = c && c.cash < 0 ? 'neg' : '';
  $('coname').textContent = c ? c.n : '—'; $('cosw').style.background = c ? coColor(W.uid) : '#555';
  const on = Object.keys(W.pres).filter(online).length;
  $('online').textContent = `${on} online${hostAlive() ? '' : ' · ⏸'}${host.active ? ' · host' : ''}${W.clock && W.clock.p ? ' · PAUZA' : ''}`;
}
// ---------- minimapa ----------
let miniBase = null, miniVer = -1;
export function drawMini() {
  const mc = $('mini'); if (!mc || mc.style.display === 'none') return;
  const g = mc.getContext('2d');
  if (!miniBase || miniVer !== W.ver.map) {
    miniVer = W.ver.map; miniBase = miniBase || document.createElement('canvas'); miniBase.width = miniBase.height = N;
    const m = miniBase.getContext('2d'), img = m.createImageData(N, N), MC = [[47, 111, 143], [111, 166, 90], [47, 107, 58], [217, 197, 138], [140, 140, 140], [170, 140, 80], [90, 150, 80]];
    for (let i = 0; i < N * N; i++) { const x = i % N, y = (i / N) | 0, h = W.H[y * NV + x]; let c = MC[W.G[i]]; const f = W.G[i] ? 0.8 + h * 0.035 : 1; img.data[i * 4] = Math.min(255, c[0] * f); img.data[i * 4 + 1] = Math.min(255, c[1] * f); img.data[i * 4 + 2] = Math.min(255, c[2] * f); img.data[i * 4 + 3] = 255; }
    m.putImageData(img, 0, 0);
  }
  mc.width = mc.height = N; g.drawImage(miniBase, 0, 0);
  for (const [i, o] of W.obj) { g.fillStyle = o.t === 'h' || o.t === 'c' ? '#e8b080' : o.t === 'r' ? (o.o === 'town' ? '#666' : coColor(o.o)) : coColor(o.o); g.fillRect(i % N, (i / N) | 0, 1, 1); }
  for (const d of Object.values(W.ind)) { const T = IND[d.t]; g.fillStyle = '#ff3b3b'; g.fillRect(d.x, d.y, T.w, T.h); }
  const t = gameNow(); g.fillStyle = '#ffff00';
  for (const [id, v] of Object.entries(W.veh)) { if (v.st === 'stop') continue; const p = vehPos(v, id, t); g.fillRect(p.x | 0, p.y | 0, 2, 2); }
  // prostokąt widoku
  const z = zoom(), toT = (sx, sy) => { const wx = (sx - cam.x) / z, wy = (sy - cam.y) / z; return [(wy / 16 + wx / 32) / 2, (wy / 16 - wx / 32) / 2]; };
  const a = toT(0, 0), b = toT(innerWidth, 0), c = toT(innerWidth, innerHeight), d = toT(0, innerHeight);
  g.strokeStyle = '#fff'; g.lineWidth = 1; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.lineTo(c[0], c[1]); g.lineTo(d[0], d[1]); g.closePath(); g.stroke();
}
export function bindMini() {
  const mc = $('mini');
  mc.addEventListener('pointerdown', (e) => { const r = mc.getBoundingClientRect(); centerOn((e.clientX - r.left) / r.width * N, (e.clientY - r.top) / r.height * N); view.follow = null; });
  $('minit').onclick = () => { mc.style.display = mc.style.display === 'none' ? 'block' : 'none'; };
  $('ticker').onclick = () => { const x = $('ticker').dataset.x, y = $('ticker').dataset.y; if (x !== '') centerOn(+x, +y); else openNamed('news'); };
  $('cash').parentElement.onclick = () => openNamed('fin');
  $('coname').parentElement.onclick = () => openNamed('company');
}
export { refresh, wins };
