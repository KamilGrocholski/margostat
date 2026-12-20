# Notice

What in this repository, and on the page it publishes, is somebody else's, and on what basis it is here.

MargoStat's own code is MIT licensed (`LICENSE`). That covers what was written here and nothing else. `LICENSE` says
not a word about scope, on purpose: GitHub detects a licence by its similarity to a template, and a note about scope
would turn the detected licence into "Other". This file owns the scope instead, and `README.md` summarises it for a
reader on GitHub.

| What | On what terms |
| --- | --- |
| `lib/`, `shared/`, `scraper/`, `web/`, `tools/`, the `.ts` files under `test/`, `public/*.html`, `docs/`, `design/` | MIT, `LICENSE` |
| `public/worlds/`, `public/manifest.json`, `public/trends.json`, the level files, `test/fixtures/`, `test/transcripts/` | **not open source**: Margonem's ranking, below |
| `public/vendor/chart.umd.min.js` | Chart.js, MIT, below |
| `public/vendor/buycoffee-button.png` | buycoffee.to's, below |
| `design/2026-12-13-redesign/local-preview/bmc-button.png` | Buy Me a Coffee's, below |

## Margonem

MargoStat is an unofficial tool for [Margonem](https://www.margonem.pl), a game operated by Garmory. It is not
affiliated with, endorsed by, or approved by the operator.

**What is here.** The game's public player ranking, read one page at a time at
`https://www.margonem.pl/ladder/<world>?page=N`, as it stood on the day of each round. `public/worlds/` holds it as
snapshots, the aggregates under `public/` are folded from them, and `test/fixtures/` holds one captured page and one
snapshot in an old schema. `test/transcripts/` holds what `main`'s code read out of them, nicknames included. The
game's own words appear where the code must spell them: world names, profession names and letters, the ranking's
column headings, and the phrase it uses for days since last online.

**On what basis.** The ranking database belongs to Margonem's publisher, both under the game's terms of service and
under the sui generis database right. A licence can be granted only by whoever holds the rights, so the data is not
MIT and a fork does not carry the right to redistribute it. The terms limit use to personal purposes (`XIX.2`) and
forbid commercial use under a clause of `VII.2`. ⚠️ The two documents disagree on that clause's letter:
`README.md` cites `VII.2.k)` and `main:AGENTS.md` §5 cites `VII.2.m)`. Neither carries the date it was read, so it
must be read again before either is cited (**V1**).

**How it is read.** One request per second, a user agent that names the scraper (`Mozilla/5.0 (margostat scraper)`),
and a pause the server may lengthen and never shorten (`AGENTS.md`, _The ranking_). `robots.txt` does not forbid
`/ladder`, and Margonem's own `sitemap.xml` lists those paths.

**Nicknames are personal data.** They live only in the names files (`<id>.n.json`). The page never fetches them, and
the rebuild publishes nothing drawn from them but counts. Whoever wants a nickname removed from the snapshots writes to
the address `README.md` gives.

## Chart.js

`public/vendor/chart.umd.min.js` is Chart.js 4.4.7, unmodified, MIT licensed, copyright the Chart.js contributors. Its
licence is `public/vendor/LICENSE.chartjs`. It is vendored rather than fetched from a CDN so the page fetches nothing
from elsewhere (`PRODUCT.md`, pillar 3).

## buycoffee.to

`public/vendor/buycoffee-button.png` is buycoffee.to's own button image, the `share-button-primary--pl.png` its share
snippet points at, fetched on 2026-12-20. It is not ours and not MIT. It is vendored so that the author's link costs a visitor no
request to another host.

## Buy Me a Coffee

`design/2026-12-13-redesign/local-preview/bmc-button.png` is Buy Me a Coffee's own button image, not ours and not MIT,
kept for the mockups' local preview. The page itself links to buycoffee.to instead.

## MargoMeter

The look the mockups in `design/2026-12-13-redesign/` wear, and that `DESIGN.md` states, is taken from MargoMeter
(`margometer@f23bc5a2`), the same author's damage meter for Margonem. It is the author's own work, not somebody
else's, and it is named here so that the two tools looking alike is not mistaken for borrowing.
