/**
 * The page (design §5). `initPage(io)` builds its state and reads nothing; `startPage` reads the
 * manifest and the trends. After that every event (a file read, a gesture, an address change)
 * changes the state at one point and marks the view stale, and one frame draws the visible board
 * once (AGENTS.md P2, U15). Everything the page touches outside itself comes through `io`, so a
 * test drives the whole page over a document of its own.
 */

import { assertDefined } from "@/libs/assert.ts";
import { attempt, Caught } from "@/libs/errors.ts";
import { applyIntent, type Intent } from "@/src/core/apply-intent.ts";
import { MargoStatError, PAGE_FAILURE_CODE } from "@/src/core/margostat-error.ts";
import { encodeAddress, parseAddress, type Dropped } from "@/src/core/page-address.ts";
import { composeBoardFile, composeNeededFiles, encodePageFilePath, PAGE_FILE, START_FILES, type PageFileName } from "@/src/core/page-files.ts";
import { parseLevels, parseWorldLevels, type Levels, type WorldLevelsFile } from "@/src/core/parse-level-files.ts";
import { parseManifest, type Manifest } from "@/src/core/parse-manifest.ts";
import { parseTrends, type Trends } from "@/src/core/parse-trends.ts";
import { VIEW_STATE_DEFAULT, type ViewState } from "@/src/core/view-state.ts";
import { STREAM, type Console } from "@/src/ports/console.ts";
import { PublishedFileMalformed, type PublishedFile, type PublishedFileFailure } from "@/src/ports/published-file.ts";
import { settle } from "@/src/ports/settle.ts";
import { PAGE_FAILURE_FATES, PAGE_FATE } from "@/src/runtime/page-failure-fates.ts";
import {
  composeBoardHeadingMarkup,
  composeFrameFailedMarkup,
  composeLoadingMarkup,
  composeUndrawnMarkup,
} from "@/src/ui/board-status.ts";
import { listenGestures, readMissingElementIds, renderBoard, renderTabs } from "@/src/ui/document.ts";
import type { Markup } from "@/src/ui/markup.ts";

export type PageAddress = { readonly hash: string; readonly search: string };

export type PageIo = {
  readonly document: Document;
  readonly publishedFile: PublishedFile;
  readonly console: Console;
  /** The browser's `requestAnimationFrame`. */
  requestFrame(onFrame: () => void): void;
  readAddress(): PageAddress;
  /** Replaces the address with this hash and no query, adding no history entry. */
  writeAddress(hash: string): void;
  listenAddress(onAddressChange: () => void): void;
};

/** The markup lacks an element the page writes into: the two shipped out of step. */
export class PageMarkupIncomplete extends MargoStatError {
  readonly missing: readonly string[];

  constructor(missing: readonly string[]) {
    super(PAGE_FAILURE_CODE.pageMarkupIncomplete, `the markup has no #${missing.join(", #")}`, {});
    this.missing = missing;
  }
}

export const FILE_STATUS = { reading: "reading", read: "read", failed: "failed" } as const;

export type FileState<Value> =
  | { readonly status: typeof FILE_STATUS.reading }
  | { readonly status: typeof FILE_STATUS.read; readonly value: Value }
  | { readonly status: typeof FILE_STATUS.failed; readonly failure: PublishedFileFailure };

export type Page = {
  readonly io: PageIo;
  /** The default until the manifest is read: an address can name a world only the manifest can confirm. */
  view: ViewState;
  dropped: readonly Dropped[];
  isAddressRead: boolean;
  manifest: FileState<Manifest> | null;
  trends: FileState<Trends> | null;
  levels: FileState<Levels> | null;
  readonly worldLevels: Map<string, FileState<WorldLevelsFile>>;
  isStale: boolean;
  isFrameRequested: boolean;
  /** One console entry per kind of failure and file, never one per frame (AGENTS.md E9). */
  readonly reported: Set<string>;
};

export function initPage(io: PageIo): Page {
  return {
    io,
    view: VIEW_STATE_DEFAULT,
    dropped: [],
    isAddressRead: false,
    manifest: null,
    trends: null,
    levels: null,
    worldLevels: new Map(),
    isStale: false,
    isFrameRequested: false,
    reported: new Set(),
  };
}

/** `null` when the page started; the failure that kept it from starting otherwise, already reported. */
export function startPage(page: Page): null | PageMarkupIncomplete {
  const missing = readMissingElementIds(page.io.document);
  if (missing.length > 0) {
    const failure = new PageMarkupIncomplete(missing);
    reportOnce(page, failure.code, `${failure.name}: ${failure.message}`);
    if (PAGE_FAILURE_FATES[failure.code] === PAGE_FATE.stopPage) {
      return failure;
    }
  }
  listenGestures(page.io.document, (intent) => onIntent(page, intent), (caught) => reportCaught(page, "gesture", caught));
  page.io.listenAddress(() => onAddressChange(page));
  readFiles(page, START_FILES);
  markStale(page);
  return null;
}

/** Asks for one frame, however many times the view goes stale before it comes. */
export function markStale(page: Page): void {
  page.isStale = true;
  if (page.isFrameRequested) {
    return;
  }
  page.isFrameRequested = true;
  page.io.requestFrame(() => {
    // A callback handed to the browser is guarded at the handover (AGENTS.md E10).
    const outcome = attempt(() => onFrame(page));
    if (outcome instanceof Caught) {
      reportCaught(page, "frame", outcome);
    }
  });
}

function onIntent(page: Page, intent: Readonly<Intent>): void {
  if (!page.isAddressRead) {
    return;
  }
  // The view changes only once its files can be named, so a gesture that throws is dropped whole.
  const view = applyIntent(page.view, intent);
  readFiles(page, composeNeededFiles(view));
  page.view = view;
  markStale(page);
}

function onAddressChange(page: Page): void {
  if (page.manifest?.status !== FILE_STATUS.read) {
    return;
  }
  const { hash, search } = page.io.readAddress();
  const reading = parseAddress(hash, search, page.manifest.value);
  readFiles(page, composeNeededFiles(reading.state));
  page.view = reading.state;
  page.dropped = reading.dropped;
  markStale(page);
}

/**
 * Starts every file named that nobody has asked for yet: one read per file (AGENTS.md U12). Every
 * path is encoded before any read starts, so a name that cannot be one changes nothing.
 */
function readFiles(page: Page, names: readonly PageFileName[]): void {
  const paths = names.map(encodePageFilePath);
  for (const [index, name] of names.entries()) {
    const path = assertDefined(paths[index], "every name has its path");
    if (readFileState(page, name) !== null) {
      continue;
    }
    // Marked as being read, so a second ask before the file arrives starts nothing
    const reading = { status: FILE_STATUS.reading } as const;
    switch (name.file) {
      case PAGE_FILE.manifest:
        page.manifest = reading;
        break;
      case PAGE_FILE.trends:
        page.trends = reading;
        break;
      case PAGE_FILE.levels:
        page.levels = reading;
        break;
      case PAGE_FILE.worldLevels:
        page.worldLevels.set(name.world, reading);
        break;
    }
    void settle(() => readPageFile(page, name, path)).then((outcome) => {
      if (outcome instanceof Caught) {
        reportCaught(page, path, outcome);
      }
    });
  }
}

async function readPageFile(page: Page, name: Readonly<PageFileName>, path: string): Promise<void> {
  const text = await page.io.publishedFile.readText(path);
  const failure = typeof text === "string" ? null : text;

  // The file read as its schema, or the failure that stands for it
  switch (name.file) {
    case PAGE_FILE.manifest: {
      const manifest = typeof text === "string" ? parseManifest(text) : null;
      page.manifest = recordFileState(page, path, failure, manifest);
      if (manifest !== null) {
        // The address is read once the manifest can say which worlds and snapshots it names (design §3.3).
        const { hash, search } = page.io.readAddress();
        const reading = parseAddress(hash, search, manifest);
        readFiles(page, composeNeededFiles(reading.state));
        page.view = reading.state;
        page.dropped = reading.dropped;
        page.isAddressRead = true;
      }
      break;
    }
    case PAGE_FILE.trends: {
      page.trends = recordFileState(page, path, failure, typeof text === "string" ? parseTrends(text) : null);
      break;
    }
    case PAGE_FILE.levels: {
      page.levels = recordFileState(page, path, failure, typeof text === "string" ? parseLevels(text) : null);
      break;
    }
    case PAGE_FILE.worldLevels: {
      let file = typeof text === "string" ? parseWorldLevels(text) : null;
      if (file !== null) {
        // A file whose `world` is not the one asked for is as wrong as one cut off.
        if (file.world !== name.world) {
          file = null;
        }
      }
      page.worldLevels.set(name.world, recordFileState(page, path, failure, file));
      break;
    }
  }
  markStale(page);
}

/** What a read came to: the value, the failure the port met, or a text that did not read as its schema. */
function recordFileState<Value>(page: Page, path: string, failure: PublishedFileFailure | null, value: Value | null): FileState<Value> {
  if (failure !== null) {
    reportOnce(page, `${failure.code} ${path}`, `${failure.name}: ${failure.message}`);
    return { status: FILE_STATUS.failed, failure };
  }
  if (value === null) {
    const malformed = new PublishedFileMalformed(path);
    reportOnce(page, `${malformed.code} ${path}`, `${malformed.name}: ${malformed.message}`);
    return { status: FILE_STATUS.failed, failure: malformed };
  }
  return { status: FILE_STATUS.read, value };
}

function readFileState(page: Readonly<Page>, name: Readonly<PageFileName>): FileState<unknown> | null {
  switch (name.file) {
    case PAGE_FILE.manifest:
      return page.manifest;
    case PAGE_FILE.trends:
      return page.trends;
    case PAGE_FILE.levels:
      return page.levels;
    case PAGE_FILE.worldLevels:
      return page.worldLevels.get(name.world) ?? null;
  }
}

function onFrame(page: Page): void {
  page.isFrameRequested = false;
  if (!page.isStale) {
    return;
  }
  page.isStale = false;
  const document = page.io.document;
  const manifest = page.manifest;

  // The tabs, once the manifest says which worlds there are
  if (manifest?.status === FILE_STATUS.read) {
    renderTabs(document, page.view, manifest.value.worlds.map(({ name }) => name));
  }

  // The visible board, or what stands in its place; a throw undraws it and the next frame tries again
  const board = attempt((): Markup => {
    if (manifest === null) {
      return composeLoadingMarkup();
    }
    if (manifest.status === FILE_STATUS.reading) {
      return composeLoadingMarkup();
    }
    if (manifest.status === FILE_STATUS.failed) {
      return composeUndrawnMarkup({ file: PAGE_FILE.manifest, code: manifest.failure.code });
    }
    const boardFile = composeBoardFile(page.view);
    const state = readFileState(page, boardFile);
    if (state === null) {
      return composeLoadingMarkup();
    }
    if (state.status === FILE_STATUS.reading) {
      return composeLoadingMarkup();
    }
    if (state.status === FILE_STATUS.failed) {
      return composeUndrawnMarkup({ file: boardFile.file, code: state.failure.code });
    }
    return composeBoardHeadingMarkup(page.view);
  });
  if (board instanceof Caught) {
    reportCaught(page, "board", board);
    renderBoard(document, composeFrameFailedMarkup());
  } else {
    renderBoard(document, board);
  }

  // The address, with every default left out, once it has been read
  if (page.isAddressRead) {
    const hash = encodeAddress(page.view);
    const address = page.io.readAddress();
    if (address.hash !== hash) {
      page.io.writeAddress(hash);
    } else if (address.search !== "") {
      page.io.writeAddress(hash);
    } else {
      // The address already says what the page shows
    }
  }
}

function reportCaught(page: Page, where: string, caught: Caught): void {
  const cause = caught.cause;
  const text = cause instanceof Error ? `${cause.name}: ${cause.message}` : "a value that is not an Error";
  reportOnce(page, `caught ${where}`, `MargoStat/Caught in the ${where}: ${text}`);
}

function reportOnce(page: Page, key: string, text: string): void {
  if (page.reported.has(key)) {
    return;
  }
  page.reported.add(key);
  page.io.console.write(STREAM.error, `${text}\n`);
}
