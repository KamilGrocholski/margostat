import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { AssertionFailure } from "@/libs/assert.ts";
import {
  initPublishedFile,
  isPublishedPath,
  PublishedFileRefused,
  PublishedFileUnreachable,
} from "@/src/ports/published-file.ts";
import { initSimulatedPublishedFile } from "@/src/ports/simulated-published-file.ts";

let server: ReturnType<typeof Bun.serve>;

beforeAll(() => {
  server = Bun.serve({
    port: 0,
    fetch(request) {
      const path = new URL(request.url).pathname;
      if (path === "/manifest.json") return new Response('{"worlds":[]}');
      if (path === "/levels/aether.json") return new Response("cut", { status: 500 });
      return new Response("missing", { status: 404 });
    },
  });
});

afterAll(() => server.stop(true));

describe("the real port, against a local server", () => {
  const port = () => initPublishedFile((path) => fetch(new URL(path, server.url)));

  test("a file is answered as its text", async () => {
    expect(await port().readText("manifest.json")).toBe('{"worlds":[]}');
  });

  test("an answer that is not the file is refused with its status", async () => {
    const missing = await port().readText("trends.json");
    expect(missing).toBeInstanceOf(PublishedFileRefused);
    expect((missing as PublishedFileRefused).status).toBe(404);
    expect(((await port().readText("levels/aether.json")) as PublishedFileRefused).status).toBe(500);
  });

  test("no answer at all is unreachable, with what was thrown as its cause", async () => {
    const closed = initPublishedFile((path) => fetch(new URL(path, "http://127.0.0.1:1/")));
    expect(await closed.readText("manifest.json")).toBeInstanceOf(PublishedFileUnreachable);
    const throwing = initPublishedFile(() => {
      throw new TypeError("not even a promise");
    });
    expect(await throwing.readText("manifest.json")).toBeInstanceOf(PublishedFileUnreachable);
  });

  test("a body cut off in the middle is unreachable", async () => {
    const cut = initPublishedFile(async () => ({ ok: true, status: 200, text: () => Promise.reject(new Error("reset")) }) as unknown as Response);
    expect(await cut.readText("manifest.json")).toBeInstanceOf(PublishedFileUnreachable);
  });

  test("a path that leaves what the rebuild publishes is a bug of ours", async () => {
    const outcome = await port().readText("//evil.example/manifest.json").then(
      () => null,
      (cause: unknown) => cause,
    );
    expect(outcome).toBeInstanceOf(AssertionFailure);
  });
});

describe("a published path", () => {
  test.each([
    ["manifest.json", true],
    ["trends.json", true],
    ["levels.json", true],
    ["levels/aether.json", true],
    ["worlds/aether/2026-12-13T08-29-29.f.json", true],
    ["worlds/aether/2026-12-13T08-29-29.n.json", true],
    ["/manifest.json", false],
    ["https://example.com/manifest.json", false],
    ["levels/../manifest.json", false],
    ["levels/Aether.json", false],
    ["manifest.json?x=1", false],
    ["worlds/aether/2026-12-13T08-29-29.x.json", false],
  ])("%p is %p", (path, expected) => {
    expect(isPublishedPath(path)).toBe(expected);
  });
});

describe("the simulated port", () => {
  test("counts every read, holds the answer until released, and refuses a file it does not have", async () => {
    const files = initSimulatedPublishedFile(new Map([["manifest.json", "{}"]]));
    const answers: unknown[] = [];
    void files.readText("manifest.json").then((answer) => answers.push(answer));
    void files.readText("trends.json").then((answer) => answers.push(answer));
    await Promise.resolve();
    expect(answers).toEqual([]);
    await files.release();
    expect(answers[0]).toBe("{}");
    expect(answers[1]).toBeInstanceOf(PublishedFileRefused);
    expect([...files.readsByPath]).toEqual([
      ["manifest.json", 1],
      ["trends.json", 1],
    ]);
  });
});
