import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { STREAM, type Stream } from "@/src/ports/console.ts";
import { PageBundleFailed } from "@/src/ports/page-bundle.ts";
import { EXIT_CODE, initSiteBuildIo, runSiteBuild, type SiteBuildIo } from "@/tools/site-build.ts";

const written = () => {
  const lines: [Stream, string][] = [];
  return { lines, console: { write: (stream: Stream, text: string) => void lines.push([stream, text]) } };
};

let directory: string;
let exitCode: number;
let output: [Stream, string][];

beforeAll(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "margostat-site-"));
  const { lines, console } = written();
  exitCode = await runSiteBuild([], initSiteBuildIo(path.join(directory, "site"), console));
  output = lines;
});

afterAll(async () => {
  await rm(directory, { recursive: true, force: true });
});

describe("the site built", () => {
  test("holds the markup and the stylesheet as they stand, and the bundle with its map", async () => {
    expect(exitCode).toBe(EXIT_CODE.done);
    expect((await readdir(path.join(directory, "site"))).sort()).toEqual(["index.html", "page.css", "page.js", "page.js.map"]);
    expect(await Bun.file(path.join(directory, "site/index.html")).text()).toBe(await Bun.file("src/ui/index.html").text());
    expect(await Bun.file(path.join(directory, "site/page.css")).text()).toBe(await Bun.file("src/ui/page.css").text());
    expect(output).toEqual([[STREAM.out, "dist/site/: page.js, page.js.map, index.html, page.css\n"]]);
  });

  test("the bundle exports what index.html calls, and index.html loads Chart.js before calling it", async () => {
    const bundle = await Bun.file(path.join(directory, "site/page.js")).text();
    expect(bundle).toMatch(/export\s*\{[^}]*runBrowserPage/);
    const markup = await Bun.file(path.join(directory, "site/index.html")).text();
    expect(markup.indexOf('src="vendor/chart.umd.min.js"')).toBeGreaterThan(0);
    expect(markup.indexOf('src="vendor/chart.umd.min.js"')).toBeLessThan(markup.indexOf('import { runBrowserPage } from "./page.js"'));
  });

  test("no package reaches the browser: cheerio is the scraper's, and the page bundles only our code", async () => {
    const map = JSON.parse(await Bun.file(path.join(directory, "site/page.js.map")).text()) as { sources: string[] };
    expect(map.sources.filter((source) => source.includes("node_modules"))).toEqual([]);
    expect(map.sources.some((source) => source.endsWith("src/runtime/browser-page.ts"))).toBe(true);
  });
});

describe("what it refuses", () => {
  const fake = (patch: Partial<SiteBuildIo>): { io: SiteBuildIo; lines: [Stream, string][]; writes: string[] } => {
    const { lines, console } = written();
    const writes: string[] = [];
    return {
      lines,
      writes,
      io: {
        console,
        bundle: async () => [{ name: "page.js", text: "export {}" }],
        readPageFile: async (name) => `<${name}>`,
        writeSiteFile: async (name) => {
          writes.push(name);
          return null;
        },
        ...patch,
      },
    };
  };

  test("a bundle the bundler refused writes nothing and exits 1, saying what it said", async () => {
    const { io, lines, writes } = fake({ bundle: async () => new PageBundleFailed("Could not resolve: x", {}) });
    expect(await runSiteBuild([], io)).toBe(EXIT_CODE.failed);
    expect(writes).toEqual([]);
    expect(lines).toEqual([[STREAM.error, "MargoStatTool/PageBundleFailed: Could not resolve: x\nNothing was written.\n"]]);
  });

  test("--help answers its usage, and anything else is not understood", async () => {
    const help = fake({});
    expect(await runSiteBuild(["--help"], help.io)).toBe(EXIT_CODE.done);
    expect(help.lines[0]![1]).toStartWith("usage: bun tools/site-build.ts");
    const other = fake({});
    expect(await runSiteBuild(["--out", "x"], other.io)).toBe(EXIT_CODE.unreadable);
    expect(other.writes).toEqual([]);
    expect(other.lines[0]![0]).toBe(STREAM.error);
  });
});
