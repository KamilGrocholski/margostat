import { describe, expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import path from "node:path";
import { parseNamesFile } from "@/src/core/parse-names-file.ts";

const WORLDS = "public/worlds";

const VALID = { schema: 3, kind: "names", world: "aether", timestamp: "2026-12-13T08-29-29", count: 2, name: ["a", "b"], charId: [7, 1] };

const encode = (fields: Record<string, unknown>) => JSON.stringify({ ...VALID, ...fields });

describe("every published names file", () => {
  test.each(readdirSync(WORLDS))("%s: read whole, its charId as written, its count its filter file's", async (world) => {
    for (const fileName of readdirSync(path.join(WORLDS, world)).filter((name) => name.endsWith(".n.json"))) {
      const raw = JSON.parse(await Bun.file(path.join(WORLDS, world, fileName)).text());
      const filters = JSON.parse(await Bun.file(path.join(WORLDS, world, fileName.replace(".n.json", ".f.json"))).text());
      const parsed = parseNamesFile(JSON.stringify(raw));
      expect(parsed).not.toBeNull();
      expect(parsed!.count).toBe(filters.count);
      expect(parsed!.charIds).toEqual(raw.charId ?? null);
    }
  });
});

describe("a names file is read whole or not at all", () => {
  test("a valid file, and one written before charId", () => {
    expect(parseNamesFile(encode({}))).toEqual({ count: 2, charIds: [7, 1] });
    expect(parseNamesFile(encode({ charId: undefined }))).toEqual({ count: 2, charIds: null });
  });

  test.each([
    ["cut off mid-write", encode({}).slice(0, 40)],
    ["not a record", "[]"],
    ["no count", encode({ count: undefined })],
    ["a count past what a walk can read", encode({ count: 200_001 })],
    ["a name column one short", encode({ name: ["a"] })],
    ["a charId column one short", encode({ charId: [7] })],
    ["a charId column that is no column", encode({ charId: 7 })],
    ["a charId that is null", encode({ charId: [7, null] })],
    ["a charId that is text", encode({ charId: [7, "1"] })],
    ["a charId of none", encode({ charId: [7, 0] })],
  ])("%s is null", (_, text) => {
    expect(parseNamesFile(text)).toBeNull();
  });

  test("a charId of 1 is the first the ranking gives", () => {
    expect(parseNamesFile(encode({ charId: [1, 2] }))?.charIds).toEqual([1, 2]);
  });
});
