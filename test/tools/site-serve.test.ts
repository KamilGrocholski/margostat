import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { STREAM, type Stream } from "@/lib/ports/console.ts";
import { EXIT_CODE, PORT_DEFAULT, readServedFile, runSiteServe } from "@/tools/site-serve.ts";

let directory: string;
let site: string;
let data: string;

beforeAll(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "margostat-serve-"));
  site = path.join(directory, "site");
  data = path.join(directory, "public");
  await mkdir(site);
  await mkdir(path.join(data, "worlds/aether"), { recursive: true });
  await writeFile(path.join(site, "index.html"), "new page");
  await writeFile(path.join(data, "index.html"), "reference page");
  await writeFile(path.join(data, "manifest.json"), "{}");
  await writeFile(path.join(data, "worlds/aether/x.f.json"), "[]");
  await writeFile(path.join(directory, "secret.txt"), "outside");
});

afterAll(async () => {
  await rm(directory, { recursive: true, force: true });
});

describe("what is served", () => {
  test("the page over the data: the site's file where both hold one, the data's where only it does", async () => {
    expect(await (await readServedFile("/", [site, data])).text()).toBe("new page");
    expect(await (await readServedFile("/index.html", [site, data])).text()).toBe("new page");
    expect(await (await readServedFile("/manifest.json", [site, data])).text()).toBe("{}");
    expect(await (await readServedFile("/worlds/aether/x.f.json", [site, data])).text()).toBe("[]");
  });

  test("a path that leaves the directories, or that none holds, is not found", async () => {
    for (const pathname of ["/../secret.txt", "/worlds/../../secret.txt", "/nothing.json"]) {
      expect((await readServedFile(pathname, [site, data])).status).toBe(404);
    }
  });
});

describe("the command line", () => {
  const run = async (argumentTexts: string[]) => {
    const lines: [Stream, string][] = [];
    const ports: number[] = [];
    const code = await runSiteServe(argumentTexts, {
      console: { write: (stream, text) => void lines.push([stream, text]) },
      serve: (port) => {
        ports.push(port);
        return port;
      },
    });
    return { code, lines, ports };
  };

  test("serves on the default port, or on the one asked for, and says where", async () => {
    expect(await run([])).toEqual({ code: EXIT_CODE.done, lines: [[STREAM.out, `http://localhost:${PORT_DEFAULT}/\n`]], ports: [PORT_DEFAULT] });
    expect((await run(["--port", "4000"])).ports).toEqual([4000]);
  });

  test("a port that is none, or anything else, is not understood and nothing is served", async () => {
    for (const argumentTexts of [["--port"], ["--port", "x"], ["--port", "70000"], ["--host", "a"], ["4000"]]) {
      const { code, ports, lines } = await run(argumentTexts);
      expect([argumentTexts, code, ports]).toEqual([argumentTexts, EXIT_CODE.unreadable, []]);
      expect(lines[0]![0]).toBe(STREAM.error);
    }
    expect((await run(["--help"])).lines[0]![1]).toStartWith("usage: bun tools/site-serve.ts");
  });
});
