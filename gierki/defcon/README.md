# ☢ STREFA ZERO

Strategia czasu rzeczywistego o globalnej wojnie nuklearnej w przeglądarce, z mechaniką w stylu DEFCON:
poziomy gotowości 5→1, ukryte silosy, radary, flota, lotnictwo, rakiety lecące po łukach wielkiego koła i liczenie ofiar.
Gra ma własną oprawę (kropkowa mapa, własne ikony i dźwięki). Grają 2–6 dowódców online przez Firebase albo jeden gracz z botami bez internetu.

Wejście: `gierki/defcon.html`. Kod: katalog `gierki/defcon/`.

## Rozgrywka

| Faza | Co się dzieje |
|---|---|
| DEFCON 5–4 | Rozmieszczasz 6 silosów, 4 radary, 3 lotniska, 4 pancerniki, 2 lotniskowce i 4 okręty podwodne na swoim lądzie i wodach terytorialnych. Czego nie rozmieścisz, ustawi się samo przy DEFCON 3. |
| DEFCON 3–2 | Walki flot i lotnictwa. Od DEFCON 3 okręty mogą wpływać na obce wody. |
| DEFCON 1 | Broń jądrowa: silosy w trybie ataku (10 rakiet), wynurzone okręty podwodne (5 rakiet, zasięg 40°), bombowce z lotnisk i lotniskowców. |

- **Mapa na kuli.** Odległości, zasięgi radarów i lot rakiet liczone są na kuli ziemskiej, więc rakieta z Rosji do Ameryki leci nad biegunem. Na płaskiej mapie zasięgi przy biegunach wyglądają na rozciągnięte.
- **Obrona.** Silos w trybie obrony strąca rakiety (ok. 1/3 szansy na strzał) i samoloty w promieniu 7°. Silos w trybie ataku nie broni, a przełączenie trwa 25 s gry. Zmasowana salwa przebija obronę.
- **Mgła wojny.** Widzisz to, co jest w zasięgu radarów i jednostek. Okręt podwodny wykryje tylko sonar (pancernik, lotniskowiec w trybie zwalczania OP, inny okręt podwodny) albo zdradzi go własny atak. Odpalenie rakiety ujawnia silos.
- **Lotnictwo.** Myśliwce zwiadują i strącają samoloty. Bombowce przy DEFCON 1 zrzucają bombę jądrową, a wcześniej atakują okręty. Samoloty wracają do bazy i mają ograniczone paliwo.
- **Punktacja** (do wyboru): standard (+2 za mln zabitych wrogów, −1 za mln własnych strat), „ludobójca” (tylko zabici) albo przetrwanie (ocalała ludność). Każde terytorium ma 150 mln ludności w prawdziwych miastach.
- **Sojusze.** W lobby można łączyć terytoria w sojusze A/B/C. Sojusznicy nie strzelają do siebie, dzielą widok i mają wspólny wynik.
- **Koniec.** 90 s gry po zużyciu 80% arsenału albo 15 min gry po ogłoszeniu DEFCON 1.
- **Tempo.** ×1 (ok. 15 min), ×2, ×4, ×8. W grze online tempo to najniższy głos spośród graczy. Host może włączyć pauzę.

## Sterowanie

| | |
|---|---|
| Klik / Shift+klik | zaznacz jednostkę / dodaj do zaznaczenia |
| Shift+przeciągnij, dwuklik | zaznacz obszar, wszystkie jednostki danego typu na ekranie |
| Klik na morze, prawy przycisk | płyń zaznaczonymi okrętami (S = stop) |
| 1–6 | rozmieszczanie: silos, radar, lotnisko, pancernik, lotniskowiec, okręt podwodny |
| Q / E | tryby: obrona/atak, zanurzenie/wynurzenie, lotnictwo/zwalczanie OP |
| T, X | wyznacz cele rakiet (Shift+klik = rakieta z każdej wyrzutni), wyczyść cele |
| G / B | wyślij myśliwiec / bombowiec |
| Kółko, przeciąganie, strzałki | przybliżenie i przesuwanie mapy (na telefonie: szczypanie i przeciąganie) |
| F, H, P, M, Enter, F1 | cała mapa, twoje terytorium, pauza, dźwięk, czat, pomoc |

## Gra online (Firebase)

Konfiguracja projektu jest w `defcon/config.js`. W konsoli Firebase muszą być włączone:
1. **Logowanie anonimowe**: *Authentication → Sign-in method → Anonymous*.
2. **Realtime Database** z regułami. Zalecane reguły są w `defcon/database.rules.json`: *Realtime Database → Reguły*, wklej i opublikuj (albo `firebase deploy --only database`). Gra działa też ze starymi regułami poprzedniej wersji, bo korzysta z tych samych węzłów (`lobbies`, `turns`, `inbox`, `sync`). Nowe reguły dodatkowo pozwalają zapisywać tury tylko hostowi i wysyłać rozkazy tylko we własnym imieniu.

Jeśli coś jest źle ustawione, menu gry pokazuje przyczynę (np. wyłączone logowanie anonimowe albo reguły blokujące zapis).

**Jak działa sieć (lockstep).** Przez Firebase lecą tylko rozkazy. Host co 300 ms zapisuje turę z listą rozkazów, a każda przeglądarka liczy u siebie tę samą deterministyczną symulację. Dlatego silnik używa wyłącznie arytmetyki i własnej trygonometrii, a nie `Math.sin` ani `Math.random`, które mogą dawać różne wyniki w różnych przeglądarkach. Transfer jest znikomy, więc gra mieści się w darmowym planie.
- Co minutę host zapisuje migawkę stanu. Gracz, który dołącza w trakcie (jako widz) albo wraca po odświeżeniu strony, startuje od niej.
- Klienci porównują sumy kontrolne. Przy rozbieżności pojawia się przycisk „Wczytaj stan hosta”.
- Gdy host wyjdzie, zamknie kartę albo przełączy ją w tło, jego rolę przejmuje inny gracz. Terytorium gracza, który wyszedł, przejmuje bot. Gdy gracz wróci w tej samej karcie, odzyskuje kontrolę.

## Pliki

| Plik | Zawartość |
|---|---|
| `rules.js` | statystyki jednostek, fazy, punktacja |
| `geo.js` | deterministyczna trygonometria, wektory na kuli, siatka 0,5°, trasy okrętów (A*) |
| `sim.js` | silnik gry: jednostki, walka, rakiety, mgła wojny, wyniki, migawki |
| `bots.js` | boty (część symulacji) |
| `game.js` | sesja: tury lockstep, host, migawki, tryb lokalny |
| `render.js` | mapa, jednostki, efekty, sterowanie mapą |
| `hud.js` | ekran gry: panele, rozkazy, czat, ekran końca |
| `main.js` | menu, gra z botami, lobby online |
| `net.js`, `config.js` | połączenie z Firebase |
| `audio.js` | dźwięki syntetyzowane w przeglądarce |
| `world.js` | wygenerowane dane świata (nie edytować ręcznie) |
| `tools/make_world.mjs` | generator `world.js` z danych Natural Earth (domena publiczna); instrukcja w nagłówku |

## Ograniczenia

- Każda przeglądarka zna pełny stan gry, więc ktoś z konsolą deweloperską mógłby podejrzeć ukryte jednostki. Gra jest pomyślana dla znajomych.
- Lobby są publiczne i nie mają haseł.
