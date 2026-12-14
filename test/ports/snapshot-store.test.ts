import { afterAll, describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { AssertionFailure } from "@/libs/assert.ts";
import { DirectoryOverBound, StoreFailed } from "@/src/ports/file-system.ts";
import { SNAPSHOTS_MAXIMUM } from "@/src/core/encode-snapshot-files.ts";
import { initDiskSnapshotStore, SnapshotUnreadable } from "@/src/ports/snapshot-store.ts";
import { parseFilterFile } from "@/src/core/parse-filter-file.ts";

const root = await mkdtemp(path.join(tmpdir(), "margostat-store-"));
afterAll(() => rm(root, { recursive: true, force: true }));

const store = initDiskSnapshotStore(root);
const TEXTS = { filters: '{"schema":3,"kind":"filter","count":2}', names: '{"schema":3,"kind":"names","count":2}' };

describe("the latest count, over every published world", () => {
  test("each world's is the count of its newest filter file, read whole", async () => {
    const published = initDiskSnapshotStore("public/worlds");
    const worlds = await readdir("public/worlds");
    expect(worlds.length).toBeGreaterThan(15);
    for (const world of worlds) {
      const newest = (await readdir(path.join("public/worlds", world))).filter((name) => name.endsWith(".f.json")).sort().at(-1)!;
      const file = parseFilterFile(await Bun.file(path.join("public/worlds", world, newest)).text())!;
      expect(`${world}: ${await published.readLatestCount(world)}`).toBe(`${world}: ${file.count}`);
    }
  });
});

describe("the latest count", () => {
  test("a world with no directory has no snapshot, and neither has an empty one", async () => {
    expect(await store.readLatestCount("never-walked")).toBeNull();
    await mkdir(path.join(root, "empty"));
    expect(await store.readLatestCount("empty")).toBeNull();
  });

  test("the latest snapshot is the last by name, and its count is read, 0 included", async () => {
    const directory = path.join(root, "counted");
    await mkdir(directory);
    await writeFile(path.join(directory, "2026-08-01T10-00-00.f.json"), '{"count":7}');
    await writeFile(path.join(directory, "2026-12-13T08-29-29.f.json"), '{"count":0}');
    await writeFile(path.join(directory, "2026-12-13T08-29-29.n.json"), '{"count":99}');
    expect(await store.readLatestCount("counted")).toBe(0);
  });

  test("a latest snapshot cut off mid-write is SnapshotUnreadable, never a new world", async () => {
    const directory = path.join(root, "cut");
    await mkdir(directory);
    await writeFile(path.join(directory, "2026-12-13T08-29-29.f.json"), '{"schema":3,"count":38695,"lev');
    expect(await store.readLatestCount("cut")).toBeInstanceOf(SnapshotUnreadable);
  });

  test("a world that is a file, not a directory, is StoreFailed, never a new world", async () => {
    await writeFile(path.join(root, "a-file"), "");
    expect(await store.readLatestCount("a-file")).toBeInstanceOf(StoreFailed);
  });

  test("files up to two per snapshot are read, and one more is refused with the bound", async () => {
    const directory = path.join(root, "crowded");
    await mkdir(directory);
    const names = Array.from({ length: SNAPSHOTS_MAXIMUM * 2 }, (_, index) => `${String(index).padStart(5, "0")}.x`);
    await Promise.all(names.map((name) => writeFile(path.join(directory, name), "")));
    expect(await store.readLatestCount("crowded")).toBeNull();

    await writeFile(path.join(directory, "one-more.x"), "");
    const answer = await store.readLatestCount("crowded");
    expect(answer).toBeInstanceOf(DirectoryOverBound);
    expect((answer as DirectoryOverBound).maximum).toBe(SNAPSHOTS_MAXIMUM * 2);
  });
});

describe("writing a snapshot", () => {
  test("writes both files whole, makes the directory, and leaves no temp file", async () => {
    expect(await store.writeSnapshot("written", "2026-12-13T08-29-29", TEXTS)).toBeNull();
    const directory = path.join(root, "written");
    expect((await readdir(directory)).sort()).toEqual(["2026-12-13T08-29-29.f.json", "2026-12-13T08-29-29.n.json"]);
    expect(await Bun.file(path.join(directory, "2026-12-13T08-29-29.f.json")).text()).toBe(TEXTS.filters);
    expect(await Bun.file(path.join(directory, "2026-12-13T08-29-29.n.json")).text()).toBe(TEXTS.names);
    expect(await store.readLatestCount("written")).toBe(2);
  });

  test("a rename that fails is StoreFailed, takes its temp file with it, and leaves what stood there", async () => {
    const directory = path.join(root, "blocked");
    // A directory where the filter file would go: the rename onto it fails.
    await mkdir(path.join(directory, "2026-12-13T08-29-29.f.json"), { recursive: true });

    const answer = await store.writeSnapshot("blocked", "2026-12-13T08-29-29", TEXTS);
    expect(answer).toBeInstanceOf(StoreFailed);
    expect((answer as StoreFailed).message).not.toContain("could not be removed");
    expect((await readdir(directory)).sort()).toEqual(["2026-12-13T08-29-29.f.json"]);
  });

  test("a world that cannot become a directory is StoreFailed", async () => {
    await writeFile(path.join(root, "not-a-directory"), "");
    expect(await store.writeSnapshot("not-a-directory", "2026-12-13T08-29-29", TEXTS)).toBeInstanceOf(StoreFailed);
  });

  test.each([
    ["../escape", "2026-12-13T08-29-29"],
    ["aether", "../../2026-12-13T08-29-29"],
    ["aether", "2026-12-13"],
  ])("a world %p or an id %p that is not ours to write is a broken invariant", async (world, id) => {
    await expect(store.writeSnapshot(world, id, TEXTS)).rejects.toThrow(AssertionFailure);
  });
});
