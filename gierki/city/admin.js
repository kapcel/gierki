// Panel administratora świata.
import { DEFAULT_SET, START_YEAR, COLORS } from './data.js';
import { W, isAdmin, SET, money, fmt, esc, coColor, gameNow, yearOf, now } from './world.js';
import { net } from './sync.js';

const val = (id) => document.getElementById(id) && document.getElementById(id).value;
const online = (u) => { const p = W.pres[u]; return !!(p && now() - (p.hb || 0) < 30000); };

export function adminWin(ui) {
  const noAdmins = !W.admins || !Object.keys(W.admins).length;
  if (!isAdmin()) {
    return `<div class="card"><p>Nie jesteś administratorem tego świata.</p><p class="mut">Twój identyfikator: <code>${esc(W.uid)}</code></p>
      ${noAdmins ? `<p>Świat nie ma jeszcze administratora. Pierwsza osoba, która go przejmie, zostaje adminem (potem tylko admini mogą dodawać kolejnych).</p><button class="btn pri" data-a="adm-claim">🛡️ Zostań administratorem</button>`
        : `<p class="mut">Poproś administratora o dodanie twojego identyfikatora albo dopisz go w konsoli Firebase: <i>Realtime Database → ttd → admins → ${esc(W.uid)}: true</i>.</p>`}</div>`;
  }
  const s = SET(), o = (W.meta && W.meta.opts) || {};
  const num = (id, v, step = 1, min = 0, max = 1e9) => `<input id="${id}" type="number" value="${v}" step="${step}" min="${min}" max="${max}">`;
  let h = `<div class="card"><b>🛡️ Jesteś administratorem.</b> <span class="mut">Zmiany obowiązują wszystkich graczy.</span>
    <label class="row"><input type="checkbox" data-c="adm-free" ${ui.free ? 'checked' : ''}> Darmowa budowa i zakupy (tylko dla ciebie, także zakłady i burzenie wszystkiego)</label></div>`;
  h += `<div class="sec">Czas</div><div class="row">Rok gry: <b>${yearOf(gameNow())}</b> ${W.clock && W.clock.p ? '<b class="neg">PAUZA</b>' : ''}
    <button class="btn" data-a="adm-pause:${W.clock && W.clock.p ? 0 : 1}">${W.clock && W.clock.p ? '▶ Wznów' : '⏸ Pauza'}</button>
    ${num('ad-year', yearOf(gameNow()), 1, START_YEAR, 2100)}<button class="btn" data-a="adm-year">Przeskocz do roku</button></div>`;
  h += `<div class="sec">Ekonomia i tempo</div><div class="grid2">
    <label>Długość dnia [ms] ${num('ad-day', s.day, 100, 300, 20000)}</label><label>Gotówka startowa ${num('ad-cash', s.cash, 10000)}</label>
    <label>Mnożnik zapłat ${num('ad-pay', s.pay, 0.1, 0.2, 5)}</label><label>Mnożnik kosztów budowy ${num('ad-cost', s.cost, 0.1, 0.2, 5)}</label>
    <label>Mnożnik utrzymania ${num('ad-run', s.run, 0.1, 0, 5)}</label><label>Wzrost miast ${num('ad-growth', s.growth, 0.1, 0, 10)}</label>
    <label>Produkcja zakładów ${num('ad-prod', s.prod, 0.1, 0.2, 5)}</label><label>Maks. kredyt ${num('ad-loan', s.loan, 10000)}</label>
    <label>Oprocentowanie [%] ${num('ad-interest', s.interest, 0.5, 0, 30)}</label><label>Bankructwa <select id="ad-bankrupt"><option value="1" ${s.bankrupt ? 'selected' : ''}>włączone</option><option value="0" ${!s.bankrupt ? 'selected' : ''}>wyłączone</option></select></label>
    </div><div class="row"><button class="btn pri" data-a="adm-set">Zapisz ustawienia</button><button class="btn sm" data-a="adm-defaults">Domyślne</button></div>`;
  h += `<div class="sec">Firmy</div><table><tr><th>Firma</th><th class="r">Gotówka</th><th></th></tr>` + Object.entries(W.co).map(([u, c]) => `<tr><td><span class="chip"><i style="background:${coColor(u)}"></i>${esc(c.n)}</span>${online(u) ? ' 🟢' : ''}<br><small class="mut">${esc(u)}</small></td><td class="r">${money(c.cash)}</td>
    <td><button class="btn sm" data-a="adm-cash:${u}:100000">+100k</button><button class="btn sm" data-a="adm-cash:${u}:-100000">−100k</button><button class="btn sm" data-a="adm-coreset:${u}">reset</button><button class="btn sm red" data-a="adm-codel:${u}">usuń</button></td></tr>`).join('') + `</table>`;
  h += `<div class="sec">Komunikat do wszystkich</div><div class="row"><input id="ad-msg" maxlength="200" placeholder="Treść komunikatu" style="flex:1"><button class="btn" data-a="adm-news">📢 Wyślij</button></div>`;
  h += `<div class="sec">Nowy świat</div><div class="mut">Usuwa wszystkie stacje, pojazdy i budowle graczy. Firmy zostają, ale zaczynają od nowa.</div><div class="grid2">
    <label>Ziarno (puste = losowe) <input id="ad-seed" type="number" placeholder="losowe"></label><label>Woda [%] ${num('ad-water', Math.round((o.water ?? 0.28) * 100), 1, 5, 60)}</label>
    <label>Górzystość ${num('ad-hills', o.hills ?? 1, 0.1, 0.4, 1.6)}</label><label>Liczba miast ${num('ad-towns', o.towns ?? 20, 1, 3, 40)}</label>
    <label>Mnożnik zakładów ${num('ad-ind', o.ind ?? 1, 0.1, 0.3, 2.5)}</label><label>Rzeki ${num('ad-rivers', o.rivers ?? 7, 1, 0, 20)}</label>
    </div><button class="btn red wide" data-a="adm-regen">🌍 Wygeneruj nowy świat</button>`;
  h += `<div class="sec">Administratorzy</div>` + Object.keys(W.admins || {}).map((u) => `<div class="row"><code>${esc(u)}</code>${u === W.uid ? ' (Ty)' : ''}${(W.co[u] || {}).n ? ' — ' + esc(W.co[u].n) : ''}${u !== W.uid ? `<button class="btn sm red" data-a="adm-deladmin:${u}">usuń</button>` : ''}</div>`).join('')
    + `<div class="row"><input id="ad-uid" placeholder="identyfikator gracza (z jego ustawień)" style="flex:1"><button class="btn" data-a="adm-addadmin">Dodaj</button></div>`;
  h += `<div class="sec">Dane</div><div class="row"><button class="btn" data-a="adm-clearold">🧹 Usuń dane starej wersji gry</button>${net.store && net.store.mode === 'local' ? '<button class="btn red" data-a="adm-wipe">Wyczyść zapis lokalny</button>' : ''}</div>
    <div class="mut" style="font-size:11.5px">Stara wersja trzymała dane w węzłach tiles, stock, vehicles, players. Nowa korzysta tylko z węzła „ttd”.</div>`;
  return h;
}

export async function adminAction(k, args, el, ctx) {
  const { cmd, refresh, ui, toast } = ctx, store = net.store;
  switch (k) {
    case 'adm-claim': try { await store.set('admins/' + W.uid, true); toast('Jesteś administratorem.', 'ok'); } catch (e) { toast('Nie udało się: ' + esc(e.message), 'bad'); } refresh(); return;
    case 'adm-free': ui.free = el.checked; return;
    case 'adm-pause': await cmd('adm', { op: 'pause', p: +args[0] }); refresh(); return;
    case 'adm-year': await cmd('adm', { op: 'date', y: +val('ad-year') }); refresh(); return;
    case 'adm-set': {
      const set = {}; for (const key of ['day', 'pay', 'cost', 'run', 'growth', 'prod', 'cash', 'loan', 'interest', 'bankrupt']) set[key] = Number(val('ad-' + key));
      await cmd('adm', { op: 'set', set }, 'Zapisano ustawienia.'); refresh(); return;
    }
    case 'adm-defaults': await cmd('adm', { op: 'set', set: DEFAULT_SET }, 'Przywrócono domyślne.'); refresh(); return;
    case 'adm-cash': await cmd('adm', { op: 'cash', to: args[0], n: +args[1] }); refresh(); return;
    case 'adm-coreset': if (confirm('Zresetować tę firmę (pojazdy i budowle znikną)?')) await cmd('adm', { op: 'coreset', to: args[0] }); refresh(); return;
    case 'adm-codel': if (confirm('Usunąć firmę całkowicie?')) await cmd('adm', { op: 'codel', to: args[0] }); refresh(); return;
    case 'adm-news': { const m = val('ad-msg'); if (m) await cmd('adm', { op: 'news', m }, 'Wysłano.'); return; }
    case 'adm-regen': {
      if (!confirm('Na pewno wygenerować nowy świat? Wszystkie budowle i pojazdy graczy znikną.')) return;
      const opts = { water: Number(val('ad-water')) / 100, hills: Number(val('ad-hills')), towns: Number(val('ad-towns')), ind: Number(val('ad-ind')), rivers: Number(val('ad-rivers')) };
      await cmd('adm', { op: 'regen', seed: Number(val('ad-seed')) || 0, opts }, 'Tworzę nowy świat…'); return;
    }
    case 'adm-addadmin': { const u = (val('ad-uid') || '').trim(); if (!u) return; try { await store.set('admins/' + u, true); toast('Dodano administratora.', 'ok'); } catch (e) { toast('Błąd: ' + esc(e.message), 'bad'); } refresh(); return; }
    case 'adm-deladmin': try { await store.set('admins/' + args[0], null); } catch (e) { toast('Błąd: ' + esc(e.message), 'bad'); } refresh(); return;
    case 'adm-clearold': if (confirm('Usunąć dane starej wersji gry z bazy?')) await cmd('adm', { op: 'clearold' }, 'Usunięto stare dane.'); return;
    case 'adm-wipe': if (confirm('Usunąć cały zapis lokalny?')) { store.wipe(); location.reload(); } return;
  }
}
