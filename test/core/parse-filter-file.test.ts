import { describe, expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import path from "node:path";
import { parseFilterFile } from "@/src/core/parse-filter-file.ts";
import { readFilterFile } from "@/src/trends.ts";

const WORLDS = "public/worlds";

const VALID = {
  schema: 3,
  kind: "filter",
  world: "aether",
  startedAt: "2026-12-13T08:29:29.885Z",
  count: 3,
  level: [1, 300, 500],
  profession: [1, 6, 3],
  honor: [-35, 0, 1],
  days: [0, null, 9999],
};

function encode(fields: Record<string, unknown>): string {
  return JSON.stringify({ ...VALID, ...fields });
}

describe("against every published filter file", () => {
  const worlds = readdirSync(WORLDS);
  test.each(worlds)("%s: read whole, and the columns the reference reads", async (world) => {
    const fileNames = readdirSync(path.join(WORLDS, world)).filter((fileName) => fileName.endsWith(".f.json"));
    expect(fileNames.length).toBeGreaterThan(0);
    for (const fileName of fileNames) {
      const text = await Bun.file(path.join(WORLDS, world, fileName)).text();
      const parsed = parseFilterFile(text);
      const expected = readFilterFile(JSON.parse(text));
      expect(parsed).not.toBeNull();
      expect(expected).not.toBeNull();
      expect(parsed!.count).toBe(expected!.count);
      expect(parsed!.level).toEqual(expected!.level);
      expect(parsed!.profession).toEqual(expected!.profession);
      expect(parsed!.days).toEqual(expected!.days);
      expect(parsed!.startedAt).toBe(expected!.startedAt ?? null);
      expect(parsed!.isSuspect).toBe(Boolean(expected!.suspect));
      expect(parsed!.overlapRows).toBe(JSON.parse(text).overlapRows ?? null);
    }
  });
});

describe("a file is read whole or not at all", () => {
  test("a valid file", () => {
    expect(parseFilterFile(encode({}))).toEqual({
      count: 3,
      level: [1, 300, 500],
      profession: [1, 6, 3],
      days: [0, null, 9999],
      startedAt: "2026-12-13T08:29:29.885Z",
      isSuspect: false,
      overlapRows: null,
    });
  });

  test("overlapRows: absent is unknown, never zero; zero and more are read as written", () => {
    expect(parseFilterFile(encode({}))?.overlapRows).toBeNull();
    expect(parseFilterFile(encode({ overlapRows: 0 }))?.overlapRows).toBe(0);
    expect(parseFilterFile(encode({ overlapRows: 1 }))?.overlapRows).toBe(1);
    expect(parseFilterFile(encode({ overlapRows: 52 }))?.overlapRows).toBe(52);
  });

  test("a count at the bound of a walk is read, one past it is not", () => {
    const column = (count: number) => new Array(count).fill(1);
    const atBound = 200_000;
    const encodeOf = (count: number) => encode({ count, level: column(count), profession: column(count), honor: column(count), days: column(count) });
    expect(parseFilterFile(encodeOf(atBound))?.count).toBe(atBound);
    expect(parseFilterFile(encodeOf(atBound + 1))).toBeNull();
  });

  test("an empty snapshot is one: count 0 with empty columns", () => {
    expect(parseFilterFile(encode({ count: 0, level: [], profession: [], honor: [], days: [] }))?.count).toBe(0);
  });

  test.each([
    ["cut off mid-write", encode({}).slice(0, 80)],
    ["not a record", "[1,2,3]"],
    ["no count", encode({ count: undefined })],
    ["a count below none", encode({ count: -1 })],
    ["a count past what a walk can read", encode({ count: 200_001 })],
    ["a fractional count", encode({ count: 2.5 })],
    ["a level column one short", encode({ level: [1, 300] })],
    ["a profession column one long", encode({ profession: [1, 6, 3, 2] })],
    ["a days column one short", encode({ days: [0, null] })],
    ["an honor column one short", encode({ honor: [0, 0] })],
    ["no honor column", encode({ honor: undefined })],
    ["a level that is text", encode({ level: [1, "300", 500] })],
    ["a level that is null", encode({ level: [1, null, 500] })],
    ["a profession that is fractional", encode({ profession: [1, 6.5, 3] })],
    ["days that are text", encode({ days: [0, "7", 9999] })],
  ])("%s is null", (_, text) => {
    expect(parseFilterFile(text)).toBeNull();
  });

  test("a missing or empty startedAt is null, never the empty text", () => {
    expect(parseFilterFile(encode({ startedAt: undefined }))?.startedAt).toBeNull();
    expect(parseFilterFile(encode({ startedAt: "" }))?.startedAt).toBeNull();
  });

  test.each([
    [undefined, false],
    [null, false],
    [false, false],
    [0, false],
    ["", false],
    ["x", true],
    [1, true],
    [{ reason: "populacja spadła" }, true],
    [true, true],
  ])("suspect %p is %p", (suspect, isSuspect) => {
    expect(parseFilterFile(encode({ suspect }))?.isSuspect).toBe(isSuspect);
  });
});
