import { afterAll, describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { STREAM, type Stream } from "@/src/ports/console.ts";
import { initDiskPublicDirectory } from "@/src/ports/public-directory.ts";
import { EXIT_CODE, runDataRebuild } from "@/tools/data-rebuild.ts";

const scratch = await mkdtemp(path.join(tmpdir(), "margostat-rebuild-"));
afterAll(() => rm(scratch, { recursive: true, force: true }));

async function composeRebuild(publicDirectory: string, nowMilliseconds = Date.UTC(2026, 11, 13, 12, 0, 0)) {
  const written: { stream: Stream; text: string }[] = [];
  const io = {
    publicDirectory: initDiskPublicDirectory(publicDirectory),
    clock: { readNowMilliseconds: () => nowMilliseconds },
    console: { write: (stream: Stream, text: string) => void written.push({ stream, text }) },
  };
  const readStream = (stream: Stream) => written.filter((entry) => entry.stream === stream).map((entry) => entry.text).join("");
  return { io, readStream };
}

// A public/ of its own, whose worlds/ is the published one, read and never written.
async function composePublicOverPublished(): Promise<string> {
  const directory = await mkdtemp(path.join(scratch, "published-"));
  await symlink(path.resolve("public/worlds"), path.join(directory, "worlds"));
  return directory;
}

const FILTER = (count: number, startedAt: string | null) =>
  JSON.stringify({
    schema: 3,
    kind: "filter",
    world: "aether",
    ...(startedAt === null ? {} : { startedAt }),
    count,
    level: Array.from({ length: count }, () => 100),
    profession: Array.from({ length: count }, () => 1),
    honor: Array.from({ length: count }, () => 0),
    days: Array.from({ length: count }, () => 0),
  });

async function composePublic(files: Readonly<Record<string, string>>): Promise<string> {
  const directory = await mkdtemp(path.join(scratch, "crafted-"));
  for (const [relativePath, text] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(directory, relativePath)), { recursive: true });
    await writeFile(path.join(directory, relativePath), text);
  }
  return directory;
}

describe("against the reference, over every published snapshot", () => {
  test("manifest.json and trends.json are the committed bytes, builtAt included when the clock reads it", async () => {
    const committedTrends = await Bun.file("public/trends.json").text();
    const builtAt = Date.parse(committedTrends.match(/"builtAt":"([^"]+)"/)?.[1] ?? "");
    const directory = await composePublicOverPublished();
    const { io, readStream } = await composeRebuild(directory, builtAt);

    expect(await runDataRebuild([], io)).toBe(EXIT_CODE.done);
    expect((await Bun.file(path.join(directory, "manifest.json")).text()) === (await Bun.file("public/manifest.json").text())).toBe(true);
    expect((await Bun.file(path.join(directory, "trends.json")).text()) === committedTrends).toBe(true);
    expect(readStream(STREAM.out)).toContain("manifest.json: 21 worlds");
  }, 30_000);
});

describe("what it leaves out, it says", () => {
  test("a snapshot with no startedAt is listed in the manifest without one, left out of the trends, and counted", async () => {
    const directory = await composePublic({
      "worlds/aether/2026-12-01T10-00-00.f.json": FILTER(2, null),
      "worlds/aether/2026-12-13T08-29-29.f.json": FILTER(3, "2026-12-13T08:29:29.885Z"),
      "worlds/aether/2026-12-13T08-29-29.n.json": "{}",
    });
    const { io, readStream } = await composeRebuild(directory);
    expect(await runDataRebuild([], io)).toBe(EXIT_CODE.done);

    const manifest = JSON.parse(await Bun.file(path.join(directory, "manifest.json")).text());
    expect(manifest.worlds[0].files).toEqual([
      { id: "2026-12-01T10-00-00", filters: "worlds/aether/2026-12-01T10-00-00.f.json" },
      {
        id: "2026-12-13T08-29-29",
        startedAt: "2026-12-13T08:29:29.885Z",
        filters: "worlds/aether/2026-12-13T08-29-29.f.json",
        names: "worlds/aether/2026-12-13T08-29-29.n.json",
      },
    ]);
    const trends = JSON.parse(await Bun.file(path.join(directory, "trends.json")).text());
    expect(trends.builtAt).toBe("2026-12-13T12:00:00.000Z");
    expect(trends.worlds.aether.id).toEqual(["2026-12-13T08-29-29"]);
    expect(trends.worlds.aether.total).toEqual([3]);
    expect(readStream(STREAM.out)).toContain("1 snapshots with no startedAt");
  });

  test("a world with no dated snapshot is in the manifest and not in the trends", async () => {
    const directory = await composePublic({
      "worlds/aether/2026-12-13T08-29-29.f.json": FILTER(3, "2026-12-13T08:29:29.885Z"),
      "worlds/zorza/2026-04-01T10-00-00.f.json": FILTER(2, null),
    });
    const { io } = await composeRebuild(directory);
    expect(await runDataRebuild([], io)).toBe(EXIT_CODE.done);
    const manifest = JSON.parse(await Bun.file(path.join(directory, "manifest.json")).text());
    expect(manifest.worlds.map((world: { name: string }) => world.name)).toEqual(["aether", "zorza"]);
    const trends = JSON.parse(await Bun.file(path.join(directory, "trends.json")).text());
    expect(Object.keys(trends.worlds)).toEqual(["aether"]);
  });

  test("a names file with no filter file is no snapshot, and is named", async () => {
    const directory = await composePublic({ "worlds/aether/2026-12-13T08-29-29.n.json": "{}" });
    const { io, readStream } = await composeRebuild(directory);
    expect(await runDataRebuild([], io)).toBe(EXIT_CODE.done);
    expect(readStream(STREAM.out)).toContain("worlds/aether/2026-12-13T08-29-29.n.json");
    const manifest = JSON.parse(await Bun.file(path.join(directory, "manifest.json")).text());
    expect(manifest).toEqual({ worlds: [{ name: "aether", files: [] }] });
  });

  test("no worlds at all is an empty manifest and empty trends, not a failure", async () => {
    const directory = await composePublic({});
    const { io } = await composeRebuild(directory);
    expect(await runDataRebuild([], io)).toBe(EXIT_CODE.done);
    expect(await Bun.file(path.join(directory, "manifest.json")).text()).toBe('{\n  "worlds": []\n}');
  });
});

describe("a file it cannot read stops it, and nothing is written", () => {
  test.each([
    ["a filter file cut off mid-write", "worlds/aether/2026-12-13T08-29-29.f.json", FILTER(3, "2026-12-13T08:29:29.885Z").slice(0, 60)],
    ["a column shorter than its count", "worlds/aether/2026-12-13T08-29-29.f.json", FILTER(3, "2026-12-13T08:29:29.885Z").replace('"level":[100,100,100]', '"level":[100,100]')],
    ["a temp file left behind", "worlds/aether/2026-12-13T08-29-29.f.json.tmp", "{}"],
    ["a file nobody can name", "worlds/aether/notes.txt", ""],
  ])("%s", async (_, relativePath, text) => {
    const directory = await composePublic({
      "worlds/aether/2026-12-01T10-00-00.f.json": FILTER(2, "2026-12-01T10:00:00.000Z"),
      [relativePath]: text,
    });
    const { io, readStream } = await composeRebuild(directory);
    expect(await runDataRebuild([], io)).toBe(EXIT_CODE.failed);
    expect(readStream(STREAM.error)).toStartWith("MargoStatTool/PublishedFileUnreadable: worlds/aether/");
    expect(readStream(STREAM.error)).toContain("Nothing was written.");
    expect((await readdir(directory)).sort()).toEqual(["worlds"]);
  });
});

describe("the command line", () => {
  test("--help answers the usage and reads nothing", async () => {
    const { io, readStream } = await composeRebuild(path.join(scratch, "nowhere"));
    expect(await runDataRebuild(["--help"], io)).toBe(EXIT_CODE.done);
    expect(readStream(STREAM.out)).toStartWith("usage: bun tools/data-rebuild.ts");
  });

  test.each([[["aether"]], [["--help", "--help"]], [["--force"]]])("%p exits 2 and reads nothing", async (argumentTexts) => {
    const { io, readStream } = await composeRebuild(path.join(scratch, "nowhere"));
    expect(await runDataRebuild(argumentTexts, io)).toBe(EXIT_CODE.unreadable);
    expect(readStream(STREAM.error)).toStartWith("MargoStatTool/CommandUnreadable: ");
  });
});
