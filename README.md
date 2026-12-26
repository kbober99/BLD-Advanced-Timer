# BLD Advanced Timer

Timer do **3BLD** i **MBLD** (4BLD i 5BLD w przygotowaniu) z analizą memo, generatorem scrambli z filtrami i analizą segmentów.
Całość działa offline jako jeden plik `index.html`. Dane zapisują się tylko w przeglądarce (IndexedDB).

**Strona:** https://kbober99.github.io/BLD-Advanced-Timer/

## Funkcje

- Timer na spację z podziałem na memo i wykonanie. Po próbie otwiera się okno z czasem, przyciskami +2/DNF, powodem DNF, Twoim memo (pary, LTCT) i porównaniem z modelem.
- Scramble random-state (cubejs, Kociemba) w orientacji WCA. Pod ręką masz siatkę scrambla i rozkład sukcesów.
- MBLD: wynik (np. 8/10) podajesz po zatrzymaniu czasu, punkty liczone są według zasad WCA.
- Typy sesji MBLD: Single, Paczka i Duża próba, każdy z własnym folderem.
- Ekran przed próbą MBLD: liczba kostek, wybór paczek lub ich części, przeciągana kolejność memo (z powtórkami) i układania, układy pod własną nazwą.
- Wzorzec sesji Paczka: raz ustawiasz liczbę kostek, przejścia memo i spacje, a kolejne próby dostają następne miejsca w pałacu (po kolei, losowo albo stale to samo). Pojedynczą próbę możesz zmienić bez psucia wzorca.
- Międzyczasy MBLD: na ekranie przed próbą wstawiasz znaczniki w miejscach, w których naciśniesz spację. W trakcie próby timer pokazuje obecny i następny etap, a po niej tabelę czasów etapów. Backspace cofa przypadkową spację.
- Lista prób sesji MBLD: pałac, paczka i numery kostek, wynik w kolorze (komplet, zaliczona, DNF), czas, czas każdego etapu memo i wykonania, a pod każdym czasem przeliczenie na jedną kostkę.
- Panel „Pokaż scramble”: każdy scramble w osobnej linii, podpisany miejscem w pałacu, z siatką i opcjonalnie z filtrem ze Scramblera.
- W sesjach MBLD filtr liczy według memo z multi (weak swap, bez floatów); warunki na floaty i dodatkowe bufory są tam pomijane.
- Okno po próbie Single: sprawdzenie Twojego memo litera po literze według zasad MBLD (krawędzie przed rogami, weak swap, bez floatów), powód DNF z zaznaczaniem zapomnianych obrazów, obrazy (postać lub obiekt) pod parami z podziałem na pokoje, własne obrazy flipów i twistów, czynności na parity oraz zdania z akcji lokacji.
- Memo kostek w Paczce i Dużej próbie: klik w kostkę na ekranie wyniku (albo „Podaj memo kostki” w szczegółach próby) otwiera to samo okno dla jednej kostki, ułożonej lub nie. Pod kostką jest osobny przycisk ułożona / nieułożona.
- Pałace pamięci i pary liter wczytywane z pliku .xlsx. Dane zostają w przeglądarce i w pełnej kopii .json.
- Scrambler z filtrami (liczba algów w wariancie podstawowym lub z floatami i LTCT, targety, flipy, twisty, cycle breaki, parity, float bufora rogów, pary memo, LTCT) i presetami.
- Rzadkie filtry: gdy losowanie do skutku nie trafia, stan jest budowany od razu pod filtr z tym samym rozkładem. Każdy scramble pod filtr ma oznaczenie „wyszukany” albo „założony”.
- Analiza segmentów (drzewo, pary, regresja), liczona na sesjach z timera i sesjach zaimportowanych.
- Lista sesji z folderami: przenoszenie i zmiana kolejności przeciąganiem, zaznaczanie wielu sesji (Ctrl/Shift), przypinanie, wyszukiwarka. Import z csTimera układa się w lata.
- Import i eksport: kopia zapasowa csTimera (.txt), CSV oraz pełna kopia w formacie JSON.

## Budowanie

Plik `index.html` składa się ze źródeł w katalogu `src/`:

```
cd src
python3 build.py            # zapisuje ../index.html
```

- `src/app.js`, `app.css`, `shell.html` to aplikacja timera.
- `src/engine.js` to silnik memo BLD (port skryptów Pythona).
- `src/builder.js` buduje stany kostki pod rzadkie filtry.
- `src/mbld.js` wczytuje pałace z .xlsx i trzyma logikę planu próby MBLD.
- `src/worker.js` to generator scrambli działający w Web Workerze.
- `src/analyzer_source.html` to analizator „BLD Segmenty”, wklejany i łatany w czasie budowania.
- `src/vendor/cubejs` to [cubejs](https://github.com/ldez/cubejs) na licencji MIT.
