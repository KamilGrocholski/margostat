import { afterAll, describe, expect, test } from "bun:test";
import { AssertionFailure } from "@/libs/assert.ts";
import { Caught } from "@/libs/errors.ts";
import { PAGES_MAXIMUM } from "@/src/core/parse-ladder-page.ts";
import {
  initMargonemLadder,
  LadderRedirectLostPage,
  LadderRefused,
  LadderUnreachable,
  USER_AGENT,
} from "@/src/ports/ladder.ts";

const NOW = Date.UTC(2026, 7, 4, 12, 0, 0);
const clock = { readNowMilliseconds: () => NOW };

type Request = { path: string; userAgent: string | null };

// A ranking of our own: each path answers what the test needs, and every request is kept.
const requests: Request[] = [];
const server = Bun.serve({
  port: 0,
  fetch(request) {
    const url = new URL(request.url);
    requests.push({ path: `${url.pathname}${url.search}`, userAgent: request.headers.get("user-agent") });
    const world = url.pathname.split("/").at(-1);
    switch (world) {
      case "aether":
        return new Response(`<html>page ${url.searchParams.get("page")}</html>`);
      case "busy":
        return new Response("slow down", { status: 429, headers: { "retry-after": "7" } });
      case "zero":
        return new Response("", { status: 429, headers: { "retry-after": "0" } });
      case "dated":
        return new Response("", { status: 429, headers: { "retry-after": "Tue, 04 Aug 2026 12:00:30 GMT" } });
      case "down":
        return new Response("", { status: 503 });
      case "moved":
        return Response.redirect(`${url.origin}/ladder/aether`, 301);
      case "moved-kept":
        return Response.redirect(`${url.origin}/ladder/aether${url.search}`, 301);
      case "moved-tenfold":
        return Response.redirect(`${url.origin}/ladder/aether?page=${url.searchParams.get("page")}0`, 301);
      default:
        return new Response("", { status: 404 });
    }
  },
});
afterAll(() => server.stop(true));

const ladder = initMargonemLadder(`http://localhost:${server.port}`, clock);

describe("one request for one page", () => {
  test("answers the page's text, asked for at /ladder/<world>?page=N, saying who is knocking", async () => {
    requests.length = 0;
    expect(await ladder.readPage("aether", 3)).toBe("<html>page 3</html>");
    expect(requests).toEqual([{ path: "/ladder/aether?page=3", userAgent: USER_AGENT }]);
  });

  test("a refusal is one request, never retried here", async () => {
    requests.length = 0;
    await ladder.readPage("busy", 1);
    expect(requests).toHaveLength(1);
  });
});

describe("an answer that is not a page", () => {
  test.each([
    ["busy", 429, 7000],
    ["zero", 429, 0],
    ["dated", 429, 30_000],
    ["down", 503, null],
  ] as const)("%s is LadderRefused %p with Retry-After %p", async (world, status, retryAfterMilliseconds) => {
    const answer = await ladder.readPage(world, 1);
    expect(answer).toBeInstanceOf(LadderRefused);
    expect((answer as LadderRefused).status).toBe(status);
    expect((answer as LadderRefused).retryAfterMilliseconds).toBe(retryAfterMilliseconds);
    expect((answer as LadderRefused).name).toBe("MargoStatTool/LadderRefused");
  });
});

describe("a redirect", () => {
  test("that keeps the page is followed", async () => {
    expect(await ladder.readPage("moved-kept", 2)).toBe("<html>page 2</html>");
  });

  // The reference asked whether the address contained "page=2", which "page=20" does.
  test.each([["moved"], ["moved-tenfold"]])("%s, which loses page 2, is LadderRedirectLostPage", async (world) => {
    expect(await ladder.readPage(world, 2)).toBeInstanceOf(LadderRedirectLostPage);
  });

  test("on page 1 is followed, because page 1 is where a lost page lands", async () => {
    expect(await ladder.readPage("moved", 1)).toBe("<html>page null</html>");
  });
});

describe("no answer", () => {
  test("a ranking nobody serves is LadderUnreachable, holding what fetch was rejected with", async () => {
    const closed = Bun.serve({ port: 0, fetch: () => new Response("") });
    const origin = `http://localhost:${closed.port}`;
    closed.stop(true);

    const answer = await initMargonemLadder(origin, clock).readPage("aether", 1);
    expect(answer).toBeInstanceOf(LadderUnreachable);
    expect((answer as LadderUnreachable).cause).toBeInstanceOf(Caught);
  });
});

describe("what reaches an address is ours, and asserted", () => {
  test.each([["Aether"], ["../worlds"], ["aether?page=9"], [""]])("the world %p", async (world) => {
    await expect(ladder.readPage(world, 1)).rejects.toThrow(AssertionFailure);
  });

  test("page 1 and PAGES_MAXIMUM are asked for, and 0 and one past are not", async () => {
    expect(await ladder.readPage("aether", 1)).toBe("<html>page 1</html>");
    expect(await ladder.readPage("aether", PAGES_MAXIMUM)).toBe(`<html>page ${PAGES_MAXIMUM}</html>`);
    await expect(ladder.readPage("aether", 0)).rejects.toThrow(AssertionFailure);
    await expect(ladder.readPage("aether", PAGES_MAXIMUM + 1)).rejects.toThrow(AssertionFailure);
  });
});
