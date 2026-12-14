# Structure

The tree, one row per file, and one per directory for `public/worlds/`, `test/fixtures/`, `test/transcripts/` and
`design/`. What a file is for is its own docblock's to say (`AGENTS.md` **C4**). A row here is the way to it, and a file
joins this map in the commit that creates it. The rules are `AGENTS.md`'s. This map stands apart from them because a
session reads the rules every time, and the map only when a file comes or goes.

A hand-kept tree went stale once already: `main:AGENTS.md` §8 was removed for it on 2026-08-28
(`docs/2026-08-28-simplification.md`). This one gets its guard in step 1 of design §11, when there is a new tree to
hold.

## The root

| Path | For |
| --- | --- |
| `.github/FUNDING.yml` | the Sponsor button GitHub shows: the author's Buy Me a Coffee |
| `.github/workflows/ci.yml` | the gate and `site:build`, on a push and a pull request |
| `.github/workflows/deploy.yml` | the gate, then `data:rebuild` and `site:build`, and `dist/site/` laid over `public/` published to Pages, on a push to `main` |
| `.gitignore` | what git never carries: `dist/`, the level files `data:rebuild` writes, logs, installs |
| `AGENTS.md` | the rules every change binds to, and the register of the guards that hold them |
| `CLAUDE.md` | points Claude Code at `AGENTS.md` |
| `CONTEXT.md` | the canonical terms, what each field of the data means, and the spellings each term forbids |
| `DESIGN.md` | the page's look: its tokens and the rules they satisfy |
| `LICENSE` | the MIT licence, covering the code only |
| `NOTICE.md` | what in this repository and on its page is somebody else's, and on what basis |
| `PRODUCT.md` | what MargoStat is for, and what it never does |
| `README.md` | the manual, for a human |
| `bun.lockb` | the lock of the packages `package.json` names |
| `package.json` | the tasks (`check` is the gate), the one runtime dependency and the development ones |
| `tsconfig.json` | the compiler's settings, its strict flags (**C16**) and the `@/` root (**C5**) |

## `docs/`

| Path | For |
| --- | --- |
| `docs/README.md` | the index of the dated notes below, with what each one found |
| `docs/design.md` | the rewrite's architecture: layers, ports, types, process, failure map, formats, bounds, build order |
| `docs/structure.md` | this map |
| `docs/2026-08-01-audit.md` | audit 1: whether the data is real, what was broken, deleted, missing |
| `docs/2026-08-01-audit-2.md` | audit 2: what held after the fixes, the debt ahead, the charId seam |
| `docs/2026-08-01-size-budget.md` | how many rounds fit under the Pages limit, and what to do when they run out |
| `docs/2026-08-04-audit-3.md` | audit 3: the bugs the tests did not catch, and a DOM stub gentler than a browser |
| `docs/2026-08-04-spec-filter-bar.md` | the spec for the pinned filter bar |
| `docs/2026-08-04-spec-trends.md` | the spec for one world's history, `trends.json`, and the traps in "last online" |
| `docs/2026-08-04-spec-world-view.md` | the spec for one view per world, filtering the whole history on the client |
| `docs/2026-08-05-audit-ui-ux.md` | audit 4, the interface: border contrast, chips clipped to 0 px, lost focus |
| `docs/2026-08-26-spec-history-budget.md` | a filtered history's ceiling in bytes, superseded but for the time axis |
| `docs/2026-08-27-page-boundary-overlap.md` | why a walk fetched rows twice and missed others, and why `charId` can tell |
| `docs/2026-08-27-spec-rewrite.md` | the August rewrite: rules with scopes, the value readers, two error hierarchies |
| `docs/2026-08-28-history-without-a-budget.md` | the transfer ceiling removed, and the price put in the status line |
| `docs/2026-08-28-simplification.md` | four cuts: the rulebook, the build step, `happy-dom`, the view split |
| `docs/2026-09-16-activity-default.md` | why "Ostatnio online" opens at 30 days, and what a first visit then costs |
| `docs/2026-09-16-redesign-rail.md` | the world view redrawn around a permanent rail |
| `docs/2026-12-13-plan-links-and-rewrite.md` | the plan from the author's links to this rewrite, and the calls the mockups left |

## `design/`

| Path | For |
| --- | --- |
| `design/2026-12-13-redesign/` | the mockups of 2026-12-13, the boards this rewrite draws; its `README.md` says what each one settled |
| `design/2026-12-13-redesign/gen/` | the level picker's generator, pasted into each board; the reference for its behaviour |
| `design/2026-12-13-redesign/local-preview/` | the shell the boards were shown in, outside the canvas |

## `libs/`

The bottom layer: it knows nothing of the ranking, the scraper or the document (design §9).

| Path | For |
| --- | --- |
| `libs/assert.ts` | `assert` and `assertDefined`, and `AssertionFailure` outside both error hierarchies |
| `libs/byte-size.ts` | the binary size ladder, `1024` and its powers, spelled once (**C12**) |
| `libs/errors.ts` | `Caught` and `attempt`, the one broad catch (**E4**) |
| `libs/json-text.ts` | JSON read and written, and what `JSON.parse` and `JSON.stringify` invent (**C12**) |
| `libs/number-text.ts` | numbers read out of text and written back, and what `Number()` invents (**C12**) |
| `libs/text-order.ts` | text ordered by code unit, never by locale (**C12**) |
| `libs/timestamp.ts` | times read out of text, and the `NaN` `Date.parse` answers (**C12**) |
| `libs/vocabulary.ts` | the closed sets the data is counted in: the professions, the activity buckets (**U9**) and the classes the level files fold them into |

## `src/core/`

Pure: no clock, no disk, no network, no `async` (design §8).

| Path | For |
| --- | --- |
| `src/core/apply-intent.ts` | a gesture's intent and the view state it leaves (design §5.2) |
| `src/core/calculate-backoff.ts` | how long a walk waits before it asks for a page again (**R1**–**R3**) |
| `src/core/check-population.ts` | the population guard: a drop past the threshold, and the sentence the page shows (**R8**) |
| `src/core/check-rejected-rows.ts` | whether a page rejected so many rows that the markup changed (**R4**) |
| `src/core/encode-manifest.ts` | `manifest.json`'s text: every world's snapshots, ordered by when each walk began |
| `src/core/encode-snapshot-files.ts` | a stitched walk written as the snapshot pair's text and its id, schema 3, and their file names read back (**D7**) |
| `src/core/fold-all-worlds.ts` | "Wszystkie światy": every world against its comparison, ranked, the sums over the common day, and each world as an index over time, from `levels.json` or every world's own file |
| `src/core/fold-world-levels.ts` | "Świat → Poziomy": the range level by level against the comparison and the first snapshot, the professions of the range or of one level, every named range counted, and Otchłań's opponents |
| `src/core/fold-world-professions.ts` | "Świat → Profesje": each profession's count, change and share against the comparison, the shares over time, and the new characters since the previous snapshot, from `levels/<world>.json` |
| `src/core/fold-comparison.ts` | a count against its comparison, per week over the real time, and the professions' shares |
| `src/core/fold-history.ts` | Historia: the counts over time on the default and the filtered paths, the thresholds, the change table and the summary |
| `src/core/fold-history-board.ts` | "Świat → Historia": the path the bar's filter takes (`trends.json`, the world file, the filter files), the points on the aggregate's axis, the threshold still worth drawing, the change table, the summary, and what the filter files still on their way cost |
| `src/core/fold-level-bar.ts` | the sticky bar's readings: the days a snapshot stands on, the board's top level and its histogram of counted players per level |
| `src/core/fold-levels.ts` | a world's snapshots folded by level, profession and class into its level file and its part of `levels.json`, held to its trend |
| `src/core/fold-trends.ts` | a snapshot folded into a summary, a world's summaries into its trend, and `trends.json`'s text |
| `src/core/format-data-status.ts` | what `data:status` prints, laid out from the measurements, in the words `main`'s `bun run data:status` printed |
| `src/core/ladder-bounds.ts` | the ranking's page size, the longest walk and the never-online days, apart from the parser, so the page bundles no `cheerio` |
| `src/core/margostat-error.ts` | the base of the page's failures, and their codes (**E3**) |
| `src/core/margostat-tool-error.ts` | the base of the scraper's and the tools' failures, and their codes (**E3**) |
| `src/core/page-address.ts` | the page's address read into a view state and written back, and an old link translated (design §3.3) |
| `src/core/page-files.ts` | the files the page reads, the path of each, and which of them a view needs, every world's own among them where a split by profession asks (design §5.1, §4.2) |
| `src/core/parse-count-series.ts` | the aggregates' columns: series of counts, one per snapshot, nested by a closed set |
| `src/core/parse-filter-file.ts` | a published filter file read whole, or not at all, and the failure that stops the rebuild |
| `src/core/parse-ladder-page.ts` | one page of the ranking read into rows and rejected rows |
| `src/core/parse-level-files.ts` | `levels.json` and `levels/<world>.json` read by the page, and the game's level cap |
| `src/core/parse-manifest.ts` | `manifest.json` read by the page, its paths only in the form the rebuild writes, and when each snapshot a level file names began |
| `src/core/parse-names-file.ts` | a published names file read for its count and its `charId`, and never its names |
| `src/core/parse-retry-after.ts` | the ranking's `Retry-After`, seconds or an HTTP-date, in milliseconds |
| `src/core/parse-scrape-command.ts` | the scraper's command line, and every spelling it accepts |
| `src/core/parse-snapshot-count.ts` | the count a published filter file says it holds, for the population guard |
| `src/core/parse-trends.ts` | `trends.json` read by the page: every column as long as its world's snapshots |
| `src/core/pick-snapshot.ts` | the snapshot for a day, its comparison, and the day most worlds stand on |
| `src/core/stitch-pages.ts` | the pages of one walk stitched into one list |
| `src/core/tally-levels.ts` | the boards' counts summed out of the level files under a preset of "Ostatnio online" |
| `src/core/tracked-worlds.ts` | the worlds a round walks when none is named, and the bound on them |
| `src/core/view-state.ts` | what the page shows, as one record, and its defaults |
| `src/core/world-name.ts` | what a world's name may be, before it reaches an address or a path |

## `src/ports/`

What this program does not control, behind an interface (design §7). Asynchronous, and the only place `settle` is.

| Path | For |
| --- | --- |
| `src/ports/clock.ts` | now, as a port, so a test can fix it |
| `src/ports/console.ts` | the terminal, as a port; the real one is built in a tool's `import.meta.main` |
| `src/ports/file-system.ts` | what the disk ports share: their failures, and a text written atomically (**D4**) |
| `src/ports/ladder.ts` | the ranking: one request for one page, and what can fail about it |
| `src/ports/published-file.ts` | the published files from the browser: one read for one path, and what can fail about it |
| `src/ports/page-bundle.ts` | the page's bundle, `bun build` over the browser entry, and where the site is built |
| `src/ports/public-directory.ts` | `public/` on disk for the rebuild: the worlds and their files read, the aggregates and `levels/` written |
| `src/ports/simulated-ladder.ts` | the ranking replayed from a script, and pages built from the captured one |
| `src/ports/simulated-published-file.ts` | the published files from a table, each read counted and held until released, all at once or a round at a time (**U12**) |
| `src/ports/simulated-snapshot-store.ts` | `public/worlds/` in memory, with a write that can be cut off (**D4**) |
| `src/ports/simulated-time.ts` | a clock and a timer that move together and never sleep |
| `src/ports/settle.ts` | the asynchronous twin of `attempt`, the other broad catch (**E4**) |
| `src/ports/snapshot-store.ts` | `public/worlds/` on disk: the latest count, and a pair written atomically (**D4**) |
| `src/ports/timer.ts` | waiting, as a port |

## `src/runtime/`

Where the ports and core meet, and where state changes, top-down (design T6).

| Path | For |
| --- | --- |
| `src/runtime/failure-fates.ts` | what happens next after each failure the scraper can meet (**E7**) |
| `src/runtime/page-failure-fates.ts` | what happens next after each failure the page can meet (**E7**) |
| `src/runtime/browser-page.ts` | the page in a browser: its io built from the window, Chart.js read off it, and the page started |
| `src/runtime/page.ts` | the page: its state, the files it reads once each, and the one frame that draws it (design §5) |
| `src/runtime/walk.ts` | the walk of one world, page by page, into one snapshot pair (design §6.2) |

## `src/ui/`

The document and nothing else: it writes what core counted and reads a gesture back (design §10). It asserts nothing
(**A9**), and every Polish string a player reads is here (**L2**).

| Path | For |
| --- | --- |
| `src/ui/all-worlds-board.ts` | "Wszystkie światy" drawn: the summary, the ranked table and its marks, the chart of every world over time in each world's hue, drawing what the table is ordered by, and the professions; the worlds a click put on the chart, and what each ranking is ordered by |
| `src/ui/board-status.ts` | what stands in a board's place: the wait, and a marker saying what could not be drawn (**U2**) |
| `src/ui/chart-layout.ts` | the geometry the boards' SVG charts share: a value axis in round steps, and the names right of a plot pushed apart |
| `src/ui/count-text.ts` | counts, changes and percentages as a Polish reader writes them, and a count of worlds with its plural |
| `src/ui/counted-words.ts` | the words a board uses to say who it counts, and each profession's colour letter |
| `src/ui/histogram-tip.ts` | the tooltip of one level of the bar's histogram: its share of every level, its professions, and its share of each named range it falls in |
| `src/ui/document.ts` | the only module that touches the document: it writes the boards, the tabs and the bar, paints a drag, and reads a gesture as an intent |
| `src/ui/index.html` | the page's markup, every element `document.ts` writes into |
| `src/ui/markup.ts` | markup composed as text, every value escaped on the way in |
| `src/ui/named-ranges.ts` | the game's named level ranges the bar offers, each group with its source and the date it was read |
| `src/ui/profession-bars.ts` | the professions as three rankings of bars side by side, by size (the comparison a mark), by growth in percent and in players: every board that shows professions draws them with it |
| `src/ui/page.css` | the page's look, its `:root` exactly `DESIGN.md`'s tokens |
| `src/ui/ranking-order.ts` | what a ranking is ordered by (size, growth in percent, growth in players), the switch over the table of worlds and its chart, and a growth drawn either side of zero |
| `src/ui/sticky-bar.ts` | the sticky bar's words and shapes: the range's title and fields, the histogram, the days, "Ostatnio online", and what an old link lost |
| `src/ui/history-board.ts` | "Świat → Historia" drawn: the summary, the threshold picker, the status line of the filtered path, the change table, and what each of the three charts shows |
| `src/ui/world-levels-board.ts` | "Świat → Poziomy" drawn: the named ranges and Otchłań, the tiles, the bars, the professions, and every named range in one table; the board's own focus and Otchłań level |
| `src/ui/world-professions-board.ts` | "Świat → Profesje" drawn: the bars of gains and losses, the share chart and the new characters |

## `tools/`

Each a `run(arguments, io)` answering an exit code (**E12**).

| Path | For |
| --- | --- |
| `tools/data-status.ts` | `data:status`: the worlds, snapshots, artefact, a filtered history's price and the rows fetched twice, measured now |
| `tools/data-rebuild.ts` | every snapshot pair folded into `manifest.json`, `trends.json` and the level files; a file it cannot read stops it |
| `tools/scrape.ts` | a round: every world named or tracked, walked in turn, or checked with `--check` |
| `tools/site-build.ts` | `site:build`: the page's markup, stylesheet and bundle, put together in `dist/site/` |
| `tools/site-serve.ts` | `site:serve`: `dist/site/` laid over `public/`, served locally |

## `public/`

The data Pages serves, with `dist/site/` laid over it by `deploy.yml`. Everything in it but `levels.json` and `levels/`,
which `data:rebuild` writes, is committed.

| Path | For |
| --- | --- |
| `public/.nojekyll` | tells Pages to serve the directory as it is |
| `public/404.html` | the page Pages answers for a path it does not hold |
| `public/trends.html` | the old history page's address, forwarding its query string to `index.html`, where design §3.3 translates it |
| `public/manifest.json` | the manifest: every world's snapshots and when each began (`CONTEXT.md`) |
| `public/trends.json` | the aggregate: every world's history, one row per snapshot |
| `public/vendor/chart.umd.min.js` | Chart.js, vendored (`NOTICE.md`) |
| `public/vendor/LICENSE.chartjs` | Chart.js's licence |
| `public/vendor/bmc-button.png` | Buy Me a Coffee's button, vendored (`NOTICE.md`) |
| `public/worlds/` | the snapshots, one directory per world: evidence, never edited (**D1**) |

## `test/`

| Path | For |
| --- | --- |
| `test/fixtures/` | a captured ranking page and a snapshot in an old schema: evidence, never edited (**D1**) |
| `test/libs/` | the tests of `libs/`, one file per module |
| `test/core/` | the tests of `src/core/`, one file per module, against `test/transcripts/` where `main`'s code computed the same |
| `test/core/rows-digest.ts` | which rows a filter admits, as a count and a digest, the shape a transcript holds them in |
| `test/core/published-world.ts` | one world's published snapshots folded as the rebuild folds them, for the tests that need real level files |
| `test/runtime/` | the tests of `src/runtime/`: a walk replayed over the simulated ladder and store, the page driven over `happy-dom` |
| `test/ui/` | the tests of `src/ui/`, and the guard holding `page.css` to `DESIGN.md`'s tokens and contrast figures |
| `test/tools/data-status.test.ts` | the report over `public/` as it stands, and what it refuses |
| `test/tools/data-rebuild.test.ts` | the rebuild, byte for byte against the committed aggregates, and over crafted directories |
| `test/tools/language.test.ts` | the guard of `AGENTS.md` **L1**–**L2**: the files allowed to speak Polish, in both directions |
| `test/tools/scrape.test.ts` | the round, replayed over the simulated ladder and store |
| `test/tools/site-build.test.ts` | the site built for real into a temporary directory, no package in the bundle, and what the build refuses |
| `test/tools/site-serve.test.ts` | the page laid over the data, a path that leaves them, and the command line |
| `test/tools/source-text.ts` | a source file split into its comments, strings and regular expressions, for the language guard |
| `test/transcripts/` | what `main`'s code answered, transcribed on 2026-12-14 before it was deleted: the expectation, never edited (**W8**, **D1**) |
| `test/ports/` | the tests of `src/ports/`, against a local server and a temp directory, and read-only over `public/worlds/` |
