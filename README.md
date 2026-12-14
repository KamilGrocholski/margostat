# MargoStat

Player statistics for [Margonem](https://www.margonem.pl) — a scraper for the world rankings plus an interactive dashboard hosted on **GitHub Pages**.

**🔗 Live: https://kamilgrocholski.github.io/chary/**

The scraper periodically fetches the player rankings of every tracked world, writes snapshots to static JSON files, and a lightweight dashboard (no backend, just HTML + Chart.js) lets you browse and filter them.

> **Working on this with an AI agent?** Start with [`AGENTS.md`](AGENTS.md) — one file with
> the whole map of the project, the data format, the traps and the reasoning behind decisions.

---

## How it works

```
margonem.pl/ladder  ──scrape──►  public/worlds/<world>/<ts>.f.json   (level/profession/honor/days)
                                 public/worlds/<world>/<ts>.n.json   (nicknames + charId)
                                          │
                                    data:rebuild
                                          │
          ┌───────────────────────┬───────┴───────────────┬─────────────────────────────┐
          ▼                       ▼                       ▼                             ▼
  public/manifest.json    public/trends.json     public/levels.json     public/levels/<world>.json
          │                       │                       │                             │
          └───────────────────────┴───────────┬───────────┴─────────────────────────────┘
                                              ▼
                                   the page (index.html)
                      Wszystkie światy · Świat → Profesje / Poziomy / Historia
```

- **The scraper** (`tools/scrape.ts`) walks the ranking pages of each world, stitches them (a character the live
  list pushed onto the next page is kept once) and writes a snapshot as two files sharing one row order.
- **The rebuild** (`tools/data-rebuild.ts`) folds every snapshot into the manifest, the history aggregate and the
  level files. It runs as its own task, never inside a round.
- **The page** (`web/`, entered through `web/browser-page.ts`) reads only what `public/` holds. It has
  two tabs: **Wszystkie światy**, every world against its own comparison, and **Świat**, one world's professions,
  levels and history. A sticky bar holds the one filter every board counts under.
- **The logic** (every file `docs/structure.md` marks core) does the parsing, folding, picking and counting, with
  no I/O and nothing asynchronous, so it is tested without a browser or a network.

The whole site is static: there is no application server, which makes it a perfect fit for Pages. `site:build`
bundles the page into `dist/site/`, and `deploy.yml` lays it over `public/`. The level files are folded in CI by
`data:rebuild` and are not committed. Everything else under `public/` is committed.

What each board reads, and why it costs what it costs, is [`docs/design.md`](docs/design.md) §3 and §4. In short:
the default filter reads the aggregates alone, and a filter between the presets fetches that world's `.f.json`
files, with the price shown while they load. `bun run data:status` measures what the artefact and a filtered
history weigh today.

> **A caveat about the "last online" metric.** The scrape is run by hand, at different hours on different weekdays,
> and one round takes over an hour. The "< 24h" threshold swings with the hour of the round. For judging a trend, the
> "≤ 7 days" and "≤ 30 days" thresholds are more reliable. Details:
> [`docs/2026-08-04-spec-trends.md`](docs/2026-08-04-spec-trends.md).

## Requirements

- [Bun](https://bun.sh)

```bash
bun install
```

## Scraping

The tracked worlds are `TRACKED_WORLDS` in `shared/tracked-worlds.ts`. Adding or removing one is the maintainer's
call: one that leaves stops being scraped, and one that joins starts a history that cannot be backfilled.

```bash
# Check whether the parser copes with the current markup (reads the first two pages of each world, writes nothing)
bun run scrape:check

# Every tracked world
bun run scrape

# Chosen worlds (comma-separated, no spaces)
bun run scrape aether,tempest,classic

# With a custom interval between requests (ms, 1000 by default, 250 minimum)
bun run scrape aether 2000

# Then fold the new snapshots into manifest.json and trends.json
bun run data:rebuild
```

The data lands in `public/worlds/<world>/<timestamp>.f.json` and `.n.json`. Every tool answers `--help`.

> **Before launching a full scrape, run `bun run scrape:check`.** Margonem can change the ranking table's layout,
> and a dry run detects that in a minute instead of after an hour of fetching. It reads two pages of each world, not
> one, because pagination is only exercised above page 1.

### Resilience

- Retrying is **per page**, with exponential backoff from 5 s, and `Retry-After` may lengthen a pause but never
  shorten it. A failed page does not rewind a whole world to the start.
- Individual faulty rows are skipped and counted (`skippedRows` in the snapshot). Only crossing 1% of the rows on a
  page aborts the world: that is a signal the markup has changed.
- A world that could not be fetched does not abort the round, but the process exits with **code 1** and names it.
- A snapshot whose population dropped sharply against the previous one is written and flagged `suspect`, and the
  page marks it.

## The snapshot format

The current schema (`schema: 3`) is two files sharing **one row order** — row *i* corresponds to rank *i+1*, so the rank is never stored anywhere, and the two files together reconstruct the snapshot 1:1 without duplicating anything.

`<ts>.f.json` — columnar, everything filtering needs:

```json
{ "kind": "filter", "count": 39037,
  "level": [378, 359, ...], "profession": [4, 3, ...],
  "honor": [8749, 4715, ...], "days": [0, 0, 30, null, ...] }
```

`<ts>.n.json` — the player's identity:

```json
{ "kind": "names", "count": 39037,
  "name": ["essobe", ...], "charId": [729, ...] }
```

- `days` — `0` for "Mniej niż 24h temu", `N` for "N dni temu", `null` for an account that has never been online (the ranking then shows ~20655 days, i.e. a date in 1969).
- `honor` — can be **negative** (the lowest observed: −35), which is why the honor filter fields have no lower bound.
- `charId` — the stable character ID from the profile link, immune to nickname changes. Absent from snapshots migrated from the pre-August-2026 format.

## Data maintenance

```bash
bun run data:rebuild   # the manifest, trends.json and the level files, folded from every snapshot
bun run data:status    # what public/ holds: snapshots, sizes in gzip, and the room left under the Pages limit
```

The rebuild is safe to run repeatedly. A snapshot file it cannot read stops it with the file named, and nothing is
written.

## Front-end dependencies

Chart.js is vendored in `public/vendor/chart.umd.min.js` (version **4.4.7**), so the page does not depend on a CDN loaded without SRI and works offline. To update:

```bash
curl -sL https://cdn.jsdelivr.net/npm/chart.js@<version>/dist/chart.umd.min.js -o public/vendor/chart.umd.min.js
```

After swapping it, update the version number here and in `NOTICE.md`.

## Tests

```bash
bun run check       # typecheck, then every test: the gate, and what CI runs
bun run typecheck
```

The parser is tested against a captured ranking page in `test/fixtures/`. Where `main`'s code computed the same
answer, the new code is tested against what it answered, recorded in `test/transcripts/`.

## Building and previewing the page

```bash
bun run site:build   # web/'s markup and stylesheet, and the browser bundle → dist/site/
bun run site:serve   # dist/site/ served over public/, at http://localhost:3001
bun run data:rebuild # once, so that the level files exist locally
```

`bun build` ships inside Bun, so this adds no dependency. `dist/` is gitignored.

## Deploying (GitHub Pages)

The site deploys itself, so pushing the data to `main` is enough:

```bash
bun run data:rebuild
git add public/
git commit -m "scrape: $(date +%Y-%m-%d)"
git push
```

The [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) workflow runs the gate, then `data:rebuild` and
`site:build`, lays `dist/site/` over `public/` and publishes the result to GitHub Pages. It can also be run by hand
from the **Actions** tab (`workflow_dispatch`).

> **A caveat about size.** A published site on GitHub Pages has a hard 1 GB limit, and every round adds to `public/`.
> Run `bun run data:status` for where the artefact stands today. The figure is measured rather than written down here,
> because a written one goes stale on the next round. The calculation and what to do once the headroom runs out:
> [`docs/2026-08-01-size-budget.md`](docs/2026-08-01-size-budget.md).

## Project structure

One row per file, with its layer, is [`docs/structure.md`](docs/structure.md). Which directory and which layer may
import which is `AGENTS.md` **C6**.

```
lib/           # universal, nothing of Margonem: assert, errors, the only way to read a number, a date or JSON
lib/ports/     # the ports every side shares: the clock, the timer, the terminal, settle
shared/        # Margonem and the data contract: professions, worlds, every published file written and read
scraper/       # fetching and processing: the ranking's parser, the walk, the store, the rebuild's reads
web/           # the page: its state and folds, markup, stylesheet, and the code that writes the document
tools/         # one file per task: scrape, data-rebuild, data-status, site-build, site-serve
test/          # one directory per domain; fixtures/ and transcripts/ are evidence, never edited
public/        # the data Pages serves: worlds/, the aggregates, vendor/, trends.html and 404.html
docs/          # the design, and dated specs, audits and plans
design/        # the mockups the page was built from
```

## Stack

Bun · TypeScript · Cheerio (HTML parsing) · Chart.js (charts) · GitHub Pages (hosting)

## Licence

**The code is under [MIT](LICENSE). The data is not, and cannot be** — you can only license
what you have rights to, and the ranking database belongs to the publisher of Margonem.

| What | On what terms |
|---|---|
| `lib/`, `shared/`, `scraper/`, `web/`, `tools/`, the `.ts` files under `test/`, `public/*.html`, `docs/`, `design/` | MIT — [`LICENSE`](LICENSE) |
| `public/worlds/`, `manifest.json`, `trends.json`, the level files, `test/fixtures/`, `test/transcripts/` | **not open source** |
| `public/vendor/chart.umd.min.js` (Chart.js 4.4.7) | MIT — [`public/vendor/LICENSE.chartjs`](public/vendor/LICENSE.chartjs) |
| `public/vendor/bmc-button.png` | Buy Me a Coffee's own button image, not ours and not MIT; vendored so the page fetches nothing from a CDN |

Forking gets you the code. **The right to redistribute the data does not travel with the
fork** — the ranking data is subject to Margonem's terms of service (`XIX.2` limits use to
personal purposes, `VII.2.k)` forbids commercial use) and to the sui generis database right.
The scraper honours `robots.txt`, 1 req/s and a self-identifying User-Agent; the `/ladder`
paths are listed in Margonem's own `sitemap.xml`. Nicknames are personal data — **to have
one removed from the snapshots, write to mikololo26@gmail.com.**

This project is not affiliated with or authorised by the publisher of Margonem.
