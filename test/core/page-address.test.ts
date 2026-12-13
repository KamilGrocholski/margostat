import { beforeAll, describe, expect, test } from "bun:test";
import { encodeIsoDay, parseTimestamp } from "@/libs/timestamp.ts";
import { THRESHOLD } from "@/libs/vocabulary.ts";
import { DAYS_MAXIMUM, DROP_REASON, encodeAddress, parseAddress } from "@/src/core/page-address.ts";
import { parseManifest, type Manifest } from "@/src/core/parse-manifest.ts";
import { BASE_KIND, SECTION, TAB, VIEW_STATE_DEFAULT, type ViewState } from "@/src/core/view-state.ts";
import { isMatch, readFiltersFromParams } from "@/web/filters.ts";
import { readViewFromParams } from "@/web/history.ts";

let manifest: Manifest;

beforeAll(async () => {
  manifest = parseManifest(await Bun.file("public/manifest.json").text())!;
});

const readHash = (hash: string) => parseAddress(hash, "", manifest);

describe("the address carries the whole view", () => {
  test("the default view is #wszystkie and nothing else", () => {
    expect(encodeAddress(VIEW_STATE_DEFAULT)).toBe("#wszystkie");
    expect(readHash("#wszystkie")).toEqual({ state: VIEW_STATE_DEFAULT, dropped: [] });
    expect(readHash("")).toEqual({ state: VIEW_STATE_DEFAULT, dropped: [] });
  });

  test("every word is written in its order, and read back to the same view", () => {
    const state: ViewState = {
      tab: TAB.world,
      world: "aether",
      section: SECTION.levels,
      range: { from: 49, to: 88 },
      days: 7,
      day: "2026-12-02",
      base: { kind: BASE_KIND.first },
      threshold: THRESHOLD.lastMonth,
      professions: [1, 4],
    };
    const address = encodeAddress(state);
    expect(address).toBe("#swiat/aether/poziomy?od=49&do=88&dni=7&na=2026-12-02&wobec=first&prog=30d&prof=1,4");
    expect(readHash(address)).toEqual({ state, dropped: [] });
  });

  test.each<Partial<ViewState>>([
    { days: null },
    { days: 0 },
    { days: DAYS_MAXIMUM },
    { base: { kind: BASE_KIND.day, day: "2026-08-16" } },
    { base: { kind: BASE_KIND.month } },
    { range: { from: 1, to: 499 } },
    { range: { from: 2, to: 500 } },
    { range: { from: 500, to: 500 } },
    { professions: [6] },
    { tab: TAB.world, world: "gordion", section: SECTION.history, threshold: THRESHOLD.lastDay },
  ])("%p survives the round trip", (fields) => {
    const state = { ...VIEW_STATE_DEFAULT, ...fields };
    expect(readHash(encodeAddress(state))).toEqual({ state, dropped: [] });
  });

  test("the world tab keeps its query, and the all-worlds tab keeps the world it left", () => {
    expect(readHash("#swiat/aether?dni=7").state).toEqual({ ...VIEW_STATE_DEFAULT, tab: TAB.world, world: "aether", days: 7 });
    expect(encodeAddress({ ...VIEW_STATE_DEFAULT, world: "aether", days: 7 })).toBe("#wszystkie?dni=7");
  });

  test("a range is read in either order, and one end stated reaches the other edge", () => {
    expect(readHash("#wszystkie?od=88&do=49").state.range).toEqual({ from: 49, to: 88 });
    expect(readHash("#wszystkie?od=300").state.range).toEqual({ from: 300, to: 500 });
    expect(readHash("#wszystkie?do=300").state.range).toEqual({ from: 1, to: 300 });
    expect(readHash("#wszystkie?od=1&do=500").state.range).toBeNull();
  });
});

describe("what an address states and cannot be read keeps its default, and is named", () => {
  test.each([
    ["od=0", "od"],
    ["od=501", "od"],
    ["do=x", "do"],
    ["od=1.5", "od"],
    ["dni=-1", "dni"],
    ["dni=10000", "dni"],
    ["dni=1.5", "dni"],
    ["dni=", "dni"],
    ["na=2026-02-30", "na"],
    ["na=dzis", "na"],
    ["wobec=week", "wobec"],
    ["wobec=2026-13-01", "wobec"],
    ["prog=1d", "prog"],
    ["prof=1,9", "prof"],
    ["prof=", "prof"],
  ])("#wszystkie?%s", (query, parameter) => {
    expect(readHash(`#wszystkie?${query}`)).toEqual({
      state: VIEW_STATE_DEFAULT,
      dropped: [{ parameter, reason: DROP_REASON.unreadable }],
    });
  });

  test("one unread value leaves the rest of the address standing", () => {
    expect(readHash("#swiat/aether/historia?od=abc&do=200&prog=24h")).toEqual({
      state: {
        ...VIEW_STATE_DEFAULT,
        tab: TAB.world,
        world: "aether",
        section: SECTION.history,
        range: { from: 1, to: 200 },
        threshold: THRESHOLD.lastDay,
      },
      dropped: [{ parameter: "od", reason: DROP_REASON.unreadable }],
    });
  });

  test.each([
    ["#swiat/atlantyda", { ...VIEW_STATE_DEFAULT }, { parameter: "atlantyda", reason: DROP_REASON.unknownWorld }],
    ["#swiat", { ...VIEW_STATE_DEFAULT }, { parameter: "", reason: DROP_REASON.unknownWorld }],
    ["#swiat/aether/handel", { ...VIEW_STATE_DEFAULT, tab: TAB.world, world: "aether" }, { parameter: "handel", reason: DROP_REASON.unreadable }],
    ["#swiat/aether/poziomy/x", { ...VIEW_STATE_DEFAULT }, { parameter: "swiat/aether/poziomy/x", reason: DROP_REASON.unreadable }],
    ["#wszystkie/aether", { ...VIEW_STATE_DEFAULT }, { parameter: "wszystkie/aether", reason: DROP_REASON.unreadable }],
    ["#ranking", { ...VIEW_STATE_DEFAULT }, { parameter: "ranking", reason: DROP_REASON.unreadable }],
  ])("the route %s", (hash, state, dropped) => {
    expect(readHash(hash)).toEqual({ state, dropped: [dropped] });
  });

  test("the old page's anchors name no view and nothing is dropped", () => {
    for (const hash of ["#content", "#snapshot", "#history"]) {
      expect(readHash(hash)).toEqual({ state: VIEW_STATE_DEFAULT, dropped: [] });
    }
  });
});

describe("an old link is read as the old page read it", () => {
  // One row for every level, profession and day the comparison turns on, honor 0 throughout.
  const LEVELS = [1, 2, 10, 11, 49, 50, 88, 89, 100, 199, 200, 250, 300, 499, 500];
  const DAYS = [null, 0, 1, 6, 7, 8, 29, 30, 31, 100, 9998, 9999];
  const rows = LEVELS.flatMap((level) =>
    [1, 2, 3, 4, 5, 6].flatMap((profession) => DAYS.map((days) => ({ level, profession, days }))),
  );
  const snapshot = {
    count: rows.length,
    level: rows.map(({ level }) => level),
    profession: rows.map(({ profession }) => profession),
    honor: rows.map(() => 0),
    days: rows.map(({ days }) => days),
  };

  const queries = ["", "minLevel=", "minLevel=abc", "minLevel=0", "minLevel=50", "minLevel=49.5", "minLevel=-5", "minLevel=600"].flatMap(
    (minimum) =>
      ["", "maxLevel=88", "maxLevel=88.9", "maxLevel=500", "maxLevel=1000", "maxLevel=10", "maxLevel=x"].flatMap((maximum) =>
        ["", "maxDays=all", "maxDays=-5", "maxDays=0", "maxDays=7", "maxDays=7.5", "maxDays=20000", "maxDays=x"].flatMap((days) =>
          ["", "prof=", "prof=1,4", "prof=9,x", "prof=2, 5"].map((professions) =>
            [minimum, maximum, days, professions, "world=aether"].filter((part) => part !== "").join("&"),
          ),
        ),
      ),
  );

  test(`${queries.length} links admit the rows the old filter admitted, or name what they cannot say`, () => {
    let compared = 0;
    for (const query of queries) {
      const filters = readFiltersFromParams(new URLSearchParams(query));
      const { state, dropped } = parseAddress("", `?${query}`, manifest);
      const droppedParameters = dropped.map(({ parameter }) => parameter);
      // The address is rewritten from the state at once (design §3.3), so the state must be one it can carry.
      expect([query, readHash(encodeAddress(state))]).toEqual([query, { state, dropped: [] }]);
      if (filters.minLevel > filters.maxLevel || filters.minLevel > 500 || filters.maxLevel < 1) {
        expect(droppedParameters).toContain("minLevel");
        expect(droppedParameters).toContain("maxLevel");
        continue;
      }
      const isAdmitted = ({ level, profession, days }: (typeof rows)[number]) => {
        const isInRange = state.range === null ? true : level >= state.range.from && level <= state.range.to;
        const isRecent = state.days === null ? true : days !== null && days <= state.days;
        return isInRange && isRecent && state.professions.some((id) => id === profession);
      };
      expect([query, rows.map(isAdmitted)]).toEqual([query, rows.map((_, index) => isMatch(snapshot, index, filters))]);
      expect<readonly number[]>(state.professions).toEqual([...filters.professions].sort((left, right) => left - right));
      compared += 1;
    }
    expect(compared).toBeGreaterThan(queries.length / 2);
  });

  test("an index.html link opens Profesje; its history anchor, Historia", () => {
    const link = "?world=aether&maxDays=all&minLevel=100";
    expect(parseAddress("", link, manifest).state).toEqual({
      ...VIEW_STATE_DEFAULT,
      tab: TAB.world,
      world: "aether",
      section: SECTION.professions,
      range: { from: 100, to: 500 },
      days: null,
    });
    expect(parseAddress("#history", link, manifest).state.section).toBe(SECTION.history);
    expect(parseAddress("#snapshot", link, manifest).state.section).toBe(SECTION.professions);
  });

  test("a trends.html link opens Historia, its date read through the manifest, and says what the page no longer has", () => {
    // A snapshot whose id and startedAt name different days: the day is never read off the id.
    const crossing = manifest.worlds
      .flatMap(({ name, entries }) => entries.map((entry) => ({ name, ...entry })))
      .find(({ id, startedAt }) => startedAt !== null && encodeIsoDay(parseTimestamp(startedAt)!) !== id.slice(0, 10));
    expect(crossing).toBeDefined();
    const day = encodeIsoDay(parseTimestamp(crossing!.startedAt!)!);
    const query = `world=${crossing!.name}&date=${crossing!.id}&prog=24h&udzial=1`;
    expect(readViewFromParams(new URLSearchParams(query)).threshold).toBe(THRESHOLD.lastDay);
    expect(parseAddress("", `?${query}`, manifest)).toEqual({
      state: { ...VIEW_STATE_DEFAULT, tab: TAB.world, world: crossing!.name, section: SECTION.history, day, threshold: THRESHOLD.lastDay },
      dropped: [{ parameter: "udzial", reason: DROP_REASON.retired }],
    });
  });

  test.each([
    ["world=atlantyda&prog=7d", [{ parameter: "world", reason: DROP_REASON.unknownWorld }]],
    ["world=aether&date=2026-01-01T00-00-00", [{ parameter: "date", reason: DROP_REASON.unknownSnapshot }]],
    ["world=aether&date=", []],
    ["world=aether&prog=1d", [{ parameter: "prog", reason: DROP_REASON.unreadable }]],
    ["world=aether&udzial=0", []],
    ["maxDays=30&minHonor=100&maxHonor=", [{ parameter: "minHonor", reason: DROP_REASON.retired }]],
    ["maxDays=30&maxHonor=-35", [{ parameter: "maxHonor", reason: DROP_REASON.retired }]],
    ["maxDays=x", [{ parameter: "maxDays", reason: DROP_REASON.unreadable }]],
    ["maxDays=30&prof=2,x", [{ parameter: "prof", reason: DROP_REASON.unreadable }]],
  ])("?%s drops %p", (query, dropped) => {
    expect(parseAddress("", `?${query}`, manifest).dropped).toEqual(dropped);
  });

  test("an unknown world leaves the link on every world, its filters kept", () => {
    expect(parseAddress("", "?world=atlantyda&maxDays=7&prof=3", manifest).state).toEqual({
      ...VIEW_STATE_DEFAULT,
      days: 7,
      professions: [3],
    });
  });

  test("a query that is no old link's is not read as one", () => {
    expect(parseAddress("", "?utm_source=forum", manifest)).toEqual({ state: VIEW_STATE_DEFAULT, dropped: [] });
  });
});
