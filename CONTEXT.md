# MargoStat domain

MargoStat reads the public player ranking of [Margonem](https://www.margonem.pl) and draws what it adds up to. This
glossary is the canonical language for the code, the documents and the commits, and it owns what each field of the
published data means, traps included. Where a term lists _Avoid_, those spellings are not alternatives: each already
means something else here.

Rule **N8** in `AGENTS.md` binds: use the term this file gives. The file formats themselves are `docs/design.md` §4.

## The ranking

**Ranking**: Margonem's public list of the characters of one world, read at
`https://www.margonem.pl/ladder/<world>?page=N`. Our only source, and somebody else's system: what it shows is a dated
claim (**V1**). An identifier spells it `ladder`, the word of its address (**N9**). _Avoid_: leaderboard, ladder (in
prose), API

**World**: One Margonem game world, such as `aether`. The unit everything is scoped to. A name goes into a URL **and**
into a file path, so it is validated against `[a-z0-9-]` before either. The tracked ones are listed in `shared/tracked-worlds.ts`.
_Avoid_: server, realm

**Page**: One `?page=N` of the ranking: a hundred rows. An **offset into a live list**, not an address in a fixed one:
a character inserted above shifts every page after it (**R5**). _Avoid_: screen, chunk

**Row**: One character as one page prints it. A row that cannot be read is a **rejected row**, kept with its reason
and never given a substituted value (**R4**). _Avoid_: entry, record, line

**Character**: One in-game character of one account, on one world. The unit a row is about. _Avoid_: user, account

**Player**: A person who plays, as in "the text a player reads". The page and `docs/design.md` also say "player" for a
counted character (`countPlayers`, **counted player**), because that is the word a player reading the page uses. No
figure counts people: the ranking shows characters, and one account can hold several.

**`charId`**: The ranking's identifier of a character, and the **only identity** there is. A nickname is not stable
and the "#" column is an offset. Snapshots carry it from August 2026 onwards. Older ones can be joined only by
nickname (`docs/2026-08-01-audit-2.md`, "the charId seam"). _Avoid_: id (that is a snapshot's), name

**"#"**: The ranking's first column. It reads `(page − 1) · 100 + i + 1` and is contiguous by construction, so it says
nothing about whether a page repeated or skipped a character (**R7**). _Avoid_: rank, position

**Profession**: A character's class, one of six, numbered as the files store them and lettered as the ranking prints
them:

| Id | Name | Letter |
| --- | --- | --- |
| 1 | Wojownik | w |
| 2 | Mag | m |
| 3 | Paladyn | p |
| 4 | Tropiciel | t |
| 5 | Tancerz ostrzy | b |
| 6 | Łowca | h |

The names are the game's own, and they stay Polish everywhere (**L2**). _Avoid_: class, role

**Level**: A character's level, 1 or more; it is never 0. The highest in the data is the bound of design §9.3.

**Honor**: A character's honour points. **It can be negative**: the lowest seen is −35. `0` is a reading like any
other, so nothing clamps it (`Math.max(0, …)` is a bug). _Avoid_: honour (in identifiers), reputation

**Days**: How long ago a character was last online, as the ranking says it. `0` means less than 24 hours ago and `N`
means N days ago. **`null` means an account never used**: the ranking prints about 20655 days for those, a date in
1969. Once a snapshot is turned into typed arrays, which cannot hold `null`, never-used becomes **`−1`**. See
**never online**. _Avoid_: last seen, inactivity

## A walk and a round

**Walk**: Fetching every page of one world, in order, and stitching them into one list. Minutes per world, while the
list underneath keeps changing. _Avoid_: crawl, scrape (for one world)

**Stitching**: Joining a walk's pages by dropping a `charId` already fetched and keeping the first copy, because row
*i* is rank *i+1* (**R5**). How many were dropped is the snapshot's `overlapRows`. _Avoid_: concatenating, merging,
deduplicating

**Round**: One walk of every tracked world. Run by hand, so the intervals between rounds are uneven, from a few days to
a few weeks. A round writes one snapshot per world and is committed alone (**G4**). _Avoid_: run, cycle, crawl

**Rebuild**: Folding every snapshot on disk into the aggregates: `manifest.json`, `trends.json` and the level files.
Its own task, never part of a round. _Avoid_: regenerate, migrate (a migration changes snapshots; a rebuild only reads
them)

## The data

**Snapshot**: One world's whole ranking at one moment, written as two files with the same row order: the **filter
file** and the **names file**. Row *i* of both is rank *i+1*, so the rank is never stored. _Avoid_: dump, export,
scrape (as a noun)

**Filter file**: `<id>.f.json`: level, profession, honor and days, columnar. Everything filtering needs, and the only
snapshot file the page ever fetches. _Avoid_: data file

**Names file**: `<id>.n.json`: nickname and `charId`. Nicknames are personal data (`NOTICE.md`). The page never reads
it, and the rebuild reads it only to count new characters, which leave the build as counts alone. _Avoid_: identity
file

**Id**: A snapshot's identifier, and the stem of its file names. **It is not a date.** Files from before August 2026
carry local time in the name and newer ones UTC. The `timestamp` field inside a file is the same identifier, and it
keeps that name because renaming it would mean rewriting every published file for cosmetics. _Avoid_: date, time,
timestamp (in prose)

**`startedAt`**: When the walk of that world began, ISO 8601 UTC. **The only trustworthy time in the system.**
Displaying a date and measuring an interval use it and nothing else. A snapshot without it has no place on a time
axis, and the rebuild reports how many dropped out. _Avoid_: date, scrapedAt

**Count**: How many characters a walk collected. **A floor, not a population**: stitching removes the repeats, but the
characters the list shifted past leave nothing to find them by (**R6**). _Avoid_: population (as an exact figure),
total

**`overlapRows`**: How many repeats stitching dropped from a snapshot. Files written before anything counted them do
not carry the field, and it reads as `null` there, never `0`. _Avoid_: duplicates

**Suspect**: A snapshot whose count dropped past the threshold against the previous one. It is written, flagged,
drawn and never discarded (**R8**). Its `reason` is Polish, because the page renders it verbatim to a player
(**L2**). Also the page's first severity (**U2**). _Avoid_: invalid, broken, rejected

**Schema**: The version of the written format, `SNAPSHOT_SCHEMA`. Changing it reaches every published file and is
`[ASK]` (**D7**). _Avoid_: version

**Manifest**: `public/manifest.json`: every world and its snapshots, with `startedAt`. The first file the page reads.

**Aggregate**: `public/trends.json`: every world's history folded to one row per snapshot, columnar like a snapshot.
It holds totals, activity buckets and professions per snapshot, and the price of one snapshot as `bytes`. The page's
default path. _Avoid_: summary, cache, trends (for the file)

**Level file**: An aggregate per level, folded by the rebuild (design §4.2). `public/levels.json` holds every world's
levels by activity class, plus professions by class. `public/levels/<world>.json` holds one world's levels by
profession and class, plus its new characters. _Avoid_: histogram (that is what a board draws from it)

**`bytes`**: In the aggregate, the gzip size of a world's newest filter file: what one snapshot costs a visitor. One
number per world, not per snapshot. In `levels.json`, the gzip size of the world's own `levels/<world>.json`: what a
split by profession on "Wszystkie światy" costs for that world. Both are measured over the file, never estimated.
_Avoid_: size

## Activity

**Never online**: A character on an account never used: `days` is `null`, or `−1` in typed arrays. It falls outside
every activity threshold, so it is tested **before** any threshold, because `−1 > maximum` is false (**U9**).
_Avoid_: inactive, zero days

**Bucket**: One of five **disjoint** activity classes of a snapshot: `<24h`, `1–7`, `8–30`, `>30`, never. The
aggregate stores these. _Avoid_: threshold, band

**Activity class**: A bucket with the two inactive ones folded together, leaving four: `<24h`, `1–7`, `8–30`, and
the rest. The level files store these (design §4.2). _Avoid_: bucket (for the folded four)

**Threshold**: A **cumulative** activity cut: "≤ 7 dni" is the first two buckets together. Historia's activity
chart draws one line per threshold, picked by `prog`. ⚠️ Two scales, one subject: mistaking one for the other
understates a chart by the whole `<24h` bucket. Only `ACTIVITY_THRESHOLDS` crosses between them. _Avoid_: bucket,
filter

**Counted player**: A character the boards count: seen within **"Ostatnio online"** days (`dni`, 30 by default), or
every character at "wszyscy". Each preset is a sum of activity classes; a value between them needs the filter files.
_Avoid_: active (without the number of days)

## The page

**Board**: One view of the page: "Wszystkie światy", or one of the sub-tabs of "Świat": **Profesje**, **Poziomy** and
**Historia** (design §3.1). _Avoid_: dashboard (that is the whole page), screen, panel

**Sticky bar**: The bar above every board, holding everything that decides what is counted (design §3.2). _Avoid_:
filter panel, toolbar, rail

**Level range**: `od`–`do`: the levels counted, typed, dragged on the histogram or picked as a named range. _Avoid_:
level filter

**Named range**: A level range with a name a player knows: kolosy, tytani, Krwawe Łaźnie, kopalnie, Elity II. Each
cites its source and the date it was read (`design/2026-12-13-redesign/README.md`). One that reaches past a board's
top level is cut to it, and its label says so. _Avoid_: preset (for the range itself)

**Day**: **"Stan z dnia"** (`na`): the day the page stands on. Each world takes its last snapshot from that day or
earlier. A world whose snapshot stands on another day than the most common one is marked **"inny okres"** and left
out of every sum. _Avoid_: date (for the control), snapshot (a day is not one)

**Comparison**: **"Porównaj z"** (`wobec`): the snapshot a change is measured against: the previous one, the one
nearest 30 days back, the first, or a chosen day. Each world is compared with its own snapshot. One compared with
another day than most is marked **"inny okres"** too: its players are counted, its change is in no sum. _Avoid_: base (in prose), baseline

**Change per week**: A change divided by the real time between the two snapshots, in weeks, from `startedAt`. Never
per snapshot, because rounds are uneven. _Avoid_: growth, trend

**Share**: A count as a percentage of the **unfiltered** population of that snapshot (**U10**). _Avoid_: percentage
of the filtered set

**New character**: A `charId` in a snapshot that the previous snapshot does not hold, whatever the comparison (design
§4.2). Written **"około"**, because a
character the earlier walk missed reads as new (**R6**). There are none before 2026-08-16, when both sides of a pair
first carry `charId`, and the page says so rather than showing 0. _Avoid_: new player, joined

**Default path** and **filtered path**: Historia drawn from the aggregate alone, at the default filter; or drawn from
every filter file of one world, once the filter moves. The drawing cannot tell them apart (`AGENTS.md` **C14**).
_Avoid_: fast path, slow path

**Price**: What a visitor's fetches cost over the wire, in gzipped bytes: measured and shown, never capped (**U14**).
_Avoid_: budget (that is the artefact's)

**Budget**: The 1 GB GitHub Pages allows the published artefact. Spent by every snapshot ever scraped (**D8**).
_Avoid_: price, quota

**Undrawn**: The page's second severity: a board that could not be drawn, replaced in place by a short marker
(**U2**). _Avoid_: error state, broken

**Intent**: What a gesture asks for: `SetRange`, `SetDays`, `SetDay`, `SetBase`, `SetThreshold`, `OpenTab`,
`OpenWorld` (design §5.2). Applying one to the view state is pure. _Avoid_: action, event, command

**Reading**: A value a pure function computes from state for one board to draw. Read-only, and drawn as it is.
_Avoid_: view model, data

**Stale**: The mark that the view must be computed and drawn again at the next frame. Setting it draws nothing (**P2**).
_Avoid_: dirty

## The code

**Port**: An interface over something this program does not control: the ranking, the disk, the published files,
the clock, the console. It has a real implementation and a simulated one (design §7, **I1**). _Avoid_: adapter,
service, client

**Boundary**: A place where somebody else's program meets ours, and the only place a broad catch may stand
(**E5**). _Avoid_: edge (for the list), layer

**`Caught`**: What a `catch` held, whatever was thrown, as `attempt` answers it (**E4**). _Avoid_: exception, error
(for the value)

**Transcript**: What `main`'s code answered over real material, recorded under `test/transcripts/` on 2026-12-14
before that code was deleted from `rewrite/2026-12`. It is the expectation the new code is tested against
(`AGENTS.md`, _The transcripts_, **W8**), evidence and not a sample. _Avoid_: golden file, legacy
