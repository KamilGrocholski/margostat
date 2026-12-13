import { describe, expect, test } from "bun:test";
import { Glob } from "bun";
import { AssertionFailure } from "@/libs/assert.ts";
import { checkPopulation } from "@/src/core/check-population.ts";
import { encodeSnapshotFiles, encodeSnapshotId, parseSnapshotFileName, type SnapshotMeta } from "@/src/core/encode-snapshot-files.ts";
import { parseTimestamp } from "@/libs/timestamp.ts";
import type { LadderRow } from "@/src/core/parse-ladder-page.ts";
import { splitSnapshot } from "@/src/snapshot.ts";
import type { PlayerRow } from "@/src/parser.ts";

const META: SnapshotMeta = {
  world: "aether",
  timestamp: "2026-12-13T08-29-29",
  startedAt: "2026-12-13T08:29:29.885Z",
  finishedAt: "2026-12-13T08:37:47.490Z",
  pages: 1,
  skippedRows: 0,
  overlapRows: 0,
  suspect: null,
};

const ROWS: readonly LadderRow[] = [
  { name: "essobe", charId: 729, level: 378, profession: 4, honor: 8749, days: 0 },
  { name: "kamillek kox", charId: 32789, level: 359, profession: 3, honor: -35, days: 12 },
  { name: "Widmo", charId: 5, level: 1, profession: 1, honor: 0, days: null },
];

function composeReferenceRows(rows: readonly LadderRow[]): PlayerRow[] {
  return rows.map((row, index) => [index + 1, row.name, row.charId, row.level, row.profession, row.honor, row.days]);
}

/** The reference's pair, written as the reference's walk writes it. */
function encodeWithReference(rows: readonly LadderRow[], meta: SnapshotMeta) {
  const { suspect, ...rest } = meta;
  const { filters, names } = splitSnapshot(composeReferenceRows(rows), { ...rest, ...(suspect ? { suspect } : {}) });
  return { filters: JSON.stringify(filters), names: JSON.stringify(names) };
}

describe("against the reference", () => {
  test("a quiet snapshot is the reference's text, byte for byte, with no suspect key", () => {
    const texts = encodeSnapshotFiles(ROWS, META);
    expect(texts).toEqual(encodeWithReference(ROWS, META));
    expect(texts.filters).not.toContain("suspect");
  });

  test("a suspect snapshot is the reference's text, byte for byte, the sentence included", () => {
    const suspect = checkPopulation(ROWS.length, 100, 0.05);
    expect(suspect).not.toBeNull();
    const meta = { ...META, suspect };
    expect(encodeSnapshotFiles(ROWS, meta)).toEqual(encodeWithReference(ROWS, meta));
  });

  test("an empty walk is written as an empty snapshot, as the reference writes it", () => {
    expect(encodeSnapshotFiles([], META)).toEqual(encodeWithReference([], META));
  });

  test("the filter file carries no nickname and no charId", () => {
    const { filters } = encodeSnapshotFiles(ROWS, META);
    expect(filters).not.toContain("essobe");
    expect(filters).not.toContain("charId");
  });
});

// The truth, not the reference (W6): every pair a walk of today's format wrote, rebuilt into rows
// and written again, must come out as the bytes on disk.
describe("against every published snapshot of today's format", () => {
  test("rewriting a pair from its own rows answers the bytes on disk", async () => {
    let pairs = 0;
    for await (const filterPath of new Glob("public/worlds/*/*.f.json").scan(".")) {
      const filterText = await Bun.file(filterPath).text();
      if (!filterText.includes('"overlapRows"')) continue;
      const namesText = await Bun.file(filterPath.replace(/\.f\.json$/, ".n.json")).text();
      const filters = JSON.parse(filterText);
      const names = JSON.parse(namesText);

      const rows: LadderRow[] = names.name.map((name: string, index: number) => ({
        name,
        charId: names.charId[index],
        level: filters.level[index],
        profession: filters.profession[index],
        honor: filters.honor[index],
        days: filters.days[index],
      }));
      const meta: SnapshotMeta = {
        world: filters.world,
        timestamp: filters.timestamp,
        startedAt: filters.startedAt,
        finishedAt: filters.finishedAt,
        pages: filters.pages,
        skippedRows: filters.skippedRows,
        overlapRows: filters.overlapRows,
        suspect: filters.suspect ?? null,
      };

      const texts = encodeSnapshotFiles(rows, meta);
      expect(texts.filters === filterText).toBe(true);
      expect(texts.names === namesText).toBe(true);
      pairs += 1;
    }
    expect(pairs).toBeGreaterThan(200);
  }, 60_000);
});

describe("what is written is asserted (E8)", () => {
  const composeRow = (row: Partial<LadderRow>): LadderRow => ({ ...ROWS[0]!, ...row });

  test.each([
    ["a level of 0", composeRow({ level: 0 })],
    ["an honor that is not a number", composeRow({ honor: Number.NaN })],
    ["a fractional charId", composeRow({ charId: 1.5 })],
    ["days below today", composeRow({ days: -1 })],
  ])("%s", (_, row) => {
    expect(() => encodeSnapshotFiles([row], META)).toThrow(AssertionFailure);
  });

  test("a level of 1, an honor of −35 and of 0, and days of 0 and null are written", () => {
    expect(() => encodeSnapshotFiles(ROWS, META)).not.toThrow();
  });

  test("pages, skipped and repeated rows are counts", () => {
    expect(() => encodeSnapshotFiles(ROWS, { ...META, pages: 0 })).toThrow(AssertionFailure);
    expect(() => encodeSnapshotFiles(ROWS, { ...META, skippedRows: -1 })).toThrow(AssertionFailure);
    expect(() => encodeSnapshotFiles(ROWS, { ...META, overlapRows: -1 })).toThrow(AssertionFailure);
  });

  test("a suspect flag about another count is a broken invariant", () => {
    const suspect = checkPopulation(1, 100, 0.05);
    expect(() => encodeSnapshotFiles(ROWS, { ...META, suspect })).toThrow(AssertionFailure);
  });
});

describe("the snapshot id", () => {
  // Every walk of today's format named its pair after the second it began, in UTC.
  test("is the published id of every pair of today's format, from its startedAt", async () => {
    let pairs = 0;
    for await (const filterPath of new Glob("public/worlds/*/*.f.json").scan(".")) {
      const head = await Bun.file(filterPath).slice(0, 400).text();
      if (!head.includes('"overlapRows"')) continue;
      const timestamp = head.match(/"timestamp":"([^"]+)"/)?.[1];
      const startedAt = head.match(/"startedAt":"([^"]+)"/)?.[1];
      expect(encodeSnapshotId(parseTimestamp(startedAt!)!)).toBe(timestamp!);
      pairs += 1;
    }
    expect(pairs).toBeGreaterThan(200);
  });

  test("the epoch and the last millisecond of a second", () => {
    expect(encodeSnapshotId(0)).toBe("1970-01-01T00-00-00");
    expect(encodeSnapshotId(Date.UTC(2026, 11, 13, 8, 29, 29, 999))).toBe("2026-12-13T08-29-29");
  });
});

describe("parseSnapshotFileName", () => {
  test.each([
    ["2026-12-13T08-29-29.f.json", { id: "2026-12-13T08-29-29", kind: "filter" }],
    ["2026-12-13T08-29-29.n.json", { id: "2026-12-13T08-29-29", kind: "names" }],
    ["2026-12-13T08-29-29.f.json.tmp", null],
    ["2026-12-13T08-29-29.json", null],
    ["2026-12-13T08-29.f.json", null],
    ["../2026-12-13T08-29-29.f.json", null],
    [".f.json", null],
  ] as [string, object | null][])("%p", (fileName, expected) => {
    expect<object | null>(parseSnapshotFileName(fileName)).toEqual(expected);
  });
});
