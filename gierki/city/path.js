// Wyszukiwanie tras A* po sieci dróg, torów i wody. Wynik: ciąg kierunków (DCH) od kafla startowego.
import { N, DX, DY, DCH } from './data.js';
import { roadLink, railLink, shipOk, inMap, objAt } from './world.js';

const railOwn = (x, y, own) => { const o = objAt(x, y); return !own || (o && o.o === own); };
const nb = {
  road: (x, y, d) => roadLink(x, y, d),
  rail: (x, y, d, own) => railLink(x, y, d) && railOwn(x + DX[d], y + DY[d], own),
  ship: (x, y, d) => { const nx = x + DX[d], ny = y + DY[d]; return inMap(nx, ny) && shipOk(nx, ny); },
};

// start: indeks kafla; targets: tablica indeksów; own = właściciel torów; zwraca { pd, end } albo null
export function findPath(kind, start, targets, own, limit = 80000) {
  const step = nb[kind]; if (!step || !targets.length) return null;
  const tset = new Set(targets);
  if (tset.has(start)) return { pd: '', end: start };
  const tx = targets.slice(0, 12).map((i) => [i % N, (i / N) | 0]);
  const hfn = (x, y) => { let m = 1e9; for (const [a, b] of tx) { const d = Math.abs(a - x) + Math.abs(b - y); if (d < m) m = d; } return m; };
  const g = new Map([[start, 0]]), prev = new Map(), heap = [];
  const push = (f, i) => { heap.push([f, i]); let c = heap.length - 1; while (c > 0) { const p = (c - 1) >> 1; if (heap[p][0] <= heap[c][0]) break; [heap[p], heap[c]] = [heap[c], heap[p]]; c = p; } };
  const pop = () => { const t = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let c = 0; for (;;) { const a = 2 * c + 1, b = a + 1; let m = c; if (a < heap.length && heap[a][0] < heap[m][0]) m = a; if (b < heap.length && heap[b][0] < heap[m][0]) m = b; if (m === c) break; [heap[m], heap[c]] = [heap[c], heap[m]]; c = m; } } return t; };
  push(hfn(start % N, (start / N) | 0), start);
  let n = 0, end = -1;
  while (heap.length && n++ < limit) {
    const [, i] = pop(); if (tset.has(i)) { end = i; break; }
    const x = i % N, y = (i / N) | 0, gi = g.get(i);
    for (let d = 0; d < 4; d++) {
      if (!step(x, y, d, own)) continue;
      const ni = (y + DY[d]) * N + x + DX[d], ng = gi + 1;
      if (ng < (g.get(ni) ?? 1e9)) { g.set(ni, ng); prev.set(ni, [i, d]); push(ng + hfn(x + DX[d], y + DY[d]), ni); }
    }
  }
  if (end < 0) return null;
  let s = ''; for (let i = end; i !== start;) { const [p, d] = prev.get(i); s = DCH[d] + s; i = p; }
  return { pd: s, end };
}
// zasięg sieci od kafla (do podglądu, które stacje są połączone)
export function reachable(kind, start, own, limit = 20000) {
  const step = nb[kind], seen = new Set([start]), q = [start];
  for (let k = 0; k < q.length && k < limit; k++) {
    const i = q[k], x = i % N, y = (i / N) | 0;
    for (let d = 0; d < 4; d++) { if (!step(x, y, d, own)) continue; const ni = (y + DY[d]) * N + x + DX[d]; if (!seen.has(ni)) { seen.add(ni); q.push(ni); } }
  }
  return seen;
}
