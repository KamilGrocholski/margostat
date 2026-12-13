# MargoStat product direction

MargoStat counts the characters on Margonem's worlds, round after round, and shows what the counts add up to: which
worlds are growing and which are emptying, which professions are played, on which levels. This document is the
canonical source for what it is for. It is a constraint, not a description of what already works:
`docs/design.md` is the architecture, and the code says what exists.

## The product in one line

**It reads and does nothing else.** No account, no game client, no automation, nothing written anywhere but this
repository. One request per second against a public page, from a scraper that says who it is.

## Who it is for

**A player** deciding where to play or what to play, or just curious: which world is alive, whether a profession is
rare, how many people are at their level. They open one page with no account and no install, and they can share what
they see as a link.

**Whoever studies the game**: the history is public, and every number on the page can be traced to a file in the
repository.

There is no server, no login and no state kept about a visitor. Everything the page knows, it read from this
repository's own published files a moment ago.

## The core problem

Margonem shows each world's ranking as it stands now, page by page, and keeps no history. Nobody publishes how many
characters a world holds, how that changed, or what they play. The only way to know is to read the ranking again and
again and keep what was read, because a moment not read is gone.

The hard part is not the arithmetic. It is **honesty about what the ranking does not say**:
- a walk takes minutes over a list that keeps moving, so a count is a floor and never an exact population;
- an account never used looks like one gone for fifty years;
- a snapshot's file name looks like a date and is not one;
- a round run at 4 a.m. and one run at 9 p.m. disagree about who was online "today".

A page that rounds any of that away produces numbers that look exactly like correct ones. Everything below follows
from refusing that.

## Pillars

1. **A number that might be wrong never looks like one that is right.** A count from a walk that may be short is
   marked beside itself. A board that could not be drawn says so in place. Unknown and zero never share a glyph.
2. **Count only what the ranking carried.** Nothing is interpolated, nothing borrows a neighbour's value, nothing
   estimates what the walk missed. A snapshot that did not load leaves a hole, not a guess.
3. **Nothing from elsewhere.** The page fetches only what this repository publishes, from its own origin: no CDN, no
   analytics, no fonts, no third-party image. A visit leaves no trace anywhere but GitHub Pages' own logs.
4. **Whoever does not ask pays nothing.** The first view is drawn from small aggregates. A question that needs more —
   a filtered history, every world at a narrowed range — fetches it, and the page shows the price while it is spent.
5. **A link is a promise.** A shared link opens the view it named. A link from an older page is translated, and
   whatever it asked for that the page no longer has is named, not silently dropped.
6. **Be a polite guest of the ranking.** One request a second, a pause the server may lengthen and never shorten, a
   user agent that names the scraper. The data belongs to the game's publisher (`NOTICE.md`).

## What the page shows

The boards of `docs/design.md` §3. **This is the target, not a description of the live page**, which is still `main`'s
until this branch replaces it.

- **Wszystkie światy**: every world against its own comparison snapshot, ranked by change per week; every world's
  index over time; the professions across the worlds that share the most common day.
- **Świat → Profesje**: each profession among the counted players: count, change, share, change of share, and the
  new characters since the comparison.
- **Świat → Poziomy**: every level against the comparison, and the named ranges in one table.
- **Świat → Historia**: population, activity and a change table over the world's whole history, on the default or
  the filtered path.

Every board reads one sticky bar: the level range, "Ostatnio online", the day the page stands on, what it compares
against, and the professions. The whole view lives in the address.

## What it never does

- Log in, play, or touch a game client.
- Fetch anything from a host other than its own.
- Publish a nickname anywhere but the names files that already hold them (`NOTICE.md`).
- Present a count as an exact population, or estimate what a walk missed.
- Interrupt a visitor: no modal, no prompt, no stolen focus.
