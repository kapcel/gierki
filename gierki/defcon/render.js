// Mapa: kamera, warstwy (wody, ląd kropkowy, granice, kratery), jednostki, rakiety, efekty, podglądy i sterowanie.
import { TERR as POLY, BORD, GW, GH, GS } from './world.js';
import { TERR, NEUTRAL, U, STRUCT, SHIPS, AIR } from './rules.js';
import { G, wrap, ddx } from './geo.js';
import { canPlace, ally, getU, airCapable, airReach, canMove } from './sim.js';
import { terrCenter } from './bots.js';

const D2R = Math.PI / 180;
export const colorOf = (sim, o) => (o >= 0 && sim.players[o] && sim.players[o].active ? TERR[o].color : NEUTRAL);
export const rgba = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// punkty okręgu o promieniu kątowym r (stopnie) na kuli, w układzie mapy (x ciągłe wokół środka)
export function circlePts(x, y, r, n = 72) {
  const lat1 = (90 - y) * D2R, lon1 = (x - 180) * D2R, d = r * D2R; const pts = [];
  let prev = null, off = 0;
  for (let i = 0; i <= n; i++) {
    const th = (i / n) * 2 * Math.PI;
    const lat2 = Math.asin(Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(th));
    const lon2 = lon1 + Math.atan2(Math.sin(th) * Math.sin(d) * Math.cos(lat1), Math.cos(d) - Math.sin(lat1) * Math.sin(lat2));
    let px = lon2 / D2R + 180 + off;
    if (prev != null) { while (px - prev > 180) { px -= 360; off -= 360; } while (prev - px > 180) { px += 360; off += 360; } }
    prev = px; pts.push([px, 90 - lat2 / D2R]);
  }
  const north = 90 - y < r, south = y > 180 - r; // okrąg obejmuje biegun
  if (north || south) { const ey = north ? -10 : 190; pts.push([pts[pts.length - 1][0], ey], [pts[0][0], ey]); }
  return pts;
}
// punkty łuku wielkiego koła między (x0,y0) a (x1,y1)
function arcPts(x0, y0, x1, y1, n) {
  const v = (x, y) => { const la = (90 - y) * D2R, lo = (x - 180) * D2R; return [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)]; };
  const a = v(x0, y0), b = v(x1, y1);
  const dot = clamp(a[0] * b[0] + a[1] * b[1] + a[2] * b[2], -1, 1), om = Math.acos(dot), so = Math.sin(om) || 1;
  const pts = []; let prev = null, off = 0;
  for (let i = 0; i <= n; i++) {
    const t = i / n, ka = Math.sin((1 - t) * om) / so, kb = Math.sin(t * om) / so;
    const p = om < 1e-6 ? a : [a[0] * ka + b[0] * kb, a[1] * ka + b[1] * kb, a[2] * ka + b[2] * kb];
    let px = Math.atan2(p[1], p[0]) / D2R + 180 + off; const py = 90 - Math.asin(clamp(p[2], -1, 1)) / D2R;
    if (prev != null) { while (px - prev > 180) { px -= 360; off -= 360; } while (prev - px > 180) { px += 360; off += 360; } }
    prev = px; pts.push([px, py]);
  }
  return pts;
}

export class MapView {
  constructor(canvas, ctl) {
    this.cv = canvas; this.g = canvas.getContext('2d'); this.ctl = ctl;
    this.cam = { x: 190, y: 72, z: 4 };
    this.sel = new Set(); this.mode = null; this.hover = null; this.mouse = null;
    this.fx = []; this.pending = []; this.arcs = new Map(); this.circ = new Map(); this.pulse = []; this.hd = new Map();
    this.terrPaths = POLY.map((rings) => { const p = new Path2D(); for (const r of rings) { p.moveTo(r[0], r[1]); for (let i = 2; i < r.length; i += 2) p.lineTo(r[i], r[i + 1]); p.closePath(); } return p; });
    this.bordPath = new Path2D(); for (const l of BORD) { this.bordPath.moveTo(l[0], l[1]); for (let i = 2; i < l.length; i += 2) this.bordPath.lineTo(l[i], l[i + 1]); }
    this.grat = new Path2D(); for (let x = 0; x <= 360; x += 30) { this.grat.moveTo(x, 0); this.grat.lineTo(x, 180); } for (let y = 30; y < 180; y += 30) { this.grat.moveTo(0, y); this.grat.lineTo(360, y); }
    this.patterns = new Map();
    this.buildSea();
    this.resize(); this.fit();
    this.bindInput();
    this._rs = () => this.resize(); window.addEventListener('resize', this._rs);
  }
  destroy() { window.removeEventListener('resize', this._rs); window.removeEventListener('keydown', this._kd); }
  get sim() { return this.ctl.sim(); }
  get me() { return this.ctl.me(); }
  buildSea() {
    const sim = this.sim, c = document.createElement('canvas'); c.width = GW; c.height = GH;
    const g = c.getContext('2d'), img = g.createImageData(GW, GH), d = img.data;
    for (let k = 0; k < G.length; k++) {
      const code = G[k]; let col = null, a = 0;
      if (code >= 20) { col = colorOf(sim, code - 20); a = 120; } else if (code === 1) { col = '#9fb4c8'; a = 26; }
      if (!col) continue; const n = parseInt(col.slice(1), 16);
      d[k * 4] = n >> 16; d[k * 4 + 1] = (n >> 8) & 255; d[k * 4 + 2] = n & 255; d[k * 4 + 3] = a;
    }
    g.putImageData(img, 0, 0);
    // rozmycie: miękka poświata zamiast schodków siatki
    const b = document.createElement('canvas'); b.width = GW * 2; b.height = GH * 2; const bg = b.getContext('2d');
    bg.filter = 'blur(3px)'; bg.imageSmoothingEnabled = true; bg.drawImage(c, 0, 0, GW * 2, GH * 2); this.seaImg = b;
  }
  pattern(col, level) {
    const key = col + level; let p = this.patterns.get(key); if (p) return p;
    const P = 16, c = document.createElement('canvas'); c.width = c.height = P; const g = c.getContext('2d');
    g.fillStyle = col; g.beginPath(); g.arc(P / 2, P / 2, P * (level === 0 ? 0.36 : 0.31), 0, Math.PI * 2); g.fill();
    p = { pat: this.g.createPattern(c, 'repeat'), P }; this.patterns.set(key, p); return p;
  }
  resize() {
    const r = this.cv.getBoundingClientRect(); this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.W = Math.max(1, r.width); this.H = Math.max(1, r.height);
    this.cv.width = Math.round(this.W * this.dpr); this.cv.height = Math.round(this.H * this.dpr); this.clampCam();
  }
  minZ() { return Math.min(this.W / 360, this.H / 120); }
  fit() { this.cam.z = Math.max(this.minZ(), Math.min(this.W / 360, this.H / 150)); this.cam.y = 78; this.clampCam(); }
  focus(x, y, z) { this.cam.x = x; this.cam.y = y; if (z) this.cam.z = z; this.clampCam(); }
  focusTerr(t) { if (t < 0) { this.fit(); return; } const c = terrCenter(t); this.focus(c.x, c.y, Math.max(this.minZ() * 2.2, this.W / 100)); }
  clampCam() {
    this.cam.z = clamp(this.cam.z, this.minZ(), 60);
    const half = this.H / 2 / this.cam.z; this.cam.y = half * 2 >= 148 ? 78 : clamp(this.cam.y, 4 + half, 152 - half);
    this.cam.x = wrap(this.cam.x);
  }
  sx(x) { return this.W / 2 + ddx(this.cam.x, x) * this.cam.z; }
  sy(y) { return this.H / 2 + (y - this.cam.y) * this.cam.z; }
  wx(px) { return wrap(this.cam.x + (px - this.W / 2) / this.cam.z); }
  wy(py) { return this.cam.y + (py - this.H / 2) / this.cam.z; }
  zoomAt(px, py, f) {
    const wx = this.wx(px), wy = this.wy(py); this.cam.z *= f; this.clampCam();
    this.cam.x = wrap(wx - (px - this.W / 2) / this.cam.z); this.cam.y = wy - (py - this.H / 2) / this.cam.z; this.clampCam();
  }

  /* ================= WEJŚCIE ================= */
  bindInput() {
    const cv = this.cv, ptrs = new Map(); let drag = null, pinch = null, lastTap = 0;
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
    cv.addEventListener('wheel', (e) => { e.preventDefault(); this.zoomAt(e.offsetX, e.offsetY, Math.exp(-e.deltaY * 0.0016)); }, { passive: false });
    cv.addEventListener('pointerdown', (e) => {
      cv.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
      if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, z: this.cam.z, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 }; drag = null; return; }
      drag = { x0: e.offsetX, y0: e.offsetY, cx: this.cam.x, cy: this.cam.y, moved: false, box: e.shiftKey && e.button === 0, btn: e.button, touch: e.pointerType === 'touch' };
    });
    cv.addEventListener('pointermove', (e) => {
      this.mouse = { x: e.offsetX, y: e.offsetY };
      if (ptrs.has(e.pointerId)) ptrs.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
      if (pinch && ptrs.size === 2) { const [a, b] = [...ptrs.values()]; const f = (Math.hypot(a.x - b.x, a.y - b.y) / pinch.d) * pinch.z / this.cam.z; this.zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, f); return; }
      if (!drag) return;
      const dx = e.offsetX - drag.x0, dy = e.offsetY - drag.y0;
      if (Math.abs(dx) + Math.abs(dy) > (drag.touch ? 10 : 5)) drag.moved = true;
      if (drag.moved && !drag.box) { this.cam.x = wrap(drag.cx - dx / this.cam.z); this.cam.y = drag.cy - dy / this.cam.z; this.clampCam(); }
      if (drag.box) { drag.x1 = e.offsetX; drag.y1 = e.offsetY; }
      this.dragBox = drag.box && drag.moved ? drag : null;
    });
    const up = (e) => {
      ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch = null;
      if (!drag) return; const d = drag; drag = null; this.dragBox = null;
      if (d.box && d.moved) { this.boxSelect(d); return; }
      if (d.moved) return;
      if (d.btn === 2) { this.rightClick(e.offsetX, e.offsetY); return; }
      const now = performance.now(), dbl = now - lastTap < 320; lastTap = now;
      this.click(e.offsetX, e.offsetY, e.shiftKey || e.ctrlKey || e.metaKey, dbl);
    };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', (e) => { ptrs.delete(e.pointerId); drag = null; pinch = null; this.dragBox = null; });
    cv.addEventListener('pointerleave', () => { this.mouse = null; });
  }
  cancel() { if (this.mode) this.mode = null; else this.sel.clear(); this.ctl.changed(); }
  setMode(m) { this.mode = m; this.ctl.changed(); }
  selUnits() { const sim = this.sim; return [...this.sel].map((id) => getU(sim, id)).filter((u) => u && u.o === this.me); }
  visible(id) { const s = this.sim._vis[this.me]; return this.me < 0 || !s || s.has(id); }
  unitAt(px, py, ownOnly) {
    const sim = this.sim, me = this.me; let best = null, bd = 15 * 15;
    for (const u of sim.units) {
      if (ownOnly && u.o !== me) continue; if (!this.visible(u.id)) continue;
      const dx = this.sx(u.x) - px, dy = this.sy(u.y) - py, d = dx * dx + dy * dy;
      if (d < bd || (d === bd && AIR.includes(best && best.k))) { bd = d; best = u; }
    }
    return best;
  }
  cityAt(px, py) {
    let best = null, bd = 12 * 12;
    for (const c of this.sim.cities) { const dx = this.sx(c.x) - px, dy = this.sy(c.y) - py, d = dx * dx + dy * dy; if (d < bd) { bd = d; best = c; } }
    return best;
  }
  boxSelect(d) {
    const sim = this.sim, me = this.me; const x0 = Math.min(d.x0, d.x1), x1 = Math.max(d.x0, d.x1), y0 = Math.min(d.y0, d.y1), y1 = Math.max(d.y0, d.y1);
    if (!this.ctl.keepSel()) this.sel.clear(); this.mode = null;
    for (const u of sim.units) if (u.o === me && !AIR.includes(u.k)) { const x = this.sx(u.x), y = this.sy(u.y); if (x >= x0 && x <= x1 && y >= y0 && y <= y1) this.sel.add(u.id); }
    this.ctl.changed();
  }
  rightClick(px, py) {
    const ships = this.selUnits().filter(canMove);
    if (ships.length && !this.mode) { this.moveShips(ships, this.wx(px), this.wy(py)); return; }
    this.cancel();
  }
  moveShips(ships, x, y) {
    const code = G[Math.min(GH - 1, Math.max(0, Math.floor(y / GS))) * GW + (Math.floor(wrap(x) / GS) % GW)];
    if (!(code === 0 || code >= 20)) { this.ctl.hint('Okręty pływają tylko po morzu'); return; }
    if (this.sim.defcon > 3 && code >= 20 && code - 20 !== this.me && this.sim.players[code - 20].active && !ally(this.sim, this.me, code - 20)) { this.ctl.hint('Do DEFCON 3 nie wolno wpływać na obce wody terytorialne'); return; }
    this.ctl.send({ t: 'move', ids: ships.map((v) => v.id), x, y });
    this.fx.push({ k: 'ping', x, y, t0: performance.now(), col: '#ffffff' }); this.ctl.sound('click');
  }
  click(px, py, shift, dbl) {
    const sim = this.sim, me = this.me, x = this.wx(px), y = this.wy(py), m = this.mode;
    if (me < 0) { const u = this.unitAt(px, py, false); this.sel.clear(); if (u) this.sel.add(u.id); this.ctl.changed(); return; }
    if (m && m.startsWith('place:')) {
      const k = m.slice(6); const err = canPlace(sim, me, k, x, y);
      if (err) { this.ctl.hint(err); this.ctl.sound('err'); return; }
      this.ctl.send({ t: 'place', k, x, y }); this.pending.push({ k, x, y, until: performance.now() + 3000 }); this.ctl.sound('place');
      const left = (sim.players[me].stock[k] || 0) - this.pending.filter((p) => p.k === k).length;
      if (left <= 0) this.mode = null; this.ctl.changed(); return;
    }
    if (m === 'target') {
      const ids = this.selUnits().filter((u) => (u.k === 'silo' || u.k === 'sub') && u.ammo > u.q.length).map((u) => u.id);
      if (!ids.length) { this.ctl.hint('Zaznaczone wyrzutnie nie mają już rakiet'); this.mode = null; this.ctl.changed(); return; }
      const subs = this.selUnits().filter((u) => u.k === 'sub'), silos = this.selUnits().filter((u) => u.k === 'silo');
      if (!silos.length && subs.length && !subs.some((u) => this.inArc(u, x, y, U.sub.nuke))) { this.ctl.hint(`Cel poza zasięgiem okrętu podwodnego (${U.sub.nuke}°)`); this.ctl.sound('err'); return; }
      this.ctl.send({ t: 'target', ids, x, y, all: shift }); this.fx.push({ k: 'target', x, y, t0: performance.now() }); this.ctl.sound('target'); return;
    }
    if (m === 'fighter' || m === 'bomber') {
      const bases = this.selUnits().filter((u) => (u.k === 'base' || u.k === 'carrier') && airCapable(u, m));
      if (!bases.length) { this.ctl.hint(m === 'fighter' ? 'Brak wolnych myśliwców' : 'Brak wolnych bombowców'); this.mode = null; this.ctl.changed(); return; }
      if (!bases.some((b) => airReach(b, m, x, y))) { this.ctl.hint('Cel poza zasięgiem samolotów'); this.ctl.sound('err'); return; }
      this.ctl.send({ t: 'air', ids: bases.map((b) => b.id), k: m, x, y }); this.fx.push({ k: 'target', x, y, t0: performance.now() }); this.ctl.sound('click'); return;
    }
    const u = this.unitAt(px, py, true);
    if (u && !AIR.includes(u.k)) {
      if (dbl) { for (const v of sim.units) if (v.o === me && v.k === u.k) { const X = this.sx(v.x), Y = this.sy(v.y); if (X > 0 && X < this.W && Y > 0 && Y < this.H) this.sel.add(v.id); } }
      else { if (!shift) this.sel.clear(); if (shift && this.sel.has(u.id)) this.sel.delete(u.id); else this.sel.add(u.id); }
      this.mode = null; this.ctl.changed(); this.ctl.sound('click'); return;
    }
    const ships = this.selUnits().filter(canMove);
    if (ships.length && !u) { this.moveShips(ships, x, y); return; }
    if (!shift) { this.sel.clear(); this.ctl.changed(); }
  }
  inArc(u, x, y, r) {
    const a = u.v, la = (90 - y) * D2R, lo = (x - 180) * D2R; const b = [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)];
    return Math.acos(clamp(a[0] * b[0] + a[1] * b[1] + a[2] * b[2], -1, 1)) / D2R <= r;
  }

  /* ================= EFEKTY ================= */
  consume(evs, quiet) {
    if (quiet) return;
    const now = performance.now(), me = this.me, sim = this.sim;
    for (const e of evs) {
      if (e.k === 'boom') this.fx.push({ k: 'boom', x: e.x, y: e.y, t0: now, col: colorOf(sim, e.o) });
      else if (e.k === 'launch') this.pulse.push({ x: e.x, y: e.y, t0: now, col: colorOf(sim, e.o) });
      else if (e.k === 'icpt') { if (this.near(e.x, e.y)) this.fx.push({ k: 'icpt', x: e.x, y: e.y, t0: now }); }
      else if (e.k === 'shot') { if (this.near(e.x, e.y) || this.near(e.tx, e.ty)) this.fx.push({ ...e, k: 'shot', t0: now }); }
      else if (e.k === 'dead') { if (e.o === me || this.near(e.x, e.y)) this.fx.push({ k: 'dead', x: e.x, y: e.y, t0: now, col: colorOf(sim, e.o) }); }
    }
    if (this.fx.length > 500) this.fx.splice(0, this.fx.length - 500);
    if (this.pulse.length > 200) this.pulse.splice(0, this.pulse.length - 200);
  }
  near(x, y) { // czy miejsce jest w zasięgu moich czujników
    const sim = this.sim, me = this.me; if (me < 0) return true;
    const la = (90 - y) * D2R, lo = (x - 180) * D2R; const b = [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)];
    for (const u of sim.units) {
      if (!ally(sim, u.o, me)) continue; const r = u.k === 'radar' ? U.radar.sense : 7;
      const dx = u.v[0] - b[0], dy = u.v[1] - b[1], dz = u.v[2] - b[2]; const c = 2 * Math.sin(r * D2R / 2);
      if (dx * dx + dy * dy + dz * dz <= c * c) return true;
    }
    return false;
  }

  /* ================= RYSOWANIE ================= */
  poly(g, pts) { // wielokąt w układzie mapy → ekran (ciągły wokół pierwszego punktu)
    if (!pts.length) return; const x0 = this.sx(pts[0][0]) - pts[0][0] * this.cam.z;
    g.moveTo(x0 + pts[0][0] * this.cam.z, this.sy(pts[0][1]));
    for (let i = 1; i < pts.length; i++) g.lineTo(x0 + pts[i][0] * this.cam.z, this.sy(pts[i][1]));
  }
  circle(key, x, y, r) {
    let c = this.circ.get(key);
    if (!c || c.x !== x || c.y !== y || c.r !== r) { c = { x, y, r, pts: circlePts(x, y, r) }; this.circ.set(key, c); if (this.circ.size > 600) this.circ.clear(); }
    return c.pts;
  }
  draw() {
    const g = this.g, sim = this.sim, me = this.me, now = performance.now();
    const { W, H, dpr, cam } = this, z = cam.z;
    const a = this.ctl.alpha();
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#05080d'); bg.addColorStop(1, '#070b12');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    const level = z < 13 ? 0 : z < 26 ? 1 : z < 52 ? 2 : 3, sp = [1, 0.5, 0.25, 0.125][level];
    for (let k = -1; k <= 1; k++) {
      const ox = W / 2 + (k * 360 - cam.x) * z, oy = H / 2 - cam.y * z;
      if (ox > W || ox + 362 * z < 0) continue;
      g.setTransform(z * dpr, 0, 0, z * dpr, ox * dpr, oy * dpr);
      g.imageSmoothingEnabled = true; g.globalAlpha = 0.22; g.drawImage(this.seaImg, 0, 0, 360, 180); g.globalAlpha = 1;
      g.lineWidth = 0.6 / z; g.strokeStyle = 'rgba(120,150,190,.07)'; g.stroke(this.grat);
      for (let t = 0; t < 7; t++) {
        const col = t < 6 ? colorOf(sim, t) : NEUTRAL, path = this.terrPaths[t];
        g.fillStyle = rgba(col, t < 6 && sim.players[t].active ? 0.10 : 0.06); g.fill(path, 'evenodd');
        const P = this.pattern(col, level); P.pat.setTransform(new DOMMatrix().scale(sp / P.P));
        g.globalAlpha = t < 6 && sim.players[t].active ? 0.85 : 0.45; g.fillStyle = P.pat; g.fill(path, 'evenodd'); g.globalAlpha = 1;
      }
      if (z > 5) { g.lineWidth = 0.8 / z; g.strokeStyle = 'rgba(200,215,235,.10)'; g.stroke(this.bordPath); }
      for (let t = 0; t < 7; t++) { const col = t < 6 ? colorOf(sim, t) : NEUTRAL; g.lineWidth = 1.1 / z; g.strokeStyle = rgba(col, 0.6); g.stroke(this.terrPaths[t]); }
      // kratery
      for (const b of sim.booms) {
        const r = U.nuke.r, cl = Math.max(0.15, Math.cos((90 - b[1]) * D2R));
        g.beginPath(); g.ellipse(b[0], b[1], r / cl, r, 0, 0, Math.PI * 2);
        g.fillStyle = 'rgba(255,90,40,.10)'; g.fill(); g.lineWidth = 0.9 / z; g.strokeStyle = 'rgba(255,120,60,.35)'; g.stroke();
        g.beginPath(); g.ellipse(b[0], b[1], 0.3 / cl, 0.3, 0, 0, Math.PI * 2); g.fillStyle = 'rgba(255,200,140,.25)'; g.fill();
      }
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const vis = me >= 0 ? sim._vis[me] : null;
    const show = (id) => !vis || vis.has(id);
    const lx = (u) => u.px + ddx(u.px, u.x) * a, ly = (u) => u.py + (u.y - u.py) * a;

    // nazwy terytoriów (z daleka)
    if (z < this.minZ() * 1.6) {
      g.textAlign = 'center'; g.font = `600 ${Math.round(clamp(z * 3.4, 11, 20))}px Rajdhani, system-ui, sans-serif`;
      for (let t = 0; t < 6; t++) { const c = terrCenter(t); g.fillStyle = rgba(colorOf(sim, t), 0.22); g.fillText(TERR[t].name.toUpperCase(), this.sx(c.x), this.sy(c.y)); }
    }
    // zasięg radarów (moich i sojuszników)
    if (me >= 0) {
      g.beginPath();
      for (const u of sim.units) if (u.k === 'radar' && ally(sim, u.o, me)) this.poly(g, this.circle('r' + u.id, u.x, u.y, U.radar.sense));
      g.fillStyle = 'rgba(140,200,255,.035)'; g.fill('nonzero'); g.lineWidth = 1; g.strokeStyle = 'rgba(140,200,255,.10)'; g.stroke();
    }
    // miasta
    g.textAlign = 'center'; g.font = '11px "Share Tech Mono", ui-monospace, monospace';
    if (!this.cityOrder) this.cityOrder = sim.cities.map((c, i) => i).sort((a, b) => sim.cities[b].pop0 - sim.cities[a].pop0);
    const placed = [];
    for (const i of this.cityOrder) {
      const c = sim.cities[i];
      const x = this.sx(c.x), y = this.sy(c.y); if (x < -60 || x > W + 60 || y < -20 || y > H + 20) continue;
      const col = colorOf(sim, c.t), r = clamp(1.3 + Math.sqrt(c.pop0) * 1.1, 2, 9) * clamp(z / 5, 0.7, 1.5), f = c.pop / c.pop0;
      g.fillStyle = f > 0.02 ? rgba(col, 0.15 + 0.75 * f) : 'rgba(90,90,90,.5)';
      g.fillRect(x - r, y - r, r * 2, r * 2); g.lineWidth = 1; g.strokeStyle = f > 0.02 ? rgba(col, 0.9) : 'rgba(150,150,150,.6)'; g.strokeRect(x - r, y - r, r * 2, r * 2);
      if (z > 3.4) {
        const txt = `${c.n} ${c.pop.toFixed(1)}`, w = g.measureText(txt).width + 4, bx = x - w / 2, by = y - r - 15;
        if (placed.some((q) => bx < q[0] + q[2] && bx + w > q[0] && by < q[1] + 13 && by + 13 > q[1])) continue;
        placed.push([bx, by, w]); g.fillStyle = f > 0.02 ? 'rgba(230,238,248,.75)' : 'rgba(160,160,160,.6)'; g.fillText(txt, x, y - r - 4);
      }
    }
    // impulsy startów rakiet (każdy widzi starty)
    this.pulse = this.pulse.filter((p) => now - p.t0 < 2500);
    for (const p of this.pulse) { const t = (now - p.t0) / 2500; g.strokeStyle = rgba(p.col, 0.8 * (1 - t)); g.lineWidth = 1.5; g.beginPath(); g.arc(this.sx(p.x), this.sy(p.y), 4 + t * 26, 0, Math.PI * 2); g.stroke(); }
    // trasy i cele zaznaczonych
    const sel = this.selUnits();
    g.setLineDash([5, 5]); g.lineWidth = 1;
    for (const u of sel) {
      if (u.path && u.path.length) { g.strokeStyle = 'rgba(255,255,255,.35)'; g.beginPath(); g.moveTo(this.sx(u.x), this.sy(u.y)); let px = this.sx(u.x); let prevX = u.x; for (const [qx, qy] of u.path) { px += ddx(prevX, qx) * z; prevX = qx; g.lineTo(px, this.sy(qy)); } g.stroke(); }
    }
    g.setLineDash([]);
    if (me >= 0) for (const u of sim.units) if (u.o === me && u.q && u.q.length && (u.k === 'silo' || u.k === 'sub')) {
      const s = this.sel.has(u.id);
      for (const tq of u.q) { const pts = arcPts(u.x, u.y, tq[0], tq[1], 24); g.strokeStyle = rgba('#ff5a5a', s ? 0.55 : 0.18); g.setLineDash([3, 5]); g.beginPath(); this.poly(g, pts); g.stroke(); g.setLineDash([]); this.crosshair(g, this.sx(tq[0]), this.sy(tq[1]), 5, rgba('#ff6060', s ? 0.9 : 0.4)); }
    }
    // jednostki
    for (const u of sim.units) {
      if (!show(u.id)) continue;
      const X = this.sx(lx(u)), Y = this.sy(ly(u)); if (X < -30 || X > W + 30 || Y < -30 || Y > H + 30) continue;
      if (AIR.includes(u.k) && u.o === me && this.sel.size === 0 && u.st === 'out') { g.strokeStyle = rgba(colorOf(sim, u.o), 0.25); g.setLineDash([2, 4]); g.beginPath(); this.poly(g, arcPts(lx(u), ly(u), u.tx, u.ty, 12)); g.stroke(); g.setLineDash([]); }
      this.glyph(g, u, X, Y, colorOf(sim, u.o), this.sel.has(u.id), now);
    }
    // rakiety
    const alive = new Set();
    for (const m of sim.missiles) {
      alive.add(m.id); if (!show(m.id)) continue;
      let arc = this.arcs.get(m.id); if (!arc) { arc = arcPts(m.sx, m.sy, m.tx, m.ty, 64); this.arcs.set(m.id, arc); }
      const f = clamp((m.done + U[m.k].sp * 0.1 * sim.speed * (sim.paused ? 0 : a)) / m.tot, 0, 1), n = Math.max(1, Math.floor(f * 64));
      const col = colorOf(sim, m.o); const head = this.lerpArc(arc, f);
      g.lineWidth = 1.6; g.strokeStyle = rgba(col, 0.7); g.beginPath(); this.poly(g, [...arc.slice(Math.max(0, n - 40), n), head]); g.stroke();
      g.lineWidth = 1; g.strokeStyle = rgba(col, 0.2); g.beginPath(); this.poly(g, [...arc.slice(0, Math.max(0, n - 39))]); g.stroke();
      if (m.o === me || ally(sim, m.o, me)) { g.strokeStyle = rgba(col, 0.15); g.setLineDash([2, 6]); g.beginPath(); this.poly(g, [head, ...arc.slice(n)]); g.stroke(); g.setLineDash([]); }
      const hx = this.sx(head[0]), hy = this.sy(head[1]);
      const gl = g.createRadialGradient(hx, hy, 0, hx, hy, 9); gl.addColorStop(0, 'rgba(255,255,255,.95)'); gl.addColorStop(0.3, rgba(col, 0.7)); gl.addColorStop(1, rgba(col, 0));
      g.fillStyle = gl; g.beginPath(); g.arc(hx, hy, 9, 0, Math.PI * 2); g.fill();
      if (m.o !== me && !ally(sim, m.o, me)) this.crosshair(g, this.sx(m.tx), this.sy(m.ty), 4 + (now / 120 % 4), rgba('#ff4040', 0.5));
    }
    if (this.arcs.size > alive.size + 50) for (const id of this.arcs.keys()) if (!alive.has(id)) this.arcs.delete(id);
    // efekty
    this.fx = this.fx.filter((e) => now - e.t0 < (e.k === 'boom' ? 5000 : 1000));
    for (const e of this.fx) {
      const age = (now - e.t0) / 1000, x = this.sx(e.x), y = this.sy(e.y);
      if (e.k === 'boom') {
        const R = U.nuke.r * z * (0.5 + Math.min(1, age * 1.6)) + 8;
        const gr = g.createRadialGradient(x, y, 0, x, y, R);
        gr.addColorStop(0, `rgba(255,255,240,${Math.max(0, 1 - age / 1.0)})`); gr.addColorStop(0.35, `rgba(255,190,90,${Math.max(0, 0.85 - age / 3)})`); gr.addColorStop(1, 'rgba(255,70,30,0)');
        g.fillStyle = gr; g.beginPath(); g.arc(x, y, R, 0, Math.PI * 2); g.fill();
        g.strokeStyle = `rgba(255,230,200,${Math.max(0, 0.8 - age / 2.2)})`; g.lineWidth = 1.5; g.beginPath(); g.arc(x, y, R * (1 + age * 0.9), 0, Math.PI * 2); g.stroke();
      } else if (e.k === 'shot') {
        const t = 1 - age; const col = e.w === 'ad' ? '#ffffff' : colorOf(sim, e.o);
        g.strokeStyle = rgba(col, (e.hit ? 0.9 : 0.4) * t); g.lineWidth = e.w === 'ad' ? 1.2 : 1;
        g.setLineDash(e.w === 'torp' ? [3, 3] : []); g.beginPath(); g.moveTo(x, y); g.lineTo(this.sx(e.tx), this.sy(e.ty)); g.stroke(); g.setLineDash([]);
      } else if (e.k === 'dead') { g.strokeStyle = rgba(e.col || '#ff8060', 1 - age); g.lineWidth = 1.5; g.beginPath(); g.arc(x, y, 5 + age * 22, 0, Math.PI * 2); g.stroke(); }
      else if (e.k === 'icpt') { g.fillStyle = `rgba(255,255,255,${1 - age})`; g.beginPath(); g.arc(x, y, 3 + age * 10, 0, Math.PI * 2); g.fill(); }
      else if (e.k === 'target' || e.k === 'ping') { g.strokeStyle = `rgba(255,${e.k === 'target' ? 90 : 255},${e.k === 'target' ? 90 : 255},${1 - age})`; g.lineWidth = 1.5; g.beginPath(); g.arc(x, y, 16 - age * 12, 0, Math.PI * 2); g.stroke(); }
    }
    // podglądy trybów
    this.pending = this.pending.filter((p) => now < p.until);
    for (const p of this.pending) { g.globalAlpha = 0.45; this.glyph(g, { k: p.k, mode: 'air', o: me }, this.sx(p.x), this.sy(p.y), colorOf(sim, me), false, now); g.globalAlpha = 1; }
    if (this.mouse && this.mode && me >= 0) {
      const mx = this.mouse.x, my = this.mouse.y, wx = this.wx(mx), wy = this.wy(my);
      if (this.mode.startsWith('place:')) {
        const k = this.mode.slice(6), ok = !canPlace(sim, me, k, wx, wy);
        const R = k === 'radar' ? U.radar.sense : k === 'silo' ? U.silo.ad : k === 'base' ? U.fighter.fuel / 2 : k === 'bship' ? U.bship.rng : 0;
        if (R) { g.beginPath(); this.poly(g, circlePts(wx, wy, R, 64)); g.strokeStyle = ok ? 'rgba(255,255,255,.35)' : 'rgba(255,80,80,.3)'; g.setLineDash([4, 4]); g.lineWidth = 1; g.stroke(); g.setLineDash([]); }
        g.globalAlpha = ok ? 0.9 : 0.4; this.glyph(g, { k, mode: 'air', o: me }, mx, my, ok ? colorOf(sim, me) : '#ff4040', false, now); g.globalAlpha = 1;
      } else {
        this.crosshair(g, mx, my, 11, this.mode === 'target' ? 'rgba(255,80,80,.95)' : 'rgba(255,220,120,.95)');
        for (const u of sel) {
          let R = 0; if (this.mode === 'target' && u.k === 'sub') R = U.sub.nuke; else if ((this.mode === 'fighter' || this.mode === 'bomber') && (u.k === 'base' || u.k === 'carrier')) R = U[this.mode].fuel / 2 - 1;
          if (R) { g.beginPath(); this.poly(g, this.circle('m' + u.id + this.mode, u.x, u.y, R)); g.strokeStyle = 'rgba(255,120,90,.35)'; g.setLineDash([6, 6]); g.lineWidth = 1; g.stroke(); g.setLineDash([]); }
          if (this.mode === 'target' && (u.k === 'silo' || (u.k === 'sub' && this.inArc(u, wx, wy, U.sub.nuke)))) { g.strokeStyle = 'rgba(255,90,90,.35)'; g.beginPath(); this.poly(g, arcPts(u.x, u.y, wx, wy, 24)); g.stroke(); }
        }
      }
    }
    if (sel.length && !this.mode) for (const u of sel) {
      const R = u.k === 'silo' && u.mode === 'air' ? U.silo.ad : u.k === 'bship' ? U.bship.rng : u.k === 'carrier' && u.mode === 'asw' ? U.carrier.asw : u.k === 'sub' && u.mode === 'move' ? U.sub.rng : 0;
      if (R) { g.beginPath(); this.poly(g, this.circle('s' + u.id + R, u.x, u.y, R)); g.strokeStyle = rgba(colorOf(sim, u.o), 0.3); g.lineWidth = 1; g.stroke(); }
    }
    if (this.dragBox) { const d = this.dragBox; g.strokeStyle = 'rgba(255,255,255,.7)'; g.setLineDash([4, 3]); g.strokeRect(d.x0, d.y0, d.x1 - d.x0, d.y1 - d.y0); g.setLineDash([]); g.fillStyle = 'rgba(255,255,255,.05)'; g.fillRect(d.x0, d.y0, d.x1 - d.x0, d.y1 - d.y0); }
    this.hover = this.mouse && !this.mode ? this.unitAt(this.mouse.x, this.mouse.y, false) || this.cityAt(this.mouse.x, this.mouse.y) : null;
  }
  lerpArc(arc, f) {
    const p = f * (arc.length - 1), i = Math.min(arc.length - 2, Math.floor(p)), t = p - i;
    return [arc[i][0] + (arc[i + 1][0] - arc[i][0]) * t, arc[i][1] + (arc[i + 1][1] - arc[i][1]) * t];
  }
  crosshair(g, x, y, r, col) {
    g.strokeStyle = col; g.lineWidth = 1.3; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2);
    g.moveTo(x - r - 5, y); g.lineTo(x - r + 2, y); g.moveTo(x + r - 2, y); g.lineTo(x + r + 5, y); g.moveTo(x, y - r - 5); g.lineTo(x, y - r + 2); g.moveTo(x, y + r - 2); g.lineTo(x, y + r + 5); g.stroke();
  }
  glyph(g, u, x, y, col, sel, now) {
    const s = clamp(this.cam.z / 4.5, 0.85, 1.7) * 6;
    g.save(); g.translate(x, y); g.lineWidth = 1.5; g.strokeStyle = col; g.fillStyle = rgba(col, 0.28);
    if (sel) { g.strokeStyle = '#ffffff'; g.lineWidth = 1.2; g.beginPath(); g.arc(0, 0, s + 6, 0, Math.PI * 2); g.stroke(); g.lineWidth = 1.5; g.strokeStyle = col; }
    const sw = u.sw > 0;
    switch (u.k) {
      case 'silo': {
        g.beginPath(); g.moveTo(-s, s * 0.7); g.lineTo(-s * 0.6, -s * 0.5); g.lineTo(s * 0.6, -s * 0.5); g.lineTo(s, s * 0.7); g.closePath(); g.fill(); g.stroke();
        g.fillStyle = col; g.beginPath(); g.moveTo(0, -s * 1.1); g.lineTo(s * 0.3, -s * 0.2); g.lineTo(-s * 0.3, -s * 0.2); g.closePath(); g.fill();
        if (u.mode === 'nuke') { g.strokeStyle = sw ? 'rgba(255,90,90,.5)' : '#ff4a4a'; if (sw) g.setLineDash([2, 2]); g.beginPath(); g.arc(0, 0, s + 3, 0, Math.PI * 2); g.stroke(); g.setLineDash([]); }
        else if (sw) { g.strokeStyle = 'rgba(255,255,255,.5)'; g.setLineDash([2, 2]); g.beginPath(); g.arc(0, 0, s + 3, 0, Math.PI * 2); g.stroke(); g.setLineDash([]); }
        break;
      }
      case 'radar': {
        g.beginPath(); g.arc(0, s * 0.4, s, Math.PI * 1.15, Math.PI * 1.85); g.stroke();
        g.beginPath(); g.arc(0, s * 0.4, s * 0.55, Math.PI * 1.15, Math.PI * 1.85); g.stroke();
        g.beginPath(); g.moveTo(0, s * 0.4); g.lineTo(0, s * 0.9); g.stroke(); g.fillStyle = col; g.beginPath(); g.arc(0, s * 0.4, 1.8, 0, Math.PI * 2); g.fill();
        const ang = (now / 900 + u.id) % (Math.PI * 2); g.strokeStyle = rgba(col, 0.6); g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(ang) * s * 1.4, Math.sin(ang) * s * 1.4); g.stroke();
        break;
      }
      case 'base':
        g.beginPath(); g.rect(-s * 1.1, -s * 0.55, s * 2.2, s * 1.1); g.fill(); g.stroke();
        g.setLineDash([2, 2]); g.beginPath(); g.moveTo(-s * 0.8, 0); g.lineTo(s * 0.8, 0); g.stroke(); g.setLineDash([]);
        break;
      case 'bship': case 'carrier': case 'sub': {
        const hd = this.heading(u); g.rotate(hd);
        if (u.k === 'bship') { g.beginPath(); g.moveTo(s * 1.3, 0); g.lineTo(s * 0.5, -s * 0.55); g.lineTo(-s * 1.1, -s * 0.55); g.lineTo(-s * 1.1, s * 0.55); g.lineTo(s * 0.5, s * 0.55); g.closePath(); g.fill(); g.stroke(); g.fillStyle = col; g.fillRect(-s * 0.3, -s * 0.22, s * 0.6, s * 0.44); }
        else if (u.k === 'carrier') { g.beginPath(); g.rect(-s * 1.3, -s * 0.6, s * 2.6, s * 1.2); g.fill(); g.stroke(); g.beginPath(); g.moveTo(-s, s * 0.25); g.lineTo(s * 1.1, -s * 0.25); g.stroke(); if (u.mode === 'asw') { g.strokeStyle = rgba(col, 0.5); g.beginPath(); g.arc(0, 0, s * 1.9, 0, Math.PI * 2); g.stroke(); } }
        else { g.beginPath(); g.ellipse(0, 0, s * 1.2, s * 0.45, 0, 0, Math.PI * 2); g.fillStyle = u.mode === 'nuke' ? col : rgba(col, 0.12); g.fill(); g.stroke(); g.beginPath(); g.moveTo(-s * 0.1, -s * 0.45); g.lineTo(-s * 0.1, -s * 0.85); g.lineTo(s * 0.3, -s * 0.85); g.stroke(); }
        if (sw) { g.rotate(-hd); g.strokeStyle = 'rgba(255,255,255,.5)'; g.setLineDash([2, 2]); g.beginPath(); g.arc(0, 0, s * 1.6, 0, Math.PI * 2); g.stroke(); g.setLineDash([]); }
        break;
      }
      case 'fighter': case 'bomber': {
        const hd = Math.atan2(u.y - (u.py ?? u.y), ddx(u.px ?? u.x, u.x)) || 0; g.rotate(hd);
        const L = u.k === 'bomber' ? s * 1.25 : s * 0.95; g.fillStyle = col;
        g.beginPath();
        if (u.k === 'bomber') { g.moveTo(L, 0); g.lineTo(-L * 0.3, -L); g.lineTo(-L * 0.5, -L); g.lineTo(-L * 0.2, 0); g.lineTo(-L * 0.5, L); g.lineTo(-L * 0.3, L); }
        else { g.moveTo(L, 0); g.lineTo(-L, -L * 0.7); g.lineTo(-L * 0.45, 0); g.lineTo(-L, L * 0.7); }
        g.closePath(); g.fill();
        if (u.nuke) { g.fillStyle = '#ff3b3b'; g.beginPath(); g.arc(0, 0, 2, 0, Math.PI * 2); g.fill(); }
        break;
      }
    }
    g.restore();
    if (u.hp && U[u.k] && U[u.k].hp > 1 && u.hp < U[u.k].hp) { // pasek uszkodzeń
      const w = s * 2; g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(x - w / 2, y + s + 4, w, 3); g.fillStyle = u.hp / U[u.k].hp > 0.5 ? '#ffd24a' : '#ff4a4a'; g.fillRect(x - w / 2, y + s + 4, w * u.hp / U[u.k].hp, 3);
    }
  }
  heading(u) {
    let h = null;
    if (u.path && u.path.length) { const t = u.path[0]; h = Math.atan2(t[1] - u.y, ddx(u.x, t[0]) * Math.cos((90 - u.y) * D2R)); }
    else if (u.px != null && (u.px !== u.x || u.py !== u.y)) h = Math.atan2(u.y - u.py, ddx(u.px, u.x));
    if (h == null) return this.hd.get(u.id) || 0;
    this.hd.set(u.id, h); return h;
  }
}
