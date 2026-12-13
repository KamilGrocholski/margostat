import { describe, expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import path from "node:path";
import { encodeTrends, foldSnapshot, foldWorldTrend, type WorldTrend } from "@/src/core/fold-trends.ts";
import { parseFilterFile, type FilterFile } from "@/src/core/parse-filter-file.ts";
import { buildWorldTrend, readFilterFile, summarizeSnapshot } from "@/src/trends.ts";

const WORLDS = "public/worlds";

function compose(fields: Partial<FilterFile>): FilterFile {
  return { count: 0, level: [], profession: [], days: [], startedAt: "2026-12-13T08:29:29.885Z", isSuspect: false, overlapRows: null, ...fields };
}

describe("against the reference, every published world", () => {
  test.each(readdirSync(WORLDS))("%s: each summary, and the world's trend", async (world) => {
    const fileNames = readdirSync(path.join(WORLDS, world)).filter((fileName) => fileName.endsWith(".f.json"));
    const parsed = [];
    const expected = [];
    for (const fileName of fileNames) {
      const text = await Bun.file(path.join(WORLDS, world, fileName)).text();
      const id = fileName.slice(0, -".f.json".length);
      const filters = parseFilterFile(text)!;
      const referenceFilters = readFilterFile(JSON.parse(text))!;
      expect(foldSnapshot(filters)).toEqual(summarizeSnapshot(referenceFilters));
      parsed.push({ id, filters });
      expected.push({ id, filters: referenceFilters });
    }
    expect(foldWorldTrend(parsed, 17)).toEqual(buildWorldTrend(expected, 17));
  });
});

describe("what a summary counts", () => {
  test("a row with no level, or a profession outside 1–6, reaches no count", () => {
    const summary = foldSnapshot(
      compose({ count: 5, level: [0, 1, 1, 1, 500], profession: [1, 0, 7, 1, 6], days: [0, 0, 0, 0, null] }),
    );
    expect(summary).toEqual({ total: 2, act: [1, 0, 0, 0, 1], byProf: [1, 0, 0, 0, 0, 1] });
  });

  test("an account never used is the fifth bucket, whatever its level", () => {
    expect(foldSnapshot(compose({ count: 2, level: [1, 1], profession: [2, 2], days: [null, 31] })).act).toEqual([0, 0, 0, 1, 1]);
  });

  test("an empty snapshot is all zeros, and the counts keep their length", () => {
    expect(foldSnapshot(compose({}))).toEqual({ total: 0, act: [0, 0, 0, 0, 0], byProf: [0, 0, 0, 0, 0, 0] });
  });
});

describe("a world's trend", () => {
  test("ordered by startedAt, not by id, with the undated left out", () => {
    const trend = foldWorldTrend(
      [
        // The seam: an id in local time (UTC+2) that sorts after a UTC id whose walk began later.
        { id: "2026-07-09T23-30-00", filters: compose({ startedAt: "2026-07-09T23:30:00.000Z" }) },
        { id: "2026-07-10T01-00-00", filters: compose({ startedAt: "2026-07-09T23:00:00.000Z", isSuspect: true }) },
        { id: "2026-01-01T00-00-00", filters: compose({ startedAt: null }) },
      ],
      0,
    );
    expect(trend.id).toEqual(["2026-07-10T01-00-00", "2026-07-09T23-30-00"]);
    expect(trend.suspect).toEqual([1, 0]);
    expect(trend.act).toHaveLength(5);
    expect(trend.byProf).toHaveLength(6);
  });

  test("encoded with the schema first, then builtAt, then the worlds in the order given", () => {
    const trend: WorldTrend = { id: [], startedAt: [], total: [], act: [], byProf: [], suspect: [], bytes: 0 };
    const text = encodeTrends("2026-12-13T12:00:00.000Z", new Map([["zorza", trend], ["aether", trend]]));
    expect(text).toStartWith('{"schema":2,"builtAt":"2026-12-13T12:00:00.000Z","worlds":{"zorza":');
  });
});
