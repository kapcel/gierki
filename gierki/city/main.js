// Start gry: wybór trybu (online / lokalny), połączenie, pętla rysowania.
import { firebaseStore, localStore } from './net.js';
import { connect, on, net } from './sync.js';
import { W, esc } from './world.js';
import { N } from './data.js';
import { initRender, frame, centerOn, view } from './render.js';
import * as UI from './ui.js';

const $ = (id) => document.getElementById(id);
const canvas = $('c');
initRender(canvas);

async function start(mode) {
  $('ldmsg').textContent = mode === 'local' ? 'Uruchamiam grę lokalną…' : 'Łączenie ze wspólnym światem…';
  $('ldbtns').style.display = 'none'; $('lderr').textContent = '';
  let store;
  try {
    if (window.__ttdStoreFactory && mode === 'fb') store = await window.__ttdStoreFactory();      // punkt zaczepienia dla testów automatycznych
    else store = mode === 'local' ? localStore() : await Promise.race([firebaseStore(), new Promise((_, rej) => setTimeout(() => rej(new Error('przekroczono czas połączenia')), 12000))]);
  } catch (e) {
    console.warn(e);
    $('lderr').textContent = 'Nie udało się połączyć z serwerem (' + e.message + '). Możesz zagrać lokalnie.';
    $('ldbtns').style.display = 'flex'; $('ldmsg').textContent = 'Wybierz tryb gry'; return;
  }
  localStorage.setItem('ttd_mode', mode);
  on('ready', ready);
  on('news', UI.newsItem);
  on('msg', (m) => UI.toast(esc(m.m), m.k));
  on('host', () => UI.buildToolbar());
  on('admins', () => UI.buildToolbar());
  on('newworld', () => { $('load').style.display = 'flex'; $('load').style.opacity = 1; $('ldmsg').textContent = '🌍 Powstał nowy świat — wczytuję…'; });
  connect(store, localStorage.getItem('ttd_name') || '');
  const prog = setInterval(() => {
    if (net.ready) return clearInterval(prog);
    $('ldmsg').textContent = W.meta ? `Wczytywanie mapy… ${Math.round((net.hRows + net.gRows) / (2 * N + 1) * 100)}%` : (W.host ? 'Czekam na świat…' : 'Tworzę świat 256×256…');
  }, 300);
}
let started = false;
function ready() {
  if (started) return; started = true;
  $('load').style.opacity = 0; setTimeout(() => { $('load').style.display = 'none'; }, 500);
  UI.buildToolbar(); UI.bindInput(canvas); UI.bindMini();
  const c = W.co[W.uid];
  let home = null;
  if (c && c.hq) home = c.hq.split('_').map(Number);
  if (!home) { const s = Object.values(W.st).find((s) => s.o === W.uid); if (s) home = [s.x, s.y]; }
  if (!home) { const T = Object.values(W.towns).sort((a, b) => (b.pop || 0) - (a.pop || 0))[0]; if (T) home = [T.x, T.y]; }
  if (home) centerOn(home[0], home[1]); else centerOn(N / 2, N / 2);
  if (!c) UI.askJoin();
  requestAnimationFrame(loop);
}
let fc = 0;
let errShown = 0;
function loop() {
  requestAnimationFrame(loop);                         // najpierw: błąd rysowania nie może zatrzymać gry
  try { UI.panKeys(); frame(); UI.hud(); if (fc++ % 40 === 0) UI.drawMini(); }
  catch (e) { if (errShown++ < 3) console.error('Błąd rysowania', e); }
}
$('bonline').onclick = () => start('fb');
$('blocal').onclick = () => start('local');
const remembered = localStorage.getItem('ttd_mode');
if (remembered === 'fb' || remembered === 'local') start(remembered);
if (location.search.includes('debug')) Promise.all([import('./sim.js'), import('./render.js'), import('./plan.js'), import('./sync.js'), import('./world.js')]).then(([sim, R, PL, SY, WO]) => { window.__ttd = { W, UI, sim, net, view, centerOn, R, PL, send: SY.send, WO }; });
