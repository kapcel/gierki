// Dźwięki syntetyzowane w przeglądarce (bez plików): alarmy, starty, wybuchy, sygnały interfejsu.
let AC = null, master = null, hum = null;
export const audio = { muted: localStorage.getItem('sz_mute') === '1', vol: +(localStorage.getItem('sz_vol') || 0.7) };
function ctx() {
  if (!AC) { AC = new (window.AudioContext || window.webkitAudioContext)(); master = AC.createGain(); master.gain.value = audio.vol; master.connect(AC.destination); }
  if (AC.state === 'suspended') AC.resume();
  return AC;
}
export function unlock() { try { ctx(); } catch (e) { /* */ } }
export function setMuted(m) { audio.muted = m; localStorage.setItem('sz_mute', m ? '1' : '0'); if (m) humStop(); }
function noise(len, decay, freq, gain, type = 'lowpass') {
  const a = ctx(), t = a.currentTime, buf = a.createBuffer(1, Math.floor(a.sampleRate * len), a.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, decay);
  const src = a.createBufferSource(); src.buffer = buf; const f = a.createBiquadFilter(); f.type = type; f.frequency.value = freq;
  const g = a.createGain(); g.gain.value = gain; src.connect(f); f.connect(g); g.connect(master); src.start(t);
}
function tone(freqs, step, type, gain, len) {
  const a = ctx(), t = a.currentTime, o = a.createOscillator(), g = a.createGain();
  o.type = type; o.connect(g); g.connect(master);
  freqs.forEach((v, i) => o.frequency.setValueAtTime(v, t + i * step));
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + (len || freqs.length * step + 0.1));
  o.start(t); o.stop(t + (len || freqs.length * step + 0.12));
}
const last = {};
export function sfx(k) {
  if (audio.muted) return;
  const now = performance.now(); const gap = { boom: 120, launch: 150, alarm: 2500, icpt: 80, shot: 60 }[k] || 30;
  if (now - (last[k] || 0) < gap) return; last[k] = now;
  try {
    switch (k) {
      case 'boom': noise(2.2, 2.2, 160, 0.55); noise(0.4, 3, 900, 0.15); break;
      case 'launch': noise(0.9, 1, 1200, 0.07, 'bandpass'); break;
      case 'alarm': tone([880, 620, 880, 620], 0.22, 'square', 0.05); break;
      case 'defcon': tone([392, 330, 262], 0.28, 'triangle', 0.09); break;
      case 'defcon1': tone([220, 220, 165, 165, 220], 0.3, 'sawtooth', 0.06); break;
      case 'icpt': tone([1400, 2000], 0.05, 'sine', 0.04); break;
      case 'shot': noise(0.12, 2, 2500, 0.03, 'highpass'); break;
      case 'click': tone([660], 0.04, 'sine', 0.03, 0.07); break;
      case 'place': tone([520, 780], 0.06, 'triangle', 0.05); break;
      case 'target': tone([300, 200], 0.07, 'square', 0.03); break;
      case 'err': tone([180, 140], 0.08, 'square', 0.04); break;
      case 'chat': tone([880, 1320], 0.06, 'sine', 0.03); break;
      case 'end': tone([262, 247, 220, 196, 175], 0.45, 'triangle', 0.08); break;
    }
  } catch (e) { /* brak dźwięku */ }
}
// niski pomruk przy DEFCON 1
export function humStart() {
  if (audio.muted || hum) return;
  try { const a = ctx(), o = a.createOscillator(), g = a.createGain(); o.type = 'sine'; o.frequency.value = 48; g.gain.value = 0.025; o.connect(g); g.connect(master); o.start(); hum = { o, g }; } catch (e) { /* */ }
}
export function humStop() { if (hum) { try { hum.o.stop(); } catch (e) { /* */ } hum = null; } }
