# Design system: a quiet page of counts

## What this document is

**A specification, not a description.** The tokens below are what the rewritten page's stylesheet will hold, and the
rules are what the page has to satisfy. Nothing here is evidence that anything is drawn: a rule the page does not meet
is a finding in one of the two. A guard will hold the stylesheet's `:root` to this document from the commit that
writes it (design §11, step 8).

The look comes from the mockups in `design/2026-12-13-redesign/`, which wear MargoMeter's sheet
(`margometer@f23bc5a2`; `NOTICE.md`). The live page on `main` keeps its own look and `main:AGENTS.md` §9.7 until this
branch replaces it.

## North star

The page is **an instrument for reading a population**: dark, dense, still. A player comes to answer one question —
is this world alive, is this profession rare, how many are at my level — and the answer should be legible at a glance
without anything being loud.

The visual system has one job ordinary design systems do not: **it has to show doubt**. A count from a walk that may
be short has to look different from one that is not, without the page shouting, and without colour being the only
thing that says so.

## Named rules

- **The Token Rule.** A raw hex, pixel size or radius in a CSS rule is a bug, and so is a raw hex in TypeScript, which
  is the same bug one file to the left. In `main`, 24 colour literals in `web/app.ts` were exact copies of the 13
  tokens in `:root`, so changing `--muted` repainted the page and left every chart, tooltip and legend on the old grey,
  with nothing to say so (`main:AGENTS.md` §9.7). Two ways down from `:root`, neither a second copy:
  - markup this repository writes keeps `var(--token)` in its `style`;
  - Chart.js, which takes a concrete colour, is handed the tokens read once from the document.

  A token that does not resolve is a defect, and the chart it was for is undrawn (`AGENTS.md` **U2**). It never
  falls back to a colour of its own. One exemption: `<meta name="theme-color">` cannot hold a `var()`, so a test holds
  it equal to `--surface`.
- **The Colour Never Alone Rule.** Colour never carries meaning by itself. It always comes with a label, a sign, a
  number or a shape: a rise is `+` as well as green.
- **The Zero Is Not Unknown Rule.** Zero happened and measured nothing; unknown could not be read. They never share a
  glyph, a colour or a column (`AGENTS.md` **U6**).
- **The Suspect Is Adjacent Rule.** A mark sits next to the figure it concerns, never in a banner over the page. A
  `suspect` snapshot marks its own point (**U5**).
- **The Quiet Page Rule.** Nothing animates, flashes or pulses, and **nothing interrupts**: no `alert`, `confirm`,
  `prompt`, modal or stolen focus (**U3**).
- **The Section Is Its Own Size Rule.** A failure replaces its own board in place. It never blanks the page and never
  resizes what still drew (**U4**).
- **The Reachable Is Visible Rule.** Nothing a keyboard can reach is clipped. In `main`, `overflow: hidden` left the
  filter chips a measured 0 px between 721 and 1100 px wide, so three chips and their close buttons were invisible.
  They scroll instead (`docs/2026-08-05-audit-ui-ux.md`).

## Colour

Dark only, as the mockups are. Whether the light theme `main` carries comes over is open (_Open_, below).

### Surfaces

| Token | Value | Use |
| --- | --- | --- |
| `--surface` | `#0f161d` | The page body. |
| `--surface-raised` | `#171e25` | A card, the sticky bar, anything standing above the body. |
| `--track` | `#1b232a` | The unfilled part of a bar, the histogram's ground. |
| `--border` | `#232b33` | Cards and dividers. Never a shadow where a border will do. |
| `--border-control` | `#646e78` | The edge of anything a hand or a keyboard operates. |

**Two border tokens, and the split is load-bearing.** Cards take the quiet `--border` (1.17:1) and stand apart by
surface, which is what MargoMeter's whole look rests on. Controls take `--border-control`, which clears 3:1 on every
surface, 3.06:1 on `--track` at worst (measured 2026-12-13, `design/2026-12-13-redesign/README.md`). WCAG 2.2 SC 1.4.11
asks 3:1 of a component's boundary, not of a container's. Decided by the maintainer on 2026-12-13 (`docs/design.md`
§13, call 7), against `main:AGENTS.md` §9.7, which asked 3:1 of cards too. The split itself is older: one shared value
measured 1.48:1 in `main`, and a form field could not be told from the card behind it.

### Text

| Token | Value | Use |
| --- | --- | --- |
| `--text` | `#e3e7ea` | Figures and names. |
| `--text-quiet` | `#979fa8` | Labels, units, denominators: everything the eye skips. |

### Signals

| Token | Value | Means |
| --- | --- | --- |
| `--rise` | `#00d083` | A count or a share that went up against the comparison. Always with its `+`. |
| `--fall` | `#ff8685` | One that went down. Always with its `−`. |
| `--suspect` | `#ed9c00` | A figure from material that may be short, and "inny okres". |
| `--accent` | `#6bb5ff` | The focus ring, a tooltip's heading, a link, the selection on the histogram. |

`--rise` and `--fall` are not good and bad. A world shrinking is a fact about the world, and the page takes no view on
whether a reader should be pleased about it.

### The professions

Six hues, one per profession and spent on nothing else. Each is assigned by the ranking's own letter (`CONTEXT.md`,
**Profession**), so a profession is the same colour here and in MargoMeter:

| Token | Value | Profession |
| --- | --- | --- |
| `--profession-w` | `#c2502b` | 1 Wojownik |
| `--profession-m` | `#157cd0` | 2 Mag |
| `--profession-p` | `#bb4a7f` | 3 Paladyn |
| `--profession-t` | `#9d6f00` | 4 Tropiciel |
| `--profession-b` | `#008e71` | 5 Tancerz ostrzy |
| `--profession-h` | `#3f8e2b` | 6 Łowca |

Each clears 3.3:1 as a line on every surface. None reaches 4.5:1 as 11 px text: `h` is 4.1:1 on a card (measured
2026-12-13, the redesign README). So **a legend is plain `--text` beside a swatch**, never text in the hue.

**Contrast is checked by a test, not by eye.** A figure quoted here is the measurement it was taken from, and the
guard of step 8 measures it again over the stylesheet.

### The worlds

Each tracked world draws its line on "Wszystkie światy" in a hue of its own, and the hue is spent on nothing else
but that world's swatch in the table. The mockups assigned them (`Wszystkie-swiaty-2.dc.html`, `hueOf`): the worlds
in alphabetical order around the colour wheel, `hsl(round(i · 360 / 21), 75%, 66% or 78%)`, the lightness alternating
so neighbours stand apart. Brought back on 2026-12-14 by the maintainer, so that a world picked on the chart can be
found in the table and along its line; until then every line was quiet but the fastest riser and faller.

| Token | Value | World |
| --- | --- | --- |
| `--world-aether` | `#e96767` | aether: hue 0°, lightness 66% |
| `--world-aldous` | `#f1b59d` | aldous: hue 17°, lightness 78% |
| `--world-berufs` | `#e9b167` | berufs: hue 34°, lightness 66% |
| `--world-brutal` | `#f1e49d` | brutal: hue 51°, lightness 78% |
| `--world-classic` | `#d6e967` | classic: hue 69°, lightness 66% |
| `--world-fobos` | `#cdf19d` | fobos: hue 86°, lightness 78% |
| `--world-gefion` | `#8ce967` | gefion: hue 103°, lightness 66% |
| `--world-gordion` | `#9df19d` | gordion: hue 120°, lightness 78% |
| `--world-hutena` | `#67e98c` | hutena: hue 137°, lightness 66% |
| `--world-jaruna` | `#9df1cd` | jaruna: hue 154°, lightness 78% |
| `--world-katahha` | `#67e9d6` | katahha: hue 171°, lightness 66% |
| `--world-lelwani` | `#9de4f1` | lelwani: hue 189°, lightness 78% |
| `--world-luvia` | `#67b1e9` | luvia: hue 206°, lightness 66% |
| `--world-majuna` | `#9db5f1` | majuna: hue 223°, lightness 78% |
| `--world-nomada` | `#6767e9` | nomada: hue 240°, lightness 66% |
| `--world-perkun` | `#b59df1` | perkun: hue 257°, lightness 78% |
| `--world-tarhuna` | `#b167e9` | tarhuna: hue 274°, lightness 66% |
| `--world-telawel` | `#e49df1` | telawel: hue 291°, lightness 78% |
| `--world-tempest` | `#e967d6` | tempest: hue 309°, lightness 66% |
| `--world-zemyna` | `#f19dcd` | zemyna: hue 326°, lightness 78% |
| `--world-zorza` | `#e9678c` | zorza: hue 343°, lightness 66% |

Each clears 3.5:1 as a line on every surface: `nomada` is the lowest, 3.55:1 on `--track` (measured 2026-12-14). **A
world's name at the end of its line is drawn in its hue too**, so a name is found by its colour (the maintainer's
choice, 2026-12-14). As text on the chart's card, `--surface-raised`, every hue but one reaches 4.5:1: `nomada` stops
at 3.76:1, an accepted shortfall. A name under the hand or picked is **knocked out of its hue**: `--surface` glyphs
over a stroke in the hue, which `nomada` again bounds at 4.07:1 (both measured 2026-12-14). **A world under the hand
is lit in all three places it is drawn**, its line, its name and its row in the table, whichever of them the hand is
over: the line thickens, the leader from its end to its name is drawn whole, and every other line and name steps back
to a quarter of its opacity (the maintainer's choice, 2026-12-14). A world that joins the tracked list gets its hue in
the commit that adds it; a test holds the list and the tokens equal.

The index chart's axis reads as what the table is ordered by: **the change since each world's first snapshot** in
percent (0% where its index is 100) or in players, or the count itself. A change's zero is drawn in `--border-control`
as the line the others are read against; a count has none. The table beside it takes the width its
columns need and the chart takes the rest, so no column of the table is scrolled out of sight on a wide screen.

## Typography

The system font stack at 13 px, as MargoMeter. The boards also spell 11 px, and it becomes a token with its first use
in `web/`, named for its role, and not before (`AGENTS.md` **C7**).

| Token | Value | Use |
| --- | --- | --- |
| `--font-family` | `ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif` | Everything. |
| `--text-size` | `13px` | Body text, figures, controls. |
| `--text-size-small` | `12px` | Labels over a field, notes under a board. |
| `--text-size-title` | `16px` | A part's heading inside a board, the brand. |
| `--text-size-heading` | `26px` | The view's title above the sticky bar: "Wszystkie światy", "aether · Poziomy". |
| `--text-size-link` | `14px` | The author's links, in the top bar and the footer, as the local preview sets them. |
| `--line-height` | `1.45` | Everything. |

Figures use tabular numerals, so a column of counts lines up digit by digit.

## Shape

- A card's radius is 8 px, and anything inside one is 3 px.
- One shadow: the sticky level bar's, because it stands over the board scrolling under it, as the mockups draw it.
  Every other surface stands apart by its colour and its border.

| Token | Value | Use |
| --- | --- | --- |
| `--radius-card` | `8px` | A card, the sticky bar. |
| `--radius-control` | `3px` | Anything inside a card: a field, a button, a marker. |
| `--line` | `1px` | Every border. |
| `--focus-ring` | `2px` | The focus outline, and its offset; the underline of the view's tab. |
| `--shadow-sticky` | `0 6px 20px rgb(0 0 0 / 55%)` | The sticky level bar, over the board under it. |

## Spacing

Five steps, so a gap is chosen rather than measured by eye.

| Token | Value | Use |
| --- | --- | --- |
| `--space-xs` | `4px` | Inside a control. |
| `--space-s` | `8px` | Between controls. |
| `--space-m` | `12px` | Inside a card. |
| `--space-l` | `16px` | Between cards. |
| `--space-xl` | `24px` | Around the page. |
| `--page-gutter` | `20px` | The page column's sides and the footer's, the mockups' `main` padding. |
| `--page-width` | `1320px` | The page column, the mockups' `main`. The charts' text is set in viewBox units, so a wider column would grow it. |
| `--top-height` | `48px` | The sticky top bar, and where the sticky level bar stops under it. |
| `--control-height` | `32px` | A field, a list, a button; a checkbox keeps its own size. |

## Components

**The top bar** stays on screen at every width. It holds the brand, the views as tabs underlined in `--accent`
("Wszystkie światy", "Świat"), the world's list, and a world's sections (Profesje, Poziomy, Historia) as the mockups'
sub-tabs, so a view, a world and a section are one reach away however far down the page is scrolled. "Świat" opens
the world last open, or the first on the list before any was.

**The view's title** and the line under it stand above the sticky bar, as the mockups place them, at
`--text-size-heading`. The board under the bar starts with its first card.

**The sticky bar** (design §3.2) holds every control that decides what is counted, in one copy, and sticks under the
top bar. Its rows follow the local preview: the level range, then the day and the comparison under a rule, then the
professions, then the histogram. On a phone it stops being sticky, because a bar that covers half of a 390 px screen
hides what it controls.

**The level picker.**
- It holds the from and to fields, a single level, the named ranges, and a square-root histogram of counted players
  per level.
- The fields are `type="text" inputmode="numeric"`, not `type="number"`. A number field changes on the mouse wheel,
  has no caret API, and its spinner is a 15 px target. ↑ and ↓ step by 1, and with Shift by 10.
- Dragging across the histogram selects a range, and a click selects one level.
- "✕ Wszystkie poziomy" is disabled and invisible while the range is whole, never removed. On a phone it takes a line
  of its own, and when it appeared it moved the histogram 40 px from under the finger that had just narrowed the range
  (measured 2026-12-14 at 390 px).
- A drag paints only the selection, the fields and the title. The board is recomputed after a 150 ms rest and on
  release (**U15**). Typing applies after 350 ms, and only once the value already makes a range.
- Past 120 bars the gap between bars goes. In the mockups, 395 bars with a 1 px gap each scrolled a 390 px screen
  sideways by 42 px.
- A named range that reaches past a board's top level is cut to it, and its label says so:
  "Krwawej Pychy · 300–395 (mapa 300–500)".

| Token | Value | Use |
| --- | --- | --- |
| `--histogram-height` | `60px` | The histogram's height, the mockups' `.ms-hist`: 56 units of bars over the axis and its marks. |
| `--range-mark` | `#ed9c00` | The Elity II levels marked under the histogram's axis, as the mockups' `.ms-hist` marks them. |

**Tooltips**, like the live page's. A heading in `--accent`. One row per series, with its swatch and its numbers. A
total under a rule. A dashed guide marks the column the tooltip describes. The box is written straight into the
document, so hovering redraws nothing. It stands beside the hand, 8 px from every edge. Over the board it also stays
below the sticky bar; over the bar's own histogram it covers the bar's controls rather than leave the hand. On the
index chart it tells the round nearest the hand: its day, then every world shown with its count and, in a growth, its
change since its first snapshot as the axis reads it, the highest first as the lines stand there, and the world under the hand in bold.

On a touch screen a tap pins the tooltip, and a sideways drag along a chart moves it. A tap elsewhere or a scroll takes
it away. The index chart and the level bars let a finger pan only vertically, so scrolling still works over them. The
level bars are under 1 px wide at 390 px, so the tooltip is the way to tell which level a tap hit.

**Nothing jumps while a file is on the way.** The board keeps the height of what stood there until its file arrives,
the histogram stands empty rather than going, and the sub-tabs of "Świat" stand in the top bar beside the world's
list, so opening "Wszystkie światy" takes them off without moving anything below. On a phone the top bar wraps and
they take a line of their own there.

**Native controls stay native**, styled: `color-scheme: dark`, and a 2 px focus ring in `--accent`.

**The author's links**, as the local preview places them: the source (with GitHub's mark) and the coffee on the
right of the top bar, hidden on a phone; and in the footer, on every width, the same two and "Też ode mnie:
MargoMeter — licznik obrażeń do Margonem.", with the source of the data on the right. The coffee is buycoffee.to's
button, the vendored copy (`NOTICE.md`), where the local preview still shows Buy Me a Coffee's.

## Layout

- The title, the sticky bar and the board stand in one centred column, `--page-width` wide at most. The top bar and
  the footer run the full width.
- At 390 px no board scrolls sideways.

## Open

- **The light theme.** `main` has one, chosen by `prefers-color-scheme`, with `theme-color` held to it. The mockups
  draw dark only, and MargoMeter has none. Whether it comes over is the maintainer's call, to be made before step 8.
- **Colours the mockups spell without a role**: `#3a444e`, `#3a424e`, `#a6d0ff`. None is a token until a board needs
  one and says what for.
