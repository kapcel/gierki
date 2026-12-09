# 🏙️ Miasto Wspólne — Transport Tycoon

Gra ekonomiczno-transportowa w stylu OpenTTD w przeglądarce. **Jedna mapa 256×256 dla wszystkich graczy**, teren losowany przy każdym nowym świecie, pełna ekonomia: produkcja, łańcuchy dostaw, rosnące miasta, prąd, kredyty, konkurencja firm.

Wejście: `gierki/city.html`. Kod: katalog `gierki/city/`.

## Jak to działa w trybie online

- Dane leżą w Firebase Realtime Database (projekt `city2-9355f`, węzeł `ttd`). Stara wersja gry korzystała z innych węzłów, więc się nie mieszają.
- **Host świata**: jeden z graczy online (wybierany automatycznie) liczy całą symulację — miasta, zakłady, stacje i **wszystkie pojazdy**, także graczy offline. Pozostali wysyłają rozkazy (budowa, zakup, rozkazy pojazdów), a host je sprawdza i wykonuje.
- Gdy host wyjdzie, po ok. 15 s rolę przejmuje inny gracz. Gdy nikt nie gra, czas w świecie stoi.
- Pozycje pojazdów liczy każda przeglądarka sama z zapisanej trasy i zegara gry, więc ruch jest płynny przy minimalnym transferze.
- **Gra lokalna** działa bez internetu; zapis trzyma przeglądarka (localStorage).

## Konfiguracja Firebase (jednorazowo)

Konfiguracja projektu jest już wpisana w `city/config.js`. Zalecane jest wgranie reguł z `city/database.rules.json`
(*Konsola Firebase → Realtime Database → Reguły*). Reguły pozwalają:
- czytać świat każdemu zalogowanemu,
- pisać stan świata tylko aktualnemu hostowi,
- wysyłać rozkazy tylko w swoim imieniu,
- zmieniać listę administratorów tylko administratorom (albo pierwszej osobie, gdy lista jest pusta).

Logowanie anonimowe musi być włączone (*Authentication → Sign-in method → Anonymous*) — tak jak w poprzedniej wersji.

## Panel administratora (🛡️)

- Gdy świat nie ma administratora, pierwsza osoba, która otworzy panel i kliknie **Zostań administratorem**, nim zostaje.
  Kolejnych dodaje admin w panelu (identyfikator gracza jest w ⚙️ Ustawieniach) albo w konsoli Firebase: `ttd/admins/<uid>: true`.
- Identyfikator jest przypisany do przeglądarki. Po wyczyszczeniu danych przeglądarki trzeba dodać go ponownie.
- Możliwości: pauza i przeskok w czasie, tempo gry (długość dnia), mnożniki zapłat/kosztów/utrzymania/wzrostu/produkcji, kredyt i odsetki, bankructwa,
  gotówka/reset/usunięcie firm, komunikaty do wszystkich, darmowa budowa (także zakłady i burzenie czegokolwiek), **nowy świat** z parametrami
  (ziarno, ilość wody, górzystość, liczba miast i zakładów, rzeki), usunięcie danych starej wersji gry.

## Ekonomia

| Łańcuch | |
|---|---|
| ⛏️ Kopalnia węgla → węgiel → ⚡ Elektrownia | prąd dla zakładów i miast w promieniu 40 pól |
| ⛏️ węgiel → 🔥 Huta | +60% stali |
| ⛰️ Kopalnia rudy → ruda → 🔥 Huta → stal → 🏭 Fabryka → towary → miasta | |
| 🌲 Leśnictwo → drewno → 🪚 Tartak → materiały budowlane → miasta | budowa większych domów |
| 🌾 Gospodarstwo → zboże + żywiec → 🥫 Przetwórnia → żywność → miasta | |
| 🛢️ Szyby naftowe → ropa → 🏗️ Rafineria → paliwo → miasta | obniża cenę paliwa dla wszystkich firm |
| 🏙️ Miasta ⇄ pasażerowie i poczta | |

- **Stacje i oceny**: ładunek czeka na stacji. Ocena stacji (jak często coś odbiera, prędkość i wiek pojazdów, ile ładunku czeka, kampanie reklamowe) decyduje, jaka część produkcji trafia na stację. Dwie konkurujące stacje dzielą produkcję według ocen.
- **Zapłata** = stawka ładunku × ilość × odległość między stacjami × czynnik czasu (szybko psujące się ładunki tracą na wartości).
- **Miasta** rosną dzięki kursom pasażerskim. Od określonej wielkości potrzebują żywności (300+), towarów (800+), materiałów (1200+) i paliwa (2000+): spełnione potrzeby przyspieszają rozwój, braki go hamują. Materiały są zużywane na większe budynki. Prąd przyspiesza rozwój. Firmy mają ocenę w każdym mieście (burzenie domów ją obniża).
- **Zakłady**: dobrze obsłużone zwiększają produkcję, zaniedbane latami mogą się zamknąć; co jakiś czas powstają nowe. Przetwórnie bez prądu działają z wydajnością 60%.
- **Koszty**: budowa, zakup pojazdów, utrzymanie pojazdów (×1,5 po przekroczeniu wieku, mnożone przez cenę paliwa), utrzymanie infrastruktury, odsetki. Brak gotówki → automatyczny kredyt, a bez kredytu przez 6 miesięcy → bankructwo.
- **Dotacje**: oferty podwójnej zapłaty przez rok za konkretną trasę.
- **Pojazdy**: drogowe, kolejowe (lokomotywa + wagony), statki, samoloty; nowe modele pojawiają się z upływem lat (1950–2000). Automatyczna wymiana zużytych pojazdów.

## Pliki

| Plik | Zawartość |
|---|---|
| `data.js` | definicje: ładunki, zakłady, budynki, pojazdy, koszty, ustawienia |
| `world.js` | stan świata, teren i nachylenia, połączenia dróg/torów, indeks stacji (zasięg, akceptacja) |
| `gen.js` | generator świata (wysokości, morze, rzeki, grunty, miasta, zakłady) |
| `town.js` | rozwój miast |
| `plan.js` | planowanie budowy (podgląd u gracza = sprawdzenie u hosta) |
| `path.js` | wyszukiwanie tras (A*) |
| `sim.js` | symulacja hosta: produkcja, stacje, pojazdy, miasta, finanse, rozkazy, panel admina |
| `net.js` | magazyn danych: Firebase albo lokalny |
| `sync.js` | synchronizacja, wybór hosta, wysyłanie rozkazów |
| `render.js` | grafika izometryczna |
| `ui.js`, `admin.js` | interfejs i panel administratora |

## Ograniczenia

- Pojazdy nie zderzają się ze sobą (nie ma sygnalizacji kolejowej).
- Host ma pełny stan świata; ktoś z konsolą deweloperską mógłby oszukiwać jako host. Gra jest pomyślana dla znajomych.
- Gdy karta hosta jest w tle, a inni gracze są online, rola hosta przechodzi na innego gracza (przeglądarki spowalniają karty w tle).
