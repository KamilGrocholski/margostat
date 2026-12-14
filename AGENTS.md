# AGENTS.md — the rules of the rewrite

This is MargoStat rebuilt on `rewrite/2026-12`, branched from `main` @ `3712ecb`. Its architecture is
[`docs/design.md`](docs/design.md), accepted by the maintainer on 2026-12-13. Its rules are `main:AGENTS.md`'s,
restated in the shape of MargoMeter's (`~/Projects/margometer/AGENTS.md`): TigerBeetle's limits and assertions,
Carmack's inlining and purity, Mat Ryer's `run(arguments, io)`. `CLAUDE.md` only imports this file.

**A rule carried over keeps its evidence where it already stands**: `main:AGENTS.md §N`, read with
`git show main:AGENTS.md`; a dated note under `docs/`; or a commit. MargoStat keeps no decision records. A decision's
reasoning is its commit body (**G3**) or a dated note in `docs/`, and a rule cites whichever holds it.

## The project

MargoStat is a ranking scraper for [Margonem](https://www.margonem.pl), a browser MMORPG, and a static dashboard on
GitHub Pages. It fetches the player ranking of every tracked world, writes snapshots as static JSON, and lets anyone
browse and filter them with no backend. **It reads and does nothing else**: no account, no game client, no
automation, one request per second against a public ranking page. `PRODUCT.md` says what it is for.

- **Live:** https://kamilgrocholski.github.io/chary/ · **Repo:** `git@github.com:KamilGrocholski/chary.git`. The
  project is **MargoStat**, the repository `chary`, the npm id `margostat` (npm forbids capitals). None of the three
  disagreements is a mistake.
- **Data source:** `https://www.margonem.pl/ladder/<world>?page=N`.
- **Bun and TypeScript throughout.** One runtime dependency, `cheerio`, kept by design §9.2; one
  vendored library, Chart.js. `bun build` ships inside Bun and is not a dependency.
- **The tasks are `package.json`'s**, each named by **N13** and running the file of that name under `tools/`:
  `check` (the gate, **W1**), `scrape` (every world, or `scrape aether,tempest 2000` for chosen worlds and an interval
  in milliseconds), `scrape:check` (**R9**), `data:rebuild` (the aggregates and the level files), `data:status`
  (**V3**), `site:build` (the page into `dist/site/`) and `site:serve` (`dist/site/` served over `public/`).

## Authority and required context

Apply instructions in this order:

1. this file;
2. the canonical documents below;
3. the compiler, the tests and CI, as mechanical enforcement.

**Every rule has one owning document, and the others point at it.** A rule restated in other words drifts without
ever looking different. Before deleting a restatement, read the owner and confirm it says the thing.

- [`docs/design.md`](docs/design.md): layers, ports, types, the process, the failure map, the file formats, the
  bounds, the build order.
- [`docs/structure.md`](docs/structure.md): the tree, one row per file, the way to each file's docblock. Read it
  when a file comes or goes.
- [`PRODUCT.md`](PRODUCT.md): what MargoStat is for, and what it never does.
- [`CONTEXT.md`](CONTEXT.md): the canonical terms, and the traps each one carries.
- [`DESIGN.md`](DESIGN.md): the page's look, its tokens and the rules they satisfy.
- [`NOTICE.md`](NOTICE.md): what in this repository and on the published page is somebody else's.
- [`docs/README.md`](docs/README.md): the index of dated specs, audits and plans. Read it before a round that
  touches a layer you have not worked in.
- [`README.md`](README.md): the manual, for a human.

A document joins this list in the commit that creates it (**C7**).

**Target is not proof.** `docs/design.md` is a constraint, not evidence that anything exists. Do not describe target
behaviour as implemented until code and verification agree.

**A rule names the observation that breaks it.** A rule nobody can be shown to have violated is a wish. Where the
observation cannot be named, the honest form is a measurement or an `[ASK]`, not a firmer verb. A rule ending in
_(by reading)_ is held by a reader and never by a machine.

**Labels.** `[ASK]`: stop and ask the maintainer first. `[NEVER]` and the _Never_ list: not "prefer not to". Every
other rule binds every time.

### The transcripts

`main`'s code was the reference this tree was built against, and it is deleted here. What it answered stands in
`test/transcripts/`, transcribed on 2026-12-14 before the deletion, and the code that answered it is `git show
main:<path>` at `3712ecb`. A `§N` cited by a transcript is read against `main:AGENTS.md`.

- **A transcript is the expectation** (**W8**). A test reads it as it reads a captured page: material, not a sample.
- **It is evidence like `test/fixtures/`** (**D1**), and it holds nicknames read out of them (`NOTICE.md`). The
  code that could write it again is gone from this branch.

## Safety

The shapes every function in `lib/`, `shared/`, `scraper/`, `web/` and `tools/` keeps. The directories are domains,
and flat: a file's **layer** (core, port, runtime or ui, design §9) is the one its row in
[`docs/structure.md`](docs/structure.md) gives it, and a rule below that names a layer means the files marked so.

- **S1.** Simple, explicit control flow. No recursion, direct or indirect. Observation: a function reaching itself
  through any chain of calls.
- **S2.** Every loop has a fixed upper bound. Over input, it is the stated maximum of **S7**; exceeding it fails
  rather than continuing.
- **S3. A step that changes state is written in its caller, and only a strong function (N2) is pulled out.** A
  function called from one place that is not strong is written there, as a braced block headed by a one-line comment
  naming the step (**C2**), so a round, a walk or a frame reads top-down in the order it runs (design T6). A function
  handed on as a value — a listener, a callback — is not called and stays one. So does an `async` function a
  synchronous caller starts. Observation: a function no other module imports, not strong, called from exactly one
  function and never handed on.
- **S4.** Declare at the smallest possible scope, `const` by default, at the point of use.
- **S5.** Every parameter is used; held by `noUnusedParameters`. Every return value is used or discarded with
  `void`. _(by reading, until a guard runs)_
- **S6.** Never alias a mutable structure. A caller that must not mutate receives a reading, not the collection.
- **S7. Every collection that grows with input has a stated maximum, and it binds.** The maxima and their measurements
  are design §9.3. Where the input arrives, in a port or a parse, exceeding one is a returned failure (**E1**). Past
  that edge it is an assertion, because only a bug of ours can break it. **A bound is never a silent clamp.** A new
  unbounded collection is `[ASK]`.
- **S8.** Split compound conditions into nested branches rather than `&&` chains, and state invariants positively:
  `if (index < count)`, not `if (index >= count)`.
- **S9. A core or ui file is synchronous.** `async`, `await`, `Promise` and `.then` stand only in a port, a runtime
  file and `tools/` (design T4). In `lib/` the ports are `lib/ports/`, and everything else there is core. A round must
  replay from captured pages with injected faults, and that needs a core that never waits. Observation: one of those
  four words in a file `docs/structure.md` marks core or ui.
- **S10. An `if` that does not leave has an `else`.** An `if` whose body ends by `return`, `continue`, `break` or
  `throw` is a guard, and what follows it is its `else`. Any other `if` handles in its `else` the case it did not
  take, or asserts there what holds (**A2**). It stands alone only where nothing happens and nothing holds in its
  negative space. _(by reading)_
- **S11. A record is born whole.** A record this program builds has every field from the literal that creates it,
  `null` where nothing was stated (**E6**). No field is added after, none is `delete`d, and no type marks one optional.
  A field a published file leaves out is `null` in the record parsed from it: `overlapRows` is that case
  (`CONTEXT.md`). Observation: `delete` of a property, or a property typed `?:`, in the directories above.
- **S12.** A body nests at most five blocks deep, counting its own. Observation: a statement standing in more than
  five.

## Purity

What a function may touch, across `lib/`, `shared/`, `scraper/`, `web/` and `tools/`. After Carmack.

- **P1. A function's verb states its purity, and the function keeps it.** **N2**'s table gives each verb one. A
  **strong** function reads only its parameters and module constants, changes none of them and returns a value. A
  **weak** one changes only what it is handed. A verb of **none**, or one outside the table, may reach anything. A
  strong or weak function calls only strong and weak ones. Observation: a strong or weak function calling one of
  none, or a strong one assigning into a parameter or calling `push`, `set`, `delete`, `splice`, `sort` or any other
  method that changes a collection in place.
- **P2. Each event changes state at one point.** On the page the events are start, a gesture, a fetched file and a
  frame (design §5). In the scraper they are a round and the walk of one world (design §6). Each reads top-down as
  the sequence of changes it makes. Anything else that wants a change marks the view stale (`markStale`), and the
  frame makes it. Observation: a `render…` called by anything but a `render…`, an `init…` or the frame's entry.
- **P3. A strong function takes readings.** A collection it is handed is `readonly T[]`, `ReadonlyMap` or
  `ReadonlySet`, and a record `Readonly<…>` or with `readonly` fields. Observation: a strong function's parameter
  typed `T[]`, `Map<` or `Set<`.
- **P4. A module holds no state of its own.** State lives in the object an `init` builds, and a function reaches it
  as a parameter. Nothing runs on import (design T7). Observation: a top-level `let` or `var`, a top-level collection
  something changes, or a top-level statement that is not a declaration. Paid for in `main`: six top-level `let` and
  two module-level `Map`s, and a scraper that ran on import, so a round could be tested only by running one
  (design §1).

## Assertions

- **A1.** Assert arguments, return values, preconditions, postconditions and invariants. _(by reading)_
- **A2.** Assert the positive space you expect **and** the negative space you do not. _(by reading)_
- **A3.** Split compound assertions: `assert(a); assert(b);`, never `assert(a && b)`.
- **A4.** The message names the **invariant**, not the condition. _(by reading)_
- **A5.** Assertions are live in the shipped bundle. Nothing strips them for production.
- **A6. `lib/assert.ts` is the assertion module**, `assert` and `assertDefined`, carried over from
  `main:src/lib/assert.ts`. Bun has no `@std/assert`. Its `AssertionFailure` stands outside both error hierarchies
  (**E3**): a broken invariant has no code, because nobody handles it. Tests use `expect`.
- **A7. A failed assertion becomes state at the nearest boundary**, through `attempt` (**E4**). On the page, the
  board being drawn is undrawn and the next frame tries again (design §5.3). In a tool, it escapes `run` as the loud
  stack trace it is.
- **A8. An assertion is not a failure.** `assert` is for what must never happen. A failure you know can occur is
  returned (**E1**), and `AssertionFailure` is never matched by `instanceof`.
- **A9. A ui file asserts nothing.** It reads readings and writes the document, and an invariant fails earlier, in
  core (design §10). Observation: an import of `lib/assert.ts` in a file `docs/structure.md` marks ui.
- **A10. An assertion the compiler already guarantees is not one.** Delete the line and run `bun run typecheck`: if
  the tree still type-checks and no narrowing was lost, it held nothing. A value crossing a boundary (**E5**) is
  not this case. **But first ask whether the type can be made exact**: an assertion over a type that could have been
  precise covers for a loose type.

## Errors

The failure map is design §5.3 for the page and design §6 for the scraper.

- **E1. Two kinds of failure, and they never share a mechanism.** A failure that can happen — the ranking answered
  `429`, a file is truncated, a cell does not parse — is **returned** beside the value and never thrown (design T1,
  decided 2026-12-13). A broken invariant is an **assertion**. Nothing of ours throws on purpose except an assertion.
  **A bound on what arrives from outside is checked once, at the edge that reads it**, and fails there as a returned
  failure. Past the edge the same bound is an assertion. A failure class exists only where its reason changes what
  happens next.
- **E2. What can fail answers `Value | SomeFailure`, and nothing else.** No box, no `{ ok }` union, no combinator:
  every call site branches with `instanceof`, which is **S1**'s explicit control flow. `main` spelled a failure four
  ways — a `throw`, an `{ ok }` union, a `null` and an assertion — and nothing checked that each met a fate
  (design §1).
- **E3. A failure is a branded class, one per reason, with a `code`.** Two abstract bases, deliberately disjoint, so
  a branch on one side cannot take the other's failure for its own:

  | Base | Side | `name` |
  | --- | --- | --- |
  | `MargoStatError` | the page, a player's browser | `MargoStat/…` |
  | `MargoStatToolError` | the scraper and the tools, a terminal | `MargoStatTool/…` |

  The brand goes in `name`, where a console shows it first. The original is its `cause` when wrapping. A bound in it
  is `maximum: number`, filled from the constant that owns the number. Observation: a bare `new Error(…)`, or
  `extends Error` outside the two base files and `lib/assert.ts`.
- **E4. A broad catch stands in exactly two functions**: `attempt` in `lib/errors.ts`, which answers what the call
  returned or a `Caught` holding what was thrown, and its asynchronous twin `settle` in `lib/ports/settle.ts`, which
  answers the same of a promise. `settle` stands in `lib/ports/` because the rest of `lib/` is synchronous (**S9**);
  decided 2026-12-13 by the maintainer. Each call to either sits at one of **E5**'s boundaries. Observation: a
  `catch`, or a `.then` handed a rejection handler, anywhere else in `lib/`, `shared/`, `scraper/`, `web/` or `tools/`. Paid for in `main`: `getLatestSnapshotCount` swallowed
  everything down to a typo of ours and answered `null`, which reads as "a world with no history".
- **E5. The boundaries are enumerable, and a new one is `[ASK]`.** An unlisted broad catch cannot be told from a
  swallowed bug.

  | Boundary | Side | A failure there becomes |
  | --- | --- | --- |
  | fetching a published file: `fetch`, its body, its JSON | page | that file's failure, design §5.3 |
  | one board drawn in a frame | page | that board undrawn, in place |
  | a callback handed to the browser: a listener, a frame, a timer | page | that gesture or frame dropped, marked |
  | a call into Chart.js | page | that chart undrawn |
  | the ranking over HTTP | scraper | a `LadderFailure`, design §7 |
  | reading the ranking's markup with `cheerio` | scraper | that page's failure, design §8 |
  | the file system: a read, a temp file, a rename | scraper, tools | a `StoreFailure`, design §7 |

- **E6. `null` or a failure: the reason decides.** `T | null` in a type means the source did not state it, which is
  a fact. A reading answers `T | null` where it has **one** reason to fail and its name says it, as every primitive
  of `lib/` does (**C12**). Where it has more than one, or where the reason must travel on, it answers a failure.
  **`0` is never a failed read**: zero is a measurement.
- **E7. Every failure meets a fate, and the compiler holds the table.** Each side has a `FAILURE_FATES` record keyed
  by `code`, so a new failure class without an entry fails `bun run typecheck`.
- **E8. Writing asserts; reading never throws.** A writer (`encode…`, `format…`) asserts its input, because the
  number is ours by then.
- **E9. No failure is discarded silently.** Every caught failure leaves a visible mark where its boundary says, and
  exactly one branded console entry, once per kind, never once per render (**U4**).
- **E10. Every callback handed to an API we did not write is guarded at the handover**: a listener, a frame, a
  timer. A throw out of one unwinds into a dispatch loop that drops it, so the gesture does nothing and nobody sees a
  mark.
- **E11.** A promise is awaited, or handed a rejection handler in the same statement.
- **E12. A tool is `run(arguments, io)` and answers an exit code** (design T7, §6.1). It is `0` when everything
  went as asked, `1` when a failure was met (a world failed, a file was refused), and `2` for a command line it does
  not understand, after naming what it did not understand. Every failure is reported before `run` returns. The
  file's `if (import.meta.main)` block is the only place that touches `process`.

## Ports

- **I1. An interface exists where there are two implementations.** A port, an interface over something this program
  does not control, has the real implementation and the simulated one (design §7). The simulated one is what earns it
  the interface. A pure function has one implementation and stays a function.
- **I2.** An object that holds state may be described by an interface with one implementation, because the
  interface describes an object that exists anyway.
- **I3.** Where a consumer must be handed a function, it takes a parameter of a function type, at the **second**
  consumer (**C7**), and never an object wrapping one method.

## Naming

- **N1.** `camelCase` for functions and variables, `PascalCase` for types, `SCREAMING_SNAKE_CASE` for module
  constants, kebab-case for files.
- **N2. A function name starts with the action it performs, and each verb means one kind of work.** This binds every
  function, not only the exported ones.

  | Verb | Means | Purity (**P1**) |
  | --- | --- | --- |
  | `init` | builds an object that holds state and something outside it | none |
  | `on` | reacts to input from outside; a callback's name | none |
  | `run` | a program's entry: `(arguments, io) → exit code` (**E12**) | none |
  | `read` | takes a value from outside this program, through a port | none |
  | `write` | puts a value outside this program, through a port | none |
  | `render` | builds or updates the document | none |
  | `mark` | sets a flag an event's entry acts on (`markStale`) | weak |
  | `parse` | text → our structure | strong |
  | `encode` | our structure → text another program reads: a file, an address | strong |
  | `format` | a value → text a person reads | strong |
  | `fold` | many readings → one summary | strong |
  | `count` | counts what matches | strong |
  | `tally` | sums figures | strong |
  | `calculate` | works a figure out of its parameters by arithmetic | strong |
  | `pick` | chooses one of several by a rule, or `null` | strong |
  | `check` | holds a reading against a bound; answers the breach or `null` | strong |
  | `stitch` | joins the pages of one walk into one list (**R5**) | strong |
  | `apply` | a state and an intent → the next state | strong |
  | `compare` | orders two values | strong |
  | `verify` | asserts the invariants of a whole structure | strong |
  | `attempt` | calls what may throw; answers its value or a `Caught` (**E4**) | as its call |
  | `expect` | fails a test unless something holds; tests only | strong |
  | `compose` | a new value made of several, where no verb above fits | strong |

  **There is no `get`.** In `main` it started 37 exported functions and meant three things: arithmetic
  (`getActivityBucket`), a file read (`getLatestSnapshotCount`) and the network (`getJsonFromUrl`) (design §1).
  `compose` is the residue, not the default. Another verb is allowed where it is more precise, never as a synonym
  for one above, and its purity is none. A predicate opened by **N5**'s prefixes is strong. Observation: a function
  in `lib/`, `shared/`, `scraper/`, `web/` or `tools/` whose name starts with `get`.
- **N3. Units and qualifiers go last**, by descending significance, in constants too: `PAGES_MAXIMUM`,
  `pauseMillisecondsMinimum`. A bound is a qualifier like any other. **A unit is spelled in full**: `Milliseconds`,
  never `Ms`.
- **N4. No contractions, a single letter included.** `button`, not `btn`; `row`, not `r`; `maximum`, not `max`.
  Abbreviate only where the ranking does, and say so in a comment. `$` for a loaded Cheerio document and `_` for a
  parameter nobody reads are that library's and the language's spelling. _(by reading)_
- **N5. A boolean carries a prefix that says what it answers**: `is`, `was`, `has`, `does`, `should`. It names the
  state that holds and is negated where it is read: `!isDrawn`, never `isNotDrawn` or `isEnabled` used negated.
- **N6. A variable is never named exactly a verb, and a function never only a verb.** An accessor named like a value
  reads like a value: `baseTrend()` and `currentSnapshot()` in `main` were calls that looked like fields, and
  `const read` for a list of lines read as a call that never happens.
- **N7. Files are kebab-case and name their contents, not their category.** `utils`, `helpers`, `common`, `misc` and
  `index` are never created here. Types name the thing, not its shape: `SnapshotSummary`, not `SnapshotData`.
- **N8.** Use the term `CONTEXT.md` gives, and never one it lists under _Avoid_. _(by reading)_
- **N9. A name somebody else chose is spelled once**, in the map of the code that reads it (`PROFESSION_BY_LETTER`,
  the ranking's columns), keyed by a name of ours. Everything past that reader carries our name.
- **N10.** A collection is plural and never names its container: `snapshots`, not `snapshotList`. A map is named for
  its lookup: `countByLevel`.
- **N11. A closed set of our own strings has one vocabulary object**, its type derived from it:
  `const SEVERITY = { suspect: "suspect", undrawn: "undrawn" } as const`. Code names a word by its key. A string
  arriving from outside is checked against the vocabulary's values, **and only there**. No `enum`, no
  `Object.freeze`. Every union with a `kind` has a vocabulary object.
- **N12. A failure class is named for what failed and how**: `LadderRefused`, `SnapshotTruncated`. A union of them a
  function answers is `…Failure`. _(by reading)_
- **N13. A task says what its tool does, and the tool's file is named for the task.** A task is `area:what-it-does`
  and runs the file of that name under `tools/`, `:` read as `-`. A task that is another plus a flag runs that one's
  file: `scrape:check` runs `tools/scrape.ts --check`. Every tool answers `--help`.

A name that belongs to somebody else's interface is exempt: `fetch` as Bun's server handler, the DOM methods a stub
has to answer to, `set` in a property descriptor, `byProf` as a column of `trends.json`.

## Code

- **C1. A module reads top-down**: imports, types, constants, then functions, the entry first. A function the module
  does not export stands under the first function that calls it. _(by reading)_
- **C2. A comment earns its place by carrying one of five things**: a measurement, with the material and the date it
  was taken on; a constraint somebody else's system imposes; a rejected alternative and why it lost; a trap somebody
  will otherwise fall into twice; the heading of a block **S3** wrote into its caller. Length is not the axis.
  Comments never say what the code does. _(by reading)_
- **C3.** A comment states what is true of the code **now**, never how it came to be. _(by reading)_
- **C4.** A file's docblock says what the file is for, in at most eight lines of prose. Plain description belongs
  there and nowhere else.
- **C5. Every import is written from the repository root**: `@/lib/assert.ts`, never `./assert.ts`, at no depth, and
  always with the extension. `@/*` maps to the root (`tsconfig.json`), so a path reads the same wherever it appears.
  Observation: an import specifier starting with `.`.
- **C6. The domains import downward, and so do the layers within them.** `lib/` imports nothing of ours but
  itself. `shared/` imports `lib/`. `scraper/` and `web/` import `shared/` and `lib/`, and **never each other**: the
  page bundles no `cheerio` because nothing in `web/` can reach the ranking's parser. `tools/` imports anything
  below, and nothing imports `tools/`. Within the domains, by the layer `docs/structure.md` gives each file: core
  imports core; port and ui import core, and not each other; runtime imports all three. The document belongs to
  `web/document.ts`, and Chart.js owns its canvases (design §10). Observation: an import against either direction.
- **C7. Nothing exists before it is needed**: files, directories, modules, tools, guards and documents alike. A
  shared module appears at the **second** consumer; a guard, when there is something to guard; a tool, with the
  question it answers. `main` deleted a whole module that existed "for later" (`aggregate.ts`, whose fields no view
  read), and `NEVER_ONLINE_DAYS` outlived a format rebuild because nobody held it. An idea with no consumer today is
  described in `docs/`, not committed as code.
- **C8. A file holds one subject, however long that subject runs.** A **second** subject forces a split, never a line
  count.
- **C9.** No file only re-exports; the import goes to the real module.
- **C10. No `!` in `lib/`, `shared/`, `scraper/`, `web/` or `tools/`.** Use `assertDefined`, after asking whether the type can be made
  exact (**A10**). Tests keep `!`.
- **C11. A value never wears a type nobody checked.** No type assertion but `as const` and `satisfies`, no `any`, no
  `@ts-` directive. A value is narrowed by a guard: a `value is X` predicate, an `instanceof`, a field reader. The
  case that keeps escaping is `JSON.parse`: `JSON.parse(…) as FilterFile` is how a truncated file became a snapshot
  with `undefined` columns (`main:AGENTS.md §9.5`). Tests keep the cast.
- **C12. A construct with more than one spelling in JavaScript, or one that can answer a value nobody wrote, belongs
  to a primitive in `lib/`.** `Number("")` is `0`, and `0` is a good honor reading, so a cell that arrived empty must
  not look like one that arrived as zero. The modules came over from `main:src/lib/` in design §11 step 1, and each
  one's docblock lists what its construct invents:

  | Module | Owns |
  | --- | --- |
  | `lib/number-text.ts` | `Number()`, `parseInt`, `parseFloat`, unary `+`, `typeof … === "number"`, `String()` on a number |
  | `lib/json-text.ts` | `JSON.parse` and its `try`/`catch`, `JSON.stringify` |
  | `lib/timestamp.ts` | `Date.parse`, `new Date(text)` |
  | `lib/text-order.ts` | `localeCompare`: which snapshot is newest must not depend on a locale |
  | `lib/byte-size.ts` | `1024` and its powers |

  Reading answers `null` and throws nothing; writing asserts (**E8**). Look in `lib/` first. A construct that meets
  the criterion and is not there is added there, even for one caller, with its row above.
- **C13. A literal earns a name by being spelled twice, or by deciding something**, and not by "no magic numbers".
  `maxRotation: 45` says what it is. A literal shared across a **file boundary** is a different problem that a name
  does not solve: there the answer is one address and a guard.
- **C14. Two spellings of one answer need a guard.** One is the reference, and a test compares the other against it
  over real material: the activity buckets, the filter predicate, the summary of a snapshot, `levels.json` against
  `trends.json` (design §4.2). **First ask why there are two.** In `main`, `getActivityBucket` was written twice with a
  test holding the copies equal. The test was right and the second copy was not.
- **C15. What can be a table is a table.** A choice that answers one fixed value for another is a lookup in a
  vocabulary-keyed record, and a branch stands where its cases do different work.
- **C16. No linter, by choice: the compiler replaces it.** `strict`, `noUnusedLocals`, `noUnusedParameters`,
  `noUncheckedIndexedAccess`. Weakening any is `[ASK]`. Dead code survived two rebuilds in `main` before the flags
  held it.
- **C17.** The standard library is asked before a function is written. Where its edge case differs from the one
  needed, keep your own and name the difference where the code stands.
- **C18. The bundle is output, never a source.** `dist/site/page.js` is gitignored and rebuilt by `site:build`, and no
  rule or test reads its code for behaviour: one read over it would be read over a transformation of what it means
  to hold. `test/tools/site-build.test.ts` builds its own copy to hold what goes into it (its export, its sources)
  and nothing else.

## The ranking

The ranking is somebody else's service and our only source. Its markup and its columns are dated claims (**V1**).

- **R1. One request per second is the default, and 250 ms is the floor.** At 400 ms the ranking answers `429`.
  `robots.txt` does not forbid `/ladder` and Margonem's own `sitemap.xml` lists those paths, which is not an
  invitation to hammer it.
- **R2. A retry retries one page.** It used to rewind the whole world to page 1: for the largest world that is
  hundreds of pages, up to four times, after a quarter of an hour of work.
- **R3. The server's hint may lengthen a pause and never shorten it.** `Retry-After: 0` is a real answer, and
  `suggested ?? own` let it through, because `0 ?? x` is `0`: four requests went out back to back.
- **R4. One strange row must not take down a world.** A row that cannot be read is rejected with a reason (**E1**).
  Only above 1% of a page is the markup taken to have changed, and the world fails.
- **R5. The pages of a walk are stitched, never concatenated.** `?page=N` is an offset into a live list, and a round
  spends minutes on a world. A character inserted above the current page pushes the tail of it onto the next one, and
  one leaving pulls characters past unseen. Stitching drops a `charId` already fetched and keeps the first copy,
  because row *i* is rank *i+1*. Measured 2026-08-27: 150 rows across the published snapshots were fetched twice,
  122 of them luvia's (`docs/2026-08-27-page-boundary-overlap.md`).
- **R6. A snapshot's `count` is a floor, not a population.** The repeats can be removed; the characters the list
  shifted past leave nothing to find them by. One luvia snapshot double-counted 52 rows and missed at least 20
  characters. `[NEVER]` present it as an exact population, and `[NEVER]` estimate the difference.
- **R7. The "#" column is an offset, not a rank.** It reads `(page − 1) · 100 + i + 1` and is contiguous by
  construction (probed 2026-08-27: luvia page 2 prints 101..200, page 3 prints 201..300), so a sequence check over it
  passes on every snapshot, the broken ones included. Identity is `charId` and nothing else.
- **R8. The population guard writes rather than rejects.** A snapshot whose population dropped past the threshold
  against the previous one is written and flagged `suspect`. Losing a whole round hurts more than a snapshot with a
  warning, and the warning reaches the page.
- **R9. `bun run scrape:check` before a full scrape.** Margonem changed the table layout once, and the scraper fell
  over on all twenty worlds while exiting with code 0. A round runs over an hour, and a world it misses cannot be
  fetched again later (**D1**).
- **R10. The user agent says who is knocking**: `Mozilla/5.0 (margostat scraper)`. `[NEVER]` disguise the scraper
  as a browser.

## Data

`public/worlds/` is the ranking as it stood at a moment in time. **The ranking has no history**, so whatever was not
scraped then cannot be recovered now. It is evidence, not test data, and so is `test/fixtures/`. The formats are
design §4 and `main:AGENTS.md §9.2`. What each field means, and the trap it carries, is `CONTEXT.md`'s.

- **D1. `public/worlds/`, `test/fixtures/` and `test/transcripts/` are never edited to make anything pass, and any
  change at all is `[ASK]`**: reformatting, a migration (even one provably lossless), a `git mv`.
- **D2. A migration is lossless and verified row by row against the originals in git**, and it refuses rather than
  substitutes: a row it cannot read stops the migration.
- **D3. Snapshots are discovered by reading the directory**, never from a hand-kept list of names.
- **D4. Every write into `public/` is atomic**: a temp file and a rename, through the store (design §7). `Bun.write`
  truncates first, so a Ctrl-C mid-write left a truncated snapshot. That snapshot then took down `JSON.parse` in the
  manifest build, which is both the tail of an hour-long round and the rebuild meant to repair it.
- **D5.** An empty world directory fails its own test.
- **D6. Nothing produces a value the ranking did not carry.** `0` is a measurement, so a field that could not be read
  never becomes `0`, never copies its neighbour, never borrows the previous snapshot's value. Unknown is `null`.
- **D7. The data contract is `[ASK]`**: `SNAPSHOT_SCHEMA`, the `.f.json`/`.n.json` pair, `manifest.json`,
  `trends.json` and the level files of design §4.2. Every published file and every shared link is downstream of it.
- **D8. The artefact is a budget and a filtered history is a price, and both are measured, never estimated in
  prose.** GitHub Pages caps the artefact at 1 GB. The price is what a visitor's fetches cost, shown and not capped
  (**U14**). Both are measured in gzip over the files themselves: the raw-to-gzip ratio was 4.18 for one world and
  4.85 for another, so a constant misjudges one of them by 15%. `bun run data:status` measures both.
  `docs/2026-08-01-size-budget.md` works out the rounds left.
- **D9. Changing what a round costs is `[ASK]`**: a new field in a `.f.json`, a new world, a change of interval.

## The page

What a player sees is design §3; its tokens are `DESIGN.md`'s.

- **U1. A number that might be wrong never looks like a number that is right.**
- **U2. Two severities, and a third is `[ASK]`.** **Suspect**: the numbers drew, but the material may be short, and
  the figure is marked beside itself. **Undrawn**: a board could not be drawn and is replaced in place by a short
  marker, with everything else unaffected.
- **U3. Never interrupt.** No `alert`, `confirm`, `prompt`, modal or stolen focus.
- **U4. Never vanish, never swallow.** A failure never blanks the page; only the part that failed is replaced, in
  place (**E9**).
- **U5. The warning goes where the consequence is**, next to the figure it concerns, never in a global banner. A
  `suspect` snapshot marks its own point.
- **U6. Unknown and zero stay apart on screen**, not only in the data. Zero happened and measured nothing; unknown
  could not be read.
- **U7. A snapshot that did not load gets no point.** No interpolation, no unfiltered figure from the aggregate in
  its place. A hole makes a longer interval, and a rate divides by the real elapsed time, so it stays honest.
- **U8. The time axis comes from the aggregate, never from what was fetched.** Filtering can take points away, never
  the period a chart describes.
- **U9. `null` in `days` becomes `−1` in a typed array, and the never-online check comes before the threshold.**
  `−1 > maximum` is false, so a reversed order puts accounts never used into every activity threshold. One place:
  `isNeverOnline` in `shared/vocabulary.ts`.
- **U10. The denominator of a share is the unfiltered population**, not the filtered set, which would sum to 100%.
- **U11. An activity filter eats the thresholds wider than itself.** At "≤ 3 dni" the "≤ 7 dni" threshold counts the
  same players as the matches, and three lines on top of each other look like confirmation of something.
- **U12. A file is fetched once, and only from behind the debounce.** One map from file to promise. Fetching from
  the `input` handler in `main` pulled the same set of files once per keystroke. A test counts fetches per URL.
- **U13. Read a `<select>`'s value before replacing its options.** The browser picks the first option even when the
  previous value is still on the list. It stayed hidden while the view was tested against a hand-written DOM stub,
  which is why the page's tests run against `happy-dom` and stub only what is not a document.
- **U14. A fetch past the start's files says what it costs while it is being spent.** A filtered history reaches
  every snapshot of one world, with no ceiling and no button. The status line shows its price, with a `~` because
  `bytes` prices the newest snapshot and older ones are smaller. The same holds for every level file that a narrowed
  filter fetches on "Wszystkie światy" (design §4.2). What comes back when a history outgrows a browser is never a
  count of snapshots (`docs/2026-08-28-history-without-a-budget.md`).
- **U15. One render per frame.** A gesture, a fetched file or an address change marks the view stale, and one frame
  computes and draws once. A hover and a drag write straight into the document and recompute nothing: the levels
  board took 40 ms a redraw, measured 2026-12-13 (design T8).
- **U16. What decides what is counted sits in one copy, in the sticky bar** (design §3.2). In `main` the filter
  stood 961 px above the first chart, so the two were never seen together.

## Language

- **L1. Write English**: code, comments, tests, documents, commits. An identifier never carries a Polish character.
- **L2. One exception: the text a player reads**, and what must match the ranking's own spelling:
  - every Polish string a player reads, in the ui files of `web/` and in the page's markup (`index.html`, `trends.html`,
    `404.html`): titles, labels, `aria-label`s, placeholders, status and error copy, `lang="pl"`;
  - the profession names, and the keys that match scraped material: the ranking's letter code, its "N dni temu",
    the captured page in `test/fixtures/`;
  - `suspect.reason`, which a snapshot carries and the page renders verbatim;
  - the tests that pin all of the above.

  A guard holds the list of files allowed to speak Polish in both directions, so a file that stops speaking it drops
  off rather than guarding nothing.
- **L3. Identifiers around a Polish string stay English, and a Polish sentence never carries our vocabulary.** A
  player is told what the data cannot show, not why our reader could not read it. A failure's `code` stays English
  even where the sentence drawn from it is Polish.
- **L4. The words of an address are a contract with every link already shared.** `od`, `do`, `dni`, `na`, `wobec`,
  `prog` and `prof` (design §3.3), and the old links' `world`, `date`, `minLevel`, `maxLevel`, `maxDays`, `udzial`,
  `minHonor` and `maxHonor`, which are read as design §3.3 translates them. `[NEVER]` give one of them another
  meaning.

## Evidence and claims

- **V1. A claim about the ranking carries the date it was read**, negative claims included. Its markup and its
  columns are somebody else's system: dated, or a guess.
- **V2. A measurement over the data names the material it was taken on**: the world and the snapshot, or the set and
  its commit. "The snapshots" goes stale on the next round.
- **V3. Never leave a number in prose that a machine could compute of the tree or the data as it stands**: snapshot
  counts, file sizes, test counts. Measure at read time with `bun run data:status`. A stale number reads exactly like
  a measured one, and the last drift stood for two rounds. A historical measurement is a different thing and stays.
- **V4. Do not trust a hypothesis — measure.** "The chart is unreadable because of level 1" was false, and one command
  over the data on disk said so.

## Verification

- **W1. Run the gate after every change, including a one-line edit.** The gate is `bun run check`: typecheck, then
  every test. It does not build `dist/site/`, and nothing under test reads it. Nothing is done until it is green.
- **W2. Prove a new test can fail.** Break what it covers, watch it go red, restore from a copy. Confirm the break
  landed before reading the verdict. Say in the commit what you broke and what lit up.
- **W3.** A mutation that lights nothing is a finding: a missing test or an inert line.
- **W4. Test the boundary from both sides, and zero is a boundary.** A level cannot be zero but honor can, and
  `days: 0` means "today". A test at `0` needs one at `1` beside it, and one below where the type allows: honor
  reaches −35, and `days` carries −1.
- **W5. Two sides of an assertion that can agree by arithmetic are not being compared.**
  `expect(tableRows).toBe(chartPoints)` passed for months over a table missing its oldest snapshot in every world:
  the header plus n−1 change rows also comes to n. Assert the **contents** of the boundary row, not only the count.
- **W6. A test compares against the truth, not against itself**: the parser against a captured ranking page, the
  filters against a real snapshot in the old schema. A test reading another program's output holds a transcript,
  never a typed sample.
- **W7. Read back the result of a scripted edit**, and the whole unit around it. A pattern that no longer matches
  does nothing and says nothing.
- **W8. What `main`'s code computed is the expectation**, as `test/transcripts/` holds it, and a difference is a
  finding in one of the two. The branch may replace `main` only on design §11's conditions. `[NEVER]` update an
  expectation merely to make a change pass.
- **W9. What a round teaches goes to one of three places, in order**: a guard, if a machine can check it; a rule
  here, if it needs judgment, naming the cost that produced it; the commit message, if it is neither. There is no
  file of accumulated lessons.
- **W10. A round is: understand the problem, change the smallest thing that addresses it, run the gate, report.**
  The report says what changed, what was validated and what came back, and what was **not** done and why. A failure
  comes with its output, and a skipped step is named. A change that needs a plan gets one written down before the
  code.

## Git

- **G1. Ask before committing or pushing.** Otherwise a round ends with the changes in the working tree and a report.
- **G2.** Conventional Commits, in English: `type(scope): effect`. The header names the **effect**, not the activity:
  "the history ceiling is priced in bytes", not "change the snapshot window".
- **G3. The body is the primary record of reasoning**, with no length limit. It carries numbers rather than
  adjectives, what decided it (a measurement, or taste — say which), the rejected alternatives, what you broke and
  what lit up, and what stays open.
- **G4. A scrape round is committed on its own, as `scrape: …`**, with no source change. A round rewrites
  `manifest.json` and `trends.json` and adds tens of megabytes, and a code change hiding in that diff is one nobody
  will read.
- **G5.** Every commit leaves the gate green on its own, including when one change is split across several.
- **G6. The rewrite lands on `rewrite/2026-12`, and `main` keeps scraping and publishing.** A push to `main`
  publishes: `deploy.yml` runs the gate first and does not publish without it. Replacing `main` with this branch is
  `[ASK]`, even once design §11's conditions hold.
- **G7.** Never bypass a hook.

## Audits

An **audit** is one round that reads the whole repository and writes down what it found. It measures the half the
gate cannot report, since a guarded rule passes by construction.

- **AU1.** An audit carries the commit it read and says what was not read: *not looked at*, *looked at and clean*
  and *a finding* are three answers. It names a file and a line per finding.
- **AU2. Every finding closes into one of W9's three places, or is declined with a reason.** Leaving it open is not
  an answer.
- **AU3.** `[NEVER]` fix while auditing, and `[NEVER]` append to a closed audit: the next one is a new file. Deleting
  one is `[ASK]`.

Open one unasked when the same class of fault turns up in two rounds, or when a round touches a layer no audit has
read.

## Ask first

- Committing or pushing (**G1**), and replacing `main` with this branch (**G6**).
- Anything under `public/worlds/`, `test/fixtures/` or `test/transcripts/` (**D1**).
- The data contract (**D7**), and anything that changes what a round costs (**D9**).
- Adding or removing a world. One that leaves stops being scraped; one that joins starts a history that cannot be
  backfilled.
- Deleting or skipping a test, including "it's obsolete".
- Adding a runtime dependency. A `devDependency` reaches no browser and is an ordinary judgment call.
- Turning off a compiler flag, or narrowing or turning off a guard, to pass.
- Adding a file nothing uses yet (**C7**).
- A new boundary (**E5**), a new unbounded collection (**S7**), a third severity (**U2**).

## Never

- **Edit captured material to make a test pass.** If the fixture contradicts the code, the code or the understanding
  is wrong.
- **Invent data the ranking does not carry** (**D6**).
- **Fetch anything the repository does not publish.** The page reads only what this repository publishes, from its
  own origin. No CDN, no analytics, no font host. Chart.js and the Buy Me a Coffee image are vendored for this
  reason.
- **Put `public/worlds/`, `test/fixtures/` or `test/transcripts/` under an open-source licence.** `LICENSE` is
  plain MIT and covers the code only, with not a word about the data: GitHub detects a licence by similarity to a
  template, and a note about scope would change the detected licence to "Other". `NOTICE.md` owns the scope.
- **Disguise the scraper as a browser** (**R10**).
- **Comment the obvious** (**C2**).
- **Leave a computable number in prose** (**V3**).

## Guard register

Every guard that **exists**, and nothing listed before it runs. A guard joins this table in the commit that makes it
pass. A rule not here is held by reading until a guard for it runs, and a rule marked _(by reading)_ stays out for
good. **A guard is proved by a sample it must flag and a sample it must not**: the first catches a guard that stopped
finding its subject, and only the second catches one that finds too much.

| Guard | Holds |
| --- | --- |
| `bun run typecheck`: `strict`, `noUnusedLocals`, `noUnusedParameters`, `noUncheckedIndexedAccess` | **C16**, **S5**: parameters |
| `deploy.yml`: the gate before every publish; `ci.yml`: the gate and `site:build` on every push and pull request | **W1** |
| `test/web/page-style.test.ts` | `DESIGN.md`'s Token Rule over `web/`, its `:root` equal to the token tables, its contrast figures measured |
| `test/tools/language.test.ts` | **L1**–**L2** over `lib/`, `shared/`, `scraper/`, `web/`, `tools/` and `test/`: the files allowed to speak Polish, in both directions |
| `test/tools/layers.test.ts` | **S9**, **A9** and **C6** over `lib/`, `shared/`, `scraper/`, `web/` and `tools/`, each file's layer read from `docs/structure.md`, whose rows it holds equal to the files |

`main`'s `source-layout` and `type-agreement` guards went with the code they held. Their rules over this tree are
held by reading until a guard of this file's runs.
