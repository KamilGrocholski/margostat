# MargoStat, rewritten: from the page down to `lib/`

**Status: accepted by the maintainer on 2026-12-13, after its seven calls were answered (§13). Built through §11
step 9 on 2026-12-14.** It is the architecture the tree is built to: a signature here that the code does not match is a
finding in one of the two. This document owns the layers, ports, types, the process and the failure map. The rules that bind the code
belong to `AGENTS.md`, which the rewrite restates (§12). This document cites those rules and does not repeat them.

**Amended 2026-12-14 by the maintainer: the tree is split by domain, not by layer.** The layers of §7–§10 (core,
port, runtime, ui) stand as drawn, but none of them owns a directory any more. The tree is:
- `lib/`: universal; its shared ports are in `lib/ports/`;
- `shared/`: Margonem and the data contract;
- `scraper/`;
- `web/`;
- `tools/`.

Each one is flat. A file's layer is the one its row in `docs/structure.md` gives it, and `web/` and `scraper/` never
import each other (`AGENTS.md` **C6**). The reason was taste plus one count: split by layer, `src/core/` held 37 files
and none of them showed which side read it. The paths in §1 and §11 are the tree as it stood when those sections were
written.

Drawn 2026-12-13 on `rewrite/2026-12`, branched from `main` @ `3712ecb`. Every figure that describes the old tree or
the data was measured there, on that date, over `public/worlds/` as committed in `e2ee79e` (454 snapshots, 21
worlds).

**How it is written.** The document is planned top-down and the code is built bottom-up. The sections run from what a
player sees (§3) down to the signatures in `lib/` (§9). §11 builds the tree in the opposite order, and each layer is
green before the next one starts. The style is TigerBeetle, Carmack and Mat Ryer together, as in MargoMeter
(`~/Projects/margometer/docs/design.md`):
- TigerBeetle: limits, assertions that stay on, failures returned, a deterministic core;
- Carmack: a state change read in its caller, and only pure code pulled out;
- Mat Ryer: `run(arguments, io)`, with nothing global.

The runtime stays Bun.

The decisions this draft rests on are in `docs/2026-12-13-plan-links-and-rewrite.md`, "What the mockups leave open".
The boards it describes are in `design/2026-12-13-redesign/`.

---

## 1. Where this comes from

What the old tree does that this design does not, measured on `main` @ `3712ecb`:

- **4938 lines in `src/` and `web/`, and 3713 in `test/`.**
- **A failure arrives in four shapes:**
  - a `throw`: 18 `throw new` sites, 8 branded subclasses;
  - an `{ ok }` union, `JsonReading` in `src/lib/json.ts`;
  - a `null` from a reader;
  - an `assert`: 49 calls.
  - There are 12 `try` blocks, 6 of them in `src/world-scraper.ts`. Nothing checks that every failure meets a fate.
- **`src/world-scraper.ts` is 441 lines and holds seven things at once:** the HTTP request, the retry, the log file,
  the walk of a world, the dry run, the write and the CLI loop.
  - It runs on import: a top-level `for` over the worlds and three `process.exit` calls.
  - It reads `process.env.LOG_LEVEL` at module top.
  - So the only way to test a round is to run one.
- **Module state:**
  - six top-level `let`: two in `src/data-status.ts`, three in `src/rebuild-data.ts`, and `thresholdKeys` in
    `web/controls.ts`;
  - two module-level `Map`s in `web/history.ts`, `cache` and `inFlight`.
- **The clock is read directly** in `src/retry.ts`, `src/trends.ts` and `src/world-scraper.ts`. No test can fix "now".
- **`get` starts 37 of the exported functions** and means three things: computing, reading a file, and fetching.
  `getLatestSnapshotCount` reads the disk, `getActivityBucket` is arithmetic, and `getJsonFromUrl` is the network.
- **The dashboard's state lives in `web/app.ts`** and is redrawn from the form. `controls.ts` answers "what is in the
  form now", so the DOM is the source of truth for the view.

What carries over unchanged:
- `SNAPSHOT_SCHEMA` 3, the `.f.json`/`.n.json` pair, `trends.json` (schema 2) and `manifest.json`;
- every file under `public/worlds/` and `test/fixtures/`;
- the rules of `main:AGENTS.md` §7.6 (the ranking), §9.2 (data), §9.6 (dashboard) and §9.9 (budget), and every
  `[NEVER]` of §5;
- the user agent `Mozilla/5.0 (margostat scraper)`, 1 request per second by default with 250 ms as the floor, and
  the one runtime dependency, `cheerio`, which §9.2 keeps.

## 2. Principles

| #  | Principle | What it means here |
| -- | --------- | ------------------ |
| T1 | Two kinds of error. | A failure that can happen is **returned** beside the value, typed `T \| SomeError`. The error is an instance of a branded subclass with a `code`, so the hierarchy of today's §9.5 stays and only the `throw` goes. A broken invariant is an assertion. Decided 2026-12-13 by the maintainer. |
| T2 | A limit on everything. | Every collection that grows with input states a maximum, from a measurement (§9.3). |
| T3 | Polite by construction. | The ladder port is the only thing that reaches Margonem; its pause can be lengthened by the server and never shortened. A retry retries one page. |
| T4 | A deterministic core. | Every core file is pure: no clock, no disk, no network, no `async`. A round replays from captured pages with injected faults (429, a truncated file, a page that shifted) — the VOPR idea, at the size of this program. |
| T5 | Parse, don't validate. | A ranking page and a published file become our types once, at the edge: the port hands over the text, and core parses it (§6.2, §8). Unknown is a spelling of its own (`null`), never `0`. |
| T6 | State changes where they are seen. | A step that changes state is read in its caller, top-down, in the order it runs; what is pulled out into a function is pure. Carmack's inlining. |
| T7 | Every program is `run`. | A tool is `run(arguments, io) → exit code`; the page is `init(io)` and `start`. Nothing runs on import, nothing is global, so every entry is called from a test. Mat Ryer. |
| T8 | One render per frame. | A gesture, a fetched file or an address change only marks the view stale; one frame computes and draws once. A tooltip and a drag write straight into the document and recompute nothing (measured in the design README: the levels board took 40 ms a redraw). |

## 3. What a player sees

### 3.1 The page

One page, `index.html`. Two tabs: **Wszystkie światy** and **Świat**. "Świat" has three sub-tabs: **Profesje**,
**Poziomy** and **Historia**. The history charts stay (call 2), and they get a third sub-tab of their own (decided
2026-12-13 by the maintainer).

- **Wszystkie światy:**
  - every world against its own comparison snapshot, ranked by a switch over the table: its size, its change per
    week over the real time between the two (the default), or its change in players;
  - a chart of every world over time that draws what the switch ranks by: its count, its change in percent or its
    change in players since its first snapshot (asked by the maintainer on 2026-12-14);
  - the professions across the worlds that share the most common day.
- **Świat → Profesje:** each profession among the counted players: count, change, share and the change of share, plus
  new characters since the previous snapshot, dated by it, whatever the comparison: the board's `renderVals` draws them
  so, and `levels/<w>.json` holds exactly that (§4.2).
- **Świat → Poziomy:** every level from 1 to the data's top, the range level by level against the comparison, and
  the named ranges in one table. The mockups' table of professions level by level is dropped as too long (decided
  2026-12-14 by the maintainer); a level's professions are a click on its bar, or the histogram's tooltip.

Each part of a board is a card of its own on the page's surface, as the mockups draw them, not a divider inside one
card (decided 2026-12-14 by the maintainer). On "Wszystkie światy" a click on a world's line, its name or its row puts
it on the index chart, and further clicks add more; the rest go grey, and "Pokaż wszystkie" shows every world again.
The worlds picked are the board's own and stay out of the address. The histogram's tooltip tells of the level under the
hand: its share of every level, its professions where the file splits them, and its share of each named range it falls
in.
- **Świat → Historia:** today's population chart, activity chart and change table, drawn as today on the two paths of
  `CONTEXT.md` (**Default path**, `AGENTS.md` **C14**).

The author's links go in the top bar on the right. On a phone they move to the footer, as the mockups place them.

### 3.2 The sticky bar

It sits above every tab and carries everything that decides what is counted:

| Control | Address | Default (left out of the address) | Reads |
|---|---|---|---|
| Level range: typed, dragged on the histogram, or a named range (kolosy, tytani, Krwawe Łaźnie, kopalnie, Elity II) | `od`, `do` | 1 to the data's top | every board |
| **Ostatnio online**: N days or "wszyscy" | `dni` | 30 | every board, as the definition of a counted player |
| **Stan z dnia** | `na=YYYY-MM-DD` | the newest day | every board |
| **Porównaj z**: previous, ~30 days back, first, or a day | `wobec=prev\|month\|first\|YYYY-MM-DD` | `prev` | every board |
| **Próg aktywności**: < 24h, ≤ 7 dni, ≤ 30 dni | `prog` | `7d` | Historia's activity chart |
| **Profesje**: six checkboxes | `prof=1,3` | all six | every board |

**Decided 2026-12-13 by the maintainer:** the mockups' "active = seen within 30 days" becomes the default of "Ostatnio online", and
does not stay a constant. This is today's default too (`DEFAULT_MAX_DAYS = 30`, `docs/2026-09-16-activity-default.md`).
The threshold stays where it is today: it picks the line on the activity chart, and `usableThresholds` still removes
the thresholds that are wider than the filter (`AGENTS.md` **U11**). One control then means one thing, and the two
activity scales meet only in `ACTIVITY_THRESHOLDS` (`CONTEXT.md`, **Threshold**).

**The profession checkboxes stay in the bar** (decided 2026-12-13 by the maintainer). `prof` keeps today's name and
form, so an old link means the same thing in the new page. On the Profesje sub-tab a filter narrowed to fewer
professions draws fewer series, and the board's title says which professions it shows.

### 3.3 The address

```
#wszystkie?od=&do=&dni=&na=&wobec=
#swiat/<world>/profesje?…       #swiat/<world>/poziomy?…       #swiat/<world>/historia?…&prog=
```

- **The state lives in the hash.** A tab change keeps the query, so a link carries the whole view.
- **The world is in the route, not in a `<select>`.** A shared link names its world, and a world name is still
  validated against `[a-z0-9-]` (`CONTEXT.md`, **World**).
- **The words are Polish** because a player reads and shares them, like `od`/`do`/`na`/`wobec` in the mockups.
  `prog` keeps its old name, so an old link and a new one agree on it.
- **An old link is read once, at start, and then the address is rewritten** (call 3). It covers both
  `trends.html?world=&date=&prog=&udzial=` and `index.html?minLevel=…&prof=`:

| Old | New | How |
|---|---|---|
| `world` | the route's `<world>`, sub-tab Historia for a `trends.html` link, Profesje otherwise | must name a world the manifest lists |
| `date` (a snapshot **id**) | `na` = that snapshot's **`startedAt`** day | through the manifest, never read off the id (`CONTEXT.md`, **Id**) |
| `minLevel`, `maxLevel` | `od`, `do` | clamped to 1 to the data's top |
| `maxDays` (`all` or N) | `dni` | |
| `prog` | `prog` | |
| `udzial`, `minHonor`, `maxHonor` | — | **dropped, and the page says so** under the bar ("Ten link zawierał …, którego strona już nie ma") |
| `prof` | `prof` | the same comma list of profession ids |

What an address asks for and the page cannot take is returned beside the state as `dropped`, with its reason:
- `retired`: what the page no longer has;
- `unknownWorld`: a world the manifest does not list;
- `unknownSnapshot`: a `date` naming no snapshot of its world;
- `unreadable`: a value that does not read. The old readers took the default in silence, and the page takes the same
  default but names it.

Settled at step 7 by reading the old readers, `main:web/filters.ts` and `main:web/history.ts`:
- **The old bounds were any number.** `minLevel` rounds up and `maxLevel` rounds down. Bounds that cross matched nobody,
  and a range cannot say that, so both are dropped.
- **`maxDays`.** A negative `maxDays` was no limit. A limit past 9999 becomes 9999, the most the ranking prints, which
  still leaves out the accounts never used, as the old filter did.
- **Which view a link opens.** A link that has none of the old filter keys came from `trends.html`, which wrote
  none, and opens Historia; so does `index.html`'s `#history` anchor.
- **Every translated link is one the new address can carry.** A test holds that across the grid it compares
  with the old readers.

`trends.html` stays as it is today. It forwards its query string to `index.html`, and the translation happens there.

### 3.4 What is drawn when something fails

Today's §9.6 carries over whole, with two severities:
- **suspect:** a figure drawn from material that may be short is marked beside the figure;
- **undrawn:** a board that could not be drawn is replaced in place by a short marker.

A world whose snapshot on the chosen day stands on another day than the most common one is marked "inny okres" and
is left out of every sum. A count of new characters is written "około", because a character the previous walk missed reads as new
(`AGENTS.md` **R6**). There are none before 2026-08-16, because older snapshots carry no `charId`, and the page says so
rather than showing 0.

## 4. The data the page reads

### 4.1 What is published today and stays

| File | Read by | Price to a visitor |
|---|---|---|
| `manifest.json` | start | small |
| `trends.json` | start; Historia on the default path | 19.5 KB gzip |
| `worlds/<world>/<id>.f.json` | Historia, and Świat once `dni` is not one of the bucket bounds | the world's whole history: 0.46 to 3.8 MB gzip (gordion), per `bun run data:status` |

### 4.2 What the boards need and nobody publishes

The boards count, for every snapshot and every level, the players in each **activity class**. A class is a disjoint
bucket (`CONTEXT.md`), with the two inactive ones folded together:
- `<24h`;
- `1–7`;
- `8–30`;
- the rest (`>30` and never).

Every `dni` the bar offers as a preset is a sum of classes:
- `0`: the first class;
- `7`: the first two;
- `30`: the first three;
- "wszyscy": all four.

A `dni` between the bounds (14, say) cannot be read off classes. On "Świat" it takes the `.f.json` path, as a filter
does today. "Wszystkie światy" offers only the presets (§13, decided 2026-12-13).

The candidates were measured 2026-12-13 over the 454 snapshots of `e2ee79e`. Each one is JSON with sparse,
delta-coded cells, gzip level 9. The script is not committed; how it counted is described here.

| Candidate | One file, all worlds | One file per world | One round adds, all worlds |
|---|---|---|---|
| H: level × 4 classes | **498 KB** gzip, 2.30 MB raw | 13 (brutal) – 30 (gordion) KB gzip | 24 KB gzip, 107 KB raw |
| I: level × profession × 4 classes | 1.46 MB gzip, 7.30 MB raw | **32 (brutal) – 98 (gordion) KB gzip** | 71 KB gzip, 341 KB raw |
| J: profession × 4 classes, all levels | 21 KB gzip | — | — |
| New characters, level × profession, from 253 snapshot pairs with `charId` on both sides (100 868 characters) | 33 KB gzip, 155 KB raw | — | — |

For scale:
- `trends.json` is 19.5 KB.
- A filtering visitor already pays up to 3.8 MB (gordion's history).
- The artefact is at 357 MB of Pages' 1 GB.
- An aggregate is rewritten whole every round, so it costs the artefact its current raw size, about 10 MB for H and
  I together, not that size once per round.

**Decided 2026-12-13 by the maintainer, as proposed.** This was the one call the plan left to measurement:

- **`public/levels.json`**: H for every world, plus J. It is fetched on start by "Wszystkie światy": 498 + 21 KB
  gzip. It answers that tab at any level range, day and preset `dni`, and its professions panel over all levels.
- **`public/levels/<world>.json`**: I, plus the new characters, for one world. It is fetched when the "Świat"
  tab opens on that world: 32 to 98 KB in place of today's 0.46 to 3.8 MB. First placed at
  `worlds/<world>/levels.json`; moved by the maintainer on 2026-12-13, before anything was published, because a file
  every rebuild rewrites does not belong in the directory `AGENTS.md` **D1** keeps as evidence, and because the
  reference `bun run rebuild` reads any other `.json` there as a single-file snapshot and refuses it.
- Two things on "Wszystkie światy" need I for every world shown, 1.46 MB in all: the professions panel at a
  **narrowed** level range, and a **narrowed profession filter**. Either one fetches those files and shows the price in the status line before it spends it, as §9.6 does for a filtered history.
  The alternative was to make I the one all-worlds file. Rejected: it would put 1.46 MB on every first visit, against
  19.5 KB today.
  **Each world in `levels.json` carries `bytes`**, the gzip size of its `levels/<world>.json` as the rebuild writes
  it, so the board can price what a split still has to fetch ("3 z 21, zostało ~1,2 MB"). Nothing published stated
  that size before. Decided 2026-12-13 by the maintainer, at step 8c, before any level file was published, so
  `schema` stays 1. The price carries a `~`: Pages compresses on its own.
- Both files carry `schema`, `kind` and `builtAt`. They are folded by `data:rebuild` from the `.f.json` files, and
  from `.n.json` for new characters, which never leave the build. Only the counts are published (`NOTICE.md`).
- **Historia from the world file: it holds, measured at step 6.** I carries every snapshot by level, profession and
  class. With a level range, professions and a preset `dni`, Historia's population, activity and profession series
  are computable from the world file alone. So the filtered path can drop from 0.46–3.8 MB to 32–98 KB, and `.f.json`
  is fetched only for a `dni` off the presets. Measured 2026-12-13 over `e2ee79e`: the reference's `summarizeFiltered`
  (`main:web/filters.ts`) was compared against sums over `levels/<w>.json` in every one of the 454 snapshots, under 48
  filters. The filters were 4 level ranges × 3 profession sets × `dni` 0, 7, 30 and none, compared on `total`,
  `act` with `>30` and never folded, and `byProf`. 21 792 comparisons, 0 differences. The fold costs nothing: the
  activity chart draws the thresholds `< 24h`, `≤ 7` and `≤ 30`, never the inactive buckets apart. Honor is not in
  the file; the bar of §3.3 has no honor filter, and an old link's `minHonor`/`maxHonor` is dropped, saying so. The script was not committed. Since step 7, `test/core/tally-levels.test.ts` holds the same comparison over
every snapshot of aether, under 5 ranges × 3 profession sets × the 4 presets.
- **A guard holds the two spellings together** (`AGENTS.md` **C14**). Summed over all levels, `levels.json` gives
  `trends.json`'s `act` and `total` number for number, over every snapshot.

**The shape, accepted by the maintainer on 2026-12-13.** Both files are columnar like `trends.json`: every count is a
series over the world's snapshots, in the aggregate's `id` order (`composeDatedSnapshots`, one order for all three
files).

```jsonc
// public/levels.json
{ "schema": 1, "kind": "levels", "builtAt": "…",
  "worlds": { "<world>": {
    "id":           ["…"],              // = trends.json's id for the world, same order; no startedAt (U8)
    "level":        [1, 2, …, 392],     // every level a counted character stood on in any snapshot, ascending
    "byClass":      [[[…]]],            // [class 4][level][snapshot]
    "byProfession": [[[…]]],            // [profession 6][class 4][snapshot], all levels
    "bytes":        31337 } } }         // the gzip size of levels/<world>.json as written: its price (U14)

// public/levels/<world>.json
{ "schema": 1, "kind": "world-levels", "world": "<world>", "builtAt": "…",
  "id": ["…"], "level": […],
  "byProfessionClass": [[[[…]]]],       // [profession 6][class 4][level][snapshot]
  "newCharacters":     [[[…]]] }        // [profession 6][level][snapshot]; null where the pair has no charId
```

- **Dense over the world's levels.** A `0` is a count: nobody stood there in that snapshot (**D6**). Unknown is
  only in `newCharacters`, as `null`.
- **The counted rule is `trends.json`'s** (`isCountedRow`: level ≥ 1, profession 1–6), so the guard can hold.
- **`levels.json` is summed out of the world files' fold**, H over professions and J over levels, so H, I and J are
  one spelling. The rebuild asserts the guard on every run (`verifyLevelsAgainstTrend`), and the gate holds it again
  over the committed `trends.json`.
- **A new character** is a `charId` the previous snapshot does not hold, counted once at its first row and at its
  level in the later snapshot. It is `null` in each world's first snapshot and wherever either side's names file has
  no `charId`: 253 of the 433 pairs have one on both sides.
- **Not delta-coded.** Measured 2026-12-13 over `e2ee79e`, gzip 9, for `levels.json` / gordion's world file:

  | Spelling | `levels.json` | gordion | brutal |
  |---|---|---|---|
  | sparse rows per snapshot, `[level, c0…c3, …]` | 665 KB | 107 KB | 39 KB |
  | dense per snapshot | 483 KB | 95 KB | 35 KB |
  | **series over snapshots (taken)** | **445 KB** | **86 KB** | **30 KB** |
  | delta against the previous snapshot | 416 KB | 80 KB | 32 KB |
  | delta along each series | 422 KB | 81 KB | 30 KB |

  Delta coding saves 5–8%, and a slip in decoding draws a plausible wrong number (**U1**); a file nobody can read by
  eye also needs decoding before a guard can hold it.
- **What the rebuild writes**, measured 2026-12-13 over `e2ee79e`: `levels.json` 462 KB gzip; the world files 32
  (brutal) to 90 (gordion) KB gzip. Raw they come to 2.0 + 14.9 MB, more than the "about 10 MB" above, which was
  measured over sparse spellings: the dense series write their zeros, and gzip takes them back.
- **New characters are since the previous snapshot, never since the comparison.** Read at step 7 from the Profesje
  board's `renderVals`, the reference for behaviour (§8): it titles them "Nowe postacie od <the previous snapshot's
  day>" whatever `wobec` says. A sum over a longer span was weighed and not taken: it counts a character created and
  deleted inside the span, and one any walk inside it missed, so it is larger than "new since then".

## 5. The page's process

### 5.1 Start

1. `init(io)` builds the view's state:
   - the address read once, and an old link translated (§3.3);
   - nothing fetched yet.
2. Fetch `manifest.json` and `trends.json`. Then fetch `levels.json`, or, if the route names a world, that world's
   `levels.json`. Each fetch is one `PublishedFile` read (§7). Each answer, a value or a failure, becomes state, and
   the view is marked stale.
3. `onFrame`: if the view is stale, compute the readings of the visible board from state (`web/`'s core) and draw them
   (its ui). Then write the address with every default left out.

### 5.2 A gesture

A gesture becomes an **intent**: `setRange`, `setDays`, `setDay`, `setBase`, `setThreshold`, `setProfessions`,
`openAllWorlds`, `openWorld`, `openSection` (`web/apply-intent.ts`). The bar's profession boxes and the Świat
sub-tabs are gestures too, which the first list left out. An intent arrives already clamped to the board, so a value
out of bounds there is an assertion, not a failure. A range that reaches every level of the board, and the newest day,
are stored as `null`, so the address stays short and follows the next round.
`applyIntent(state, intent) → state` is pure (core). If the new state needs a file the state does not hold, the
runtime starts that fetch. It goes through one map from file to promise, which carries over today's rule "one fetch
per world, from behind the debounce" (`AGENTS.md` **U12**). The view is then marked stale.

- **Drag and type:** a drag paints only the selection, the fields and the title. The intent is sent after a 150 ms
  rest and on release. Typing is sent after 350 ms. All three figures come from the design README. A drag belongs to
  the pointer that pressed it. When the browser takes the touch for a scroll (`pointercancel`), the drag ends where
  it was painted, because the cancel event's x is not where the finger was.
- **Hover:** it writes the tooltip into the document. It changes no state and draws no frame. A touch sends no hover,
  so a press writes the tooltip too, a move under the finger moves it, and it stays after the lift. A press elsewhere
  or a `pointercancel` takes it away.

### 5.3 The failure map

| Where | Failure | Becomes |
|---|---|---|
| fetch of `manifest.json` | network, HTTP, parse | the whole page is undrawn, with one marker; the bar stays |
| fetch of `trends.json` | " | Historia's default path is undrawn; other boards unaffected |
| fetch of `levels.json` | " | "Wszystkie światy" undrawn |
| fetch of `levels/<w>.json` | " | the Świat sub-tabs that read it undrawn; Historia unaffected |
| one `.f.json` on the filtered path | " | that snapshot gets no point (`AGENTS.md` **U7**) |
| a file that does not read as its schema | `PublishedFileMalformed` | as its fetch failing, with the file named once in the console |
| an assertion inside a frame | `Caught` | the board being drawn is undrawn; the next frame tries again |

Each caught failure leaves one branded console entry, once, never once per render (`AGENTS.md` **E9**).

## 6. The scraper's process

### 6.1 A round: `tools/scrape.ts`

`run(arguments, io)`:
1. Read the command: worlds, interval, `--check`. A bad argument exits 2, and the message names it.
2. For each world, `walkWorld` (6.2). One failed world does not stop the round. It is reported, and the round exits 1
   at the end.
3. `data:rebuild` (6.3) runs as its own task, not inside the round. A round still writes only the world's snapshot
   pair, as today.

### 6.2 The walk of one world: `scraper/walk.ts`

```
for page in 1 … totalPages (≤ PAGES_MAXIMUM):
    text   = ladder.readPage(world, page)            // port: one request; the walk pauses, and retries one page, never the world
    table  = parseLadderPage(text)                    // core: rows, rejected rows with reasons, totalPages
    check  table.rejected ≤ 1% of the page            // above it: the markup changed, the world fails
    pages.push(table.rows)
rows       = stitchPages(pages)                       // core: drop a charId already fetched, keep the first
suspect    = checkPopulation(rows.length, previous)   // core: previous from store.readLatestCount
files      = encodeSnapshotFiles(rows, meta)          // core: the .f.json / .n.json pair as text, schema 3
store.writeSnapshot(world, id, files)                 // port: atomic, temp file and rename
```

This is the walk the old tree runs. What changes is where each step lives. The state changes are read here in order
(T6), and every step it calls is pure or a port.

`--check` runs the same `readPage` and `parseLadderPage` over the first two pages and writes nothing. It is today's
`scrape:check`.

### 6.3 `tools/data-rebuild.ts`

1. Read every `.f.json` under `public/worlds/`, discovering them by reading the directory, through the
   `PublicDirectory` port (§7).
2. Write `manifest.json` and `trends.json`. Over the same `public/worlds/` they must be byte for byte what
   `bun run rebuild` writes today (§11, the condition for replacing `main`).
3. Write `levels.json` and `levels/<w>.json` (§4.2), each world's held to its `trends.json` row by an assertion.
4. Report what was skipped, and why: a snapshot with no `startedAt` (in the manifest, not in the trends), and a
   names file with no filter file (in neither).

Every write is atomic. A file that cannot be parsed, and a file under a world that is no half of a snapshot pair (a
temp file left behind, a legacy single file), stops the rebuild with its path; nothing is substituted. This is where it
parts from `bun run rebuild`, which warns and goes on: a snapshot skipped there vanished from both aggregates with
one line in a terminal nobody reads. The migration of single files is not carried over: none is left (checked
2026-12-13), and D2 would make a new one its own tool.

## 7. Ports

A port is an interface over something this program does not control. It has a real implementation and a simulated
one, and the simulated one is what earns it the interface.

```ts
/** The ranking. The only thing that reaches Margonem. */
export interface LadderPort {
  /** Exactly one request for one page: no pause and no retry, which are the walk's (§6.2). */
  readPage(world: string, page: number): Promise<string | LadderFailure>;
}
export type LadderFailure =
  | LadderRefused            // an answer that is not a page: status, and Retry-After in milliseconds or null
  | LadderUnreachable        // no answer: a refused connection, a timeout, a body cut off; the cause is a Caught
  | LadderRedirectLostPage;  // a redirect that dropped ?page=, which would fetch page 1 over and over

/** `public/worlds/` on disk, for the walk. */
export interface SnapshotStore {
  /** `null`: the world has no snapshot yet. A file that is there and unreadable is a failure, never `null`. */
  readLatestCount(world: string): Promise<number | null | StoreFailure>;
  /** Both files, each atomic: a temp file and a rename (`AGENTS.md` D4). */
  writeSnapshot(world: string, id: string, texts: SnapshotFileTexts): Promise<null | StoreFailure>;
}
export type StoreFailure = StoreFailed | SnapshotUnreadable | DirectoryOverBound;

/**
 * `public/` on disk, for the rebuild (§6.3). Its only twin is a temp directory of its own: every fault the rebuild
 * meets (a cut-off file, a stray file, a refused rename) is made there, so it has no simulator.
 */
export type PublicDirectory = {
  listWorlds(): Promise<readonly string[] | StoreFailed | DirectoryOverBound>;
  listWorldFiles(world: string): Promise<readonly string[] | StoreFailed | DirectoryOverBound>;
  readWorldFile(world: string, fileName: string): Promise<string | StoreFailed>;
  writeFile(fileName: string, text: string): Promise<null | StoreFailed>;
};

/** The published files, from the browser. Same origin only; a path the rebuild does not write is a bug of ours. */
export interface PublishedFile {
  readText(path: string): Promise<string | PublishedFileFailure>;
}

export interface Clock { readNowMilliseconds(): number }
/** The pause between pages and before a retry; a simulated one records it and moves the clock. */
export interface Timer { wait(milliseconds: number): Promise<void> }
/** Text as it is, no line added, so a walk can rewrite its progress line with "\r". */
export interface Console { write(stream: "out" | "error", text: string): void }
```

Every failure is a branded `Error` subclass with a `code`, returned and never thrown (T1). A rejected promise at a port
becomes a `Caught` through `settle`, the asynchronous twin of `attempt` (`AGENTS.md` **E4**).

**The pause and the retry are the walk's, not the port's.** Decided 2026-12-13 by the maintainer. A port that waited
and retried inside itself would hide every 429 from the walk, and the simulator could then inject faults only beneath
it, as a fake `fetch`. Above the port the walk sees each failure, waits through a timer it is handed, and the
backoff (`AGENTS.md` **R1**–**R3**) is a pure function in core.

The simulated ladder replays `test/fixtures/` and pages built from it. It injects 429 with and without `Retry-After`,
`Retry-After: 0`, a page that shifted by k rows, and a markup change. The simulated store keeps its files in memory
and can truncate a write, to test the Ctrl-C case of `AGENTS.md` **D4**. Both arrive with the walk (§11 step 4),
whose tests are their only consumer (`AGENTS.md` **C7**).

## 8. Core: pure functions

None of these is `async`, reads a clock, or touches a document or a disk. Each takes readings (`readonly`) and returns
a value or a failure.

```ts
// The ranking
parseLadderPage(text: string): LadderTable | LadderPageFailure                 // the walk names the world and page of a failure
stitchPages(pages: readonly (readonly LadderRow[])[]): { rows; overlapRows; shiftedBoundaries }  // shiftedBoundaries: the reference logs it
checkPopulation(count: number, previousCount: number | null, threshold: number): PopulationDrop | null
encodeSnapshotFiles(rows: readonly LadderRow[], meta: SnapshotMeta): { filters: string; names: string }  // text: `suspect` is left out, not null

// Folding
foldSnapshot(filters: FilterFile): SnapshotSummary                            // trends.json row; unchanged in meaning
foldWorldTrend(snapshots: readonly SnapshotReading[], bytes: number): WorldTrend
foldWorldLevels(snapshots: readonly LevelSnapshot[]): WorldLevels            // I and new characters, one world
foldLevelClasses(world: WorldLevels): WorldLevelClasses                       // H and J, summed out of I
verifyLevelsAgainstTrend(levels: WorldLevelClasses, trend: WorldTrend): void  // the §4.2 guard, asserted

// What the page reads (§5.1): each whole or `null`, which the runtime reports as the file's `Shape` failure
parseManifest(text: string): Manifest | null
parseTrends(text: string): Trends | null
parseLevels(text: string): Levels | null
parseWorldLevels(text: string): WorldLevelsFile | null

// The page
parseAddress(hash: string, search: string, manifest: Manifest): { state: ViewState; dropped: readonly Dropped[] }
encodeAddress(state: ViewState): string                                       // every default left out
applyIntent(state: ViewState, intent: Intent): ViewState
pickSnapshot(days: readonly string[], at: string): number | null             // the last snapshot on or before the day
pickBase(days: readonly string[], atIndex: number, base: Base): number | null
pickCommonDay(days: readonly string[]): string | null
pickClassCount(days: number | null): number | null                           // null: a dni between the presets
tallyLevelClasses(world: WorldLevelClasses, range: LevelRange | null, classCount: number): WorldCounts
tallyWorldLevels(world: WorldLevels, range: LevelRange | null, classCount: number, professions: readonly ProfessionId[]): WorldLevelCounts
tallyLevelRows(world: WorldLevels, range: LevelRange | null, classCount: number, snapshot: number): readonly LevelRow[]
foldComparison(counts: readonly number[], startedAt: readonly number[], atIndex: number, baseIndex: number): Comparison
foldProfessionShares(counts: readonly number[], baseCounts: readonly number[] | null): readonly ProfessionShare[]
foldAllWorlds(worlds: readonly WorldSeries[], at: string, base: Base): AllWorldsReading
foldAllWorldsBoard(manifest: Manifest, levels: ReadonlyMap<string, WorldLevelClasses>, worldLevels: ReadonlyMap<string, WorldLevels | null>, view: ViewState): AllWorldsBoard   // a gap, a wait for every world's file, or the reading and its index chart
pickStartedAt(manifest: Manifest, world: string, ids: readonly string[]): readonly number[] | null   // null: the level file names a snapshot the manifest does not
isUnfiltered(filter: Filter): boolean                                          // the default path
foldTrendHistory(trend: WorldTrend): HistoryTrend
foldLevelsHistory(world: WorldLevels, filter: Filter): HistoryTrend            // a preset of dni
foldFilteredHistory(files: readonly (FilterFile | null)[], filter: Filter): HistoryTrend   // dni between the presets
isMatch(file: FilterFile, index: number, filter: Filter): boolean              // never-online before the threshold
pickUsableThresholds(days: number | null): readonly Threshold[]
pickThreshold(threshold: Threshold, days: number | null): Threshold | null
foldChangeRows(total: readonly number[], startedAt: readonly number[]): readonly ChangeRow[]
foldHistorySummary(total: readonly number[], startedAt: readonly number[]): HistorySummary | null
```

The level and day logic in `design/2026-12-13-redesign/gen/picker.py` and each board's `renderVals` are the
reference for behaviour. A test drives each core function over the same inputs that the mockups were checked on, for
example aether 2026-12-13: 8291 active, −308, Wojownik 2209.

Held at step 7:
- **Against the mockups.** `pickSnapshot` and `pickBase` agree with a transcript of the mockups' picker for every
  world, every day, and every comparison. The figures above, and all worlds' 180 009 / −3206, come out of the
  published data.
- **Against the reference's filter.** The tallies agree with `summarizeFiltered` over every snapshot of aether, under
  5 ranges × 3 profession sets × the 4 presets.

Where core departs from the mockups, by decision:
- **No snapshot by the day: the world was not tracked yet.** Profesje and Poziomy fell back to the first
  snapshot.
- **No comparison: `null`, drawn as nothing to compare with.** They compared the snapshot with itself, which draws a
  plausible "±0" (`AGENTS.md` **U1**).
- **A change per week runs over the real time between the two `startedAt`** (`CONTEXT.md`), not over whole days.
- **The common day: a tie goes to the newer day.** The mockups took whichever came first in an order nobody
  chose.
- **"Inny okres" marks any day other than the common one, as the mockups do.** It is usually an older day. It is a
  newer one when most worlds' walks of the newest round are missing.
- **A world compared with another day than most is "inny okres" too, and its change is in no sum** (decided 2026-12-26
  by the maintainer). The mockups looked at the page's day alone. On 2026-12-25 against the first snapshot, every
  player counted, luvia's growth since 2026-08-04 turned the other twenty worlds' −7 000 since 2026-04-17 into
  +27 548. The summary still counts its players and names it beside the change; the professions leave it out whole,
  because a share and its change must be of the same worlds.
- **A profession's share is of all six professions' counted players, whatever the bar keeps** (`AGENTS.md`
  **U10**). Shares of the kept ones alone would sum to 100%.
- **The index chart names one riser and one faller, the fastest per week among the worlds counting `SMALL_COUNT` or
  more** (step 8c), by ▲ and ▼ at their line's end. Drawn in players it names instead the world that gained the most
  and the one that lost the most, among those over the common period: a world over another period changed over another
  length of time. Drawn by size it names none. With worlds picked, its axis holds only them, and a line past it is cut
  at the plot with its name at the plot's edge. Each world draws in its own hue, as the mockups do: the hues
  became tokens on 2026-12-14 by the maintainer's call (`DESIGN.md`, The worlds), so that a world clicked on the chart
  can be found in the table and along its line. Every line is named at its end. A world under `SMALL_COUNT` is marked `*` in the
  table, and a percentage of a few players does not make a trend.

Historia, held against `main:web/history.ts` and `main:web/filters.ts`:
- **The default path is `trends.json` as it stands, for every world.**
- **A preset is read out of the world file, and a `dni` between the presets out of the filter files.** Both agree
  with the reference's filtered trend over aether, under 3 ranges × 3 profession sets × each `dni`, with every third
  snapshot left unread for the second. The two spellings agree with each other wherever both can answer (**C14**).
- **`isMatch` agrees with the reference's row by row**, honor aside: the bar has none.

Where it departs from `main:web/`:
- **The summary's percentage from a first point of nobody is `null`.** The reference wrote 0, a measurement nobody
  took (**U6**).
- **The professions are counted all six apart on every path**, as the world file holds them. The reference counted
  only the kept ones.
- **No share mode.** `udzial` is retired (§3.3), so no population travels beside the counts.

## 9. Foundation: `lib/`

`lib/` knows nothing of the ranking, the scraper or the document. `vocabulary`, below, is Margonem's and stands in
`shared/`.

### 9.1 What moves there from `main:src/lib/`

Each owner keeps its construct and its rule (`AGENTS.md` **C12**):
- `number-text` (`src/lib/number.ts`);
- `json-text` (`src/lib/json.ts`);
- `timestamp` (`src/lib/timestamp.ts`);
- `text-order` (`src/lib/text-order.ts`);
- `byte-size` (`src/lib/byte-size.ts`);
- `assert` (`src/lib/assert.ts`).

`assert` stays ours: Bun has no `@std/assert`, and its assertions stay on in the shipped bundle.

### 9.2 New

- **`errors`:**
  - `Caught`, what a `catch` held, whatever was thrown;
  - `attempt(call) → T | Caught`, the one broad catch, used only at a boundary (`AGENTS.md` **E4**: `main:AGENTS.md`
    §9.5's one exception, made into a function).
- **`vocabulary`:** `main:src/shared.ts` without its dates and colours. It holds the professions, the activity
  buckets and classes, and `isNeverOnline`.
- ~~**`html-text`:**~~ **Decided 2026-12-13 by the maintainer: `cheerio` stays**, and there is no `html-text`. The
  alternative was MargoMeter's text walker, if it agreed row for row with today's parser on
  `test/fixtures/ladder-aether-p1.html`. It was not measured: the choice is taste. `parseLadderPage` reads the page
  with `cheerio` in `scraper/`, through `attempt` (`AGENTS.md` **E5**).

### 9.3 Limits, from measurements

| Bound | Value | Measured |
|---|---|---|
| `PAGES_MAXIMUM` per world | 2000 | 830 pages, the largest walk on record. The largest population on record is 82 922 (gordion, 2026-06-26). |
| `ROWS_PER_PAGE` | 100 | the ranking's page, `AGENTS.md` **R7** |
| `LEVEL_MAXIMUM` | 500 | the highest level in the data is 500 |
| `WORLDS_MAXIMUM` | 64 | 21 tracked |
| `SNAPSHOTS_MAXIMUM` per world | 1000 | 23 at most |

Past a bound, a walk fails the world, and a rebuild or a page reading fails with the file named. A bound is never a
silent clamp.

## 10. UI: the ui files of `web/`

- It reads readings and writes the document. It throws nothing and asserts nothing; an assertion fails earlier, in
  core.
- **The document belongs to one module**, `web/document.ts`, the successor of `main:web/dom.ts`.
- **Chart.js stays vendored and owns its canvases.**
- **The look is MargoMeter's**, as `DESIGN.md` will state its tokens. Cards take MargoMeter's quiet border (#232b33,
  1.17:1) and stand apart by surface. Controls keep a border of their own that clears 3:1 on every surface (#646e78).
  WCAG 1.4.11 asks 3:1 of components, not of containers. Decided 2026-12-13 by the maintainer. `DESIGN.md` states
  it. The live page on `main` keeps `main:AGENTS.md` §9.7 until the branch replaces it.
- **Every Polish string a player reads lives in a ui file of `web/`**, plus the error copy, the `suspect` reason and the
  profession names, as §9.8 lists them today.

## 11. Building it, bottom-up

Each step merges into the branch with `bun run check` green. Code that has no consumer yet waits for the step that
uses it (`AGENTS.md` **C7**).

1. and 2., together: `src/core/` ranking — `stitchPages`, `parseLadderPage` against `test/fixtures/` (today's parser
   is the reference, row for row), `checkPopulation`, `encodeSnapshotFiles` — and the `libs/` they read (§9). A
   `libs/` module lands in the commit of its first consumer in core, with its tests carried over, as MargoMeter's did
   (`margometer@8bdab707`, "feat(libs,core)"). Copying the whole of `libs/` first would leave code with no consumer
   (`AGENTS.md` **C7**). `src/lib/` cannot move either, because the reference tree imports it until step 9. Decided
   2026-12-13 by the maintainer.
3. `src/ports/` ladder and store, the real ones, each tested against a server or a directory of its own.
4. `src/runtime/walk.ts`, the simulated ladder and store it is tested over, and `tools/scrape.ts`. The simulator
   replays a world walk with injected faults. `scrape:check` is green against the live ranking, run once by hand.
5. Folding: `foldSnapshot`, `foldWorldTrend` and `tools/data-rebuild.ts`. They write `manifest.json` and
   `trends.json` byte for byte as today.
6. The new aggregates (§4.2), once their shape is accepted. Then the guard that ties them to `trends.json`.
7. Core of the page: address, intents, picking snapshots, counting. Old links are tested in their old form.
8. `src/ui/` and the page's runtime: the boards, the bar, the tooltips, then Historia on its two paths, with the
   equivalence test over every snapshot (`AGENTS.md` **C14**).
9. `tools/data-status.ts`, `site:build` and `site:serve`. The workflows switch to the new tasks. The reference tree
   is deleted, and what it answered is kept in `test/transcripts/` (`AGENTS.md`, _The transcripts_).

**The branch may replace `main` when** each of these holds, and the test named beside it is what holds it:
- `data:rebuild` matches `bun run rebuild` byte for byte: `test/tools/data-rebuild.test.ts`, against the committed
  `manifest.json` and `trends.json`, which `main`'s rebuild wrote;
- the parser agrees on the fixture: `test/core/parse-ladder-page.test.ts`, against `test/transcripts/ladder-page.json`;
- the filtered-history equivalence holds over every snapshot: `test/core/fold-history-board.test.ts`, every world,
  and `test/core/fold-history.test.ts` against `test/transcripts/history.json`;
- `scrape:check` is green against the live ranking: by hand, and the date it last was goes in the commit that
  replaces `main`;
- every old link in the test list opens the view it named, or says what it dropped: `test/core/page-address.test.ts`,
  against `test/transcripts/old-links.json`.

## 12. `AGENTS.md` and the companion files

Written on 2026-12-13, after this document was accepted and before step 1. `AGENTS.md` follows MargoMeter's
sections: Authority, Safety, Purity, Assertions, Errors, Ports, Naming, Code, Verification, Git, and a register of
guards. Its verb table (**N2**) has `read`/`write` for a port; `parse`, `encode`, `fold`, `count`, `pick`, `check`
and `apply` for core; `render` for UI; and no `get`. The signatures in §6.2, §8 and §9.3 were renamed to match it.
MargoStat's own rules carry over with their evidence: `main:AGENTS.md` §7.6 became _The ranking_, §9.2 and §9.9
_Data_, §9.6 _The page_, and §5 _Never_.

The companion files are:
- `docs/structure.md`, the map of the tree;
- `CONTEXT.md`, the glossary, from `main:AGENTS.md` §10 and the terms of this document;
- `PRODUCT.md`, what MargoStat is for;
- `NOTICE.md`, covering Margonem's data, the coffee image and Chart.js;
- `DESIGN.md`, the tokens.

## 13. The maintainer's calls

All seven were put back in the first draft (`780c9ff`) and answered on 2026-12-13. They stay here crossed out, with
the answer beside each, so the reason for each choice can be found.

1. ~~**The aggregate's shape (§4.2).**~~ **Decided 2026-12-13, as proposed:** `levels.json` (H + J, 519 KB gzip on
   the first visit to "Wszystkie światy") plus one I file per world (32 to 98 KB).
2. ~~**"Ostatnio online" as the definition of a counted player (§3.2).**~~ **Decided 2026-12-13:** it is, and it
   defaults to 30. The threshold stays on Historia's activity chart.
3. ~~**`dni` off the bucket bounds on "Wszystkie światy".**~~ **Decided 2026-12-13: preset values only there.** The
   tab offers < 24h, 7, 30 and "wszyscy", and says so when a link asks for another value. The alternative was every
   world's whole history. On 2026-12-13 that was about 32 MB gzip, the sum of `data:status`'s whole-history column. It
   unpacks to 147 MB of `.f.json` and 12.8 million rows, about 140 MB as typed arrays, and grows with every round. On
   "Świat" a value like 14 still takes the `.f.json` path of one world, as today.
4. ~~**The profession filter.**~~ **Decided 2026-12-13: it stays in the bar**, as `prof`, read the same in old and
   new links. On "Wszystkie światy" a narrowed filter fetches every world's file (1.46 MB) with the price shown.
5. ~~**Historia as a third sub-tab** of "Świat", or under Profesje.~~ **Decided 2026-12-13: a third sub-tab.**
6. ~~**Errors returned beside the value (T1)**~~ **Decided 2026-12-13: returned, `T | SomeError`**, branded subclasses
   with a `code`, never thrown.
7. ~~**Card borders (§10)**~~ **Decided 2026-12-13: MargoMeter's quiet border** for cards; controls keep 3:1.
