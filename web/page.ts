/**
 * The page (design §5). `initPage(io)` builds its state and reads nothing; `startPage` reads the
 * manifest and the trends. After that every event (a file read, a gesture, an address change)
 * changes the state at one point and marks the view stale, and one frame draws the visible board
 * once (AGENTS.md P2, U15). Everything the page touches outside itself comes through `io`, so a
 * test drives the whole page over a document of its own.
 */

import { assert, assertDefined } from "@/lib/assert.ts";
import { attempt, Caught } from "@/lib/errors.ts";
import { applyIntent, INTENT, type Intent } from "@/web/apply-intent.ts";
import { foldAllWorldsBoard } from "@/web/fold-all-worlds.ts";
import { foldAllWorldsLevelBar, foldSnapshotDays, foldWorldLevelBar } from "@/web/fold-level-bar.ts";
import { foldHistoryBoard, HISTORY_BOARD, HISTORY_PATH, pickHistoryPath, type HistorySource } from "@/web/fold-history-board.ts";
import { foldWorldLevelsBoard } from "@/web/fold-world-levels.ts";
import { foldWorldProfessionsBoard } from "@/web/fold-world-professions.ts";
import type { WorldLevels } from "@/shared/fold-levels.ts";
import { MargoStatError, PAGE_FAILURE_CODE } from "@/web/margostat-error.ts";
import { encodeAddress, parseAddress, type Dropped } from "@/web/page-address.ts";
import { composeBoardFile, composeNeededFiles, encodePageFilePath, PAGE_FILE, START_FILES, type PageFileName } from "@/web/page-files.ts";
import { parseLevels, parseWorldLevels, type Levels, type WorldLevelsFile } from "@/shared/parse-level-files.ts";
import { parseFilterFile, type FilterFile } from "@/shared/parse-filter-file.ts";
import { parseManifest, type Manifest } from "@/shared/parse-manifest.ts";
import { parseTrends, type Trends } from "@/shared/parse-trends.ts";
import { SECTION, TAB, VIEW_STATE_DEFAULT, type ViewState } from "@/web/view-state.ts";
import { STREAM, type Console } from "@/lib/ports/console.ts";
import { PublishedFileMalformed, type PublishedFile, type PublishedFileFailure } from "@/web/published-file.ts";
import { settle } from "@/lib/ports/settle.ts";
import { PAGE_FAILURE_FATES, PAGE_FATE } from "@/web/page-failure-fates.ts";
import {
  ALL_WORLDS_BOARD_STATE_DEFAULT,
  applyAllWorldsBoardIntent,
  type AllWorldsBoardIntent,
  type AllWorldsBoardState,
} from "@/web/all-worlds-board-state.ts";
import { composeAllWorldsMarkup } from "@/web/all-worlds-board.ts";
import {
  composeFrameFailedMarkup,
  composeLoadingMarkup,
  composeStandInBoard,
  isLoadingMarkup,
  composeUndrawnMarkup,
  type BoardMarkup,
} from "@/web/board-status.ts";
import {
  DRAG_PHASE,
  listenGestures,
  paintRange,
  readMissingElementIds,
  renderBar,
  renderBoard,
  renderCharts,
  renderTabs,
  type ChartHandle,
  type ChartLibrary,
  type DragPhase,
} from "@/web/document.ts";
import { composeHistoryCharts, composeHistoryMarkup, type HistoryChart } from "@/web/history-board.ts";
import { composeMarkup } from "@/web/markup.ts";
import { composeBar, LEVEL_FILE_STATE } from "@/web/sticky-bar.ts";
import {
  applyLevelsBoardIntent,
  composeWorldLevelsMarkup,
  LEVELS_BOARD_STATE_DEFAULT,
  NAMED_RANGES_ASKED,
  type LevelsBoardIntent,
  type LevelsBoardState,
} from "@/web/world-levels-board.ts";
import { composeWorldProfessionsMarkup } from "@/web/world-professions-board.ts";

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
  /** The browser's `setTimeout`: the typing's pause and the drag's rest. */
  startTimer(milliseconds: number, onTimer: () => void): number;
  stopTimer(timer: number): void;
  /** Chart.js, vendored, which owns its canvases (design §10). */
  readonly chart: ChartLibrary;
};

/**
 * A drag across the histogram: the pointer that pressed it, where, the level under the hand, and the
 * last range it asked for.
 */
export type Drag = { readonly pointer: number; readonly start: number; last: number; readonly top: number; applied: number | null };

/** Typing applies once the hand pauses this long, and only a value that already makes a range (DESIGN.md). */
export const TYPING_PAUSE_MILLISECONDS = 350;

/**
 * A drag asks for its range once the hand rests this long, and on release. One redraw of the levels
 * board took 40 ms at the median and 66 ms at worst in Chrome, measured 2026-12-13 on the mockups
 * (design T8), over the 16 ms a frame has; painting the selection costs nothing worth timing.
 */
export const DRAG_REST_MILLISECONDS = 150;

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
  /** Keyed `<world>/<id>`: the filter files Historia reads for a `dni` between the presets. */
  readonly filterFiles: Map<string, FileState<FilterFile>>;
  /** The charts drawn on the board, destroyed before it is drawn again. */
  charts: readonly ChartHandle[];
  isStale: boolean;
  isFrameRequested: boolean;
  /** A field holds typing that is not an intent yet; a frame leaves the focused field alone. */
  isTyping: boolean;
  typingTimer: number | null;
  drag: Drag | null;
  dragTimer: number | null;
  /** What "Wszystkie światy" keeps of its own: the worlds a click put on the chart. */
  allWorldsBoard: AllWorldsBoardState;
  /** What Poziomy keeps of its own: the focused level and "Otchłań"'s level. */
  levelsBoard: LevelsBoardState;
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
    filterFiles: new Map(),
    charts: [],
    isStale: false,
    isFrameRequested: false,
    isTyping: false,
    typingTimer: null,
    drag: null,
    dragTimer: null,
    allWorldsBoard: ALL_WORLDS_BOARD_STATE_DEFAULT,
    levelsBoard: LEVELS_BOARD_STATE_DEFAULT,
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
  listenGestures(page.io.document, {
    onIntent: (intent) => onIntent(page, intent),
    onTyping: (intent) => onTyping(page, intent),
    onRestore: () => onRestore(page),
    onDrag: (phase, pointer, level, top) => onDrag(page, phase, pointer, level, top),
    onAllWorldsBoard: (intent) => onAllWorldsBoard(page, intent),
    onLevelsBoard: (intent) => onLevelsBoard(page, intent),
    onCaught: (caught) => reportCaught(page, "gesture", caught),
  });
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
  // Whatever was being typed is now either this intent or left behind by it
  stopTimer(page, page.typingTimer);
  page.typingTimer = null;
  page.isTyping = false;
  if (!page.isAddressRead) {
    return;
  }
  // The view changes only once its files can be named, so a gesture that throws is dropped whole.
  const view = applyIntent(page.view, intent);
  readFiles(page, composeNeededFiles(view, composeSplitWorlds(page), composeHistoryIds(page, view)));
  page.view = view;
  markStale(page);
}

function onAllWorldsBoard(page: Page, intent: Readonly<AllWorldsBoardIntent>): void {
  page.allWorldsBoard = applyAllWorldsBoardIntent(page.allWorldsBoard, intent);
  markStale(page);
}

function onLevelsBoard(page: Page, intent: Readonly<LevelsBoardIntent>): void {
  page.levelsBoard = applyLevelsBoardIntent(page.levelsBoard, intent);
  markStale(page);
}

/** A field typed into: the intent waits for the hand to pause, and a newer key starts the wait again. */
function onTyping(page: Page, intent: Readonly<Intent> | null): void {
  stopTimer(page, page.typingTimer);
  page.typingTimer = intent === null ? null : startTimer(page, TYPING_PAUSE_MILLISECONDS, () => onIntent(page, intent));
  page.isTyping = true;
}

function onRestore(page: Page): void {
  stopTimer(page, page.typingTimer);
  page.typingTimer = null;
  page.isTyping = false;
  markStale(page);
}

/**
 * A drag paints the range on every level it crosses and asks for it once the hand rests, and on
 * release. It is the pointer's that pressed it: a second finger neither moves nor ends it.
 */
function onDrag(page: Page, phase: DragPhase, pointer: number, level: number, top: number): void {
  if (phase === DRAG_PHASE.start) {
    stopTimer(page, page.dragTimer);
    page.dragTimer = null;
    page.drag = { pointer, start: level, last: level, top, applied: null };
    paintRange(page.io.document, level, level, top);
    return;
  }
  const drag = page.drag;
  if (drag === null) {
    return;
  }
  if (pointer !== drag.pointer) {
    return;
  }
  if (phase === DRAG_PHASE.end) {
    stopTimer(page, page.dragTimer);
    page.dragTimer = null;
    page.drag = null;
    drag.last = level;
    onDragRest(page, drag);
    return;
  }
  // A touch the browser took for a scroll ends where it was painted: a cancel's x is not the hand's
  if (phase === DRAG_PHASE.cancel) {
    stopTimer(page, page.dragTimer);
    page.dragTimer = null;
    page.drag = null;
    onDragRest(page, drag);
    return;
  }
  if (level === drag.last) {
    return;
  }
  drag.last = level;
  paintRange(page.io.document, drag.start, level, drag.top);
  stopTimer(page, page.dragTimer);
  page.dragTimer = startTimer(page, DRAG_REST_MILLISECONDS, () => onDragRest(page, drag));
}

/** The range a drag reached, asked for once however often the hand rests on it. */
function onDragRest(page: Page, drag: Drag): void {
  if (drag.applied === drag.last) {
    return;
  }
  drag.applied = drag.last;
  onIntent(page, { kind: INTENT.setRange, from: drag.start, to: drag.last, top: drag.top });
}

/** A timer whose callback is guarded at the handover (AGENTS.md E10). */
function startTimer(page: Page, milliseconds: number, onTimer: () => void): number {
  return page.io.startTimer(milliseconds, () => {
    const outcome = attempt(onTimer);
    if (outcome instanceof Caught) {
      reportCaught(page, "timer", outcome);
    }
  });
}

function stopTimer(page: Page, timer: number | null): void {
  if (timer !== null) {
    page.io.stopTimer(timer);
  }
}

function onAddressChange(page: Page): void {
  if (page.manifest?.status !== FILE_STATUS.read) {
    return;
  }
  const { hash, search } = page.io.readAddress();
  const reading = parseAddress(hash, search, page.manifest.value);
  readFiles(page, composeNeededFiles(reading.state, composeSplitWorlds(page), composeHistoryIds(page, reading.state)));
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
      case PAGE_FILE.filter:
        page.filterFiles.set(`${name.world}/${name.id}`, reading);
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
        readFiles(page, composeNeededFiles(reading.state, composeSplitWorlds(page), composeHistoryIds(page, reading.state)));
        page.view = reading.state;
        page.dropped = reading.dropped;
        page.isAddressRead = true;
      }
      break;
    }
    case PAGE_FILE.trends: {
      page.trends = recordFileState(page, path, failure, typeof text === "string" ? parseTrends(text) : null);
      // trends.json names the snapshots whose filter files Historia reads for a `dni` between the presets.
      if (page.isAddressRead) {
        readFiles(page, composeNeededFiles(page.view, composeSplitWorlds(page), composeHistoryIds(page, page.view)));
      }
      break;
    }
    case PAGE_FILE.filter: {
      page.filterFiles.set(`${name.world}/${name.id}`, recordFileState(page, path, failure, typeof text === "string" ? parseFilterFile(text) : null));
      break;
    }
    case PAGE_FILE.levels: {
      page.levels = recordFileState(page, path, failure, typeof text === "string" ? parseLevels(text) : null);
      // levels.json names the worlds whose files a split by profession reads.
      assert(page.isAddressRead, "levels.json is asked for only by a view read from the address");
      readFiles(page, composeNeededFiles(page.view, composeSplitWorlds(page), composeHistoryIds(page, page.view)));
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

/** The snapshots of the view's world `trends.json` holds, once it is read. */
function composeHistoryIds(page: Readonly<Page>, view: Readonly<ViewState>): readonly string[] {
  if (view.world === null) {
    return [];
  }
  return page.trends?.status === FILE_STATUS.read ? (page.trends.value.worlds.get(view.world)?.id ?? []) : [];
}

/** The worlds a split by profession reads the files of: those `levels.json` holds, once it is read. */
function composeSplitWorlds(page: Readonly<Page>): readonly string[] {
  return page.levels?.status === FILE_STATUS.read ? [...page.levels.value.worlds.keys()] : [];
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
    case PAGE_FILE.filter:
      return page.filterFiles.get(`${name.world}/${name.id}`) ?? null;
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

  // The tabs and the bar, once the manifest says which worlds and days there are
  if (manifest?.status === FILE_STATUS.read) {
    renderTabs(document, page.view, manifest.value.worlds.map(({ name }) => name));
    const view = page.view;
    const days = foldSnapshotDays(manifest.value, view.tab === TAB.world ? view.world : null);
    const bar = attempt(() => {
      const boardFile = composeBoardFile(view);
      const state = readFileState(page, boardFile);
      if (state?.status !== FILE_STATUS.read) {
        const fileState = state?.status === FILE_STATUS.failed ? LEVEL_FILE_STATE.failed : LEVEL_FILE_STATE.reading;
        return composeBar(view, fileState, days, page.dropped);
      }
      if (boardFile.file === PAGE_FILE.worldLevels) {
        const file = assertDefined(page.worldLevels.get(boardFile.world), "a world file read is held");
        assert(file.status === FILE_STATUS.read, "and was read");
        return composeBar(view, foldWorldLevelBar(manifest.value, file.value.levels, boardFile.world, view), days, page.dropped);
      }
      const levels = assertDefined(page.levels, "levels.json read is held");
      assert(levels.status === FILE_STATUS.read, "and was read");
      return composeBar(view, foldAllWorldsLevelBar(manifest.value, levels.value.worlds, view), days, page.dropped);
    });
    if (bar instanceof Caught) {
      reportCaught(page, "bar", bar);
      renderBar(document, composeBar(view, LEVEL_FILE_STATE.failed, days, page.dropped), page.isTyping);
    } else {
      renderBar(document, bar, page.isTyping);
    }
  }

  // The visible board, or what stands in its place; a throw undraws it and the next frame tries again
  let charts: readonly HistoryChart[] = [];
  const board = attempt((): BoardMarkup => {
    if (manifest === null) {
      return composeStandInBoard(page.view, composeLoadingMarkup());
    }
    if (manifest.status === FILE_STATUS.reading) {
      return composeStandInBoard(page.view, composeLoadingMarkup());
    }
    if (manifest.status === FILE_STATUS.failed) {
      return composeStandInBoard(page.view, composeUndrawnMarkup({ file: PAGE_FILE.manifest, code: manifest.failure.code }));
    }
    if (page.view.tab === TAB.world) {
      if (page.view.section === SECTION.history) {
        const history = composeHistory(page);
        charts = history.charts;
        return history.markup;
      }
    }
    const boardFile = composeBoardFile(page.view);
    const state = readFileState(page, boardFile);
    if (state === null) {
      return composeStandInBoard(page.view, composeLoadingMarkup());
    }
    if (state.status === FILE_STATUS.reading) {
      return composeStandInBoard(page.view, composeLoadingMarkup());
    }
    if (state.status === FILE_STATUS.failed) {
      return composeStandInBoard(page.view, composeUndrawnMarkup({ file: boardFile.file, code: state.failure.code }));
    }
    if (boardFile.file === PAGE_FILE.levels) {
      const levels = assertDefined(page.levels, "levels.json read is held");
      assert(levels.status === FILE_STATUS.read, "and was read");
      // Each world's own file read, `null` for one that failed, and nothing for one on its way
      const worldLevels = new Map<string, WorldLevels | null>();
      for (const [world, worldState] of page.worldLevels) {
        if (worldState.status === FILE_STATUS.read) {
          worldLevels.set(world, worldState.value.levels);
        } else if (worldState.status === FILE_STATUS.failed) {
          worldLevels.set(world, null);
        } else {
          // Still on its way: the board counts it as not in yet
        }
      }
      return composeAllWorldsMarkup(foldAllWorldsBoard(manifest.value, levels.value.worlds, worldLevels, page.view), page.view, page.allWorldsBoard);
    }
    assert(boardFile.file === PAGE_FILE.worldLevels, "the board stands on levels.json or on a world's file");
    const file = assertDefined(page.worldLevels.get(boardFile.world), "a world file read is held");
    assert(file.status === FILE_STATUS.read, "and was read");
    assert(file.value.world === boardFile.world, "and holds its world");
    if (page.view.section === SECTION.professions) {
      return composeWorldProfessionsMarkup(foldWorldProfessionsBoard(manifest.value, file.value.levels, boardFile.world, page.view), page.view);
    }
    if (page.view.section === SECTION.levels) {
      const levelsBoard = foldWorldLevelsBoard(manifest.value, file.value.levels, boardFile.world, page.view, page.levelsBoard.focus, NAMED_RANGES_ASKED);
      return composeWorldLevelsMarkup(levelsBoard, page.view, page.levelsBoard);
    }
    return composeStandInBoard(page.view, composeMarkup``);
  });
  for (const chart of page.charts) {
    const destroyed = attempt(() => chart.destroy());
    if (destroyed instanceof Caught) {
      reportCaught(page, "chart", destroyed);
    }
  }
  page.charts = [];
  if (board instanceof Caught) {
    reportCaught(page, "board", board);
    renderBoard(document, composeStandInBoard(page.view, composeFrameFailedMarkup()), false);
  } else {
    renderBoard(document, board, isLoadingMarkup(board.body));
    page.charts = renderCharts(document, charts, page.io.chart, (caught) => reportCaught(page, "chart", caught));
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

/** Historia on the path the view takes, or what stands in its place while a file it needs is on its way or failed. */
function composeHistory(page: Readonly<Page>): { readonly markup: BoardMarkup; readonly charts: readonly HistoryChart[] } {
  const view = page.view;
  const world = assertDefined(view.world, "a world's section has its world");
  const trends = page.trends;
  const waiting = { markup: composeStandInBoard(view, composeLoadingMarkup()), charts: [] };
  if (trends === null) {
    return waiting;
  }
  if (trends.status === FILE_STATUS.reading) {
    return waiting;
  }
  if (trends.status === FILE_STATUS.failed) {
    return { markup: composeStandInBoard(view, composeUndrawnMarkup({ file: PAGE_FILE.trends, code: trends.failure.code })), charts: [] };
  }
  const trend = trends.value.worlds.get(world) ?? null;

  // What the path is folded from, as far as it was read
  let source: HistorySource;
  const path = pickHistoryPath(view);
  switch (path) {
    case HISTORY_PATH.aggregate: {
      source = { path };
      break;
    }
    case HISTORY_PATH.worldFile: {
      const file = page.worldLevels.get(world) ?? null;
      if (file === null) {
        return waiting;
      }
      if (file.status === FILE_STATUS.reading) {
        return waiting;
      }
      if (file.status === FILE_STATUS.failed) {
        return { markup: composeStandInBoard(view, composeUndrawnMarkup({ file: PAGE_FILE.worldLevels, code: file.failure.code })), charts: [] };
      }
      source = { path, levels: file.value.levels };
      break;
    }
    case HISTORY_PATH.filterFiles: {
      const states = (trend?.id ?? []).map((id) => page.filterFiles.get(`${world}/${id}`) ?? null);
      source = {
        path,
        files: states.map((state) => (state?.status === FILE_STATUS.read ? state.value : null)),
        waitingCount: states.filter((state) => state === null || state.status === FILE_STATUS.reading).length,
      };
      break;
    }
  }
  const board = foldHistoryBoard(trend, source, view);
  return {
    markup: composeHistoryMarkup(board, view),
    charts: board.kind === HISTORY_BOARD.drawn ? composeHistoryCharts(board.reading, view) : [],
  };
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
