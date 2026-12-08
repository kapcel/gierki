// Proste efekty dźwiękowe syntezowane w WebAudio (bez plików).
// sfx('ok' | 'bad' | 'tap' | 'win' | 'boom' | 'coin' | 'tick' | 'go' | 'pop' | 'flip' | 'whoosh' | 'note0'..'note7')
let ac = null;
let muted = localStorage.getItem('pm_mute') === '1';
const last = {};

function ctx() {
  if (!ac) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ac = new AC();
  }
  if (ac.state === 'suspended') ac.resume().catch(() => {});
  return ac;
}
// przeglądarki wymagają gestu użytkownika, zanim zagra dźwięk
['pointerdown', 'keydown'].forEach((ev) => window.addEventListener(ev, () => { if (!muted) ctx(); }, { capture: true, passive: true }));

function tone(a, f, dur, { type = 'sine', vol = 0.12, to = null, at = 0 } = {}) {
  const t = a.currentTime + at;
  const o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + 0.02);
}
function noise(a, dur, vol = 0.2, at = 0) {
  const t = a.currentTime + at;
  const buf = a.createBuffer(1, Math.floor(a.sampleRate * dur), a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 2;
  const s = a.createBufferSource(), g = a.createGain(), f = a.createBiquadFilter();
  f.type = 'lowpass'; f.frequency.value = 900;
  s.buffer = buf; g.gain.value = vol; s.connect(f).connect(g).connect(a.destination); s.start(t);
}
const SCALE = [523, 587, 659, 784, 880, 1047, 1175, 1319];

const SOUNDS = {
  tap: (a) => tone(a, 620, 0.05, { type: 'triangle', vol: 0.08 }),
  flip: (a) => tone(a, 420, 0.07, { type: 'triangle', vol: 0.08, to: 700 }),
  ok: (a) => { tone(a, 660, 0.08, { type: 'triangle' }); tone(a, 990, 0.12, { type: 'triangle', at: 0.06 }); },
  bad: (a) => tone(a, 170, 0.22, { type: 'square', vol: 0.07, to: 110 }),
  coin: (a) => { tone(a, 1320, 0.06, { type: 'square', vol: 0.05 }); tone(a, 1760, 0.14, { type: 'square', vol: 0.05, at: 0.05 }); },
  pop: (a) => tone(a, 300, 0.09, { type: 'sine', vol: 0.14, to: 900 }),
  whoosh: (a) => tone(a, 900, 0.18, { type: 'sine', vol: 0.06, to: 200 }),
  tick: (a) => tone(a, 1000, 0.04, { type: 'square', vol: 0.04 }),
  go: (a) => { tone(a, 784, 0.1, { type: 'square', vol: 0.06 }); tone(a, 1175, 0.22, { type: 'square', vol: 0.06, at: 0.1 }); },
  win: (a) => [523, 659, 784, 1047].forEach((f, i) => tone(a, f, 0.16, { type: 'triangle', vol: 0.1, at: i * 0.08 })),
  boom: (a) => { noise(a, 0.5, 0.35); tone(a, 120, 0.4, { type: 'sine', vol: 0.2, to: 40 }); },
};
SCALE.forEach((f, i) => { SOUNDS['note' + i] = (a) => tone(a, f, 0.22, { type: 'triangle', vol: 0.11 }); });

export function sfx(name) {
  if (muted || !SOUNDS[name]) return;
  const now = performance.now();
  if (now - (last[name] || 0) < 35) return; // bez "karabinu" przy spamowaniu
  last[name] = now;
  try { const a = ctx(); if (a) SOUNDS[name](a); } catch (e) { /* brak dźwięku to nie błąd gry */ }
}
export const isMuted = () => muted;
export function setMuted(v) { muted = !!v; localStorage.setItem('pm_mute', muted ? '1' : '0'); }
