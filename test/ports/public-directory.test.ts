import { afterAll, describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { AssertionFailure } from "@/libs/assert.ts";
import { WORLDS_MAXIMUM } from "@/src/core/tracked-worlds.ts";
import { DirectoryOverBound, StoreFailed } from "@/src/ports/file-system.ts";
import { initDiskPublicDirectory } from "@/src/ports/public-directory.ts";

const scratch = await mkdtemp(path.join(tmpdir(), "margostat-public-"));
afterAll(() => rm(scratch, { recursive: true, force: true }));

describe("listing", () => {
  test("no worlds/ yet is no world, not a failure", async () => {
    expect(await initDiskPublicDirectory(path.join(scratch, "fresh")).listWorlds()).toEqual([]);
  });

  test("the published worlds, every one a directory, in code-unit order", async () => {
    const worlds = await initDiskPublicDirectory("public").listWorlds();
    expect(Array.isArray(worlds)).toBe(true);
    expect(worlds).toEqual([...(worlds as string[])].sort());
    expect(worlds).toContain("aether");
  });

  test("a file beside the world directories is no world", async () => {
    const directory = await mkdtemp(path.join(scratch, "mixed-"));
    await mkdir(path.join(directory, "worlds", "aether"), { recursive: true });
    await writeFile(path.join(directory, "worlds", "notes.txt"), "");
    expect(await initDiskPublicDirectory(directory).listWorlds()).toEqual(["aether"]);
  });

  test(`${WORLDS_MAXIMUM} worlds are read, one more is past the bound`, async () => {
    const directory = await mkdtemp(path.join(scratch, "many-"));
    for (let index = 0; index < WORLDS_MAXIMUM; index += 1) {
      await mkdir(path.join(directory, "worlds", `world-${index}`), { recursive: true });
    }
    const publicDirectory = initDiskPublicDirectory(directory);
    expect(await publicDirectory.listWorlds()).toHaveLength(WORLDS_MAXIMUM);
    await mkdir(path.join(directory, "worlds", "one-more"));
    const listed = await publicDirectory.listWorlds();
    expect(listed).toBeInstanceOf(DirectoryOverBound);
    expect((listed as DirectoryOverBound).maximum).toBe(WORLDS_MAXIMUM);
  });

  test("the files of a world that is not there are a failure, not an empty world", async () => {
    const listed = await initDiskPublicDirectory(path.join(scratch, "fresh")).listWorldFiles("aether");
    expect(listed).toBeInstanceOf(StoreFailed);
  });
});

describe("reading and writing", () => {
  test("a file that is not there is a StoreFailed naming its path", async () => {
    const read = await initDiskPublicDirectory(scratch).readWorldFile("aether", "2026-12-13T08-29-29.f.json");
    expect(read).toBeInstanceOf(StoreFailed);
    expect((read as StoreFailed).message).toContain(path.join("worlds", "aether", "2026-12-13T08-29-29.f.json"));
  });

  test("a written file leaves no temp file beside it", async () => {
    const directory = await mkdtemp(path.join(scratch, "write-"));
    expect(await initDiskPublicDirectory(directory).writeFile("manifest.json", "{}")).toBeNull();
    expect(await readdir(directory)).toEqual(["manifest.json"]);
    expect(await Bun.file(path.join(directory, "manifest.json")).text()).toBe("{}");
  });

  test("a rename the file system refuses is a StoreFailed, and the temp file is removed", async () => {
    const directory = await mkdtemp(path.join(scratch, "refused-"));
    await mkdir(path.join(directory, "trends.json", "occupied"), { recursive: true });
    const written = await initDiskPublicDirectory(directory).writeFile("trends.json", "{}");
    expect(written).toBeInstanceOf(StoreFailed);
    expect((written as StoreFailed).message).not.toContain("could not be removed");
    expect(await readdir(directory)).toEqual(["trends.json"]);
  });

  test("a world's level file is written under levels/", async () => {
    const directory = await mkdtemp(path.join(scratch, "levels-"));
    expect(await initDiskPublicDirectory(directory).writeFile("levels/aether.json", "{}")).toBeNull();
    expect(await readdir(path.join(directory, "levels"))).toEqual(["aether.json"]);
  });

  test("a path, or a world that is no world's name, is a broken invariant", async () => {
    const publicDirectory = initDiskPublicDirectory(scratch);
    await expect(publicDirectory.writeFile("worlds/aether/x.json", "{}")).rejects.toThrow(AssertionFailure);
    await expect(publicDirectory.writeFile("worlds/aether/levels.json", "{}")).rejects.toThrow(AssertionFailure);
    await expect(publicDirectory.writeFile("levels/../manifest.json", "{}")).rejects.toThrow(AssertionFailure);
    await expect(publicDirectory.writeFile("levels/aether/x.json", "{}")).rejects.toThrow(AssertionFailure);
    await expect(publicDirectory.readWorldFile("aether", "../manifest.json")).rejects.toThrow(AssertionFailure);
    await expect(publicDirectory.listWorldFiles("../aether")).rejects.toThrow(AssertionFailure);
  });
});
