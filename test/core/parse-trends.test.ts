import { describe, expect, test } from "bun:test";
import { encodeTrends } from "@/src/core/fold-trends.ts";
import { parseTrends } from "@/src/core/parse-trends.ts";

const WORLD = {
  id: ["2026-12-02T06-37-19", "2026-12-13T08-29-29"],
  startedAt: ["2026-12-02T06:37:19.922Z", "2026-12-13T08:29:29.885Z"],
  total: [5, 4],
  act: [[1, 1], [1, 1], [1, 1], [1, 0], [1, 1]],
  byProf: [[5, 4], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0]],
  suspect: [0, 1],
  bytes: 1234,
};
const encode = (world: Record<string, unknown>, fields: Record<string, unknown> = {}) =>
  JSON.stringify({ schema: 2, builtAt: "2026-12-13T12:00:00.000Z", worlds: { aether: { ...WORLD, ...world } }, ...fields });

describe("the published trends.json", () => {
  test("is read whole, and written back it is the same bytes", async () => {
    const text = await Bun.file("public/trends.json").text();
    const trends = parseTrends(text);
    expect(trends).not.toBeNull();
    expect(trends!.worlds.size).toBe(21);
    expect(encodeTrends(trends!.builtAt, trends!.worlds)).toBe(text);
  });
});

describe("a trends file is read whole or not at all", () => {
  test("a valid world", () => {
    expect(parseTrends(encode({}))?.worlds.get("aether")).toEqual(WORLD);
  });

  test.each([
    ["cut off", encode({}).slice(0, 60)],
    ["another schema", encode({}, { schema: 3 })],
    ["a builtAt that is no time", encode({}, { builtAt: "x" })],
    ["a world that is no world's name", JSON.stringify({ schema: 2, builtAt: "2026-12-13T12:00:00.000Z", worlds: { "Aether!": WORLD } })],
    ["an id that is no walk's", encode({ id: ["2026-12-02", "2026-12-13T08-29-29"] })],
    ["an id twice", encode({ id: ["2026-12-13T08-29-29", "2026-12-13T08-29-29"] })],
    ["a startedAt column one short", encode({ startedAt: ["2026-12-02T06:37:19.922Z"] })],
    ["a startedAt that is no time", encode({ startedAt: ["2026-12-02T06:37:19.922Z", "x"] })],
    ["a total one long", encode({ total: [5, 4, 3] })],
    ["four buckets", encode({ act: [[1, 1], [1, 1], [1, 1], [1, 0]] })],
    ["a bucket one short", encode({ act: [[1, 1], [1, 1], [1, 1], [1], [1, 1]] })],
    ["seven professions", encode({ byProf: [...WORLD.byProf, [0, 0]] })],
    ["a negative count", encode({ total: [5, -4] })],
    ["a suspect flag of 2", encode({ suspect: [0, 2] })],
    ["a fractional bytes", encode({ bytes: 1.5 })],
    ["negative bytes", encode({ bytes: -1 })],
  ])("%s is null", (_, text) => {
    expect(parseTrends(text)).toBeNull();
  });
});
