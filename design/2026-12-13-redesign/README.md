# The redesign of 2026-12-13

A design round asked for on 2026-12-13: new mockups of the dashboard, with a report of every world
(`TODO.md`) and the author's links — the source on GitHub, Buy Me a Coffee, and MargoMeter — placed
the way MargoMeter's preview page places them. Mockups only: nothing under `src/` or `web/` draws
any of it yet.

The canvas is <https://claude.ai/artifact/QmQvgU2CBtYdmA2WJjBMcr>, private to the maintainer, and
these files are what it was seeded with. Its copy is Polish, as a player reads the page (§9.8).

## What is here

**What holds now is round 2:** `Wszystkie-swiaty-2.dc.html`, `Swiat-profesje.dc.html` and `Swiat-poziomy.dc.html`.
Everything from "The second pass" down says how they came to be.

To run them outside the canvas:

```bash
cd design/2026-12-13-redesign && python3 -m http.server 8791 --bind 127.0.0.1
# http://127.0.0.1:8791/local-preview/index.html#all
```

- `local-preview/` is the tab shell, a renderer of `.dc.html` for a plain browser, and the vendored coffee button.
- Each board carries its own data, built from `public/worlds/` at `e2ee79e`.
- `gen/picker.py` is the level, day and tooltip code, pasted into each board.

The canvas pages from round 1 are named "Runda 1, zastąpiona". These are the files below.

- `Teraz.dc.html` — the page as `bun run serve` served it at `0433b44`, photographed by headless
  Chrome on 2026-12-13 at 1440×900 and 390×844, `?world=aether`. The system theme was light.
- `Main.dc.html` — the proposal, direction C: one bar switching between "Wszystkie światy" (every
  world ranked by its change in players active ≤ 30 days, a 12-round sparkline each, professions
  across all worlds) and "Świat" (the rail filter, a round report — active players, level ranges
  against the previous round — and the history). Links in the bar, and all three in the footer.
  Interactive. `Main-390.dc.html` imports it at 390 px, where the bar's links give way to the
  footer.
- `Kierunek-A.dc.html` — today's rail with a "Raport rundy" section on top and the links at the
  foot of the rail. No place for the all-worlds report.
- `Kierunek-B.dc.html` — the all-worlds report as the landing page: worlds as tiles, a hero column
  carrying the links under the heading as MargoMeter's preview does.
- `canvas.json` — three pages, `Propozycja`, `Kierunki A i B` and `Teraz`, with each direction's
  cost in a note.

## The material

Every figure is real: `public/trends.json` built 2026-12-02, and
`public/worlds/aether/2026-12-02T06-37-19.f.json` against `2026-11-21T06-08-57.f.json` for the
level ranges and the cross-section. That paragraph describes round 1. The round-2 boards read the round of
2026-12-13, committed as `e2ee79e`.

## What the round found

- **Players active ≤ 30 days fell in 20 of 21 worlds** between the rounds of 2026-11-21 and
  2026-12-02: 183 215 across all worlds, −8 836 (−4.6%). Only majuna grew (+490, +5.1%); aether
  fell most (−1 519, −15.0%). Over the same rounds the ≤ 7 days count rose in every world, so the
  two thresholds disagree about the direction — a report has to say which threshold it ranks by.
- **The population is a floor (§7.6)**, so the summed character count is written
  "co najmniej 617 303", never as a total.
- **The Buy Me a Coffee button is vendored**, uploaded to the canvas from
  `cdn.buymeacoffee.com/buttons/v2/default-yellow.png` (545×153, drawn at 145×40), so the page
  still fetches nothing it does not publish (§5).
- Contrast, computed: the new rising colour `#2fc28e` measures 7.26:1 against `--surface-2`, the
  lowest of the three surfaces; `--border-strong` keeps its 3.07:1.

## The second pass, the same day

The maintainer asked three things of the first pass: what the report does when worlds were not
scraped at the same time, why there is no profession story per world, and why the level bands are
50 wide when the game's own ranges (a colossus, a titan: Mamlambo is 22–61) are arbitrary. The
canvas page `Runda 2` answers them, on the round of 2026-12-13 against 2026-12-02, which had
finished by then (uncommitted, read from the working tree).

- `Wszystkie-swiaty-2.dc.html` — no "round" anywhere: every world against its own previous
  snapshot, its two dates on its row, ranked by change per week over the real time between them.
  The sum covers only the worlds whose newest snapshot shares the most common day; a world from
  another day is marked and left out of it. The toggle shows the data as it stood on 2026-08-01, a
  real case: brutal had been scraped alone (07-21 → 08-01), the other nineteen were at 07-21, and
  luvia was not tracked yet. The charts stay and carry the dates themselves: one chart of every
  world as an index (its first snapshot = 100) on a real time axis, with the fastest riser and the
  fastest faller drawn and a click drawing any world; a sparkline per row over the last 120 days of
  that axis, so a world behind the others ends short; the professions summed over the same-day
  worlds only. A "round" is not in the data at all — rounds take about two hours and
  brutal holds one snapshot more than its neighbours.
- `Swiat-profesje.dc.html` — aether's professions among players active ≤ 30 days: count, change,
  share and its change since the previous snapshot and since 2026-04-17, and each share over all 22
  snapshots. Plus new characters: 301 `charId`s in the 2026-12-13 snapshot that were not in
  2026-12-02's, 151 of them Wojownik (50%, against a 26.6% share among the active), 106 at levels
  1–10. That reads `.n.json`, which the dashboard never fetches, so publishing it needs either a
  field in `trends.json` (a data contract change, `[ASK]`) or a file of its own. It is approximate
  by §7.6: a character the walk missed last time reads as new.
- `Swiat-poziomy.dc.html` — every level from 1 to 395, a range typed in or picked from the
  colossi and titans, the range level by level against the previous snapshot, its count over every
  snapshot, the professions in it, and a table of all 21 ranges at once.
  Level by level shows what bands hid: aether's active players pile up at single levels (25, 40,
  43, 52 inside 22–61). In range 22–61 aether went 3 223 → 2 379 active players since 2026-04-17.

The ranges are each monster's "Dostęp do mapy" on margohelp.pl, read 2026-12-13 from
<https://margohelp.pl/kolosi> and <https://margohelp.pl/tytani> and every `/mob/<id>` page they
list: 10 colossi, from Mamlambo 22–61 (`/mob/30`) to Wernoradzki Drakolisz "od 265 lvl, bez
ograniczeń" (`/mob/134`), and 11 titans, from Dziewicza Orlica 38–64 (`/mob/29`) to Tanroth 287+
(`/mob/46`). An open range runs to the highest level in the data. On aether, the snapshot of
2026-12-13 against 2026-04-17, the low ranges lost a quarter to a third of their active players
(Regulus 49–88: −37.2%) while the three open ones grew (Tanroth 287+: +8.6%). Where the list lives
for good — typed, kept in the repository with this source and date, or read by a tool — is left
for later, as the maintainer asked.

Two PvP attractions were added the same day, and they are not the same kind of thing:

- **Krwawa Łaźnia has fixed brackets**, from the official forum thread "Dane o Krwawych Łaźniach"
  (<https://forum.margonem.pl/?task=forum&show=posts&id=492294>, first post 2017-10-07, last edited
  2026-07-06, read 2026-12-13): Werbin 30–40, Torneg 41–59, Thuzal 70–85, Mythar 100–120,
  Eder 130–150, Karka-han 160–180, Nithal 190–210, Tuzmer 215–245, Port Tuzmer 250–280. Entry is
  limited to characters inside the bracket. 60–69 belongs to none.
- **Otchłań has no brackets.** <https://pomoc.margonem.pl/index/view,372>, section 4.1, read
  2026-12-13: minimum level 40; an opponent at most 110% of the character's level, the gap never
  under 5 nor over 15 levels; above 300 counts as 300. The page gives only the upper side. The board
  derives the lower side from the same rule — every level whose own upper side reaches yours — so
  for 100 it shows 91–110. The derivation is ours, and the board says so. Its upper side matches all
  four of the page's examples (40→45, 75→83, 100→110, 250→265).

On aether (2026-12-13 against 2026-04-17, active ≤ 30 days) Thuzal 70–85 lost 42%, the most of
any bracket; Tuzmer 215–245 is the only Krwawa Łaźnia bracket that grew (+3.6%).

## Where it went

Open: the maintainer chooses a direction.

### Mines and Elity II (read 2026-12-13)

- **Kopalnie:** the forum guide "Dane o Krwawych Kopalniach"
  (https://forum.margonem.pl/?task=forum&show=posts&id=516081, first post 2024-03-05, edits dated 11.5.2026). Its
  "Dostępność" lines are fixed: Krwawej Zemsty 36–43, Krwawego Szaleństwa 57–64, Krwawego Opętania 76–83, Krwawej
  Arogancji 107–114, Krwawej Pychy 300–500. The data stops at 395, so the last range reads 300–395 in practice.
  `pomoc.margonem.pl` mentions Krwawa Kopalnia in "Mechanika walk" without ranges; section 4.3 was not read verbatim.
- **Elity II:** only the nine whose margohelp.pl description limits entry to the map — the maintainer's call. Morthen
  gives 76–102; the other eight give only an upper bound ("do X"), which the board counts from level 1 because no lower
  bound is stated. The other 100 appear only as level ticks under the histogram.
- On aether, active ≤30 days, 2026-12-13 against 2026-04-17: Krwawego Opętania (76–83) −46.9%, the largest drop of any
  range on the board; Krwawej Pychy (300+) +12%.

### A level range across all worlds (read 2026-12-13)

`Wszystkie-swiaty-2.dc.html` counts only the levels chosen: from–to, a single level, or a preset (the same colossi,
titans, Krwawa Łaźnia, mines and limited Elity II as the world board). Built from every `.f.json` under
`public/worlds/` with a `startedAt`, so 454 snapshots: active ≤30 days per level per snapshot, and per level per
profession only for the two newest snapshots of each of the board's two states. The data goes up to level 500.

- The profession panel now counts active players ≤30 days on the chosen levels, not every character as the first
  version did from `trends.json` `byProf`. At all levels the two differ (Wojownik 26.6% of active against 27.2% of
  everyone), so the page has to say which one it shows.
- At 1–500 the board reproduces the `trends.json` figures: 180 009 active across 21 worlds on 13.12, −3206.
- A world with fewer than 50 active in the range on either side is marked `*` in amber. A world with 0 in its first
  snapshot has no index line and is named under the table. There is a count scale beside the index.
- For a real page this is a filtered history (§9.6): every `.f.json` of all 21 worlds, not one. That is a price the
  status line would have to show before it is spent, or a new aggregate per level in `trends.json`, which is a data
  contract change (`[ASK]`).

### MargoMeter's look and one level picker (2026-12-13)

The three boards in use (`Wszystkie-swiaty-2`, `Swiat-profesje`, `Swiat-poziomy`) now wear MargoMeter's sheet,
`margometer@f23bc5a2`. `Main`, `Kierunek-A` and `Kierunek-B` keep the first round's look.

- **Tokens:**
  - Surfaces: panel #0f161d, raised #171e25, track #1b232a, border #232b33.
  - Text: #e3e7ea, quiet #979fa8.
  - Up and down: `ours` #00d083 and `theirs` #ff8685.
  - Suspect #ed9c00, focus and accent `caveat` #6bb5ff.
  - Radii: 8 px for a card, 3 px for anything inside one. Type: the system stack at 13 px.
- **Professions take MargoMeter's palette by the game's letter**, so a profession is one colour in both tools:
  - w #c2502b, m #157cd0, p #bb4a7f, t #9d6f00, b #008e71, h #3f8e2b.
  - Each clears 3.3:1 as a line on every surface.
  - As 11 px text they do not reach 4.5:1 (h is 4.1 on a card), so a chart's legend is plain ink beside a swatch.
- **Decided, against §9.7 as written:**
  - Cards take MargoMeter's quiet border, #232b33 (1.17:1), and stand apart by surface. MargoMeter's whole look is
    built on that.
  - Controls keep a border of their own, #646e78, which clears 3:1 on every surface (3.06 on track at worst).
  - §9.7 asks 3:1 of cards too. WCAG 1.4.11 asks it of components, not of containers.
  - The rule is the rewrite's to restate (Phase 2 `AGENTS.md`, `DESIGN.md`).
- **Native controls stay native**, styled: `color-scheme: dark`, a 2 px focus ring in `caveat`.
  - The range fields are `type="text" inputmode="numeric"` rather than `type="number"`. A number field changes on the
    wheel, has no caret API, and its spinner is a 15 px target. ↑/↓ step by 1 and Shift by 10 by hand.
- **One level picker** (`gen/picker.py`; the markup, style and logic are pasted into each
  board because a board imports nothing):
  - It sits sticky under the bar: from, to, one level, a preset list, and a square-root histogram of active players
    per level.
  - Dragging across the histogram selects a range and a click selects one level. Typing applies after 350 ms, and
    only once the value already makes a range.
  - The range lives in the address, `#route?od=..&do=..`, so a tab change keeps it and a link carries it.
  - Driven in Chrome through MargoMeter's Playwright on 2026-12-13, with no page errors: typing (focus kept), ↑,
    drag 100→200, click 64, a preset, and two tab changes keeping `?od=22&do=61`. At 390 px there is no horizontal
    scroll, and the picker stops being sticky.
- `local-preview/` is the shell those boards were shown in (`index.html`, `dc-runtime.js`, a stand-in for the canvas
  runtime). To serve it, put the three boards under `local-preview/boards/` and the vendored Buy Me a Coffee image
  beside it as `bmc-button.png`.

### Elity II get a lower bound (2026-12-13)

margohelp.pl states the map limit of eight of the nine as "do X" and only Morthen's as a range, 76–102: 27 levels,
the elite's own level (89) ± 13. The maintainer pointed out that every elite's range has the same width, so each of
the eight now reads (X − 26)–X:
- Agar 38–64, Goplana 80–106, Kambion 92–118, Wrzosera 164–190.
- Cerasus 180–206, Sataniel skrytobójca 191–217, Tolypeutes 232–258, Fovos 257–283.

The upper bound is the source's. The lower one is derived, and the board's source note says so.

The rule has support outside Morthen:
- The listed elites' levels sit 13 under their limits, except Kambion at 17 under (a public map).
- Every titan range on margohelp is 27 levels wide too.
- Agar's derived 38–64 is Dziewicza Orlica's stated 38–64, and Sataniel's 191–217 is Przyzywacz Demonów's.

### Dragging is painted, not recomputed (measured 2026-12-13)

Chrome, local preview, 200 pointer moves across the histogram, one redraw per move as first built:

| Board | Redraw, median | p95 | Worst |
|---|---|---|---|
| `Swiat-poziomy` | 40.0 ms | 64.3 ms | 66.5 ms |
| `Wszystkie-swiaty-2` | 9.6 ms | 10.6 ms | 11.6 ms |
| `Swiat-profesje` | 3.5 ms | 4.0 ms | 5.5 ms |

The levels board is over the 16 ms a frame has.

A plain debounce would freeze the selection under the hand, so a drag now moves only the selection, the from/to fields
and the title, straight in the document. The board is recomputed once the pointer rests for 150 ms, and on release.

Driven again over 100 moves:
- 0 redraws while moving, 1 after a 250 ms rest, 1 on release.
- A click without a move still picks one level.
- No page errors on any of the three boards.

Typing already waits 350 ms. An arrow key redraws at once, which is one redraw a key press.

### The page has a day, not only a range (chosen 2026-12-13)

Two versions were run side by side, A without a day and B with one. The maintainer chose B.

The sticky bar carries two lists under the level fields. Every board reads them the same way, and both go into the
address beside `od`/`do`:

- **Stan z dnia** (`na=YYYY-MM-DD`): the day the page stands on. Each world takes its last snapshot from that day or
  earlier. A world whose snapshot is older than the most common day is marked "inny okres" and left out of the sum.
- **Porównaj z** (`wobec=prev|month|first|YYYY-MM-DD`):
  - the previous snapshot;
  - the one nearest 30 days back;
  - the first;
  - or a chosen earlier day.

This replaces three different comparisons:
- the "13 grudnia / 1 sierpnia" toggle on all worlds, which was a mock;
- the three buttons on professions;
- the fixed 13.12 against 2.12 on levels.

Costs and limits:
- **New characters** need `charId` on both sides, so there are none before 16 August 2026. The page says so rather
  than showing 0.
- **The all-worlds board now carries every snapshot's per-level professions:** 1.8 MB, 0.5 MB gzipped, against
  0.75 MB before.

Checks:
- At the newest day B gives A's numbers:
  - all worlds: 180 009, −3206;
  - aether: 8291, −308;
  - Wojownik: 2209, −14, +0,79 pp.
- At 390 px no tab scrolls sideways. The levels board used to, by 42 px: 395 bars with a 1 px gap between each come
  to more than the screen. Past 120 bars the gap now goes.

### Tooltips follow the live dashboard (2026-12-13)

Every chart now has the live page's tooltip in place of the browser's grey `title`. Each one has:
- a heading in the accent colour;
- one row per series, with its colour square and its numbers;
- a total under a rule.

| Chart | Heading | Each row |
|---|---|---|
| All worlds | The snapshot nearest the cursor | Each shown world, largest first: index (on the index scale), active, change since that world's previous snapshot. A world scraped on another day names that day in orange and stays out of the total. |
| Professions | The snapshot nearest the cursor | Each profession: count, share, change of share since the previous snapshot. |
| Levels, bars | One level | Each profession on that level: count, share, change since the chosen comparison. |
| Level bar histogram | One level | How many are active there, and the orange marks on it. |

A dashed guide marks the column the tooltip describes. The box is written straight into the document, like the drag,
so hovering redraws nothing. It keeps 8 px from every edge, and below the sticky level bar.

Driven in Chrome, with no page errors:
- the box hides on leave;
- at 390 px the levels tooltip stays inside the screen (x 81, width 226).

### A map past the board's top level says where it was cut (2026-12-13)

Krwawa Pycha is 300–500, and aether's data stops at 395. On the levels board the range set was 300–395 while its
heading said 300–500. A preset that reaches past a board's `max` is now cut to it, and its label says so:
"Krwawej Pychy · 300–395 (mapa 300–500)". The boards that run to 500 are unchanged.

### Every Elite II, each its level ± 13 (2026-12-20)

The maintainer widened Elity II from the nine with a limited map to all of them, and to one rule: the elite's level
± 13, Morthen's stated 76–102 around its 89.
- The list is https://margohelp.pl/elity-ii as read on 2026-12-20: 109 elites, each name and level as it spells them.
  The overview states no map limit; the nine come from their own `/mob/<id>` pages (read 2026-12-13).
- Kambion reads 88–114 by the rule, though its page limits entry "do 118 poziomu" on public worlds: the maintainer's
  call, one rule for all.
- The orange marks under the histogram stay on the nine. The 109 ranges side by side cover 10–313 as one band, which
  marks nothing.
- The tooltip, the chips and the table take all 109 (the chips went on 2026-12-20, with "Otchłań"). At levels 118 and 137 the tooltip lists 17 of them, the most. The table heads its
  range "Przedział" rather than "Mapa", and a cut elite reads "(przedział …)", because a hundred of them limit no map.
- Open: names that share a range share a value. A ready range of 38–64 is Dziewicza Orlica's, Razuglag Oklash's and
  Agar's: the title and the list's selection name the first, and every one of their rows in the table is selected.
