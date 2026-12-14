# MargoStat

A scraper for the player rankings of [Margonem](https://www.margonem.pl) and a static dashboard on GitHub Pages.

**Live: https://kamilgrocholski.github.io/margostat/**

## Commands

Requires [Bun](https://bun.sh).

```sh
bun install                            # dependencies
bun run check                          # typecheck + every test
bun run scrape:check                   # try the ranking before a full scrape
bun run scrape                         # scrape every world
bun run scrape aether,tempest 2000     # chosen worlds, interval in milliseconds
bun run data:rebuild                   # manifest, trends and level files
bun run data:status                    # sizes and counts, measured now
bun run site:build                     # the page into dist/site/
bun run site:serve                     # serve dist/site/ over public/
```

## Licence

The code is [MIT](LICENSE). The data (`public/worlds/`, `test/fixtures/`, `test/transcripts/`) is not open source:
see [`NOTICE.md`](NOTICE.md). To have a nickname removed from the snapshots, write to mikololo26@gmail.com.
This project is not affiliated with or authorised by the publisher of Margonem.
