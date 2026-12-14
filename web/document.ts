/**
 * The document, and the only module that touches it (design §10). It writes what the boards and the
 * bar compose and reads a gesture back as an intent; it decides nothing about what is counted. A
 * listener it hands the browser is guarded at the handover (AGENTS.md E10), so a throw out of one
 * reaches the page's console as a mark instead of vanishing into the browser's dispatch loop.
 */

import { attempt, Caught } from "@/lib/errors.ts";
import { formatInteger, parseInteger } from "@/lib/number-text.ts";
import { encodeIsoDay, parseIsoDay } from "@/lib/timestamp.ts";
import { ACTIVITY_THRESHOLDS, PROFESSIONS } from "@/shared/vocabulary.ts";
import { INTENT, type Intent } from "@/web/apply-intent.ts";
import { ABYSS_LEVEL_MINIMUM } from "@/web/fold-world-levels.ts";
import { DAYS_EVERYONE, DAYS_MAXIMUM, parseBase } from "@/web/page-address.ts";
import { LEVEL_MAXIMUM } from "@/shared/parse-level-files.ts";
import { SECTION, TAB, type ViewState } from "@/web/view-state.ts";
import { formatWorldName } from "@/shared/world-name.ts";
import { composeMarkup } from "@/web/markup.ts";
import { composeChartFailedMarkup, type BoardMarkup } from "@/web/board-status.ts";
import { formatCount, formatShortDay } from "@/web/count-text.ts";
import type { HistoryChart } from "@/web/history-board.ts";
import { ALL_WORLDS_BOARD_INTENT, RANKING_ORDER, type AllWorldsBoardIntent } from "@/web/all-worlds-board-state.ts";
import { INDEX_CHART } from "@/web/all-worlds-board.ts";
import { LEVELS_BOARD_INTENT, type LevelsBoardIntent } from "@/web/world-levels-board.ts";
import { composeHistogramTip } from "@/web/histogram-tip.ts";
import {
  composeRangeTitle,
  composeSelection,
  MARK_HEIGHT,
  MARK_TOP,
  type Bar,
  type BarOption,
  type BarOptionGroup,
} from "@/web/sticky-bar.ts";

/** Every element the page writes into or listens on; the markup must hold each one. */
export const ELEMENT_ID = {
  tabAllWorlds: "tabAllWorlds",
  tabWorld: "tabWorld",
  worldSelect: "worldSelect",
  sections: "sections",
  board: "board",
  boardTitle: "boardTitle",
  boardLine: "boardLine",
  levelPicker: "levelPicker",
  rangeTitle: "rangeTitle",
  rangeSummary: "rangeSummary",
  levelFrom: "levelFrom",
  levelTo: "levelTo",
  levelSingle: "levelSingle",
  namedRange: "namedRange",
  allLevels: "allLevels",
  levelHistogram: "levelHistogram",
  histogramTicks: "histogramTicks",
  histogramNote: "histogramNote",
  daySelect: "daySelect",
  baseSelect: "baseSelect",
  daysSelect: "daysSelect",
  daysTyped: "daysTyped",
  periodLine: "periodLine",
  professions: "professions",
  droppedLine: "droppedLine",
  tooltip: "tooltip",
  bar: "bar",
} as const;

/** Chart.js, as the page hands it in: `new Chart(canvas, config)`, and the chart it answers. */
export type ChartLibrary = { draw(canvas: HTMLCanvasElement, config: Readonly<Record<string, unknown>>): ChartHandle };

export type ChartHandle = { destroy(): void };

// A suspect point is drawn hollow and larger, so a walk that may be cut short does not read as a drop (U5).
const POINT_RADIUS = 3;
const SUSPECT_POINT_RADIUS = 6;
const SUSPECT_BORDER_WIDTH = 2;
const LINE_TENSION = 0.15;

export const DRAG_PHASE = { start: "start", move: "move", end: "end", cancel: "cancel" } as const;

export type DragPhase = (typeof DRAG_PHASE)[keyof typeof DRAG_PHASE];

/** What a gesture hands the page. */
export type GestureListeners = {
  onIntent(intent: Intent): void;
  /** A field typed into; the intent it will make once the hand rests, or `null` while it makes none yet. */
  onTyping(intent: Intent | null): void;
  /** A field left holding what reads as nothing, or a last profession unticked: the bar is drawn again from the view. */
  onRestore(): void;
  /**
   * The histogram pressed, dragged across, let go or taken by the browser, by the pointer `pointer`,
   * at a level of a board whose top is `top`.
   */
  onDrag(phase: DragPhase, pointer: number, level: number, top: number): void;
  /** A world clicked on "Wszystkie światy", or the chart shown whole again: the board's own, not the view. */
  onAllWorldsBoard(intent: AllWorldsBoardIntent): void;
  /** A gesture on Poziomy that changes what the board keeps of its own, not the view. */
  onLevelsBoard(intent: LevelsBoardIntent): void;
  onCaught(caught: Caught): void;
};

// The fields of the level picker, and which end of the range each one moves.
const LEVEL_FIELD = { from: "from", to: "to", single: "single" } as const;

type LevelField = (typeof LEVEL_FIELD)[keyof typeof LEVEL_FIELD];

const LEVEL_FIELD_BY_ID: Readonly<Record<string, LevelField>> = {
  [ELEMENT_ID.levelFrom]: LEVEL_FIELD.from,
  [ELEMENT_ID.levelTo]: LEVEL_FIELD.to,
  [ELEMENT_ID.levelSingle]: LEVEL_FIELD.single,
};

// ↑ and ↓ step a level field by one, and by ten with Shift (DESIGN.md, the level picker).
const STEP_BY_KEY: Readonly<Record<string, number>> = { ArrowUp: 1, ArrowDown: -1 };
const SHIFT_STEP_FACTOR = 10;

// A pointer event past the press, read as the drag's phase; a move is anything else.
const DRAG_PHASE_BY_EVENT: Readonly<Record<string, DragPhase>> = { pointerup: DRAG_PHASE.end, pointercancel: DRAG_PHASE.cancel };

/** The ids of `ELEMENT_ID` the document does not hold: the markup and the code out of step. */
export function readMissingElementIds(document: Document): readonly string[] {
  return Object.values(ELEMENT_ID).filter((id) => document.getElementById(id) === null);
}

/**
 * The board as composed: its title and line above the bar, its body under it. While it only waits
 * for its file it keeps the height of what stood there, and the line of a board with the same title,
 * so the page under it and the scroll do not jump for the moment the file takes to arrive.
 */
export function renderBoard(document: Document, markup: Readonly<BoardMarkup>, isWaiting: boolean): void {
  const board = document.getElementById(ELEMENT_ID.board);
  const title = document.getElementById(ELEMENT_ID.boardTitle);
  const line = document.getElementById(ELEMENT_ID.boardLine);
  if (board === null) {
    return;
  }
  if (title === null) {
    return;
  }
  if (line === null) {
    return;
  }
  if (isWaiting) {
    if (board.style.minHeight === "") {
      board.style.minHeight = `${formatInteger(Math.round(board.getBoundingClientRect().height))}px`;
    } else {
      // A wait already holds the height it started from
    }
    if (title.textContent !== markup.title) {
      line.textContent = markup.line;
    } else {
      // The same board on its way again keeps the line it had
    }
  } else {
    board.style.minHeight = "";
    line.textContent = markup.line;
  }
  title.textContent = markup.title;
  board.innerHTML = markup.body.html;
}

/** The tabs as the view stands: which is pressed, the worlds to choose from, the sections of a world. */
export function renderTabs(document: Document, view: Readonly<ViewState>, worlds: readonly string[]): void {
  const isWorld = view.tab === TAB.world;
  document.getElementById(ELEMENT_ID.tabAllWorlds)?.setAttribute("aria-pressed", isWorld ? "false" : "true");

  // "Świat" opens the world last open, or the first one on the list before any was
  const worldTab = document.getElementById(ELEMENT_ID.tabWorld);
  if (worldTab !== null) {
    const world = view.world ?? worlds[0] ?? "";
    worldTab.setAttribute("aria-pressed", isWorld ? "true" : "false");
    worldTab.setAttribute("data-world", world);
    worldTab.toggleAttribute("disabled", world === "");
  }

  const sections = document.getElementById(ELEMENT_ID.sections);
  if (sections !== null) {
    sections.hidden = !isWorld;
    for (const button of sections.querySelectorAll("[data-section]")) {
      const isOpen = isWorld ? button.getAttribute("data-section") === view.section : false;
      button.setAttribute("aria-pressed", isOpen ? "true" : "false");
    }
  }

  const select = readSelect(document, ELEMENT_ID.worldSelect);
  if (select !== null) {
    renderOptions(document, select, [{ label: "", options: ["", ...worlds].map((world) => ({ value: world, text: world === "" ? "—" : formatWorldName(world) })) }]);
    select.value = isWorld ? (view.world ?? "") : "";
  }
}

/**
 * The bar as composed. A field the hand is typing into keeps what it holds until the typing
 * becomes an intent or is left, so a frame for a file that arrived meanwhile does not undo a key.
 */
export function renderBar(document: Document, bar: Readonly<Bar>, isTyping: boolean): void {
  const window = document.defaultView;
  if (window === null) {
    return;
  }
  const writeField = (id: string, text: string) => {
    const field = document.getElementById(id);
    if (field instanceof window.HTMLInputElement) {
      if (isTyping) {
        if (document.activeElement === field) {
          return;
        }
      }
      field.value = text;
    }
  };
  const writeText = (id: string, text: string) => {
    const node = document.getElementById(id);
    if (node !== null) {
      node.textContent = text;
    }
  };

  // The level picker: waiting until its board's top is known, since every range is cut to it
  const picker = document.getElementById(ELEMENT_ID.levelPicker);
  if (picker instanceof window.HTMLFieldSetElement) {
    picker.disabled = bar.top === null;
    picker.setAttribute("data-top", bar.top === null ? "" : formatInteger(bar.top));
    picker.setAttribute("data-from", formatInteger(bar.from));
    picker.setAttribute("data-to", Number.isFinite(bar.to) ? formatInteger(bar.to) : "");
  }
  writeText(ELEMENT_ID.rangeTitle, bar.title);
  writeText(ELEMENT_ID.rangeSummary, bar.summary);
  writeField(ELEMENT_ID.levelFrom, bar.fromText);
  writeField(ELEMENT_ID.levelTo, bar.toText);
  writeField(ELEMENT_ID.levelSingle, bar.singleText);
  const named = readSelect(document, ELEMENT_ID.namedRange);
  if (named !== null) {
    renderOptions(document, named, bar.presetGroups);
    named.value = bar.presetValue;
  }
  const allLevels = document.getElementById(ELEMENT_ID.allLevels);
  if (allLevels !== null) {
    // Disabled rather than hidden, so it keeps its place: on a phone it takes a line of its own, and
    // appearing it moved the histogram 40 px from under the finger that narrowed the range
    // (measured 2026-12-14, 390 px)
    allLevels.toggleAttribute("disabled", !bar.isNarrowed);
  }

  // The histogram, or the note standing in its place
  const histogram = document.getElementById(ELEMENT_ID.levelHistogram);
  const ticks = document.getElementById(ELEMENT_ID.histogramTicks);
  const note = document.getElementById(ELEMENT_ID.histogramNote);
  if (histogram !== null) {
    // Waiting for its file it stands empty rather than going, so the bar keeps its height
    histogram.toggleAttribute("hidden", bar.histogram === null ? !bar.isHistogramWaiting : false);
  }
  if (note !== null) {
    note.hidden = bar.histogramNote === "";
    note.textContent = bar.histogramNote;
  }
  if (bar.histogram === null) {
    histogram?.querySelector('[data-part="bars"]')?.setAttribute("d", "");
    for (const part of histogram?.querySelectorAll('[data-part="left"], [data-part="right"], [data-part="selection"]') ?? []) {
      part.setAttribute("width", "0");
    }
    const marks = histogram?.querySelector('[data-part="marks"]');
    if (marks !== null) {
      if (marks !== undefined) {
        marks.innerHTML = "";
      }
    }
    if (ticks !== null) {
      ticks.innerHTML = "";
    }
  } else {
    const bars = histogram?.querySelector('[data-part="bars"]');
    bars?.setAttribute("d", bar.histogram.path);
    bars?.setAttribute("stroke-width", bar.histogram.barWidth);
    histogram?.setAttribute("aria-label", bar.histogram.label);
    histogram?.setAttribute("data-counts", bar.histogram.counts.map(formatInteger).join(","));
    // The hover's tooltip reads these back, so it computes no board (U15)
    histogram?.setAttribute("data-profession-counts", bar.histogram.professionCounts?.map((atLevel) => atLevel.map(formatInteger).join(",")).join(";") ?? "");
    histogram?.setAttribute("data-professions", bar.professions.map(formatInteger).join(","));
    histogram?.setAttribute("data-who", bar.histogram.who);
    const marks = histogram?.querySelector('[data-part="marks"]');
    if (marks !== null) {
      if (marks !== undefined) {
        marks.innerHTML = composeMarkup`${bar.histogram.marks.map(
          ({ x, width, title }) =>
            composeMarkup`<rect class="histogram-mark" x="${x}" y="${formatInteger(MARK_TOP)}" width="${width}" height="${formatInteger(MARK_HEIGHT)}"><title>${title}</title></rect>`,
        )}`.html;
      }
    }
    paintSelection(document, bar.histogram.from, bar.histogram.to, bar.histogram.top);
    if (ticks !== null) {
      ticks.innerHTML = composeMarkup`${bar.histogram.ticks.map(({ left, label }) => composeMarkup`<span style="left: ${left}">${label}</span>`)}`.html;
    }
  }

  // The day, the comparison and "Ostatnio online"
  const day = readSelect(document, ELEMENT_ID.daySelect);
  if (day !== null) {
    renderOptions(document, day, [{ label: "", options: bar.dayOptions }]);
    day.value = bar.dayValue;
    day.setAttribute("data-newest", bar.newestDay);
  }
  const base = readSelect(document, ELEMENT_ID.baseSelect);
  if (base !== null) {
    renderOptions(document, base, [{ label: "", options: bar.baseOptions }]);
    base.value = bar.baseValue;
  }
  const days = readSelect(document, ELEMENT_ID.daysSelect);
  if (days !== null) {
    renderOptions(document, days, [{ label: "", options: bar.daysOptions }]);
    days.value = bar.daysValue;
  }
  writeField(ELEMENT_ID.daysTyped, "");
  writeText(ELEMENT_ID.periodLine, bar.periodLine);

  // The professions, and what an old link asked for that the page dropped
  for (const box of document.querySelectorAll(`#${ELEMENT_ID.professions} [data-profession]`)) {
    if (box instanceof window.HTMLInputElement) {
      box.checked = bar.professions.some((id) => formatInteger(id) === box.getAttribute("data-profession"));
    }
  }
  const dropped = document.getElementById(ELEMENT_ID.droppedLine);
  if (dropped !== null) {
    dropped.hidden = bar.droppedLine === "";
    dropped.textContent = bar.droppedLine;
  }
}

/**
 * Each chart of the board handed to Chart.js on its canvas. A call into Chart.js is a boundary
 * (AGENTS.md E5): one that throws leaves its chart undrawn in place, and the rest are drawn. A
 * callback handed to it is guarded at the handover (E10). Answers the charts drawn, for the page to
 * destroy before the board is drawn again.
 */
export function renderCharts(
  document: Document,
  charts: readonly HistoryChart[],
  library: Readonly<ChartLibrary>,
  onCaught: (caught: Caught) => void,
): readonly ChartHandle[] {
  const window = document.defaultView;
  if (window === null) {
    return [];
  }
  const style = window.getComputedStyle(document.documentElement);
  const readToken = (token: string) => style.getPropertyValue(`--${token}`).trim();
  const textColour = readToken("text");
  const quietColour = readToken("text-quiet");
  const gridColour = readToken("border");
  const suspectColour = readToken("suspect");
  // A callback handed to Chart.js answers "" rather than throwing into its draw (AGENTS.md E10).
  const guardText = (compose: () => string) => {
    const outcome = attempt(compose);
    if (outcome instanceof Caught) {
      onCaught(outcome);
      return "";
    }
    return outcome;
  };
  const formatTick = (value: unknown) => guardText(() => (typeof value === "number" ? formatShortDay(encodeIsoDay(value)) : ""));
  return charts.flatMap((chart) => {
    const canvas = document.querySelector(`canvas[data-chart="${chart.key}"]`);
    if (!(canvas instanceof window.HTMLCanvasElement)) {
      return [];
    }
    const datasets = chart.series.map(({ label, token, points, suspect }) => {
      const colour = readToken(token);
      return {
        label,
        data: points.map(({ x, y }) => ({ x, y })),
        borderColor: colour,
        backgroundColor: colour,
        tension: LINE_TENSION,
        pointBackgroundColor: suspect.map((isSuspect) => (isSuspect ? "transparent" : colour)),
        pointBorderColor: suspect.map((isSuspect) => (isSuspect ? suspectColour : colour)),
        pointBorderWidth: suspect.map((isSuspect) => (isSuspect ? SUSPECT_BORDER_WIDTH : 1)),
        pointRadius: suspect.map((isSuspect) => (isSuspect ? SUSPECT_POINT_RADIUS : POINT_RADIUS)),
      };
    });
    const config = {
      type: "line",
      data: { datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        parsing: false,
        interaction: { mode: "nearest", axis: "x", intersect: false },
        plugins: {
          title: { display: true, text: chart.title, color: textColour },
          legend: { display: chart.isLegendShown, position: "bottom", labels: { color: quietColour, usePointStyle: true } },
          tooltip: {
            backgroundColor: readToken("surface"),
            borderColor: readToken("border-control"),
            borderWidth: 1,
            titleColor: readToken("accent"),
            bodyColor: textColour,
            footerColor: suspectColour,
            callbacks: {
              title: (items: readonly { dataIndex: number }[]) => guardText(() => chart.tipTitles[items[0]?.dataIndex ?? -1] ?? ""),
              label: (item: { dataset: { label: string }; parsed: { y: number } }) => guardText(() => `${item.dataset.label}: ${formatCount(item.parsed.y)}`),
              footer: (items: readonly { dataIndex: number }[]) => guardText(() => chart.tipFooters[items[0]?.dataIndex ?? -1] ?? ""),
            },
          },
        },
        scales: {
          x: {
            type: "linear",
            min: chart.axisMinimum,
            max: chart.axisMaximum,
            // Every snapshot of the aggregate a tick, read or not, so a hole keeps its date (U8).
            afterBuildTicks: (axis: { ticks: { value: number }[] }) => {
              const outcome = attempt(() => {
                axis.ticks = chart.ticks.map((value) => ({ value }));
              });
              if (outcome instanceof Caught) {
                onCaught(outcome);
              }
            },
            ticks: { callback: formatTick, color: quietColour, autoSkip: true, maxRotation: 45 },
            grid: { color: gridColour },
          },
          y: { ticks: { precision: 0, color: quietColour }, grid: { color: gridColour } },
        },
      },
    };
    const drawn = attempt(() => library.draw(canvas, config));
    if (drawn instanceof Caught) {
      onCaught(drawn);
      const box = canvas.parentElement;
      if (box !== null) {
        box.innerHTML = composeChartFailedMarkup().html;
      }
      return [];
    }
    return [drawn];
  });
}

/**
 * A range painted straight into the document, recomputing nothing: the selection, the fields, the
 * title and the range the next gesture starts from. A drag paints on every level it crosses, and a
 * key on every press, while the board follows once a frame (AGENTS.md U15).
 */
export function paintRange(document: Document, from: number, to: number, top: number): void {
  const low = Math.min(from, to);
  const high = Math.max(from, to);
  paintSelection(document, low, high, top);
  const window = document.defaultView;
  if (window === null) {
    return;
  }
  const picker = document.getElementById(ELEMENT_ID.levelPicker);
  picker?.setAttribute("data-from", formatInteger(low));
  picker?.setAttribute("data-to", formatInteger(high));
  for (const [id, text] of [
    [ELEMENT_ID.levelFrom, formatInteger(low)],
    [ELEMENT_ID.levelTo, formatInteger(high)],
    [ELEMENT_ID.levelSingle, low === high ? formatInteger(low) : ""],
  ] as const) {
    const field = document.getElementById(id);
    if (field instanceof window.HTMLInputElement) {
      field.value = text;
    }
  }
  const title = document.getElementById(ELEMENT_ID.rangeTitle);
  if (title !== null) {
    title.textContent = composeRangeTitle(low, high, top);
  }
}

/** The shades and the selection over the histogram, `from` ≤ `to`. */
function paintSelection(document: Document, from: number, to: number, top: number): void {
  const selection = composeSelection(from, to, top);
  const histogram = document.getElementById(ELEMENT_ID.levelHistogram);
  const place = (part: string, x: string, width: string) => {
    const node = histogram?.querySelector(`[data-part="${part}"]`);
    node?.setAttribute("x", x);
    node?.setAttribute("width", width);
  };
  place("left", "0", selection.leftWidth);
  place("right", selection.rightX, selection.rightWidth);
  place("selection", selection.x, selection.width);
}

/** A click, a choice, a key, typing or a drag, read as what it asks for. */
export function listenGestures(document: Document, listeners: Readonly<GestureListeners>): void {
  const guard = (onEvent: (event: Event) => void) => (event: Event) => {
    // A callback handed to the browser is guarded at the handover (AGENTS.md E10).
    const outcome = attempt(() => onEvent(event));
    if (outcome instanceof Caught) {
      listeners.onCaught(outcome);
    }
  };

  const onClick = (event: Event) => {
    const window = document.defaultView;
    const target = event.target;
    if (window === null) {
      return;
    }
    if (!(target instanceof window.Element)) {
      return;
    }
    if (target.closest(`#${ELEMENT_ID.tabAllWorlds}`) !== null) {
      listeners.onIntent({ kind: INTENT.openAllWorlds });
      return;
    }
    const worldTab = target.closest(`#${ELEMENT_ID.tabWorld}`);
    if (worldTab !== null) {
      const world = worldTab.getAttribute("data-world") ?? "";
      if (world !== "") {
        listeners.onIntent({ kind: INTENT.openWorld, world });
      } else {
        // No world is on the list yet: the manifest has not been read
      }
      return;
    }
    if (target.closest(`#${ELEMENT_ID.allLevels}`) !== null) {
      const levels = readLevelPicker(document);
      if (levels !== null) {
        listeners.onIntent({ kind: INTENT.setRange, from: 1, to: levels.top, top: levels.top });
      }
      return;
    }
    // The switch over the table of worlds: what it is ordered by, read against the vocabulary it was written from
    const orderButton = target.closest("[data-ranking-order]");
    if (orderButton !== null) {
      const order = Object.values(RANKING_ORDER).find((each) => each === orderButton.getAttribute("data-ranking-order")) ?? null;
      if (order !== null) {
        listeners.onAllWorldsBoard({ kind: ALL_WORLDS_BOARD_INTENT.order, order });
      }
      return;
    }
    if (target.closest("[data-world-clear]") !== null) {
      listeners.onAllWorldsBoard({ kind: ALL_WORLDS_BOARD_INTENT.clear });
      return;
    }
    // A world's line, its name at the line's end, or its row in the table
    const world = target.closest("[data-world-pick]")?.getAttribute("data-world-pick") ?? "";
    if (world !== "") {
      listeners.onAllWorldsBoard({ kind: ALL_WORLDS_BOARD_INTENT.toggle, world });
      return;
    }
    // A named range on the board: an open one runs to the board's top
    const rangeButton = target.closest("[data-range-from]");
    if (rangeButton !== null) {
      const from = parseInteger(rangeButton.getAttribute("data-range-from") ?? "");
      const toText = rangeButton.getAttribute("data-range-to") ?? "";
      const levels = readLevelPicker(document);
      if (from === null) {
        return;
      }
      if (levels === null) {
        return;
      }
      const to = toText === "" ? levels.top : parseInteger(toText);
      if (to !== null) {
        listeners.onIntent({ kind: INTENT.setRange, from, to, top: levels.top });
      }
      return;
    }
    const focusText = target.closest("[data-level-focus]")?.getAttribute("data-level-focus");
    if (focusText !== undefined) {
      if (focusText === null) {
        return;
      }
      listeners.onLevelsBoard({ kind: LEVELS_BOARD_INTENT.focus, level: focusText === "" ? null : parseInteger(focusText) });
      return;
    }
    const thresholdText = target.closest("[data-threshold]")?.getAttribute("data-threshold");
    const threshold = ACTIVITY_THRESHOLDS.find(({ key }) => key === thresholdText);
    if (threshold !== undefined) {
      listeners.onIntent({ kind: INTENT.setThreshold, threshold: threshold.key });
      return;
    }
    const sectionText = target.closest("[data-section]")?.getAttribute("data-section");
    const section = Object.values(SECTION).find((value) => value === sectionText);
    if (section !== undefined) {
      listeners.onIntent({ kind: INTENT.openSection, section });
    }
  };

  const onChange = (event: Event) => {
    const window = document.defaultView;
    const target = event.target;
    if (window === null) {
      return;
    }
    if (target instanceof window.HTMLInputElement) {
      // "Otchłań"'s level, cut to where "Otchłań" lets anybody in; what reads as nothing draws the board again
      if (target.hasAttribute("data-abyss")) {
        const level = parseInteger(target.value.trim());
        if (level === null) {
          listeners.onRestore();
        } else {
          listeners.onLevelsBoard({ kind: LEVELS_BOARD_INTENT.abyss, level: Math.max(ABYSS_LEVEL_MINIMUM, Math.min(LEVEL_MAXIMUM, level)) });
        }
        return;
      }
      // A field left or confirmed: what it holds now, or the view drawn again over what reads as nothing
      if (target.type === "checkbox") {
        const ids = PROFESSIONS.map(({ id }) => id).filter((id) => {
          const box = document.querySelector(`#${ELEMENT_ID.professions} [data-profession="${formatInteger(id)}"]`);
          return box instanceof window.HTMLInputElement ? box.checked : false;
        });
        if (ids.length === 0) {
          listeners.onRestore();
        } else {
          listeners.onIntent({ kind: INTENT.setProfessions, professions: ids });
        }
        return;
      }
      const intent = readTypedIntent(document, target, true);
      if (intent === null) {
        listeners.onRestore();
      } else {
        listeners.onIntent(intent);
      }
      return;
    }
    if (!(target instanceof window.HTMLSelectElement)) {
      return;
    }
    const value = target.value;
    switch (target.id) {
      case ELEMENT_ID.worldSelect: {
        listeners.onIntent(value === "" ? { kind: INTENT.openAllWorlds } : { kind: INTENT.openWorld, world: value });
        return;
      }
      case ELEMENT_ID.namedRange: {
        const [fromText, toText] = value.split("-");
        const from = parseInteger(fromText ?? "");
        const to = parseInteger(toText ?? "");
        const levels = readLevelPicker(document);
        if (from === null) {
          return;
        }
        if (to === null) {
          return;
        }
        if (levels !== null) {
          listeners.onIntent({ kind: INTENT.setRange, from, to, top: levels.top });
        }
        return;
      }
      case ELEMENT_ID.daySelect: {
        const day = parseIsoDay(value);
        const newestDay = parseIsoDay(target.getAttribute("data-newest") ?? "");
        if (day === null) {
          return;
        }
        if (newestDay !== null) {
          listeners.onIntent({ kind: INTENT.setDay, day, newestDay });
        }
        return;
      }
      case ELEMENT_ID.baseSelect: {
        const base = parseBase(value);
        if (base !== null) {
          listeners.onIntent({ kind: INTENT.setBase, base });
        }
        return;
      }
      case ELEMENT_ID.daysSelect: {
        const days = value === DAYS_EVERYONE ? null : parseInteger(value);
        if (value === DAYS_EVERYONE) {
          listeners.onIntent({ kind: INTENT.setDays, days: null });
        } else if (days !== null) {
          listeners.onIntent({ kind: INTENT.setDays, days });
        } else {
          // An option this module did not write
        }
        return;
      }
    }
  };

  const onInput = (event: Event) => {
    const window = document.defaultView;
    const target = event.target;
    if (window === null) {
      return;
    }
    if (target instanceof window.HTMLInputElement) {
      if (target.type === "checkbox") {
        return;
      }
      // "Otchłań"'s level applies when the field is left, as the mockup's does
      if (!target.hasAttribute("data-abyss")) {
        listeners.onTyping(readTypedIntent(document, target, false));
      }
    }
  };

  const onKeyDown = (event: Event) => {
    const window = document.defaultView;
    const target = event.target;
    if (window === null) {
      return;
    }
    if (!(event instanceof window.KeyboardEvent)) {
      return;
    }
    if (!(target instanceof window.HTMLInputElement)) {
      return;
    }
    const field = LEVEL_FIELD_BY_ID[target.id];
    const step = STEP_BY_KEY[event.key];
    const levels = readLevelPicker(document);
    if (field === undefined) {
      return;
    }
    if (step === undefined) {
      return;
    }
    if (levels === null) {
      return;
    }
    event.preventDefault();
    const delta = event.shiftKey ? step * SHIFT_STEP_FACTOR : step;
    const { from, to, top } = levels;
    const clamp = (level: number, low: number, high: number) => Math.max(low, Math.min(high, level));
    const range = {
      [LEVEL_FIELD.from]: { from: clamp(from + delta, 1, to), to },
      [LEVEL_FIELD.to]: { from, to: clamp(to + delta, from, top) },
      [LEVEL_FIELD.single]: { from: clamp(from + delta, 1, top), to: clamp(from + delta, 1, top) },
    }[field];
    listeners.onIntent({ kind: INTENT.setRange, ...range, top });
    // Painted at once, so a second press before the frame steps from where the first one left
    paintRange(document, range.from, range.to, top);
  };

  // A press on the histogram starts a drag; the hand may then move anywhere and let go anywhere
  const onPointer = (event: Event) => {
    const window = document.defaultView;
    const histogram = document.getElementById(ELEMENT_ID.levelHistogram);
    const levels = readLevelPicker(document);
    if (window === null) {
      return;
    }
    if (!(event instanceof window.PointerEvent)) {
      return;
    }
    if (histogram === null) {
      return;
    }
    if (levels === null) {
      return;
    }
    const box = histogram.getBoundingClientRect();
    const level =
      box.width > 0 ? Math.max(1, Math.min(levels.top, Math.floor(((event.clientX - box.left) * levels.top) / box.width) + 1)) : 1;
    if (event.type === "pointerdown") {
      if (event.target instanceof window.Element) {
        if (histogram.contains(event.target)) {
          event.preventDefault();
          listeners.onDrag(DRAG_PHASE.start, event.pointerId, level, levels.top);
        }
      }
      return;
    }
    listeners.onDrag(DRAG_PHASE_BY_EVENT[event.type] ?? DRAG_PHASE.move, event.pointerId, level, levels.top);
  };

  /*
   * A hover writes the tooltip straight into the document: no state changes and no frame is drawn
   * (design §5.2). A touch sends no hover, so a press writes it too and it stays after the finger
   * lifts, until a press elsewhere; a touch the browser takes for a scroll takes the tooltip with it.
   */
  const onHover = (event: Event) => {
    const window = document.defaultView;
    const tooltip = document.getElementById(ELEMENT_ID.tooltip);
    if (window === null) {
      return;
    }
    if (tooltip === null) {
      return;
    }
    if (!(event instanceof window.PointerEvent)) {
      return;
    }
    const target = event.type === "pointercancel" ? null : event.target instanceof window.Element ? event.target : null;
    // A touch is captured by what it pressed, so every move named the first level bar under it and the tip
    // never followed the finger (seen 2026-12-14, Chrome at 390 px). Let go, each move names what is under it.
    if (event.type === "pointerdown") {
      if (target?.hasPointerCapture(event.pointerId) === true) {
        target.releasePointerCapture(event.pointerId);
      }
    }
    const world = target?.closest("[data-world-pick]")?.getAttribute("data-world-pick") ?? "";
    const hoveredChart = target?.closest(".index-chart") ?? null;

    // The world under the hand lit wherever "Wszystkie światy" draws it: its row, its line, its name
    for (const chart of document.querySelectorAll(`#${ELEMENT_ID.board} .index-chart`)) {
      if (chart.getAttribute("data-hovered") !== world) {
        chart.setAttribute("data-hovered", world);
        for (const drawn of document.querySelectorAll(`#${ELEMENT_ID.board} [data-world-pick]`)) {
          drawn.classList.toggle("is-hovered", drawn.getAttribute("data-world-pick") === world);
        }
      } else {
        // Lit already
      }
    }

    // Over the index chart, the round nearest the hand: its dashed guide, and every world shown in it
    let content: string | null = null;
    for (const chart of document.querySelectorAll(`#${ELEMENT_ID.board} .index-chart`)) {
      const guide = chart.querySelector("[data-index-guide]");
      const round = chart === hoveredChart ? readIndexRound(chart, event.clientX) : null;
      if (round === null) {
        guide?.setAttribute("visibility", "hidden");
        continue;
      }
      guide?.setAttribute("x1", formatInteger(round.x));
      guide?.setAttribute("x2", formatInteger(round.x));
      guide?.setAttribute("visibility", "visible");
      content = chart.parentElement?.querySelector(`[data-index-round="${formatInteger(round.round)}"]`)?.innerHTML ?? null;
    }
    if (content === null) {
      content = target === null ? null : readTipContent(document, target, event.clientX);
    }
    if (content === null) {
      tooltip.hidden = true;
      return;
    }
    tooltip.innerHTML = content;
    for (const row of tooltip.querySelectorAll("[data-tip-world]")) {
      row.classList.toggle("is-hovered", row.getAttribute("data-tip-world") === world);
    }
    tooltip.hidden = false;
    placeTooltip(document, tooltip, event.clientX, event.clientY);
  };

  // On the body, not the document: WebKit sends no `click` for a tap on an element nothing below the
  // document listens on, so a level bar never focused and a world's line was never picked (WebKit 27.2
  // through Playwright 1.66, 390 px, 2026-12-14). `role="button"` did not help; `tabindex` did, at 395 stops.
  document.body.addEventListener("click", guard(onClick));
  document.addEventListener("pointerdown", guard(onHover));
  document.addEventListener("pointermove", guard(onHover));
  document.addEventListener("pointercancel", guard(onHover));
  document.addEventListener("change", guard(onChange));
  document.addEventListener("input", guard(onInput));
  document.addEventListener("keydown", guard(onKeyDown));
  document.addEventListener("pointerdown", guard(onPointer));
  document.addEventListener("pointermove", guard(onPointer));
  document.addEventListener("pointerup", guard(onPointer));
  document.addEventListener("pointercancel", guard(onPointer));
}

/**
 * What the tooltip says of what the hand is over: a level of the histogram, or an element that
 * carries its own tip; `null` over anything else.
 */
function readTipContent(document: Document, target: Element, clientX: number): string | null {
  const histogram = document.getElementById(ELEMENT_ID.levelHistogram);
  if (histogram !== null) {
    if (histogram.contains(target)) {
      const counts = parseCounts(histogram.getAttribute("data-counts") ?? "");
      const box = histogram.getBoundingClientRect();
      if (counts === null) {
        return null;
      }
      if (counts.length === 0) {
        return null;
      }
      if (box.width <= 0) {
        return null;
      }
      const level = Math.max(1, Math.min(counts.length, Math.floor(((clientX - box.left) * counts.length) / box.width) + 1));
      // A level split by profession only where every level reads whole; otherwise the tip goes without it
      const professionText = histogram.getAttribute("data-profession-counts") ?? "";
      const split = professionText === "" ? [] : professionText.split(";").map(parseCounts);
      const professionCounts = split.length === counts.length ? split.flatMap((atLevel) => (atLevel === null ? [] : [atLevel])) : [];
      const professions = (histogram.getAttribute("data-professions") ?? "").split(",").flatMap((text) => PROFESSIONS.filter(({ id }) => formatInteger(id) === text).map(({ id }) => id));
      return composeHistogramTip({
        level,
        counts,
        professionCounts: professionCounts.length === counts.length ? professionCounts : null,
        professions,
        who: histogram.getAttribute("data-who") ?? "",
      }).html;
    }
  }
  const tipped = target.closest("[data-tip]");
  if (tipped === null) {
    return null;
  }
  return tipped.querySelector(".tip-content")?.innerHTML ?? null;
}

/**
 * The round of the index chart nearest the hand and where it stands in the chart's viewBox; `null`
 * off the plot, over the names right of it, or where the chart's rounds do not read.
 */
function readIndexRound(chart: Element, clientX: number): { readonly round: number; readonly x: number } | null {
  const box = chart.getBoundingClientRect();
  const xs = parseCounts(chart.getAttribute("data-round-xs") ?? "");
  if (xs === null) {
    return null;
  }
  if (box.width <= 0) {
    return null;
  }
  const x = ((clientX - box.left) * INDEX_CHART.width) / box.width;
  if (x < INDEX_CHART.plotLeft) {
    return null;
  }
  if (x > INDEX_CHART.plotRight) {
    return null;
  }
  const distances = xs.map((roundX) => Math.abs(roundX - x));
  const round = distances.indexOf(Math.min(...distances));
  const roundX = xs[round];
  return roundX === undefined ? null : { round, x: roundX };
}

/** A comma list of counts the bar wrote; `null` if any of it does not read. */
function parseCounts(text: string): number[] | null {
  const counts = text.split(",").map((cell) => parseInteger(cell));
  const read = counts.flatMap((count) => (count === null ? [] : [count]));
  return read.length === counts.length ? read : null;
}

// A tooltip keeps this far from every edge of the window (DESIGN.md, Tooltips).
const TOOLTIP_MARGIN = 8;
const TOOLTIP_OFFSET = 12;

/**
 * Beside the hand and inside the window by the margin. Over the board it stays below the sticky
 * bar; over the bar's own histogram it stays beside the hand, because the bar runs on two rows of
 * controls past the histogram and its bottom edge was a hand's height away from the level read.
 */
function placeTooltip(document: Document, tooltip: HTMLElement, clientX: number, clientY: number): void {
  const window = document.defaultView;
  if (window === null) {
    return;
  }
  const box = tooltip.getBoundingClientRect();
  const barBottom = document.getElementById(ELEMENT_ID.bar)?.getBoundingClientRect().bottom ?? 0;
  const left = Math.max(TOOLTIP_MARGIN, Math.min(window.innerWidth - box.width - TOOLTIP_MARGIN, clientX + TOOLTIP_OFFSET));
  const floor = clientY < barBottom ? TOOLTIP_MARGIN : barBottom + TOOLTIP_MARGIN;
  const top = Math.max(floor, Math.min(window.innerHeight - box.height - TOOLTIP_MARGIN, clientY + TOOLTIP_OFFSET));
  tooltip.style.left = `${formatInteger(Math.round(left))}px`;
  tooltip.style.top = `${formatInteger(Math.round(top))}px`;
}

/**
 * What a field asks for. Typing asks only once the value already makes a range, so "8" on the way
 * to "85" does not turn the range upside down; leaving the field takes whatever it holds, cut to
 * the board.
 */
function readTypedIntent(document: Document, field: HTMLInputElement, isCommit: boolean): Intent | null {
  const typed = parseInteger(field.value.trim());
  if (field.id === ELEMENT_ID.daysTyped) {
    if (typed === null) {
      return null;
    }
    return { kind: INTENT.setDays, days: Math.min(DAYS_MAXIMUM, typed) };
  }
  const which = LEVEL_FIELD_BY_ID[field.id];
  const levels = readLevelPicker(document);
  if (which === undefined) {
    return null;
  }
  if (levels === null) {
    return null;
  }
  if (typed === null) {
    return null;
  }
  if (typed < 1) {
    return null;
  }
  const level = Math.min(levels.top, typed);
  const { from, to, top } = levels;
  switch (which) {
    case LEVEL_FIELD.from: {
      if (!isCommit) {
        if (level > to) {
          return null;
        }
      }
      return { kind: INTENT.setRange, from: level, to, top };
    }
    case LEVEL_FIELD.to: {
      if (!isCommit) {
        if (level < from) {
          return null;
        }
      }
      return { kind: INTENT.setRange, from, to: level, top };
    }
    case LEVEL_FIELD.single: {
      return { kind: INTENT.setRange, from: level, to: level, top };
    }
  }
}

/** The range and the top the bar was last drawn with; `null` while the top is not known. */
function readLevelPicker(document: Document): { from: number; to: number; top: number } | null {
  const picker = document.getElementById(ELEMENT_ID.levelPicker);
  const top = parseInteger(picker?.getAttribute("data-top") ?? "");
  const from = parseInteger(picker?.getAttribute("data-from") ?? "");
  const to = parseInteger(picker?.getAttribute("data-to") ?? "");
  if (top === null) {
    return null;
  }
  if (from === null) {
    return null;
  }
  if (to === null) {
    return null;
  }
  return { from, to, top };
}

/**
 * A select's options, replaced only when they change, and its value set after by the caller: a
 * browser picks the first option when its list is replaced (AGENTS.md U13). A group with no label
 * stands as bare options.
 */
function renderOptions(document: Document, select: HTMLSelectElement, groups: readonly BarOptionGroup[]): void {
  const wanted = groups.map(({ label, options }) => `${label}\u0000${options.map(({ value, text }) => `${value}\u0001${text}`).join("\u0002")}`).join("\u0003");
  if (select.getAttribute("data-options") === wanted) {
    return;
  }
  select.setAttribute("data-options", wanted);
  const composeOption = ({ value, text }: BarOption) => {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = text;
    return option;
  };
  select.replaceChildren(
    ...groups.flatMap(({ label, options }) => {
      if (label === "") {
        return options.map(composeOption);
      }
      const group = document.createElement("optgroup");
      group.label = label;
      group.replaceChildren(...options.map(composeOption));
      return [group];
    }),
  );
}

/**
 * A select of the document, checked against its own window's constructor, because a test hands in
 * a document of its own.
 */
function readSelect(document: Document, id: string): HTMLSelectElement | null {
  const window = document.defaultView;
  const select = document.getElementById(id);
  if (window === null) {
    return null;
  }
  return select instanceof window.HTMLSelectElement ? select : null;
}
