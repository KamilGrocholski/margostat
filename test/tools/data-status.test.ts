import { readdirSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { STREAM, type Stream } from "@/lib/ports/console.ts";
import { EXIT_CODE, initDataStatusIo, runDataStatus } from "@/tools/data-status.ts";

async function run(argumentTexts: string[], publicDirectory: string) {
  const lines: [Stream, string][] = [];
  const code = await runDataStatus(argumentTexts, initDataStatusIo(publicDirectory, { write: (stream, text) => void lines.push([stream, text]) }));
  return { code, lines };
}

describe("over public/ as it stands", () => {
  // The layout is pinned in test/scraper/format-data-status.test.ts; this holds the measurement it is fed.
  test("every world of trends.json, every snapshot file of theirs, and the Pages limit", async () => {
    const { code, lines } = await run([], "public");
    expect(code).toBe(EXIT_CODE.done);
    expect(lines).toHaveLength(1);
    expect(lines[0]![0]).toBe(STREAM.out);
    const trends = await Bun.file("public/trends.json").json();
    const worlds = Object.keys(trends.worlds);
    let snapshots = 0;
    for (const world of worlds) {
      snapshots += readdirSync(`public/worlds/${world}`).filter((name) => name.endsWith(".f.json")).length;
    }
    expect(lines[0]![1]).toContain(`  worlds     ${worlds.length}\n  snapshots  ${snapshots}\n`);
    expect(lines[0]![1]).toContain(" of 1.00 GB — ");
    for (const world of worlds) {
      expect(lines[0]![1]).toContain(`\n  ${world.padEnd(9)} `);
    }
  }, 60_000);
});

describe("over a directory of its own", () => {
  let directory: string;
  beforeAll(async () => {
    directory = await mkdtemp(path.join(tmpdir(), "margostat-status-"));
  });
  afterAll(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  test("no trends.json, or one that does not read, prints nothing to stdout and exits 1, naming the file", async () => {
    const missing = await run([], path.join(directory, "none"));
    expect(missing.code).toBe(EXIT_CODE.failed);
    expect(missing.lines).toHaveLength(1);
    expect(missing.lines[0]![0]).toBe(STREAM.error);
    expect(missing.lines[0]![1]).toContain("trends.json");
    await mkdir(path.join(directory, "broken"));
    await writeFile(path.join(directory, "broken/trends.json"), '{"schema": 2, "builtAt"');
    const broken = await run([], path.join(directory, "broken"));
    expect(broken.code).toBe(EXIT_CODE.failed);
    expect(broken.lines[0]![1]).toStartWith("MargoStatTool/PublishedFileUnreadable: ");
  });

  test("--help answers its usage; anything else is not understood", async () => {
    expect((await run(["--help"], directory)).lines[0]![1]).toStartWith("usage: bun tools/data-status.ts");
    const other = await run(["public"], directory);
    expect(other.code).toBe(EXIT_CODE.unreadable);
    expect(other.lines[0]![0]).toBe(STREAM.error);
  });
});
