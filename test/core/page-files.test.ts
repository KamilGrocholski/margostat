import { describe, expect, test } from "bun:test";
import { AssertionFailure } from "@/libs/assert.ts";
import { composeBoardFile, composeNeededFiles, encodePageFilePath, PAGE_FILE, START_FILES } from "@/src/core/page-files.ts";
import { SECTION, TAB, VIEW_STATE_DEFAULT } from "@/src/core/view-state.ts";
import { isPublishedPath } from "@/src/ports/published-file.ts";

describe("where each file stands", () => {
  test("as the rebuild writes it, and a path the port takes", () => {
    const paths = [
      encodePageFilePath({ file: PAGE_FILE.manifest, world: null }),
      encodePageFilePath({ file: PAGE_FILE.trends, world: null }),
      encodePageFilePath({ file: PAGE_FILE.levels, world: null }),
      encodePageFilePath({ file: PAGE_FILE.worldLevels, world: "aether" }),
    ];
    expect(paths).toEqual(["manifest.json", "trends.json", "levels.json", "levels/aether.json"]);
    expect(paths.every(isPublishedPath)).toBe(true);
  });

  test("a world's file whose world is not safe in a path is a bug of ours", () => {
    expect(() => encodePageFilePath({ file: PAGE_FILE.worldLevels, world: "../x" })).toThrow(AssertionFailure);
  });
});

describe("what a view needs", () => {
  test("every world needs levels.json; a world, its own file whatever the section", () => {
    expect(composeNeededFiles(VIEW_STATE_DEFAULT, ["aether"], [])).toEqual([...START_FILES, { file: PAGE_FILE.levels, world: null }]);
    for (const section of Object.values(SECTION)) {
      const view = { ...VIEW_STATE_DEFAULT, tab: TAB.world, world: "aether", section };
      expect(composeBoardFile(view)).toEqual({ file: PAGE_FILE.worldLevels, world: "aether" });
    }
    // The all-worlds tab keeps the world it left, and needs none of its files.
    expect(composeBoardFile({ ...VIEW_STATE_DEFAULT, world: "aether" })).toEqual({ file: PAGE_FILE.levels, world: null });
  });
});

describe("Historia's filter files", () => {
  const history = { ...VIEW_STATE_DEFAULT, tab: TAB.world, world: "aether", section: SECTION.history };
  const ids = ["2026-04-17T16-41-43", "2026-04-30T06-30-11"];

  test("stand where the rebuild writes them, a path the port takes", () => {
    const path = encodePageFilePath({ file: PAGE_FILE.filter, world: "aether", id: ids[0]! });
    expect(path).toBe("worlds/aether/2026-04-17T16-41-43.f.json");
    expect(isPublishedPath(path)).toBe(true);
    expect(() => encodePageFilePath({ file: PAGE_FILE.filter, world: "aether", id: "../x" })).toThrow(AssertionFailure);
  });

  test("are needed on Historia for a dni between the presets, and nowhere else", () => {
    const filterFiles = ids.map((id) => ({ file: PAGE_FILE.filter, world: "aether", id }));
    expect(composeNeededFiles({ ...history, days: 14 }, [], ids)).toEqual([...START_FILES, { file: PAGE_FILE.worldLevels, world: "aether" }, ...filterFiles]);
    for (const days of [0, 7, 30, null]) {
      expect(composeNeededFiles({ ...history, days }, [], ids)).toHaveLength(START_FILES.length + 1);
    }
    expect(composeNeededFiles({ ...history, days: 14, section: SECTION.levels }, [], ids)).toHaveLength(START_FILES.length + 1);
    expect(composeNeededFiles({ ...history, days: 14, tab: TAB.allWorlds }, [], ids)).toHaveLength(START_FILES.length + 1);
  });
});
