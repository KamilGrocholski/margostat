/**
 * The page in a browser: everything `initPage` needs, built from the window it runs in, and the
 * page started. It is the bundle's entry, `page.js`, and runs nothing on import: `index.html` calls
 * `runBrowserPage(window)` once the vendored Chart.js has loaded (AGENTS.md P4). Files come from
 * the page's own origin and nowhere else (AGENTS.md, _Never_).
 */

import { assert } from "@/libs/assert.ts";
import { STREAM } from "@/src/ports/console.ts";
import { initPublishedFile } from "@/src/ports/published-file.ts";
import { initPage, startPage, type PageMarkupIncomplete } from "@/src/runtime/page.ts";
import type { ChartHandle, ChartLibrary } from "@/src/ui/document.ts";

/** What the page reads of the window: the standard parts, and Chart.js where its script put it. */
export type BrowserWindow = Window & typeof globalThis;

type ChartConstructor = new (canvas: HTMLCanvasElement, config: Readonly<Record<string, unknown>>) => ChartHandle;

/** `null` when the page started; the failure that kept it from starting otherwise, already reported. */
export function runBrowserPage(window: BrowserWindow): null | PageMarkupIncomplete {
  const document = window.document;
  const page = initPage({
    document,
    publishedFile: initPublishedFile((path) => window.fetch(new URL(path, document.baseURI))),
    console: {
      write: (stream, text) => {
        if (stream === STREAM.error) {
          window.console.error(text.trimEnd());
        } else {
          window.console.log(text.trimEnd());
        }
      },
    },
    requestFrame: (onFrame) => void window.requestAnimationFrame(() => onFrame()),
    readAddress: () => ({ hash: window.location.hash, search: window.location.search }),
    writeAddress: (hash) => window.history.replaceState(null, "", `${window.location.pathname}${hash}`),
    listenAddress: (onAddressChange) => window.addEventListener("hashchange", () => onAddressChange()),
    startTimer: (milliseconds, onTimer) => window.setTimeout(onTimer, milliseconds),
    stopTimer: (timer) => window.clearTimeout(timer),
    chart: readChartLibrary(window),
  });
  return startPage(page);
}

/**
 * Chart.js as its vendored script left it on the window. Where the script did not load, every
 * chart is undrawn in its place, as a call into Chart.js that throws is (design §5.3).
 */
function readChartLibrary(window: BrowserWindow): ChartLibrary {
  const chart: unknown = Reflect.get(window, "Chart");
  return {
    draw: (canvas, config) => {
      // Asserted inside the chart boundary, so a script that did not load undraws each chart in place.
      assert(isChartConstructor(chart), "the vendored Chart.js left its constructor on the window");
      return new chart(canvas, config);
    },
  };
}

function isChartConstructor(value: unknown): value is ChartConstructor {
  return typeof value === "function";
}

