import { afterEach, beforeAll, describe, expect, test } from "bun:test";
import { Window } from "happy-dom";
import { encodeWorldLevels } from "@/shared/fold-levels.ts";
import { runBrowserPage, type BrowserWindow } from "@/web/browser-page.ts";
import { readPublishedWorld } from "@/test/web/published-world.ts";

// The real entry over a window of its own: files fetched from the page's origin, Chart.js as its script leaves it.
const markup = (await Bun.file("web/index.html").text()).replace(/<script\b[\s\S]*?<\/script>/g, "");
const files = new Map<string, string>();

beforeAll(async () => {
  files.set("/manifest.json", await Bun.file("public/manifest.json").text());
  files.set("/trends.json", await Bun.file("public/trends.json").text());
  files.set("/levels/brutal.json", encodeWorldLevels("brutal", "2026-12-13T12:00:00.000Z", (await readPublishedWorld("brutal")).levels));
});

const windows: Window[] = [];
afterEach(async () => {
  for (const window of windows.splice(0)) await window.happyDOM.close();
});

async function open(hash: string, hasChart: boolean) {
  const window = new Window({ url: `https://example.org/margostat/${hash}` });
  windows.push(window);
  window.document.write(markup);
  const fetched: string[] = [];
  const drawn: string[] = [];
  const errors: string[] = [];
  Object.assign(window, {
    fetch: async (url: URL) => {
      fetched.push(url.href);
      const text = files.get(url.pathname.replace(/^\/margostat/, ""));
      return text === undefined ? new Response("", { status: 404 }) : new Response(text);
    },
  });
  window.console.error = (text: string) => void errors.push(text);
  if (hasChart) {
    Object.assign(window, {
      Chart: class {
        constructor(canvas: HTMLCanvasElement) {
          drawn.push(canvas.getAttribute("data-chart")!);
        }
        destroy() {}
      },
    });
  }
  const started = runBrowserPage(window as unknown as BrowserWindow);
  const board = () => window.document.getElementById("board")!;
  // The files arrive and a frame draws them; poll rather than guess how many turns that takes.
  for (let turn = 0; turn < 200; turn += 1) {
    if (window.document.getElementById("boardTitle")!.textContent !== "") {
      if (board().querySelector("table") !== null) break;
    }
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  return { window, started, fetched, drawn, errors, board };
}

describe("the page started in a browser", () => {
  test("reads its files from its own origin, beside index.html, draws Historia with Chart.js, and keeps the address", async () => {
    const { started, fetched, drawn, errors, window } = await open("#swiat/brutal/historia", true);
    expect(started).toBeNull();
    expect(fetched.sort()).toEqual([
      "https://example.org/margostat/levels/brutal.json",
      "https://example.org/margostat/manifest.json",
      "https://example.org/margostat/trends.json",
    ]);
    expect(window.document.getElementById("boardTitle")!.textContent).toBe("Brutal · Historia");
    expect(drawn).toEqual(["population", "active", "professions"]);
    expect(window.location.hash).toBe("#swiat/brutal/historia");
    expect(errors).toEqual([]);
  });

  test("where Chart.js did not load, each chart is undrawn in its place and the rest of the board stands", async () => {
    const { drawn, errors, board } = await open("#swiat/brutal/historia", false);
    expect(drawn).toEqual([]);
    expect(board().querySelectorAll(".chart-box .undrawn")).toHaveLength(3);
    expect(board().querySelectorAll("tbody tr").length).toBeGreaterThan(0);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain("the vendored Chart.js left its constructor on the window");
  });
});
