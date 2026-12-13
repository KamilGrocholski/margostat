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
    expect(composeNeededFiles(VIEW_STATE_DEFAULT, ["aether"])).toEqual([...START_FILES, { file: PAGE_FILE.levels, world: null }]);
    for (const section of Object.values(SECTION)) {
      const view = { ...VIEW_STATE_DEFAULT, tab: TAB.world, world: "aether", section };
      expect(composeBoardFile(view)).toEqual({ file: PAGE_FILE.worldLevels, world: "aether" });
    }
    // The all-worlds tab keeps the world it left, and needs none of its files.
    expect(composeBoardFile({ ...VIEW_STATE_DEFAULT, world: "aether" })).toEqual({ file: PAGE_FILE.levels, world: null });
  });
});
