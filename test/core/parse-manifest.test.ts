import { describe, expect, test } from "bun:test";
import { encodeManifest } from "@/src/core/encode-manifest.ts";
import { parseManifest } from "@/src/core/parse-manifest.ts";

const ENTRY = {
  id: "2026-12-13T08-29-29",
  startedAt: "2026-12-13T08:29:29.885Z",
  filters: "worlds/aether/2026-12-13T08-29-29.f.json",
  names: "worlds/aether/2026-12-13T08-29-29.n.json",
};
const encode = (entry: Record<string, unknown>, name = "aether") => JSON.stringify({ worlds: [{ name, files: [entry] }] });

describe("the published manifest", () => {
  test("is read whole, and written back it is the same bytes", async () => {
    const text = await Bun.file("public/manifest.json").text();
    const manifest = parseManifest(text);
    expect(manifest).not.toBeNull();
    expect(manifest!.worlds).toHaveLength(21);
    expect(encodeManifest(manifest!.worlds)).toBe(text);
  });
});

describe("a manifest is read whole or not at all", () => {
  test("an entry with no startedAt or names is read with null", () => {
    expect(parseManifest(encode({ ...ENTRY, startedAt: undefined, names: undefined }))?.worlds[0]?.entries).toEqual([
      { id: ENTRY.id, startedAt: null, filters: ENTRY.filters, names: null },
    ]);
  });

  test.each([
    ["cut off", encode(ENTRY).slice(0, 40)],
    ["no worlds", "{}"],
    ["a world that is no world's name", encode(ENTRY, "../aether")],
    ["an id that is no walk's", encode({ ...ENTRY, id: "2026-12-13" })],
    ["a filter path pointing elsewhere", encode({ ...ENTRY, filters: "https://example.com/x.f.json" })],
    ["a filter path of another world", encode({ ...ENTRY, filters: "worlds/zorza/2026-12-13T08-29-29.f.json" })],
    ["a names path pointing elsewhere", encode({ ...ENTRY, names: "//example.com/x.n.json" })],
    ["a startedAt that is no time", encode({ ...ENTRY, startedAt: "wczoraj" })],
    ["a startedAt that is no text", encode({ ...ENTRY, startedAt: 1 })],
    ["a world listed twice", JSON.stringify({ worlds: [{ name: "aether", files: [] }, { name: "aether", files: [] }] })],
    ["65 worlds", JSON.stringify({ worlds: Array.from({ length: 65 }, (_, index) => ({ name: `w${index}`, files: [] })) })],
  ])("%s is null", (_, text) => {
    expect(parseManifest(text)).toBeNull();
  });

  test("64 worlds, the bound, are read", () => {
    expect(parseManifest(JSON.stringify({ worlds: Array.from({ length: 64 }, (_, index) => ({ name: `w${index}`, files: [] })) }))?.worlds).toHaveLength(64);
  });
});
