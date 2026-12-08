# 🎉 Party Mania

Imprezowa gra w stylu Mario Party w przeglądarce: publiczne lobby, do 8 graczy, 60 minigier w 6 kategoriach, Firebase Realtime Database.

## Uruchomienie (ok. 10 min)

1. **Projekt Firebase** — https://console.firebase.google.com → *Dodaj projekt*.
2. **Logowanie anonimowe** — *Authentication → Sign-in method → Anonymous → Włącz*.
3. **Baza** — *Realtime Database → Utwórz bazę* (lokalizacja np. `europe-west1`) → zakładka *Reguły* → wklej zawartość `database.rules.json` → *Opublikuj*.
4. **Konfiguracja** — *Ustawienia projektu → Twoje aplikacje → `</>` (aplikacja internetowa)* → skopiuj obiekt `firebaseConfig` do `js/firebase-config.js`. Musi zawierać `databaseURL`.
5. **Start lokalnie** (moduły ES nie działają z `file://`):
   ```
   npx serve .          # albo: python -m http.server 8000
   ```
6. **Publikacja w sieci** (Firebase Hosting):
   ```
   npm i -g firebase-tools
   firebase login
   firebase use --add          # wybierz swój projekt
   firebase deploy
   ```

Każda karta przeglądarki to osobny gracz — możesz testować sam, otwierając kilka kart.

## Jak to działa

- **Lobby**: nazwa, maks. graczy (2–8), liczba rund (3–30). Widoczne na liście publicznej, dopóki gra nie wystartuje.
- **Runda = 1 minigra**: 8 s zasad → 10–45 s gry → 9 s wyników. Jedna runda trwa ok. 30–60 s, nigdy dłużej niż 5 min.
- **Wybór minigier** (w lobby, sekcja „Minigry”, tylko host):
  - *Losowo z puli* — zaznaczasz, które minigry mogą wypaść (domyślnie wszystkie).
  - *Własna kolejność* — klikasz minigry w kolejności rund (można powtarzać, max 30); liczba rund = długość kolejki.
    Minigra, która nie pasuje do liczby graczy, zostaje w swojej rundzie zastąpiona losową.
- **Dobór minigier**: host losuje grę spośród pasujących do aktualnej liczby graczy (np. „Najwyższa unikalna” od 3 osób, „Przeciąganie liny” od 4, drużyny losowane automatycznie) i nie powtarza gier, dopóki pula się nie wyczerpie.
- **Punkty za miejsce**: 10 / 7 / 5 / 4 / 3 / 2 / 1 / 1 (remis = to samo miejsce).
- **Host 👑** steruje fazami gry. Gdy wyjdzie, rolę przejmuje następny gracz.
- **Trening**: każdą minigrę można przetestować solo, także bez Firebase (wyszukiwarka + filtr kategorii, odliczanie 3-2-1).
- **Karta zasad** przed każdą minigrą: cel w jednym zdaniu, zasady z punktacją, sterowanie (mysz / dotyk / klawiatura).
- **W trakcie gry**: pasek czasu (czerwienieje w ostatnich 5 s), pasek statusu minigry, wyskakujące „+1”, dźwięki (przycisk 🔊/🔇, zapamiętywany).

## Kategorie minigier

| Kategoria | Przykłady |
|---|---|
| ⚡ Refleks | Klikomania, Refleks, Kolorowy mętlik, Sortownia, Rytm |
| 🕹️ Zręczność | Snajper, Wąż, Wieża, Odbijanka, Rzut kapciem |
| 🧩 Łamigłówki | Saper, Labirynt, Łamacz kodów, Mini sudoku, Lustro |
| 👁️ Pamięć i oko | Powtórz za mną, Memory, Sokole oko, Burgerownia, Na oko |
| 📚 Wiedza i liczby | Matematyk, Quiz wiedzy (90 pytań), Prawda czy fałsz, Anagramy |
| 👥 Wspólne | Łowcy gwiazd, Szybki strzał, Nerwy ze stali, Sprint z płotkami, Mniejszość wygrywa, Poszukiwacze skarbów, Wojna na farby, Przeciąganie liny |

Gry **wspólne** toczą się na jednej planszy dla wszystkich (stan w `live/…`), a fazy (np. „OGNIA!” w *Szybkim strzale*) wypadają u wszystkich w tej samej chwili, bo liczone są z zegara serwera (`c.elapsed()`).

## Struktura

| Plik | Zawartość |
|---|---|
| `js/app.js` | lobby, rundy, punktacja, logika hosta |
| `js/games.js` | 29 podstawowych minigier + kategorie (`CATS`) |
| `js/games-extra.js` | 17 minigier (saper, 2048, cegły, sudoku…) |
| `js/games-new.js` | 14 nowych minigier (szybki strzał, nerwy ze stali, sprint, burgerownia, rytm…) |
| `js/data.js` | słowa, pytania quizu, dylematy, kategorie do sortowania, składniki |
| `js/runner.js` | uruchamianie minigry + pomocniki (timery, canvas, klawisze, wspólny stan, zegar) |
| `js/ui.js` | wspólne elementy minigier: pasek statusu, legenda, „+1”, klawiatura numeryczna |
| `js/sfx.js` | efekty dźwiękowe (WebAudio, bez plików) |
| `js/net.js` | połączenie z Firebase |
| `style.css` | wygląd |

### Dodanie własnej minigry
W `js/games-new.js` (w funkcji `registerNew`) dopisz:
```js
def({ id, name, icon, cat: 'logika', goal: 'Co robić — jedno zdanie', desc: 'Zasady i punktacja', ctrl: '👆 … · ⌨️ …',
      time, min, max, play(c) { … } })
```
W `play` budujesz UI w `c.el`, losujesz przez `c.rng()` (ten sam seed u wszystkich) i zgłaszasz wynik `c.score(liczba, 'opis')` — większa liczba = lepiej. `c.done()` kończy grę wcześniej.
Przydatne: `hud()`, `legend()`, `pop()`, `numpad()` z `js/ui.js`, `c.sfx('ok')`, `c.elapsed()` (wspólny zegar), `c.live` (wspólny stan) + `resolve()` dla gier wspólnych.
Etykieta w `c.score` jest widoczna dla innych graczy w panelu bocznym — nie zdradzaj w niej tajnych wyborów.

## Ograniczenia
- Reguły bazy są proste (każdy zalogowany może pisać w lobby) — wystarczą do gry ze znajomymi, ale nie chronią przed oszukiwaniem.
- Wyniki liczone są po stronie graczy, więc ktoś z konsolą przeglądarki może je podrobić.
