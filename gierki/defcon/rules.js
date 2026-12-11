// Zasady i statystyki jednostek. Zasięgi w stopniach łuku na kuli (1° ≈ 111 km), czas w sekundach gry.
export const TERR = [
  { name: 'Ameryka Płn.', color: '#4da3ff' },
  { name: 'Ameryka Płd.', color: '#3ddc8f' },
  { name: 'Europa', color: '#b98cff' },
  { name: 'Afryka i Bl. Wschód', color: '#ffad3b' },
  { name: 'Rosja', color: '#ff5a6e' },
  { name: 'Azja', color: '#f0e05a' },
];
export const NEUTRAL = '#4d566b';
export const TEAMS = ['—', 'Sojusz A', 'Sojusz B', 'Sojusz C'];

// początek DEFCON 5, 4, 3, 2, 1
export const PHASES = [0, 120, 240, 360, 480];
export const D1_MAX = 900;    // najdłuższy czas DEFCON 1, potem odliczanie do końca
export const ENDGAME = 90;    // odliczanie do końca wojny
export const END_PCT = 0.2;   // koniec, gdy zostało ≤20% arsenału
export const SPEEDS = [1, 2, 4, 8];

export const STOCK = { silo: 6, radar: 4, base: 3, bship: 4, carrier: 2, sub: 4 };
export const PLACE_ORDER = ['silo', 'radar', 'base', 'bship', 'carrier', 'sub'];
export const STRUCT = ['silo', 'radar', 'base'];
export const SHIPS = ['bship', 'carrier', 'sub'];
export const AIR = ['fighter', 'bomber'];
export const MISSILES = ['icbm', 'slbm'];

export const U = {
  silo: { hp: 3, ammo: 10, ad: 7, adCd: 1.2, adHit: 0.33, adAir: 0.5, sw: 25, cd: 3, sense: 3, rev: 20 },
  radar: { hp: 1, sense: 20 },
  base: { hp: 2, f: 5, b: 4, cd: 2, sense: 3 },
  bship: { hp: 3, sp: 0.4, rng: 4, cd: 2, hit: 0.45, air: 0.3, sense: 6, sonar: 1.5 },
  carrier: { hp: 3, sp: 0.35, f: 4, b: 2, cd: 2, aa: 3, air: 0.2, sense: 6, sonar: 1, asw: 4, aswHit: 0.4, aswCd: 3, sw: 10 },
  sub: { hp: 1, sp: 0.3, rng: 2.5, cd: 4, hit: 0.5, sense: 3, sonar: 2.5, ammo: 5, nuke: 40, sw: 15, lcd: 3, reveal: 15 },
  fighter: { sp: 2.5, fuel: 60, rng: 2, cd: 1.5, hit: 0.5, sense: 5, loiter: 20 },
  bomber: { sp: 1.5, fuel: 110, sense: 3, strike: 1.5, hit: 0.7 },
  icbm: { sp: 1.8 }, slbm: { sp: 1.6 },
  nuke: { r: 1.2 },
};

export const NAME = {
  silo: 'Silos rakietowy', radar: 'Radar', base: 'Lotnisko', bship: 'Pancernik', carrier: 'Lotniskowiec', sub: 'Okręt podwodny',
  fighter: 'Myśliwiec', bomber: 'Bombowiec', icbm: 'Rakieta balistyczna', slbm: 'Rakieta z okrętu',
};
export const MODE_NAME = { air: 'obrona przeciwlotnicza', nuke: 'atak jądrowy', move: 'zanurzony', asw: 'zwalczanie okrętów podw.' };
export const DEFCON_TXT = {
  5: 'Rozmieść jednostki na swoim terytorium',
  4: 'Ostatnia chwila na rozmieszczenie',
  3: 'Walki flot i lotnictwa dozwolone',
  2: 'Najwyższa gotowość — przygotuj silosy',
  1: 'Broń jądrowa dozwolona',
};
export const SCORE_MODES = { std: 'Standard: +2 za mln zabitych, −1 za mln własnych strat', kill: 'Ludobójca: liczą się tylko zabici wrogowie', surv: 'Przetrwanie: liczy się ocalała ludność' };
export const DIFF = ['Łatwe', 'Normalne', 'Trudne'];
