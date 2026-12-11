// Generuje ../world.js: kontury terytoriów (granice państw połączone w regiony), granice państw,
// siatkę 0,5° (ląd / wody terytorialne / ocean) i miasta.
// Uruchom w katalogu z zainstalowanymi pakietami: npm i world-atlas@2 topojson-client@3 && node make_world.mjs
// Dane: Natural Earth (domena publiczna) przez world-atlas.
import fs from 'fs';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const topo = JSON.parse(fs.readFileSync(require.resolve('world-atlas/countries-110m.json'), 'utf8'));
const { feature, merge, mesh } = require('topojson-client');

// 0 Ameryka Płn., 1 Ameryka Płd., 2 Europa, 3 Afryka i Bliski Wschód, 4 Rosja, 5 Azja, 6 neutralne
const T = {
  0: 'Canada,United States of America,Mexico,Greenland,Guatemala,Belize,Honduras,El Salvador,Nicaragua,Costa Rica,Panama,Cuba,Haiti,Dominican Rep.,Jamaica,Puerto Rico,Bahamas',
  1: 'Colombia,Venezuela,Guyana,Suriname,Ecuador,Peru,Brazil,Bolivia,Paraguay,Chile,Argentina,Uruguay,Falkland Is.,Trinidad and Tobago',
  2: 'Iceland,Ireland,United Kingdom,Norway,Sweden,Finland,Denmark,Estonia,Latvia,Lithuania,Poland,Germany,Netherlands,Belgium,Luxembourg,France,Spain,Portugal,Switzerland,Austria,Italy,Czechia,Slovakia,Hungary,Slovenia,Croatia,Bosnia and Herz.,Serbia,Montenegro,Kosovo,Macedonia,Albania,Greece,Bulgaria,Romania,Moldova,Ukraine,Belarus,Turkey,Cyprus,N. Cyprus',
  3: 'Morocco,W. Sahara,Algeria,Tunisia,Libya,Egypt,Mauritania,Mali,Niger,Chad,Sudan,S. Sudan,Eritrea,Ethiopia,Djibouti,Somalia,Somaliland,Kenya,Uganda,Rwanda,Burundi,Tanzania,Dem. Rep. Congo,Congo,Gabon,Eq. Guinea,Cameroon,Central African Rep.,Nigeria,Benin,Togo,Ghana,Côte d\'Ivoire,Liberia,Sierra Leone,Guinea,Guinea-Bissau,Gambia,Senegal,Burkina Faso,Angola,Zambia,Malawi,Mozambique,Zimbabwe,Botswana,Namibia,South Africa,Lesotho,eSwatini,Madagascar,Saudi Arabia,Yemen,Oman,United Arab Emirates,Qatar,Kuwait,Iraq,Syria,Jordan,Israel,Palestine,Lebanon,Iran',
  4: 'Russia,Kazakhstan,Uzbekistan,Turkmenistan,Kyrgyzstan,Tajikistan,Mongolia,Georgia,Armenia,Azerbaijan',
  5: 'China,Taiwan,Japan,North Korea,South Korea,India,Pakistan,Afghanistan,Nepal,Bhutan,Bangladesh,Sri Lanka,Myanmar,Thailand,Laos,Vietnam,Cambodia,Malaysia,Brunei,Indonesia,Philippines,Timor-Leste,Papua New Guinea',
};
const byName = {};
for (const [t, s] of Object.entries(T)) for (const n of s.split(',')) byName[n] = +t;
const geoms = topo.objects.countries.geometries.filter((g) => g.properties.name !== 'Antarctica');
const miss = geoms.filter((g) => byName[g.properties.name] == null).map((g) => g.properties.name);
console.log('neutralne:', miss.join(', '));

// Francja: Gujana Francuska należy do Ameryki Płd. — rozdzielamy wielokąty po długości geogr.
function splitGeom(g) {
  const t = byName[g.properties.name] ?? 6;
  if (g.properties.name !== 'France' || g.type !== 'MultiPolygon') return [{ ...g, t }];
  const eu = [], sa = [];
  const f = feature(topo, g);
  f.geometry.coordinates.forEach((poly, i) => (poly[0][0][0] < -30 ? sa : eu).push(g.arcs[i]));
  return [{ type: 'MultiPolygon', arcs: eu, t: 2 }, { type: 'MultiPolygon', arcs: sa, t: 1 }];
}
const parts = geoms.flatMap(splitGeom);

const R2 = (v) => Math.round(v * 100) / 100;
// rozwinięcie pierścienia przez południk 180° i zamiana na układ mapy (x = lon+180, y = 90-lat)
function ringXY(ring) {
  let off = 0, prev = ring[0][0]; const pts = [];
  for (const [lon, lat] of ring) { if (lon - prev > 180) off -= 360; else if (prev - lon > 180) off += 360; prev = lon; pts.push([R2(lon + off + 180), R2(90 - lat)]); }
  return pts;
}
const TERR = [];
for (let t = 0; t <= 6; t++) {
  const m = merge(topo, parts.filter((p) => p.t === t));
  const rings = [];
  for (const poly of m.coordinates) for (const ring of poly) { const r = ringXY(ring); if (r.length >= 4) rings.push(r.flat()); }
  TERR.push(rings);
}
// wewnętrzne granice państw (cienkie linie)
const bm = mesh(topo, topo.objects.countries, (a, b) => a !== b && a.properties.name !== 'Antarctica' && b.properties.name !== 'Antarctica');
const BORD = bm.coordinates.map((line) => ringXY(line).flat());

// ---------- siatka 0,5° ----------
const W = 720, H = 360, S = 0.5;
const polys = []; // [t, ring(lon/lat), bbox]
for (const p of parts) {
  const f = feature(topo, p); const list = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
  for (const poly of list) for (let ri = 0; ri < poly.length; ri++) {
    const ring = ringXY(poly[ri]).map(([x, y]) => [x, y]);
    let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const [x, y] of ring) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); }
    polys.push({ t: p.t, ring, bb: [a, b, c, d], hole: ri > 0 });
  }
}
const inRing = (x, y, r) => { let ins = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) ins = !ins; } return ins; };
const land = new Int8Array(W * H).fill(-1);
for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
  const x = (i + 0.5) * S, y = (j + 0.5) * S;
  // parzystość po wszystkich pierścieniach danego terytorium (dziury = jeziora)
  const cnt = new Int8Array(7);
  for (const P of polys) for (const xx of [x, x + 360, x - 360]) {
    const b = P.bb; if (xx < b[0] || xx > b[2] || y < b[1] || y > b[3]) continue;
    if (inRing(xx, y, P.ring)) cnt[P.t] ^= 1;
  }
  for (let t = 0; t <= 6; t++) if (cnt[t]) { land[j * W + i] = t; break; }
}
// cieśniny niewidoczne w rozdzielczości 1:110 mln — przekopujemy je, żeby morza łączyły się z oceanem
const STRAITS = [
  [[-7, 36], [-4.5, 36]],                                                  // Gibraltar
  [[10.2, 57.8], [11.5, 57.1], [12.6, 56.1], [12.7, 55.4], [13.2, 54.9]],  // cieśniny duńskie
  [[25.8, 40.0], [26.5, 40.4], [27.5, 40.7], [29.0, 41.0], [29.3, 41.4]],  // Dardanele i Bosfor
  [[42.3, 14.2], [43.2, 12.8], [43.6, 12.2], [45.2, 11.9]],                 // Bab al-Mandab
  [[36.4, 45.2], [36.6, 45.7]],                                            // Cieśnina Kerczeńska
];
for (const line of STRAITS) for (let s = 0; s + 1 < line.length; s++) {
  const [a0, b0] = line[s], [a1, b1] = line[s + 1]; const n = Math.ceil(Math.hypot(a1 - a0, b1 - b0) / 0.1);
  for (let i = 0; i <= n; i++) { const lon = a0 + (a1 - a0) * i / n, lat = b0 + (b1 - b0) * i / n; land[Math.floor((90 - lat) / S) * W + Math.floor((lon + 180) / S)] = -1; }
}
// ocean = woda połączona z Pacyfikiem; reszta wody (jeziora, M. Kaspijskie) traktujemy jak ląd neutralny
const ocean = new Uint8Array(W * H); const q = [H / 2 * W + 20]; ocean[q[0]] = 1;
while (q.length) { const c = q.pop(); const i = c % W, j = (c / W) | 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const ni = (i + dx + W) % W, nj = j + dy; if (nj < 0 || nj >= H) continue; const n = nj * W + ni; if (land[n] < 0 && !ocean[n]) { ocean[n] = 1; q.push(n); } } }
// wody terytorialne: ocean do 11 kratek (5,5°) od lądu terytorium — bliższe terytorium wygrywa
const dist = new Int16Array(W * H).fill(999), owner = new Int8Array(W * H).fill(-1); const qq = [];
for (let k = 0; k < W * H; k++) if (!ocean[k] && land[k] >= 0 && land[k] < 6) { dist[k] = 0; owner[k] = land[k]; qq.push(k); }
for (let hd = 0; hd < qq.length; hd++) {
  const c = qq[hd]; const i = c % W, j = (c / W) | 0; if (dist[c] >= 11) continue;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
    const ni = (i + dx + W) % W, nj = j + dy; if (nj < 0 || nj >= H) continue; const n = nj * W + ni;
    if (ocean[n] && dist[n] === 999) { dist[n] = dist[c] + 1; owner[n] = owner[c]; qq.push(n); }
  }
}
// znaki: A-F ląd terytorium, # ląd neutralny / jeziora, a-f wody terytorialne, ~ ocean, * lód (biegun, nieżeglowny)
let grid = '';
for (let k = 0; k < W * H; k++) {
  const j = (k / W) | 0; const lat = 90 - (j + 0.5) * S;
  if (!ocean[k]) grid += land[k] >= 0 && land[k] < 6 ? 'ABCDEF'[land[k]] : '#';
  else if (lat > 80 || lat < -64) grid += '*';
  else grid += owner[k] >= 0 ? 'abcdef'[owner[k]] : '~';
}
// RLE: znak + liczba powtórzeń (bez liczby = 1)
let rle = ''; for (let k = 0; k < grid.length;) { let n = 1; while (k + n < grid.length && grid[k + n] === grid[k]) n++; rle += grid[k] + (n > 1 ? n : ''); k += n; }

// ---------- miasta [nazwa, szer., dł., ludność aglomeracji w mln — w przybliżeniu] ----------
const C = {
  0: [['Nowy Jork', 40.71, -74.0, 19.5], ['Los Angeles', 34.05, -118.24, 13], ['Chicago', 41.88, -87.63, 9.4], ['Meksyk', 19.43, -99.13, 21.8], ['Dallas', 32.78, -96.8, 7.6], ['Houston', 29.76, -95.37, 7.1], ['Waszyngton', 38.9, -77.04, 6.3], ['Miami', 25.76, -80.19, 6.1], ['Filadelfia', 39.95, -75.17, 6.2], ['Atlanta', 33.75, -84.39, 6.1], ['Boston', 42.36, -71.06, 4.9], ['San Francisco', 37.77, -122.42, 4.7], ['Phoenix', 33.45, -112.07, 4.8], ['Seattle', 47.61, -122.33, 4], ['Detroit', 42.33, -83.05, 4.3], ['Toronto', 43.65, -79.38, 6.3], ['Montreal', 45.5, -73.57, 4.3], ['Vancouver', 49.28, -123.12, 2.6], ['Guadalajara', 20.66, -103.35, 5.3], ['Monterrey', 25.69, -100.32, 5.3], ['Hawana', 23.11, -82.37, 2.1], ['Gwatemala', 14.63, -90.51, 3], ['Denver', 39.74, -104.99, 3], ['Minneapolis', 44.98, -93.27, 3.7], ['Calgary', 51.05, -114.07, 1.5], ['Anchorage', 61.22, -149.9, 0.4]],
  1: [['São Paulo', -23.55, -46.63, 22], ['Buenos Aires', -34.6, -58.38, 15.4], ['Rio de Janeiro', -22.91, -43.17, 13.6], ['Lima', -12.05, -77.04, 10.9], ['Bogota', 4.71, -74.07, 11.3], ['Santiago', -33.45, -70.67, 6.9], ['Belo Horizonte', -19.92, -43.94, 6.1], ['Brasília', -15.79, -47.88, 4.8], ['Caracas', 10.48, -66.9, 2.9], ['Medellín', 6.24, -75.58, 4.1], ['Salvador', -12.97, -38.5, 3.9], ['Recife', -8.05, -34.9, 4.1], ['Fortaleza', -3.73, -38.52, 4.1], ['Porto Alegre', -30.03, -51.23, 4.4], ['Kurytyba', -25.43, -49.27, 3.7], ['Guayaquil', -2.19, -79.89, 3.1], ['Quito', -0.18, -78.47, 2], ['Cali', 3.45, -76.53, 2.8], ['Maracaibo', 10.65, -71.64, 2.3], ['Manaus', -3.12, -60.02, 2.3], ['Belém', -1.46, -48.49, 2.4], ['Asunción', -25.26, -57.58, 2.3], ['Montevideo', -34.9, -56.16, 1.8], ['La Paz', -16.5, -68.15, 1.9], ['Córdoba', -31.42, -64.18, 1.6]],
  2: [['Londyn', 51.51, -0.13, 9.6], ['Paryż', 48.86, 2.35, 11.2], ['Stambuł', 41.01, 28.98, 15.6], ['Madryt', 40.42, -3.7, 6.8], ['Berlin', 52.52, 13.4, 4.6], ['Rzym', 41.9, 12.5, 4.3], ['Mediolan', 45.46, 9.19, 5.1], ['Barcelona', 41.39, 2.17, 5.6], ['Warszawa', 52.23, 21.01, 3.2], ['Kijów', 50.45, 30.52, 3.5], ['Ateny', 37.98, 23.73, 3.6], ['Amsterdam', 52.37, 4.9, 2.5], ['Bukareszt', 44.43, 26.1, 2.2], ['Ankara', 39.93, 32.86, 5.3], ['Izmir', 38.42, 27.14, 3], ['Neapol', 40.85, 14.27, 3.1], ['Hamburg', 53.55, 9.99, 3.2], ['Monachium', 48.14, 11.58, 2.9], ['Zagłębie Ruhry', 51.45, 7.01, 5.1], ['Wiedeń', 48.21, 16.37, 2.9], ['Budapeszt', 47.5, 19.04, 2.9], ['Lizbona', 38.72, -9.14, 2.9], ['Manchester', 53.48, -2.24, 2.8], ['Birmingham', 52.49, -1.9, 2.6], ['Bruksela', 50.85, 4.35, 2.1], ['Sztokholm', 59.33, 18.07, 2.4], ['Praga', 50.08, 14.44, 1.4], ['Mińsk', 53.9, 27.56, 2], ['Charków', 50.0, 36.23, 1.4], ['Dublin', 53.35, -6.26, 1.4], ['Kopenhaga', 55.68, 12.57, 1.4], ['Belgrad', 44.79, 20.45, 1.7], ['Sofia', 42.7, 23.32, 1.3], ['Oslo', 59.91, 10.75, 1.1], ['Helsinki', 60.17, 24.94, 1.3]],
  3: [['Kair', 30.04, 31.24, 21.3], ['Lagos', 6.52, 3.38, 15.4], ['Kinszasa', -4.44, 15.27, 15.6], ['Johannesburg', -26.2, 28.05, 10], ['Teheran', 35.69, 51.39, 9.4], ['Luanda', -8.84, 13.23, 9], ['Rijad', 24.71, 46.68, 7.5], ['Bagdad', 33.31, 44.37, 7.5], ['Chartum', 15.5, 32.56, 6.3], ['Nairobi', -1.29, 36.82, 5.1], ['Addis Abeba', 9.03, 38.74, 5.2], ['Abidżan', 5.36, -4.01, 5.6], ['Dar es Salaam', -6.79, 39.21, 7.4], ['Aleksandria', 31.2, 29.92, 5.5], ['Kano', 12.0, 8.52, 4.3], ['Akra', 5.6, -0.19, 2.6], ['Dakar', 14.72, -17.47, 3.3], ['Casablanca', 33.57, -7.59, 3.8], ['Algier', 36.75, 3.06, 2.9], ['Kapsztad', -33.92, 18.42, 4.8], ['Durban', -29.86, 31.02, 3.2], ['Dżudda', 21.49, 39.19, 4.7], ['Dubaj', 25.2, 55.27, 3.6], ['Meszhed', 36.3, 59.6, 3.4], ['Isfahan', 32.65, 51.67, 2.2], ['Damaszek', 33.51, 36.28, 2.5], ['Amman', 31.95, 35.93, 2.2], ['Tel Awiw', 32.08, 34.78, 4.2], ['Kampala', 0.35, 32.58, 3.7], ['Antananarywa', -18.88, 47.51, 3.7], ['Bamako', 12.64, -8.0, 2.8], ['Duala', 4.05, 9.77, 3.9]],
  4: [['Moskwa', 55.76, 37.62, 17.3], ['Sankt Petersburg', 59.93, 30.34, 5.6], ['Nowosybirsk', 55.0, 82.9, 1.6], ['Jekaterynburg', 56.84, 60.6, 1.5], ['Kazań', 55.8, 49.1, 1.3], ['Niżny Nowogród', 56.33, 44.0, 1.3], ['Czelabińsk', 55.16, 61.4, 1.2], ['Samara', 53.2, 50.15, 1.2], ['Omsk', 54.99, 73.37, 1.1], ['Rostów nad Donem', 47.24, 39.7, 1.1], ['Ufa', 54.74, 55.97, 1.1], ['Krasnojarsk', 56.01, 92.85, 1.1], ['Perm', 58.01, 56.25, 1], ['Wołgograd', 48.71, 44.51, 1], ['Woroneż', 51.67, 39.18, 1], ['Krasnodar', 45.04, 38.98, 1], ['Irkuck', 52.29, 104.3, 0.6], ['Chabarowsk', 48.48, 135.07, 0.6], ['Władywostok', 43.12, 131.89, 0.6], ['Murmańsk', 68.97, 33.08, 0.3], ['Ałmaty', 43.24, 76.95, 2.1], ['Astana', 51.17, 71.43, 1.3], ['Taszkent', 41.3, 69.24, 2.9], ['Biszkek', 42.87, 74.59, 1.1], ['Duszanbe', 38.56, 68.79, 0.9], ['Aszchabad', 37.96, 58.33, 1], ['Baku', 40.41, 49.87, 2.3], ['Tbilisi', 41.72, 44.79, 1.2], ['Erywań', 40.18, 44.51, 1.1], ['Ułan Bator', 47.89, 106.91, 1.6]],
  5: [['Tokio', 35.68, 139.69, 37], ['Delhi', 28.61, 77.21, 32], ['Szanghaj', 31.23, 121.47, 28], ['Seul', 37.57, 126.98, 25], ['Dhaka', 23.81, 90.41, 22], ['Pekin', 39.9, 116.4, 21], ['Bombaj', 19.08, 72.88, 21], ['Karaczi', 24.86, 67.0, 17], ['Manila', 14.6, 120.98, 14.4], ['Dżakarta', -6.2, 106.85, 11], ['Bangkok', 13.76, 100.5, 11], ['Kalkuta', 22.57, 88.36, 15], ['Kanton', 23.13, 113.26, 14], ['Osaka', 34.69, 135.5, 19], ['Shenzhen', 22.54, 114.06, 13], ['Lahaur', 31.55, 74.34, 13.5], ['Bengaluru', 12.97, 77.59, 13], ['Ćennaj', 13.08, 80.27, 11.5], ['Czengdu', 30.57, 104.07, 9.5], ['Wuhan', 30.59, 114.31, 8.5], ['Tiencin', 39.34, 117.36, 8], ['Hongkong', 22.32, 114.17, 7.5], ['Ho Chi Minh', 10.82, 106.63, 9], ['Hanoi', 21.03, 105.85, 5], ['Tajpej', 25.03, 121.57, 7], ['Kuala Lumpur', 3.14, 101.69, 8.4], ['Rangun', 16.87, 96.2, 5.6], ['Kabul', 34.53, 69.17, 4.5], ['Phenian', 39.04, 125.76, 3], ['Harbin', 45.75, 126.65, 6], ['Shenyang', 41.8, 123.43, 7], ['Chongqing', 29.56, 106.55, 9], ['Singapur', 1.35, 103.82, 5.9]],
};
// wyrównanie: każde terytorium ma łącznie 150 mln (uczciwy start)
const TOTAL = 150; const cities = [];
for (const t of Object.keys(C)) {
  const sum = C[t].reduce((a, c) => a + c[3], 0);
  for (const [n, lat, lon, p] of C[t]) {
    const x = R2(lon + 180), y = R2(90 - lat);
    const ch = grid[Math.floor(y / S) * W + Math.floor(x / S)];
    if (ch !== 'ABCDEF'[t]) console.log('UWAGA miasto poza terytorium:', n, ch);
    cities.push([n, x, y, Math.round((p * TOTAL / sum) * 100) / 100, +t]);
  }
}
const out = `// WYGENEROWANE przez tools/make_world.mjs — dane: Natural Earth (domena publiczna) przez world-atlas.
// TERR[t] = pierścienie [x0,y0,x1,y1,...] (x = dł.+180, y = 90-szer.); t: 0-5 terytoria, 6 neutralne.
export const TERR = ${JSON.stringify(TERR)};
export const BORD = ${JSON.stringify(BORD)};
export const GW = ${W}, GH = ${H}, GS = ${S};
export const GRID_RLE = ${JSON.stringify(rle)};
export const CITIES = ${JSON.stringify(cities)};
`;
fs.writeFileSync(new URL('../world.js', import.meta.url), out);
const cnt = {}; for (const ch of grid) cnt[ch] = (cnt[ch] || 0) + 1;
console.log('bytes', out.length, 'rle', rle.length, 'terr rings', TERR.map((r) => r.length), 'bord', BORD.length, cnt);
