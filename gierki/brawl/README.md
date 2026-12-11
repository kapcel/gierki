# 🥊 STREET BRAWL

Bijatyka 1 na 1 w stylu arcade, w przeglądarce. Grafika pikselowa, 4 postacie, ruchy specjalne, EX, supery i combo.
Ruch jest natychmiastowy: postać rusza i staje w tej samej klatce, dash wychodzi z podwójnego stuknięcia, skok jest krótki,
a wciśnięcia przycisków są buforowane, więc combo i specjale wchodzą bez walki z wyczuciem.

Wejście: `gierki/brawl.html`. Kod: katalog `gierki/brawl/`.

## Tryby

- **Arcade**: czterech rywali sterowanych przez komputer (3 poziomy trudności, ostatni walczy mocniej).
- **Versus**: dwóch graczy na jednej klawiaturze albo na dwóch padach.
- **Trening**: manekin (stoi, kuca, skacze, blokuje, CPU), widoczne hitboxy, przewaga klatek po trafieniu i bloku, pełny pasek, reset pozycji (R).
- **Online**: pokoje przez Firebase. Netcode z rollbackiem: każda strona liczy obie postacie i przewiduje ruch rywala, a gdy przyjdzie prawdziwy, cofa i przelicza klatki. Dzięki temu twoja postać reaguje od razu, także przez internet. Czekając na rywala, możesz trenować z manekinem.

## Sterowanie

| | Gracz 1 | Gracz 2 |
|---|---|---|
| Ruch | W A S D | strzałki |
| Ciosy L/M/H | U I O | Num7 Num8 Num9 (albo Ins Home PgUp) |
| Kopnięcia L/M/H | J K L | Num4 Num5 Num6 (albo Del End PgDn) |

W trybach jednoosobowych gracz 1 może używać obu zestawów. **Pad**: X Y RB = ciosy, A B RT = kopnięcia, LB = rzut, LT = 3 ciosy. **Telefon**: drążek i 6 przycisków na ekranie. Esc = pauza, M = dźwięk.

- **Blok**: trzymaj kierunek od przeciwnika. Dolne ciosy blokujesz w kucki, ciosy z powietrza na stojąco.
- **Dash**: dwa razy do przodu albo do tyłu. Dash do tyłu jest przez chwilę nietykalny, a do przodu można go przerwać ciosem.
- **Rzut**: LP+LK z bliska (z kierunkiem do tyłu = rzut za siebie). Wybicie rzutu: LP+LK zaraz po chwycie.
- **Specjale**: ↓↘→, →↓↘ albo ↓↙← + cios lub kopnięcie. Siła przycisku zmienia szybkość i zasięg.
- **EX**: specjal dwoma przyciskami tego samego rodzaju (pół paska): więcej obrażeń, trafień albo nietykalności.
- **Super**: ↓↘→↓↘→ + przycisk (pełny pasek).
- **Combo**: słabe ciosy łączą się ze sobą, normalne ciosy anuluje się w specjale, a specjale w supery. JADE łączy każdy cios w mocniejszy (L → M → H).

## Postacie

| | Specjale | Super |
|---|---|---|
| **BLAZE** — wszechstronny bokser | Płomień (pocisk), Wznoszący cios (anty-powietrze), Wirujące kopnięcie | Inferno |
| **VOLT** — najszybsza, mało życia | Wolt (wślizg, dolny), Błysk (anty-powietrze), Przeskok (teleport), Piorunowy kop (z powietrza) | Burza |
| **JADE** — combo i nacisk | Dłoń żurawia (niszczy pociski), Lot żurawia (cios z góry), Smoczy łokieć | Tysiąc dłoni |
| **TANK** — zapaśnik, dużo życia | Miażdżący chwyt (rzut specjalny), Taran (wytrzymuje cios), Młyn | Wielka bomba (rzut) |

## Mechanika

- 60 klatek na sekundę, dane klatkowe jak w klasycznych bijatykach: rozbieg, aktywne klatki, powrót, ogłuszenie po trafieniu i bloku, zatrzymanie po trafieniu, odpychanie (przy ścianie cofa się atakujący).
- Kontratak (trafienie w rozbieg rywala) daje więcej obrażeń i dłuższe ogłuszenie. Combo słabną od 3. trafienia.
- Żonglowanie w powietrzu z limitem, powalenie, wstawanie z chwilą nietykalności, wymiana ciosów przy jednoczesnym trafieniu.
- Pasek mocy rośnie za zadawanie i przyjmowanie ciosów: połowa na EX, całość na super.
- Rundy: 99 sekund, do dwóch wygranych, czas, remis, PERFECT.

## Online (Firebase)

Gra używa projektu `bijatyka-e81d5` (konfiguracja w `brawl/net.js`) i tych samych węzłów co poprzednia wersja: `rooms` i `games`. Wystarczą dotychczasowe reguły:

```json
{ "rules": { "rooms": { ".read": true, ".write": true }, "games": { ".read": true, ".write": true } } }
```

Przez sieć lecą tylko wejścia graczy: po 16 ostatnich klatek w każdej wiadomości, co około 30 ms. Wejście jest opóźnione o 2 klatki, a rollback cofa do 15 klatek. Gra porównuje sumy kontrolne stanu i ostrzega, gdyby się rozjechała. Po walce można zagrać rewanż.

## Pliki

| Plik | Zawartość |
|---|---|
| `data.js` | postacie, statystyki ruchu, dane klatkowe ciosów |
| `sim.js` | silnik walki (deterministyczny: ta sama gra u obu graczy) |
| `ai.js` | przeciwnik komputerowy |
| `net.js` | Firebase i rollback |
| `render.js` | grafika pikselowa, scena, efekty, HUD |
| `audio.js` | dźwięki |
| `main.js` | menu, tryby, sterowanie |
