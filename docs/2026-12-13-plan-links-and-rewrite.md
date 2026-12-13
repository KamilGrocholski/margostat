# 2026-12-13: the plan, from links on the live page to the rewrite

Written when the design round of 2026-12-13 closed, at `main` = `e2ee79e` (scrape 2026-12-13). The maintainer chose
the mockups in [`../design/2026-12-13-redesign/`](../design/2026-12-13-redesign/README.md). This note says what
comes next, in order, so a session starting cold can pick it up.

**Read first:**
1. `AGENTS.md`;
2. this note;
3. the design README;
4. from MargoMeter: `~/Projects/margometer/AGENTS.md` and `docs/design.md`. This is the style the rewrite follows:
   TigerStyle, Carmack's inlining and purity, Mat Ryer's testable `run`.

The canvas is at <https://claude.ai/artifact/QmQvgU2CBtYdmA2WJjBMcr>.

## What the mockups settled

The round-2 boards are what holds. Their README records the reasons.

- **Two tabs.** "Wszystkie światy" holds every world, a chart to compare them, and the professions across all of
  them. "Świat" has two sub-tabs, Profesje and Poziomy.
- **One sticky bar** above every tab carries three things:
  - the level range: typed, dragged on a histogram, or picked from a list of named maps (kolosy, tytani, Krwawe
    Łaźnie, kopalnie, Elity II);
  - **Stan z dnia**, the day the page shows;
  - **Porównaj z**: the previous snapshot, about 30 days back, the first snapshot, or a chosen day.

  All of it goes into the address: `#route?od=&do=&na=&wobec=`. Defaults are left out.
- **"Active" means seen within 30 days**: `days !== null && days <= 30`. Every board counts only that.
- **Tooltips follow the live dashboard.** Each has a heading, one coloured row per series and a total under a rule.
  They are written straight into the document, so hovering redraws nothing.
- **MargoMeter's look** (`margometer@f23bc5a2`). Native controls are kept and styled. The level fields are
  `type="text" inputmode="numeric"`, not `number`.
- **⚠ One open conflict with §9.7.** Cards take MargoMeter's quiet border, `#232b33`, below the 3:1 that §9.7 asks of
  cards. The new `AGENTS.md` decides this. Until it does, the live page keeps §9.7.

## What the mockups leave open

These are the maintainer's calls, `[ASK]`, and none is decided by default:

**All four were answered on 2026-12-13.** The answers sit under each call.

1. **The filters the live page has and the mockups dropped:** honor, last online, the activity threshold, the scale.
   These either come back in the bar or go. Removing one changes what a shared link means.
   - **Decided 2026-12-13: the activity threshold stays.** This is the live page's "Próg aktywności"
     (`thresholdSelect`, `ACTIVITY_THRESHOLDS` in `web/history.ts`). The mockups fix "active" at ≤ 30 days, so
     `docs/design.md` has to say how a threshold chosen in the bar reaches the boards: one shared setting, or the
     history charts only.
   - **Decided 2026-12-13: last online stays as a filter** (today's "Ostatnio online", `onlineValue`/`onlinePreset`,
     any number of days, or "all").
   - **Decided 2026-12-13: honor goes.** An old link carrying `minHonor`/`maxHonor` opens without that filter and
     says so on the page. It is never silently read as something else (call 3).
   - **Decided 2026-12-13: the scale goes.** Charts show counts only. An old link carrying `udzial=1` opens with
     counts and says so on the page (call 3).
2. **The live page's history charts:** population, activity buckets, the change table. These either find a place
   in "Świat" or go.
   - **Decided 2026-12-13: they stay, in "Świat".** All three come along: population, activity buckets and the
     change table. They keep today's two paths (§9.6): `trends.json` at the default filter, and every `.f.json` of
     the world once the filter moves. `docs/design.md` places them beside Profesje and Poziomy, either as a third
     sub-tab or below the two. It also says how "Stan z dnia" and "Porównaj z" mark the range a history covers.
3. **`trends.html` and its `prog`/`udzial` links** are a contract with links people already shared (§9.8). They must
   keep resolving, whatever replaces the page behind them.
   - **Decided 2026-12-13: they keep working.** Today `trends.html` forwards its query string whole to
     `index.html`, and `web/history.ts` reads `world`, `date`, `prog` and `udzial` there. The new page keeps its
     state in the hash (`#route?od=&do=&na=&wobec=`), so `docs/design.md` names one function. It translates an
     old query string, from `trends.html` or `index.html` (`minLevel`/…/`prof`), into the new state once on load,
     and then rewrites the address. Tests are written against links in the old form.
   - It follows from this: `prog` lands on the activity threshold, which stays (call 1). `udzial=1` and
     `minHonor`/`maxHonor` name things that went (call 1), so the page opens without them and says so. A
     parameter is never silently read as something else.
4. **The data the mockups need is not published today.** This changes the data contract, so it is `[ASK]`. Below.
   - **Decided 2026-12-13: the maintainer agrees to a new published aggregate** for the boards. This includes what
     it adds to every round under §9.9. The shape is not chosen yet: one file or one per world, and its columns.
     `docs/design.md` measures the candidates over `public/worlds/` and puts the choice back for review. The
     existing contract (`SNAPSHOT_SCHEMA` 3, the `.f.json`/`.n.json` pair, `trends.json`) stays as step 4 of
     Phase 2 says, and the new file is an addition beside it.

### The data the boards read, measured 2026-12-13 over `public/worlds/` at `e2ee79e`

| Board needs | Today | Size if published |
|---|---|---|
| Active per level per profession, every snapshot, every world. This is the all-worlds tab at any day and level range. | Nowhere. `trends.json` has no levels. | 1 832 972 B raw, **498 022 B gzip**, all worlds, all snapshots (base-36, comma-separated, a column per level) |
| The same, one world: the Profesje and Poziomy tabs | Computable from that world's `.f.json` files, but that means the whole history (up to 2.1 MB gzip for the priciest world, §9.6) | aether alone: 88 165 B raw |
| New characters since the previous snapshot, per level per profession | Only by joining `.n.json` on `charId`. The dashboard never fetches `.n.json`, because it holds personal data (§9.2). | Computed at scrape time into the aggregate. There are none before 2026-08-16, because older snapshots have no `charId`. |

The question for `docs/design.md` is one aggregate file or one file per world, and what each round adds to the
Pages budget (§9.9: measure it, never estimate it). A count of new characters can also hold characters the previous
walk missed (§7.6), so the page writes it as "około".

## Phase 1b: the author's links on the live page

This is a small change on `main`, in today's code. It closes "Add MargoMeter link" in `TODO.md`.

**Done 2026-12-13 in `b94cb93`.** The links sit at the foot of the rail.

1. **`public/vendor/bmc-button.png`.** Copy `~/Projects/margometer/tools/buy-me-a-coffee.png` (545×153, Buy Me a
   Coffee's own image). It sits under `vendor/` for the same reason Chart.js does (§5).
2. **`public/index.html`**, static markup, no JS:
   - **GitHub:** the Octicons mark, copied from MargoMeter's `GITHUB_MARK` (`tools/preview-page.ts:242`), with the
     text "Kod źródłowy", linking to `https://github.com/KamilGrocholski/chary`.
   - **Coffee:** the button image, drawn at 145×40, linking to `https://www.buymeacoffee.com/KamilGrocholski`.
   - **MargoMeter:** "Też ode mnie: **MargoMeter** — licznik obrażeń do Margonem.", linking to
     `https://kamilgrocholski.github.io/margometer/`.

   The mockups put the links in the top bar on the right and, on a phone, in the footer. Today's page has a rail
   rather than a top bar, so the foot of the rail is the nearest place.
3. **`.github/FUNDING.yml`:** `buy_me_a_coffee: kamilgrocholski`, as in MargoMeter.
4. **`README.md`:** one line saying the image is vendored and whose it is.
5. **A test in `test/dashboard.test.ts`** checks two things:
   - the three `href`s point where they should;
   - no `src` or stylesheet starts with `http`, which is the §5 promise.

   To prove it can fail (§3), point the button at `cdn.buymeacoffee.com` and watch it go red.
6. **`bun run check`**, then report. Committing is `[ASK]`.

## Phase 2: the rewrite, on `rewrite/2026-12`

`main` keeps scraping and publishing throughout. The documents come first, and the maintainer reviews them before
any code is written.

**Plan top-down, write code bottom-up** (the maintainer, 2026-12-13). `docs/design.md` starts from what a player
sees and descends to the signatures in `libs/`. The code is written the other way, in the order of step 3 below, and
each layer is green before the next starts. The style is TigerBeetle, Carmack and Mat Ryer together, as in MargoMeter.

1. **`docs/design.md`**, in the shape of MargoMeter's:
   - interfaces, signatures, process;
   - its §1 measures today's tree at the branch point;
   - the open questions above get answered here, or are put back to the maintainer.
2. **`AGENTS.md`**, rewritten in MargoMeter's sections:
   - Authority, Safety, Purity;
   - assertions that stay on in the shipped build;
   - errors returned beside the value, with one `attempt` as the only broad catch;
   - a port only where there are two implementations;
   - naming, a verb table, verification, git, and a guard register.

   MargoStat's own rules carry over with their evidence: §7.6 (the ranking), §9.2 (data), §9.6 (dashboard), §9.9
   (budget) and §5 (never). New companion files: `docs/structure.md`, `CONTEXT.md` (the glossary, from §10),
   `PRODUCT.md`, `NOTICE.md` (Margonem's data, the coffee image, Chart.js) and `DESIGN.md` (the tokens from the
   mockups).
3. **The tree, in this order:**
   - **`libs/`**: errors, json-text, number-text, timestamp, text-order, byte-size, vocabulary, html-text.
     MargoMeter's text walker could replace `cheerio`. That only happens if the new parser agrees row for row with
     the old one on `test/fixtures/ladder-aether-p1.html`.
   - **`src/core/`**, pure: reading a ranking row, stitching pages, the population guard, the snapshot summary and
     buckets, folding the trends, the filter predicate and history, and the per-level aggregates the boards need.
   - **`src/ports/`**: the ranking over HTTP (`Retry-After` may only lengthen a pause), the atomic snapshot store,
     the clock, the console, and the browser's fetch of published files.
   - **`src/runtime/`**: the walk of one world, a round, and the dashboard's state. It is built by `init` and holds
     no module state.
   - **`src/ui/`**: the round-2 boards made real. `gen/picker.py` and each board's `renderVals` are the reference
     for behaviour. It renders once per frame, and the DOM lives in one module.
   - **`tools/`**: each exports `run(arguments, io) → exit code` and answers `--help`. The tasks are `scrape`,
     `scrape:check`, `data:rebuild`, `data:status`, `site:build`, `site:serve`.
   - **The runtime stays Bun.** On 2026-12-13 the maintainer weighed Deno (for `@std/async`, `@std/assert`,
     `@std/cli`) and kept Bun. The rewrite is a restructuring, not a change of runtime: `package.json`, `bun test`,
     `bun build` and the workflows stay as they are.
4. **Unchanged** unless the maintainer says otherwise:
   - `SNAPSHOT_SCHEMA` 3, the `.f.json`/`.n.json` pair, `trends.json`, the `prog`/`udzial` query string;
   - every file under `public/worlds/` and `test/fixtures/`. Even a `git mv` of a fixture is `[ASK]`.
5. **The branch may replace `main` when all of these hold:**
   - over the same `public/worlds/`, `data:rebuild` writes `manifest.json` and `trends.json` byte for byte as
     `bun run rebuild` does;
   - the parser agrees on the fixture;
   - the filtered-history equivalence test passes over every snapshot;
   - `scrape:check` is green against the live ranking.

## Not done in the design round, and why

- **No source changed.** The gate (`bun run check`) was run once, when this note was added, and passed.
- **The round-1 boards** (`Teraz`, `Main`, `Kierunek-A/B`) are kept in the repository, and marked superseded on the
  canvas rather than deleted. They are history, and untracked files cannot be brought back once deleted.
