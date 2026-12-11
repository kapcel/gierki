// Dane gry: postacie, statystyki ruchu, ciosy (klatki przy 60 kl./s).
// Współrzędne ciosów: x od środka postaci w stronę przeciwnika, y od ziemi w górę.
export const W = 960, GROUND = 450, WALL_L = 36, WALL_R = 924, PUSH_W = 36;
// bity wejścia (jedna liczba na klatkę)
export const U = 1, D = 2, L = 4, R = 8, LP = 16, MP = 32, HP = 64, LK = 128, MK = 256, HK = 512;
export const BTNS = [LP, MP, HP, LK, MK, HK];
export const PUNCH = LP | MP | HP, KICK = LK | MK | HK;
export const BNAME = ['LP', 'MP', 'HP', 'LK', 'MK', 'HK'];

// ---------- wspólne ciosy podstawowe ----------
// st = klatki rozbiegu (cios aktywny od klatki st), act = klatki aktywne, rec = powrót
// hs/bs = ogłuszenie po trafieniu/bloku, h: m (średni), l (dolny), o (z góry), t (chwyt)
const NORMALS = {
  sLP: { anim: 'jab', st: 4, act: 2, rec: 6, dmg: 30, hs: 12, bs: 10, hb: [18, 96, 102, 148], h: 'm', lvl: 0, chain: 1, sc: 1 },
  sMP: { anim: 'jab2', st: 5, act: 3, rec: 9, dmg: 60, hs: 17, bs: 13, hb: [18, 112, 98, 148], h: 'm', lvl: 1, sc: 1, mv: 1.5 },
  sHP: { anim: 'heavy', st: 8, act: 3, rec: 17, dmg: 90, hs: 21, bs: 16, hb: [18, 118, 100, 156], h: 'm', lvl: 2, sc: 1, mv: 2.5 },
  sLK: { anim: 'kick', st: 4, act: 3, rec: 7, dmg: 30, hs: 12, bs: 10, hb: [18, 106, 62, 112], h: 'm', lvl: 0, sc: 1 },
  sMK: { anim: 'kick2', st: 6, act: 3, rec: 12, dmg: 60, hs: 16, bs: 13, hb: [18, 124, 78, 132], h: 'm', lvl: 1 },
  sHK: { anim: 'rh', st: 9, act: 4, rec: 18, dmg: 95, hs: 21, bs: 15, hb: [18, 128, 96, 168], h: 'm', lvl: 2, mv: 2 },
  cLP: { anim: 'crjab', st: 4, act: 2, rec: 6, dmg: 25, hs: 12, bs: 10, hb: [18, 96, 62, 100], h: 'm', lvl: 0, crouch: 1, chain: 1, sc: 1 },
  cMP: { anim: 'crjab2', st: 5, act: 3, rec: 9, dmg: 55, hs: 16, bs: 12, hb: [18, 106, 58, 106], h: 'm', lvl: 1, crouch: 1, sc: 1 },
  cHP: { anim: 'crup', st: 6, act: 4, rec: 20, dmg: 85, hs: 20, bs: 14, hb: [8, 92, 70, 214], h: 'm', lvl: 2, crouch: 1, sc: 1, aa: 1, launch: -9 },
  cLK: { anim: 'crkick', st: 4, act: 2, rec: 7, dmg: 25, hs: 12, bs: 10, hb: [18, 108, 0, 34], h: 'l', lvl: 0, crouch: 1, chain: 1, sc: 1 },
  cMK: { anim: 'crkick2', st: 6, act: 3, rec: 12, dmg: 55, hs: 16, bs: 13, hb: [18, 128, 0, 32], h: 'l', lvl: 1, crouch: 1, sc: 1 },
  cHK: { anim: 'sweep', st: 8, act: 3, rec: 24, dmg: 90, hs: 0, bs: 14, hb: [18, 138, 0, 30], h: 'l', lvl: 2, crouch: 1, kd: 1 },
  jLP: { anim: 'airjab', st: 4, act: 10, rec: 0, dmg: 45, hs: 15, bs: 11, hb: [8, 88, 62, 122], h: 'o', lvl: 0, air: 1 },
  jMP: { anim: 'airjab', st: 5, act: 8, rec: 0, dmg: 65, hs: 17, bs: 13, hb: [8, 98, 56, 120], h: 'o', lvl: 1, air: 1 },
  jHP: { anim: 'airheavy', st: 7, act: 6, rec: 0, dmg: 90, hs: 19, bs: 15, hb: [8, 108, 28, 98], h: 'o', lvl: 2, air: 1 },
  jLK: { anim: 'airkick', st: 4, act: 12, rec: 0, dmg: 45, hs: 15, bs: 11, hb: [-14, 92, 6, 72], h: 'o', lvl: 0, air: 1 },
  jMK: { anim: 'airkick', st: 5, act: 8, rec: 0, dmg: 65, hs: 17, bs: 13, hb: [4, 104, 8, 70], h: 'o', lvl: 1, air: 1 },
  jHK: { anim: 'airheavy', st: 8, act: 6, rec: 0, dmg: 95, hs: 19, bs: 15, hb: [8, 118, 14, 84], h: 'o', lvl: 2, air: 1 },
  throw: { anim: 'throw', st: 5, act: 2, rec: 22, dmg: 120, hs: 0, bs: 0, hb: [0, 92, 0, 160], h: 't', lvl: 2 },
};
const NORMAL_KEYS = Object.keys(NORMALS);

// ---------- ruchy specjalne ----------
// motion: '236' ćwierćkole do przodu, '623' smok, '214' ćwierćkole do tyłu, '236236' super
// btn: 'P' albo 'K'; f(s, ex) zwraca dane ruchu dla siły s (0 L, 1 M, 2 H) i wersji EX
const pick = (s, a) => a[Math.min(s, a.length - 1)];
const SPECIALS = {
  fireball: { name: 'Płomień', motion: '236', btn: 'P', f: (s, ex) => ({ anim: 'fireball', st: 12, act: 1, rec: 32, beh: 'proj', proj: { sp: ex ? 12 : pick(s, [7, 9, 11.5]), dmg: ex ? 50 : 60, hits: ex ? 2 : 1, chip: 12, hs: 18, bs: 14 }, h: 'm', lvl: 3 }) },
  rising: { name: 'Wznoszący cios', motion: '623', btn: 'P', f: (s, ex) => ({ anim: 'upper', st: 3, act: 14, rec: 0, land: 14, beh: 'rise', vy: ex ? -22 : pick(s, [-15, -18, -21]), vx: pick(s, [2, 2.5, 3]), inv: ex ? 16 : pick(s, [5, 7, 9]), dmg: ex ? 60 : pick(s, [100, 120, 70]), hits: ex ? 3 : s === 2 ? 2 : 1, gap: 4, hs: 0, bs: 18, hb: [0, 74, 60, 230], h: 'm', kd: 1, lvl: 3, chip: 10 }) },
  spin: { name: 'Wirujące kopnięcie', motion: '214', btn: 'K', f: (s, ex) => ({ anim: 'spin', st: 7, act: ex ? 30 : pick(s, [14, 20, 26]), rec: 12, beh: 'move', vx: ex ? 7.5 : pick(s, [5, 6, 7]), dmg: 35, hits: ex ? 5 : s + 2, gap: 6, hs: 16, bs: 12, hb: [-80, 100, 70, 140], h: 'm', lastKd: 1, lvl: 3, chip: 6, inv: ex ? 8 : 0 }) },
  slide: { name: 'Wolt', motion: '236', btn: 'K', f: (s, ex) => ({ anim: 'slide', st: pick(s, [8, 9, 10]), act: ex ? 18 : pick(s, [10, 14, 18]), rec: 14, beh: 'slide', vx: ex ? 18 : pick(s, [13, 15, 17]), dmg: ex ? 50 : pick(s, [60, 70, 80]), hits: ex ? 2 : 1, gap: 6, hs: 18, bs: 12, hb: [10, 120, 0, 40], h: 'l', kd: s === 2 || ex ? 1 : 0, lvl: 3, chip: 8 }) },
  flash: { name: 'Błysk', motion: '623', btn: 'K', f: (s, ex) => ({ anim: 'flip', st: 3, act: 12, rec: 0, land: 13, beh: 'rise', vy: ex ? -21 : pick(s, [-14, -17, -20]), vx: 1.5, inv: ex ? 14 : pick(s, [4, 6, 8]), dmg: ex ? 70 : pick(s, [100, 115, 130]), hits: ex ? 2 : 1, gap: 5, hs: 0, bs: 18, hb: [-10, 80, 50, 210], h: 'm', kd: 1, lvl: 3, chip: 10 }) },
  teleport: { name: 'Przeskok', motion: '214', btn: 'P', f: (s, ex) => ({ anim: 'tele', st: 12, act: 1, rec: ex ? 4 : 10, beh: 'tele', to: s, inv: 18, lvl: 3, noHit: 1 }) },
  dive: { name: 'Piorunowy kop', motion: '236', btn: 'K', air: 1, f: (s, ex) => ({ anim: 'dive', st: 4, act: 60, rec: 0, land: 4, beh: 'dive', vx: ex ? 11 : pick(s, [8, 9.5, 11]), vy: ex ? 13 : 11, dmg: ex ? 90 : 70, hs: 17, bs: 12, hb: [0, 76, -6, 50], h: 'o', lvl: 3, air: 1 }) },
  palm: { name: 'Dłoń żurawia', motion: '236', btn: 'P', f: (s, ex) => ({ anim: 'palm', st: ex ? 8 : pick(s, [10, 12, 14]), act: 6, rec: 18, beh: 'palm', dmg: ex ? 120 : pick(s, [70, 85, 100]), hs: 22, bs: 16, hb: [26, ex ? 170 : 150, 70, 160], h: 'm', push: 16, lvl: 3, chip: 14, kd: ex ? 1 : 0 }) },
  crane: { name: 'Lot żurawia', motion: '214', btn: 'K', f: (s, ex) => ({ anim: 'flipk', st: 18, act: 30, rec: 0, land: 8, beh: 'hop', vy: -13, vx: ex ? 8 : pick(s, [5, 6.5, 8]), jt: 4, dmg: ex ? 110 : pick(s, [80, 90, 100]), hs: 18, bs: 12, hb: [-10, 86, 0, 70], h: 'o', lvl: 3, inv: ex ? 10 : 0 }) },
  dragon: { name: 'Smoczy łokieć', motion: '623', btn: 'P', f: (s, ex) => ({ anim: 'upper', st: 4, act: 14, rec: 0, land: 14, beh: 'rise', vy: ex ? -20 : pick(s, [-12, -15, -18]), vx: 2.5, inv: ex ? 14 : pick(s, [5, 7, 9]), dmg: 55, hits: ex ? 3 : 2, gap: 5, hs: 0, bs: 16, hb: [0, 80, 60, 200], h: 'm', kd: 1, lvl: 3, chip: 8 }) },
  crush: { name: 'Miażdżący chwyt', motion: '214', btn: 'P', f: (s, ex) => ({ anim: 'grab', st: 5, act: 2, rec: 30, beh: 'grab', dmg: ex ? 250 : pick(s, [160, 190, 220]), range: ex ? 125 : pick(s, [115, 104, 96]), h: 't', lvl: 3, kd: 1 }) },
  charge: { name: 'Taran', motion: '236', btn: 'K', f: (s, ex) => ({ anim: 'charge', st: 10, act: ex ? 24 : pick(s, [14, 18, 22]), rec: 16, beh: 'move', vx: ex ? 13 : pick(s, [8, 10, 12]), armor: ex ? 2 : 1, dmg: ex ? 120 : pick(s, [80, 95, 110]), hs: 20, bs: 14, hb: [10, 96, 40, 150], h: 'm', kd: 1, lvl: 3, chip: 10 }) },
  lariat: { name: 'Młyn', motion: '623', btn: 'P', f: (s, ex) => ({ anim: 'lariat', st: 4, act: 14, rec: 14, beh: 'move', vx: pick(s, [1.5, 2.5, 3.5]), headInv: ex ? 20 : 14, inv: ex ? 6 : 0, dmg: ex ? 70 : pick(s, [50, 55, 60]), hits: 2, gap: 7, hs: 16, bs: 14, hb: [-90, 110, 60, 170], h: 'm', kd: 1, lastKd: 1, lvl: 3, chip: 8 }) },
};
const SUPERS = {
  inferno: { name: 'Inferno', motion: '236236', btn: 'P', f: () => ({ anim: 'super', st: 3, act: 30, rec: 24, beh: 'move', vx: 9, mvT: 12, inv: 14, dmg: 45, hits: 7, gap: 4, hs: 18, bs: 10, hb: [0, 104, 50, 160], h: 'm', lastKd: 1, lvl: 4, chip: 8, fin: 70 }) },
  storm: { name: 'Burza', motion: '236236', btn: 'K', f: () => ({ anim: 'superk', st: 3, act: 28, rec: 22, beh: 'move', vx: 12, mvT: 10, inv: 12, dmg: 48, hits: 6, gap: 4, hs: 18, bs: 10, hb: [0, 112, 30, 150], h: 'm', lastKd: 1, lvl: 4, chip: 8, fin: 70 }) },
  palms: { name: 'Tysiąc dłoni', motion: '236236', btn: 'P', f: () => ({ anim: 'super', st: 2, act: 26, rec: 22, beh: 'move', vx: 4, mvT: 10, inv: 12, dmg: 40, hits: 8, gap: 3, hs: 18, bs: 10, hb: [20, 140, 60, 160], h: 'm', lastKd: 1, lvl: 4, chip: 8, fin: 80 }) },
  bomb: { name: 'Wielka bomba', motion: '236236', btn: 'P', f: () => ({ anim: 'grab', st: 3, act: 3, rec: 40, beh: 'grab', dmg: 420, range: 135, h: 't', lvl: 4, kd: 1, inv: 6 }) },
};

// ---------- postacie ----------
export const CHARS = [
  {
    name: 'BLAZE', col: '#ff6a2b', desc: 'Uliczny bokser. Pocisk, wznoszący cios i wirujące kopnięcie — wszechstronny.',
    hp: 1000, walkF: 6.6, walkB: 5.2, dashF: [15, 22], dashB: [17, 20], jumpV: 21, jumpX: 6.6, grav: 1.25,
    sp: ['fireball', 'rising', 'spin'], su: 'inferno', mod: {},
    skin: '#e9a877', hair: '#ff3b2f', hs: 'mohawk', top: '#2a2838', belly: 'skin', arm: 'skin', pants: '#ff8a1f', glove: '#e8323c', boot: '#3a2418', belt: '#ffd23f', fx: '#ff9a2b', fx2: '#fff2a8', open: 1,
    alt: { pants: '#7b5cff', glove: '#2de2e6', hair: '#ffd23f', top: '#e8e8f0', fx: '#2de2e6', fx2: '#e0ffff' },
  },
  {
    name: 'VOLT', col: '#2de2e6', desc: 'Najszybsza na ulicy. Wślizg, błyskawiczny kop, teleport i kop z powietrza.',
    hp: 950, walkF: 7.6, walkB: 6.2, dashF: [13, 26], dashB: [15, 22], jumpV: 22.5, jumpX: 7.4, grav: 1.38,
    sp: ['slide', 'flash', 'teleport', 'dive'], su: 'storm', mod: { sLK: { st: 3 }, sMK: { st: 5, sc: 1 }, cMK: { hb: [18, 136, 0, 32] } },
    skin: '#f3cfb0', hair: '#29e6ff', hs: 'pony', top: '#2f5bff', belly: 'top', arm: 'top', pants: '#1c2147', glove: '#ffd23f', boot: '#e8e8f0', belt: '#111111', fx: '#3cf0ff', fx2: '#ffffff',
    alt: { top: '#ff3d6e', hair: '#ffffff', pants: '#2b0f26', glove: '#5dff7a', fx: '#ff5ca8', fx2: '#ffe0f0' },
  },
  {
    name: 'JADE', col: '#3ddc84', desc: 'Mistrzyni kung-fu. Łańcuchy ciosów słaby→średni→mocny, dłoń i lot żurawia.',
    hp: 975, walkF: 7.0, walkB: 5.6, dashF: [14, 23], dashB: [16, 21], jumpV: 21, jumpX: 6.9, grav: 1.28,
    sp: ['palm', 'crane', 'dragon'], su: 'palms', chains: 1, mod: {},
    skin: '#b97a52', hair: '#1a1020', hs: 'bun', top: '#25b56a', belly: 'top', arm: 'skin', pants: '#145c3a', glove: '#f4eefc', boot: '#1a1020', belt: '#ffd23f', fx: '#5dff7a', fx2: '#eaffea', band: '#ff3d3d',
    alt: { top: '#b33dff', pants: '#3a1460', band: '#ffd23f', fx: '#c77dff', fx2: '#f6eaff' },
  },
  {
    name: 'TANK', col: '#c77dff', desc: 'Zapaśnik z portu. Wolny, ale jeden chwyt zabiera ćwierć paska.',
    hp: 1100, walkF: 5.3, walkB: 4.3, dashF: [17, 18], dashB: [18, 16], jumpV: 19.5, jumpX: 5.8, grav: 1.22,
    sp: ['crush', 'charge', 'lariat'], su: 'bomb', dmgMul: 1.1, rangeAdd: 10, stAdd: 1, mod: { throw: { dmg: 150, hb: [0, 104, 0, 160] } },
    skin: '#f1c08f', hair: '#5a3420', hs: 'bald', top: 'skin', belly: 'skin', arm: 'skin', pants: '#5d6b2f', glove: '#8d8d9a', boot: '#222222', belt: '#c0392b', fx: '#c77dff', fx2: '#ffffff', strap: 1, bulk: 1.15,
    alt: { pants: '#2f3b6b', glove: '#ffd23f', belt: '#ffd23f', fx: '#ff8a1f', fx2: '#fff2c0' },
  },
];

// ---------- kompilacja ruchów każdej postaci ----------
// MOVES[ch][klucz] — klucze: normalne (sLP…, throw) oraz 'sp:nazwa:siła:ex' i 'su:nazwa'
export const MOVES = CHARS.map((C) => {
  const out = {};
  for (const k of NORMAL_KEYS) {
    const m = { ...NORMALS[k], ...(C.mod[k] || {}), key: k, kind: 'n' };
    if (C.dmgMul) m.dmg = Math.round(m.dmg * C.dmgMul);
    if (C.rangeAdd && m.hb && k !== 'throw') m.hb = [m.hb[0], m.hb[1] + C.rangeAdd, m.hb[2], m.hb[3]];
    if (C.stAdd && !m.air && k !== 'throw') m.st += C.stAdd;
    out[k] = m;
  }
  for (const id of C.sp) for (let s = 0; s < 3; s++) for (const ex of [0, 1]) {
    const S = SPECIALS[id]; const key = `sp:${id}:${s}:${ex}`;
    out[key] = { ...S.f(s, ex), key, kind: 's', id, s, ex, name: S.name };
  }
  out['su:' + C.su] = { ...SUPERS[C.su].f(), key: 'su:' + C.su, kind: 'u', id: C.su, name: SUPERS[C.su].name };
  return out;
});
export const SPEC = SPECIALS, SUP = SUPERS;
export const MOTION_TXT = { '236': '↓↘→', '623': '→↓↘', '214': '↓↙←', '236236': '↓↘→↓↘→' };
