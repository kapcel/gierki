// Definicje gry: mapa, ładunki, zakłady, budynki miejskie, pojazdy, koszty.
// Wszystko, co liczy ekonomia, jest tutaj — łatwo stroić balans w jednym miejscu.

export const N = 256, NV = N + 1;          // mapa N×N kafli, (N+1)×(N+1) wierzchołków wysokości
export const MAXH = 15, SNOW = 10;         // poziomy wysokości, granica śniegu
export const TW = 64, TH = 32, HZ = 8;     // rozmiar kafla izometrycznego i krok wysokości [px]
export const START_YEAR = 1950;
export const DPM = 30, MPY = 12, DPY = DPM * MPY;   // dni w miesiącu, miesiące w roku
export const MON = ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'];

// Ustawienia świata (admin może je zmieniać w panelu)
export const DEFAULT_SET = {
  day: 2000,        // ms na dzień gry (rok = 12 min)
  pay: 1,           // mnożnik zapłat za przewóz
  cost: 1,          // mnożnik kosztów budowy i pojazdów
  run: 1,           // mnożnik kosztów utrzymania
  growth: 1,        // tempo wzrostu miast
  prod: 1,          // mnożnik produkcji zakładów
  cash: 100000,     // gotówka startowa firmy
  loan: 300000,     // maksymalny kredyt
  interest: 4,      // oprocentowanie kredytu [% rocznie]
  bankrupt: 1,      // czy firmy mogą zbankrutować
};

// Kierunki: 0 = +x, 1 = +y, 2 = −x, 3 = −y (na ekranie: prawo-dół, lewo-dół, lewo-góra, prawo-góra)
export const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1];
export const OPP = (d) => (d + 2) & 3;
export const AX_X = 5, AX_Y = 10;           // maski osi (bity kierunków)
export const DCH = 'ESWN';                  // zapis ścieżek: jeden znak na krok

// Nachylenia kafla: bity podniesionych narożników T=1 (x,y), R=2 (x+1,y), B=4 (x+1,y+1), L=8 (x,y+1).
// Dozwolone kierunki drogi/toru na danym nachyleniu (płaski = wszystkie, rampa = tylko wzdłuż osi spadku).
export const SLOPE_DIRS = { 0: 15, 6: AX_X, 9: AX_X, 3: AX_Y, 12: AX_Y };

// Ładunki: rate = $ za jednostkę na 1 pole odległości, d1/d2 = dni bez kary / okres spadku zapłaty.
export const CARGO = {
  pass: { n: 'Pasażerowie', u: 'pas.', c: '#4fc3f7', cl: 'p', rate: 0.27, d1: 20, d2: 40 },
  mail: { n: 'Poczta', u: 'worków', c: '#f2f2f2', cl: 'm', rate: 0.45, d1: 15, d2: 30 },
  coal: { n: 'Węgiel', u: 't', c: '#3a3a3a', cl: 'f', rate: 0.80, d1: 60, d2: 80 },
  ore: { n: 'Ruda żelaza', u: 't', c: '#b0623a', cl: 'f', rate: 0.85, d1: 55, d2: 80 },
  wood: { n: 'Drewno', u: 't', c: '#a87b45', cl: 'f', rate: 0.90, d1: 45, d2: 60 },
  grain: { n: 'Zboże', u: 't', c: '#e8c547', cl: 'f', rate: 0.90, d1: 30, d2: 40 },
  live: { n: 'Żywiec', u: 'szt.', c: '#d9a6a0', cl: 'f', rate: 1.00, d1: 18, d2: 30 },
  oil: { n: 'Ropa', u: 'tys. l', c: '#2a2238', cl: 'f', rate: 0.90, d1: 50, d2: 80 },
  steel: { n: 'Stal', u: 't', c: '#9fb3c8', cl: 'f', rate: 1.20, d1: 35, d2: 50 },
  mat: { n: 'Materiały budowlane', u: 't', c: '#c9a36b', cl: 'f', rate: 1.15, d1: 40, d2: 60 },
  goods: { n: 'Towary', u: 'skrz.', c: '#e57373', cl: 'f', rate: 1.50, d1: 22, d2: 35 },
  food: { n: 'Żywność', u: 't', c: '#7fd17f', cl: 'f', rate: 1.35, d1: 15, d2: 25 },
  fuel: { n: 'Paliwo', u: 'tys. l', c: '#f0a030', cl: 'f', rate: 1.30, d1: 30, d2: 45 },
};
export const CARGOS = Object.keys(CARGO);
export const FREIGHT = CARGOS.filter((c) => CARGO[c].cl === 'f');
// Czego potrzebują miasta (miesięcznie, w przeliczeniu na mieszkańców) i od jakiej liczby mieszkańców
export const TOWN_NEEDS = {
  food: { from: 300, per: 20 },
  goods: { from: 800, per: 30 },
  mat: { from: 1200, per: 40 },
  fuel: { from: 2000, per: 50 },
};
export const TOWN_ACCEPT = ['pass', 'mail', 'food', 'goods', 'mat', 'fuel'];

// Zakłady. out = produkcja miesięczna (podstawowa), inp = przyjmowane ładunki i co z nich powstaje.
// ter: wymagany teren ('forest' = las, 'flat' = nizina, 'any'); pw = pobór prądu (MW) przez zakład przetwórczy.
export const IND = {
  coal: { n: 'Kopalnia węgla', ic: '⛏️', w: 2, h: 2, out: { coal: 100 }, col: '#55504a', count: 8, ter: 'any' },
  ore: { n: 'Kopalnia rudy', ic: '⛰️', w: 2, h: 2, out: { ore: 90 }, col: '#8a5a40', count: 6, ter: 'any' },
  forest: { n: 'Leśnictwo', ic: '🌲', w: 3, h: 3, out: { wood: 80 }, col: '#2f6b3a', count: 7, ter: 'forest' },
  farm: { n: 'Gospodarstwo', ic: '🌾', w: 2, h: 2, out: { grain: 70, live: 40 }, col: '#b23b2e', count: 10, ter: 'flat', fields: true },
  oil: { n: 'Szyby naftowe', ic: '🛢️', w: 2, h: 2, out: { oil: 90 }, col: '#3a3348', count: 5, ter: 'low' },
  power: { n: 'Elektrownia', ic: '⚡', w: 2, h: 2, inp: { coal: {} }, col: '#7d6b5a', count: 6, ter: 'any', power: true },
  steel: { n: 'Huta', ic: '🔥', w: 3, h: 2, inp: { ore: { steel: 1 }, coal: 'boost' }, col: '#7b8794', count: 3, ter: 'any', pw: 40 },
  saw: { n: 'Tartak', ic: '🪚', w: 2, h: 2, inp: { wood: { mat: 1 } }, col: '#a67c52', count: 4, ter: 'any', pw: 25 },
  ref: { n: 'Rafineria', ic: '🏗️', w: 3, h: 2, inp: { oil: { fuel: 1 } }, col: '#9aa0a6', count: 3, ter: 'low', pw: 35 },
  food: { n: 'Przetwórnia żywności', ic: '🥫', w: 2, h: 2, inp: { grain: { food: 1 }, live: { food: 1 } }, col: '#e6e1d3', count: 4, ter: 'any', pw: 25 },
  fact: { n: 'Fabryka', ic: '🏭', w: 3, h: 2, inp: { steel: { goods: 1 } }, col: '#b8555c', count: 4, ter: 'any', pw: 40 },
};
export const PRIMARY = Object.keys(IND).filter((t) => IND[t].out);
export const POWER_RADIUS = 40;

// Budynki miejskie: pop = mieszkańcy, mat = zużycie materiałów przy budowie, from = minimalna wielkość miasta,
// acc = akceptacja ładunków (8 = pełna; stacja przyjmuje ładunek, gdy suma w zasięgu ≥ 8).
export const HOUSES = [
  { n: 'Domek', pop: 8, mat: 0, from: 0, acc: { pass: 2, mail: 1 } },
  { n: 'Szeregowiec', pop: 24, mat: 4, from: 150, acc: { pass: 3, mail: 2, food: 2 } },
  { n: 'Kamienica', pop: 60, mat: 12, from: 450, acc: { pass: 4, mail: 3, goods: 2, food: 3, mat: 2 } },
  { n: 'Biurowiec', pop: 90, mat: 24, from: 1100, acc: { pass: 6, mail: 5, goods: 4, mat: 2 } },
  { n: 'Wieżowiec', pop: 200, mat: 50, from: 2400, acc: { pass: 8, mail: 6, goods: 6, food: 4, mat: 4 } },
  { n: 'Pawilon handlowy', pop: 4, mat: 6, from: 350, acc: { goods: 8, food: 8 }, special: true },
  { n: 'Stacja paliw', pop: 2, mat: 4, from: 900, acc: { fuel: 8, pass: 1 }, special: true },
  { n: 'Kościół', pop: 0, mat: 20, from: 600, acc: { pass: 4, mail: 1 }, special: true },
];
export const HALL_ACC = { pass: 8, mail: 8, food: 8, goods: 8, mat: 8, fuel: 8 };

// Pojazdy. kmh = prędkość, cap = pojemność (f = dowolny ładunek towarowy po przebudowie),
// yr = rok wprowadzenia, life = lata do zużycia, run = utrzymanie roczne.
export const VEH = {
  bus1: { n: 'Autobus „Ogórek”', k: 'road', ic: '🚌', yr: 1950, kmh: 56, cap: { pass: 31 }, cost: 9000, run: 1400, life: 12 },
  bus2: { n: 'Autobus „Kometa”', k: 'road', ic: '🚌', yr: 1972, kmh: 88, cap: { pass: 40 }, cost: 16000, run: 1900, life: 14 },
  bus3: { n: 'Autobus „Strzała”', k: 'road', ic: '🚌', yr: 1996, kmh: 112, cap: { pass: 60 }, cost: 28000, run: 2600, life: 15 },
  mail1: { n: 'Furgon „Pocztylion”', k: 'road', ic: '🚐', yr: 1952, kmh: 64, cap: { mail: 22 }, cost: 8000, run: 1200, life: 12 },
  mail2: { n: 'Furgon „Goniec”', k: 'road', ic: '🚐', yr: 1980, kmh: 96, cap: { mail: 32 }, cost: 15000, run: 1700, life: 14 },
  tr1: { n: 'Ciężarówka „Wół”', k: 'road', ic: '🚚', yr: 1950, kmh: 48, cap: { f: 20 }, cost: 11000, run: 1500, life: 12 },
  tr2: { n: 'Ciężarówka „Żubr”', k: 'road', ic: '🚚', yr: 1968, kmh: 72, cap: { f: 25 }, cost: 18000, run: 2100, life: 14 },
  tr3: { n: 'Ciężarówka „Tur”', k: 'road', ic: '🚚', yr: 1990, kmh: 100, cap: { f: 30 }, cost: 30000, run: 2800, life: 15 },
  l1: { n: 'Parowóz „Kos”', k: 'rail', ic: '🚂', yr: 1950, kmh: 80, maxw: 4, cost: 30000, run: 5000, life: 25, look: 'steam' },
  l2: { n: 'Spalinowóz „Rys”', k: 'rail', ic: '🚆', yr: 1962, kmh: 112, maxw: 7, cost: 55000, run: 7500, life: 25, look: 'diesel' },
  l3: { n: 'Lokomotywa „Orzeł”', k: 'rail', ic: '🚆', yr: 1978, kmh: 144, maxw: 9, cost: 90000, run: 9500, life: 28, look: 'electric' },
  l4: { n: 'Ekspres „Sokół”', k: 'rail', ic: '🚄', yr: 1998, kmh: 200, maxw: 10, cost: 150000, run: 13000, life: 30, look: 'express' },
  s1: { n: 'Barka rzeczna', k: 'ship', ic: '🛳️', yr: 1950, kmh: 24, cap: { f: 150 }, cost: 25000, run: 3000, life: 30 },
  s2: { n: 'Prom „Mewa”', k: 'ship', ic: '⛴️', yr: 1955, kmh: 40, cap: { pass: 120, mail: 20 }, cost: 30000, run: 3400, life: 30 },
  s3: { n: 'Masowiec „Bałtyk”', k: 'ship', ic: '🚢', yr: 1980, kmh: 40, cap: { f: 300 }, cost: 60000, run: 5500, life: 30 },
  s4: { n: 'Wodolot „Kometa”', k: 'ship', ic: '🚤', yr: 1985, kmh: 72, cap: { pass: 160 }, cost: 55000, run: 5000, life: 25 },
  a1: { n: 'Samolot „Bocian”', k: 'air', ic: '🛩️', yr: 1955, kmh: 300, cap: { pass: 35, mail: 6 }, cost: 70000, run: 11000, life: 20 },
  a2: { n: 'Odrzutowiec „Jaskółka”', k: 'air', ic: '✈️', yr: 1975, kmh: 700, cap: { pass: 100, mail: 20 }, cost: 160000, run: 22000, life: 20 },
  a3: { n: 'Odrzutowiec „Kondor”', k: 'air', ic: '✈️', yr: 2000, kmh: 900, cap: { pass: 250, mail: 40 }, cost: 320000, run: 40000, life: 22 },
};
export const WAGON = {
  p: { n: 'Wagon pasażerski', cap: 40, cargo: 'pass', cost: 3500, run: 400 },
  m: { n: 'Wagon pocztowy', cap: 30, cargo: 'mail', cost: 3000, run: 350 },
  f: { n: 'Wagon towarowy', cap: 30, cargo: null, cost: 3000, run: 350 },
};
export const KIND = {
  road: { n: 'Drogowe', ic: '🚌', inc: 'dr', load: 40, sp: 1 / 25 },
  rail: { n: 'Kolejowe', ic: '🚂', inc: 'kol', load: 90, sp: 1 / 25 },
  ship: { n: 'Wodne', ic: '🛳️', inc: 'wod', load: 100, sp: 1 / 25 },
  air: { n: 'Lotnicze', ic: '✈️', inc: 'lot', load: 80, sp: 1 / 40 },
};
export const tilesPerDay = (m) => VEH[m].kmh * KIND[VEH[m].k].sp;

// Koszty budowy ($) — mnożone przez ustawienie „cost”
export const COST = {
  road: 100, rail: 160, bridge: 5, crossing: 300, trees: 40, plant: 30, terra: 220, clear: 60,
  stop: 500, station: 1200, roadDepot: 1500, railDepot: 2500, dock: 4000, shipDepot: 3000,
  airport: 30000, hq: 25000, demolish: 0.25,
};
// Utrzymanie infrastruktury ($ miesięcznie za kafel)
export const MAINT = { r: 1, l: 3, x: 3, s: 15, d: 10, air: 45, bridge: 10, q: 0 };
export const RADIUS = { road: 3, rail: 4, dock: 4, air: 5 };

// Kolory firm (paleta w stylu OpenTTD)
export const COLORS = ['#3f6fd8', '#d84040', '#3faa4a', '#e8c020', '#8a4fd0', '#e07a20', '#20b0b0', '#e060a0',
  '#7a5030', '#9aa8b8', '#204a8a', '#8a1e1e', '#5a8a20', '#c0a060', '#303848', '#f0f0f0'];
export const COLOR_NAMES = ['Niebieski', 'Czerwony', 'Zielony', 'Żółty', 'Fioletowy', 'Pomarańczowy', 'Turkusowy', 'Różowy',
  'Brązowy', 'Szary', 'Granatowy', 'Bordowy', 'Oliwkowy', 'Piaskowy', 'Grafitowy', 'Biały'];

// Nazwy miast: kombinacje „przedrostek + rdzeń” i gotowe nazwy (fikcyjne)
export const TOWN_ROOTS = ['Wola', 'Dąbrowa', 'Łęka', 'Brzezina', 'Górka', 'Lipnica', 'Olszyna', 'Jabłonka', 'Wierzbno',
  'Grabowo', 'Sosnowiec', 'Kalina', 'Ruda', 'Zalesie', 'Borki', 'Jeziorna', 'Kamionka', 'Ostrowie', 'Rybno', 'Słoneczna',
  'Zawada', 'Lesko', 'Potok', 'Krzemień', 'Bystrzyca', 'Głogowo', 'Dębina', 'Wrzosy', 'Moczary', 'Strumień'];
export const TOWN_PRE = ['Nowa', 'Stara', 'Wielka', 'Mała', 'Górna', 'Dolna', 'Biała', 'Zielona', 'Złota', ''];
export const TOWN_FIXED = ['Kruczy Dwór', 'Białe Błota', 'Krzywe Koło', 'Złoty Potok', 'Wilcza Góra', 'Sowie Gniazdo',
  'Przystań', 'Mostki', 'Rybaki', 'Jeziorki', 'Lisie Pole', 'Orla Skała', 'Cicha Dolina', 'Modrzewie', 'Kamienny Bród'];
