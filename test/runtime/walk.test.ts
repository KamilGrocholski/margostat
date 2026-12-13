import { describe, expect, test } from "bun:test";
import { load } from "cheerio";
import { Caught } from "@/libs/errors.ts";
import { LadderRowsRejected } from "@/src/core/check-rejected-rows.ts";
import { STREAM, type Stream } from "@/src/ports/console.ts";
import { LadderRefused, LadderUnreachable, type LadderFailure } from "@/src/ports/ladder.ts";
import { encodeLadderPageText, initSimulatedLadder, type LadderScript } from "@/src/ports/simulated-ladder.ts";
import { initSimulatedSnapshotStore } from "@/src/ports/simulated-snapshot-store.ts";
import { initSimulatedTime } from "@/src/ports/simulated-time.ts";
import { StoreFailed } from "@/src/ports/file-system.ts";
import { SnapshotUnreadable } from "@/src/ports/snapshot-store.ts";
import { walkWorld, WalkAbandoned, type WorldWalk } from "@/src/runtime/walk.ts";

const captured = await Bun.file("test/fixtures/ladder-aether-p1.html").text();
const START = Date.UTC(2026, 11, 13, 8, 29, 29, 885);
const SETTINGS = { intervalMilliseconds: 1000, dropThreshold: 0.05, isCheck: false };

function composeCharIds(first: number, count: number): number[] {
  return Array.from({ length: count }, (_, index) => first + index);
}

// A world of 240 characters on three pages, as the ranking would print it.
const PAGES = [
  encodeLadderPageText(captured, composeCharIds(1, 100), 3),
  encodeLadderPageText(captured, composeCharIds(101, 100), 3),
  encodeLadderPageText(captured, composeCharIds(201, 40), 3),
];

function answerPage(page: number): string {
  const text = PAGES[page - 1];
  if (text === undefined) throw new Error(`no page ${page} in this world`);
  return text;
}

function breakHonor(text: string, rowCount: number): string {
  const $ = load(text);
  $("tbody tr td.long-ph").slice(0, rowCount).text("brak");
  return $.html();
}

function composeWalk(script: LadderScript, files: ReadonlyMap<string, string> = new Map(), filesBeforeCut: number | null = null) {
  const ladder = initSimulatedLadder(script);
  const store = initSimulatedSnapshotStore(files, filesBeforeCut);
  const time = initSimulatedTime(START);
  const written: { stream: Stream; text: string }[] = [];
  const ports = { ladder, store, clock: time, timer: time, console: { write: (stream: Stream, text: string) => void written.push({ stream, text }) } };
  return { ladder, store, time, written, ports };
}

function expectWalk(answer: WorldWalk | WalkAbandoned): WorldWalk {
  if (answer instanceof WalkAbandoned) throw new Error(`expected a walk, got ${answer.message}`);
  return answer;
}

const refused = (retryAfterMilliseconds: number | null): LadderFailure =>
  new LadderRefused("https://www.margonem.pl/ladder/aether?page=2", 429, retryAfterMilliseconds);

describe("a walk nothing went wrong in", () => {
  test("reads every page in order, waits the interval between them, and writes one pair", async () => {
    const { ladder, store, time, ports } = composeWalk((_, page) => answerPage(page));
    const walk = expectWalk(await walkWorld("aether", ports, SETTINGS));

    expect(ladder.readRequests().map((request) => request.page)).toEqual([1, 2, 3]);
    expect(time.readWaits()).toEqual([1000, 1000]);
    expect(walk).toMatchObject({ count: 240, totalPages: 3, pagesRead: 3, overlapRows: 0, suspect: null, snapshotId: "2026-12-13T08-29-29" });

    const files = store.readFiles();
    expect([...files.keys()].sort()).toEqual(["aether/2026-12-13T08-29-29.f.json", "aether/2026-12-13T08-29-29.n.json"]);
    const filters = JSON.parse(files.get("aether/2026-12-13T08-29-29.f.json")!);
    expect(filters).toMatchObject({ world: "aether", count: 240, pages: 3, skippedRows: 0, overlapRows: 0 });
    expect(filters.startedAt).toBe("2026-12-13T08:29:29.885Z");
    // Two pauses of a second passed during the walk.
    expect(filters.finishedAt).toBe("2026-12-13T08:29:31.885Z");
    expect(filters.suspect).toBeUndefined();
    const names = JSON.parse(files.get("aether/2026-12-13T08-29-29.n.json")!);
    expect(names.charId).toEqual(composeCharIds(1, 240));
  });

  test("the page count is page 1's, and a later page that says otherwise does not move it", async () => {
    const longer = encodeLadderPageText(captured, composeCharIds(101, 100), 9);
    const { ladder, ports } = composeWalk((_, page) => (page === 2 ? longer : answerPage(page)));
    expect(expectWalk(await walkWorld("aether", ports, SETTINGS)).totalPages).toBe(3);
    expect(ladder.readRequests()).toHaveLength(3);
  });
});

describe("a ranking that moved under the walk (R5)", () => {
  test("a character pushed onto the next page is dropped and counted, the first copy kept", async () => {
    const shifted = encodeLadderPageText(captured, composeCharIds(100, 100), 3);
    const { store, ports } = composeWalk((_, page) => (page === 2 ? shifted : answerPage(page)));
    const walk = expectWalk(await walkWorld("aether", ports, SETTINGS));

    expect(walk).toMatchObject({ count: 239, overlapRows: 1, shiftedBoundaries: 1 });
    const filters = JSON.parse(store.readFiles().get("aether/2026-12-13T08-29-29.f.json")!);
    expect(filters.overlapRows).toBe(1);
  });

  // A repeat was never a character: the guard is asked about 239, not the 240 rows walked.
  // Against 252, 239 is a drop of 5.2% and 240 one of 4.8%, so only the stitched count is suspect.
  test("the population guard is asked about the stitched count, not the rows walked", async () => {
    const shifted = encodeLadderPageText(captured, composeCharIds(100, 100), 3);
    const files = new Map([["aether/2026-12-02T06-37-19.f.json", '{"count":252}']]);
    const { ports } = composeWalk((_, page) => (page === 2 ? shifted : answerPage(page)), files);
    expect(expectWalk(await walkWorld("aether", ports, SETTINGS)).suspect).toMatchObject({ count: 239, previousCount: 252 });
  });
});

describe("a page that failed is retried alone, never the world (R2)", () => {
  test("a 429 asking for 30 s is waited out, and only page 2 is asked for again", async () => {
    const { ladder, time, ports } = composeWalk((_, page, asked) => (page === 2 && asked === 1 ? refused(30_000) : answerPage(page)));
    expectWalk(await walkWorld("aether", ports, SETTINGS));

    expect(ladder.readRequests().map((request) => request.page)).toEqual([1, 2, 2, 3]);
    expect(time.readWaits()).toEqual([1000, 30_000, 1000]);
  });

  // `suggested ?? own` let Retry-After: 0 through, and four requests went out back to back (R3).
  test("Retry-After: 0 still waits our own pause", async () => {
    const { time, ports } = composeWalk((_, page, asked) => (page === 2 && asked === 1 ? refused(0) : answerPage(page)));
    expectWalk(await walkWorld("aether", ports, SETTINGS));
    expect(time.readWaits()).toEqual([1000, 5000, 1000]);
  });

  test("a maintenance page with no table is asked for again", async () => {
    const { ladder, ports } = composeWalk((_, page, asked) =>
      page === 2 && asked === 1 ? "<html><body>Przerwa techniczna</body></html>" : answerPage(page),
    );
    expect(expectWalk(await walkWorld("aether", ports, SETTINGS)).count).toBe(240);
    expect(ladder.readRequests()).toHaveLength(4);
  });

  test("a page that fails every attempt gives the world up, after three retries, and writes nothing", async () => {
    const unreachable = new LadderUnreachable("https://www.margonem.pl/ladder/aether?page=2", new Caught("reset"));
    const { ladder, store, time, written, ports } = composeWalk((_, page) => (page === 2 ? unreachable : answerPage(page)));
    const answer = await walkWorld("aether", ports, SETTINGS);

    expect(answer).toBeInstanceOf(WalkAbandoned);
    expect((answer as WalkAbandoned).message).toStartWith("aether page 2: MargoStatTool/LadderUnreachable");
    expect((answer as WalkAbandoned).cause).toBe(unreachable);
    expect(ladder.readRequests().map((request) => request.page)).toEqual([1, 2, 2, 2, 2]);
    expect(time.readWaits()).toEqual([1000, 5000, 10_000, 20_000]);
    expect(store.readFiles().size).toBe(0);
    // Each retry leaves one branded line (E9).
    expect(written.filter((entry) => entry.stream === STREAM.error && entry.text.includes("MargoStatTool/LadderUnreachable"))).toHaveLength(3);
  });
});

describe("one strange row must not take down a world (R4)", () => {
  test("one rejected row of a hundred is skipped and counted", async () => {
    const { store, ports } = composeWalk((_, page) => (page === 2 ? breakHonor(answerPage(2), 1) : answerPage(page)));
    const walk = expectWalk(await walkWorld("aether", ports, SETTINGS));

    expect(walk).toMatchObject({ count: 239, rejectedRows: 1 });
    expect(JSON.parse(store.readFiles().get("aether/2026-12-13T08-29-29.f.json")!).skippedRows).toBe(1);
  });

  test("two of a hundred are a markup change, and past the retries the world is given up", async () => {
    const { ports } = composeWalk((_, page) => (page === 2 ? breakHonor(answerPage(2), 2) : answerPage(page)));
    const answer = await walkWorld("aether", ports, SETTINGS);
    expect(answer).toBeInstanceOf(WalkAbandoned);
    expect((answer as WalkAbandoned).cause).toBeInstanceOf(LadderRowsRejected);
  });
});

describe("the population guard (R8)", () => {
  const previous = (count: number) => new Map([["aether/2026-12-02T06-37-19.f.json", `{"schema":3,"count":${count}}`]]);

  test("a drop past the threshold is written and flagged, never refused", async () => {
    const { store, ports } = composeWalk((_, page) => answerPage(page), previous(300));
    const walk = expectWalk(await walkWorld("aether", ports, SETTINGS));

    expect(walk.suspect).toMatchObject({ previousCount: 300, count: 240, drop: 0.2 });
    const filters = JSON.parse(store.readFiles().get("aether/2026-12-13T08-29-29.f.json")!);
    expect(filters.suspect.reason).toContain("20.0%");
  });

  test("a drop within the threshold is not suspect", async () => {
    const { ports } = composeWalk((_, page) => answerPage(page), previous(250));
    expect(expectWalk(await walkWorld("aether", ports, SETTINGS)).suspect).toBeNull();
  });

  test("a previous snapshot cut off mid-write disarms the guard and says so, and the world is still written", async () => {
    const files = new Map([["aether/2026-12-02T06-37-19.f.json", '{"schema":3,"count":3869']]);
    const { store, written, ports } = composeWalk((_, page) => answerPage(page), files);
    const walk = expectWalk(await walkWorld("aether", ports, SETTINGS));

    expect(walk.guardDisarmed).toBeInstanceOf(SnapshotUnreadable);
    expect(walk.suspect).toBeNull();
    expect(store.readFiles().has("aether/2026-12-13T08-29-29.f.json")).toBe(true);
    expect(written.some((entry) => entry.stream === STREAM.error && entry.text.includes("MargoStatTool/SnapshotUnreadable"))).toBe(true);
  });
});

describe("a write cut off (D4)", () => {
  test("between the two files of a pair, the world is given up and the filter file stands alone", async () => {
    const { store, ports } = composeWalk((_, page) => answerPage(page), new Map(), 1);
    const answer = await walkWorld("aether", ports, SETTINGS);

    expect(answer).toBeInstanceOf(WalkAbandoned);
    expect((answer as WalkAbandoned).cause).toBeInstanceOf(StoreFailed);
    expect([...store.readFiles().keys()]).toEqual(["aether/2026-12-13T08-29-29.f.json"]);
  });

  test("before either file, nothing of the world is written", async () => {
    const { store, ports } = composeWalk((_, page) => answerPage(page), new Map(), 0);
    expect(await walkWorld("aether", ports, SETTINGS)).toBeInstanceOf(WalkAbandoned);
    expect(store.readFiles().size).toBe(0);
  });
});

describe("a check (R9)", () => {
  test("reads the first two pages, writes nothing, and asks the store nothing", async () => {
    const { ladder, store, ports } = composeWalk((_, page) => answerPage(page));
    const walk = expectWalk(await walkWorld("aether", ports, { ...SETTINGS, isCheck: true }));

    expect(ladder.readRequests().map((request) => request.page)).toEqual([1, 2]);
    expect(walk).toMatchObject({ pagesRead: 2, totalPages: 3, count: 200, snapshotId: null });
    expect(walk.firstRow?.charId).toBe(1);
    expect(store.readFiles().size).toBe(0);
  });

  test("of a world one page long reads that one page", async () => {
    const single = encodeLadderPageText(captured, composeCharIds(1, 40), 1);
    const { ladder, ports } = composeWalk(() => single);
    expect(expectWalk(await walkWorld("aether", ports, { ...SETTINGS, isCheck: true })).pagesRead).toBe(1);
    expect(ladder.readRequests()).toHaveLength(1);
  });
});
