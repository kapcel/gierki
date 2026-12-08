// Wspólne elementy interfejsu minigier: komunikaty, wyskakujące punkty, pasek statusu, klawiatura numeryczna.
import { h } from './util.js';
import { sfx } from './sfx.js';

// krótki komunikat pod planszą (+ dźwięk)
export function flash(el, text, cls, sound = true) {
  el.textContent = text; el.className = 'fb ' + cls;
  void el.offsetWidth; el.classList.add('fb-in');
  if (sound) sfx(cls === 'ok' ? 'ok' : cls === 'bad' ? 'bad' : 'tap');
}
export function shake(el, sound = true) {
  el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake');
  if (sound) sfx('bad');
}
export function win(el, c, fn, ms = 650) {
  sfx('win'); el.classList.add('win');
  c.after(() => { el.classList.remove('win'); fn(); }, ms);
}

// "+1" wylatujące z elementu (DOM) albo z punktu {x, y} na ekranie
export function pop(target, text, kind = 'ok') {
  let x, y;
  if (target && target.getBoundingClientRect) { const r = target.getBoundingClientRect(); x = r.left + r.width / 2; y = r.top + r.height / 3; }
  else if (target) { x = target.x; y = target.y; } else return;
  const d = h('div', { class: 'fx-pop ' + kind, style: { left: x + 'px', top: y + 'px' } }, text);
  document.body.append(d);
  setTimeout(() => d.remove(), 900);
}

// Pasek statusu nad planszą: hud({lvl:'Poziom 1', hp:'❤❤❤'}) → .set('hp', '❤❤')
export function hud(init) {
  const chips = {};
  const el = h('div', { class: 'hud' }, ...Object.entries(init).map(([k, v]) => (chips[k] = h('span', { class: 'hud-chip' }, v))));
  return {
    el,
    set(k, v, cls) {
      const ch = chips[k]; if (!ch) return;
      if (ch.textContent !== String(v)) ch.textContent = v;
      if (cls !== undefined) ch.className = 'hud-chip' + (cls ? ' ' + cls : '');
    },
    bump(k) { const ch = chips[k]; if (!ch) return; ch.classList.remove('bump'); void ch.offsetWidth; ch.classList.add('bump'); },
  };
}

// legenda: [['🍎', '+1'], ['💣', '−3']]
export const legend = (items) => h('div', { class: 'legend' }, ...items.map(([e, t, cls]) => h('span', { class: 'lg' + (cls ? ' ' + cls : '') }, h('b', {}, e), ' ', t)));

// Klawiatura numeryczna na ekranie (działa też z klawiatury fizycznej).
export function numpad(c, { maxLen = 4, onSubmit, hint = 'wpisz liczbę' }) {
  let val = '', enabled = true;
  const disp = h('div', { class: 'np-disp empty' }, hint);
  const upd = () => { disp.textContent = val || hint; disp.classList.toggle('empty', !val); };
  const press = (k) => {
    if (!enabled || !c.alive) return;
    if (k === '⌫') val = val.slice(0, -1);
    else if (k === '✔') { if (val) onSubmit(val); return; }
    else if (val.length < maxLen) val += k;
    sfx('tap'); upd();
  };
  const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0', '✔'];
  const pad = h('div', { class: 'np' }, ...KEYS.map((k) => h('button', {
    class: 'np-k' + (k === '✔' ? ' go' : k === '⌫' ? ' del' : ''),
    onpointerdown: (e) => { e.preventDefault(); press(k); },
  }, k)));
  const el = h('div', { class: 'np-wrap' }, disp, pad);
  c.on(window, 'keydown', (e) => {
    if (!enabled || (e.target && e.target.tagName === 'INPUT')) return;
    if (/^[0-9]$/.test(e.key)) press(e.key);
    else if (e.key === 'Backspace') { e.preventDefault(); press('⌫'); }
    else if (e.key === 'Enter') { e.preventDefault(); press('✔'); }
  });
  return {
    el,
    clear() { val = ''; upd(); },
    enable(v) { enabled = !!v; el.classList.toggle('off', !enabled); },
    get value() { return val; },
  };
}

// liczba mnoga po polsku: plural(5, 'punkt', 'punkty', 'punktów')
export const plural = (n, one, few, many) => {
  const a = Math.abs(n);
  if (a === 1) return one;
  return a % 10 >= 2 && a % 10 <= 4 && (a % 100 < 12 || a % 100 > 14) ? few : many;
};
