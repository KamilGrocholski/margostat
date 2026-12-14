/**
 * "Wszystkie światy" drawn (design §3.1): the summary, the ranked table with its marks, the chart of
 * every world over time in the table's order (its size, or its growth in percent or in players
 * since its first snapshot), and the professions, composed as markup from the board's reading. The
 * behaviour is the board's `renderVals` (`design/2026-12-13-redesign/Wszystkie-swiaty-2.dc.html`):
 * each world drawn in its own hue, a click on a line, a name or a row putting worlds on the chart
 * one by one and greying the rest. The worlds picked are the board's own, not the address's.
 */

import { assert, assertDefined } from "@/libs/assert.ts";
import { formatDecimal, formatInteger, parseInteger } from "@/libs/number-text.ts";
import { encodeIsoDay, parseTimestamp } from "@/libs/timestamp.ts";
import { PROFESSIONS } from "@/libs/vocabulary.ts";
import {
  ALL_WORLDS_BOARD,
  MISSING_REASON,
  SMALL_COUNT,
  type AllWorldsBoard,
  type AllWorldsReading,
  type IndexChart,
  type IndexLine,
  type MissingReason,
  type WorldFilesProgress,
  type WorldRow,
} from "@/src/core/fold-all-worlds.ts";
import { LEVEL_BAR_GAP, type LevelBarGap } from "@/src/core/fold-level-bar.ts";
import { TRACKED_WORLDS, WORLDS_MAXIMUM } from "@/src/core/tracked-worlds.ts";
import { BASE_KIND, type ViewState } from "@/src/core/view-state.ts";
import { formatWorldName } from "@/src/core/world-name.ts";
import {
  formatBytes,
  formatCount,
  formatFraction,
  formatShortDay,
  formatSignedCount,
  formatSignedFraction,
  formatWorldCount,
  pickToneClass,
} from "@/src/ui/count-text.ts";
import { calculateLabelHeights, calculateValueAxis } from "@/src/ui/chart-layout.ts";
import { composeCountedWords, composeProfessionNames, composeRangeWords } from "@/src/ui/counted-words.ts";
import { composeMarkup, type Markup } from "@/src/ui/markup.ts";
import { composeBoardTitle, type BoardMarkup } from "@/src/ui/board-status.ts";
import { composeProfessionRankingsMarkup } from "@/src/ui/profession-bars.ts";
import { composeGrowthBarMarkup, composeOrderSwitchMarkup, RANKING_ORDER, type RankingOrder } from "@/src/ui/ranking-order.ts";
import { formatDaysWords, formatLongDay } from "@/src/ui/sticky-bar.ts";

/** What the board keeps of its own between frames. */
export type AllWorldsBoardState = {
  /** The worlds a click put on the chart, in the order they were picked; none means every world. */
  readonly picked: readonly string[];
  /** What the table of worlds is ordered by: a growth per week, as the table always ranked. */
  readonly worldOrder: RankingOrder;
};

export const ALL_WORLDS_BOARD_STATE_DEFAULT: AllWorldsBoardState = { picked: [], worldOrder: RANKING_ORDER.percent };

export const ALL_WORLDS_BOARD_INTENT = { toggle: "toggle", clear: "clear", order: "order" } as const;

export type AllWorldsBoardIntent =
  | { readonly kind: typeof ALL_WORLDS_BOARD_INTENT.toggle; readonly world: string }
  | { readonly kind: typeof ALL_WORLDS_BOARD_INTENT.clear }
  | { readonly kind: typeof ALL_WORLDS_BOARD_INTENT.order; readonly order: RankingOrder };

const GAP_WORDS: Readonly<Record<LevelBarGap, string>> = {
  [LEVEL_BAR_GAP.daysBetweenPresets]:
    "„Wszystkie światy” liczą tylko graczy online dziś, ≤ 7 dni, ≤ 30 dni albo wszystkich: wybierz jedną z tych wartości w „Ostatnio online”.",
  [LEVEL_BAR_GAP.notTrackedYet]: "Z tego dnia nie ma jeszcze migawki żadnego świata.",
  [LEVEL_BAR_GAP.filesOutOfStep]: "Pliki strony są właśnie aktualizowane; odśwież stronę za chwilę.",
};

const MISSING_WORDS: Readonly<Record<MissingReason, string>> = {
  [MISSING_REASON.notTracked]: "jeszcze nieśledzony",
  [MISSING_REASON.noBase]: "nie ma migawki do porównania",
  [MISSING_REASON.unread]: "nie udało się wczytać jego poziomów",
};

const ORDER_HEADINGS: Readonly<Record<RankingOrder, string>> = {
  [RANKING_ORDER.size]: "Gracze",
  [RANKING_ORDER.percent]: "Wzrost na tydzień",
  [RANKING_ORDER.count]: "Wzrost liczbowo",
};

// What each order ranks a world by. Percent is per week, as the table always ranked: worlds may stand over periods of different lengths.
const WORLD_FIGURE_BY_ORDER: Readonly<Record<RankingOrder, (row: Readonly<WorldRow>) => number | null>> = {
  [RANKING_ORDER.size]: (row) => row.count,
  [RANKING_ORDER.percent]: (row) => row.percentPerWeek,
  [RANKING_ORDER.count]: (row) => row.change,
};

/** What the index chart draws in each order of the table: a line's values, how one reads, and the words around them. */
type ChartFigure = {
  /** `null` where the line has nothing to draw in this order. */
  readonly calculateValues: (line: Readonly<IndexLine>) => readonly number[] | null;
  readonly formatValue: (value: number) => string;
  /** A growth is read against its zero, the world's first snapshot; a size has no such line. */
  readonly isGrowth: boolean;
  /** A growth as a tooltip writes it beside the count, with the figure its tone is picked by; a size writes none. */
  readonly formatTip: ((value: number) => { readonly text: string; readonly tone: number }) | null;
  /** The worlds a growth names at their lines' ends, and the words that name them; a size names none. */
  readonly pickRise: (chart: Readonly<IndexChart>) => string | null;
  readonly pickFall: (chart: Readonly<IndexChart>) => string | null;
  readonly riseWords: string;
  readonly fallWords: string;
  readonly heading: string;
  readonly caption: string;
  readonly label: string;
};

const CHART_FIGURE_BY_ORDER: Readonly<Record<RankingOrder, ChartFigure>> = {
  [RANKING_ORDER.size]: {
    calculateValues: ({ counts }) => counts,
    formatValue: (value) => (Number.isInteger(value) ? formatCount(value) : formatFraction(value, 1)),
    isGrowth: false,
    formatTip: null,
    pickRise: () => null,
    pickFall: () => null,
    riseWords: "",
    fallWords: "",
    heading: "liczba graczy",
    caption: "Każda linia to liczba graczy świata w tym przedziale poziomów, migawka po migawce.",
    label: "Liczba graczy każdego świata",
  },
  [RANKING_ORDER.percent]: {
    calculateValues: ({ indexes }) => (indexes === null ? null : indexes.map((index) => index - 100)),
    formatValue: (value) => (value === 0 ? "0%" : `${Number.isInteger(value) ? formatSignedCount(value) : formatSignedFraction(value, 1)}%`),
    isGrowth: true,
    // Toned as written: a percent that rounds to ±0,0% is no rise, whatever its sign.
    formatTip: (value) => ({ text: `${formatSignedFraction(value, 1)}%`, tone: Math.round(value * 10) }),
    pickRise: ({ riser }) => riser,
    pickFall: ({ faller }) => faller,
    riseWords: "najszybciej rośnie",
    fallWords: "najszybciej maleje",
    heading: "zmiana w %",
    caption: "Każda linia to zmiana liczby graczy świata w tym przedziale poziomów od jego pierwszej migawki (0%).",
    label: "Zmiana liczby graczy każdego świata w procentach od jego pierwszej migawki",
  },
  [RANKING_ORDER.count]: {
    calculateValues: ({ counts }) => {
      const first = assertDefined(counts[0], "a line has a point");
      return counts.map((count) => count - first);
    },
    formatValue: (value) => (value === 0 ? "0" : Number.isInteger(value) ? formatSignedCount(value) : formatSignedFraction(value, 1)),
    isGrowth: true,
    formatTip: (value) => ({ text: formatSignedCount(value), tone: value }),
    pickRise: ({ gainer }) => gainer,
    pickFall: ({ loser }) => loser,
    riseWords: "najwięcej graczy przybyło",
    fallWords: "najwięcej graczy ubyło",
    heading: "zmiana w graczach",
    caption: "Każda linia to liczba graczy, o którą świat w tym przedziale poziomów urósł albo zmalał od swojej pierwszej migawki (0).",
    label: "Zmiana liczby graczy każdego świata w graczach od jego pierwszej migawki",
  },
};

const MONTH_ABBREVIATIONS = ["sty", "lut", "mar", "kwi", "maj", "cze", "lip", "sie", "wrz", "paź", "lis", "gru"] as const;

// The index chart's geometry, in its viewBox: the plot, and the names standing right of it.
const CHART_WIDTH = 1000;
const CHART_HEIGHT = 480;
const PLOT_LEFT = 58;
const PLOT_RIGHT = 820;
const PLOT_TOP = 12;
const PLOT_BOTTOM = 442;
const LABEL_LEFT = 848;
const LABEL_LINE_LEFT = 842;
const LABEL_SPACING = 20;
const LABEL_TOP = 10;
const LABEL_BOTTOM = 446;
// How far past the plot a line may still be drawn, so the thick stroke of a picked one at the axis's end is not cut.
const CLIP_MARGIN = 6;
const AXIS_TEXT_TOP = 474;
// In viewBox units, so the text scales with the chart: at 1440 px the chart is about 0.7 of its viewBox.
const CHART_TEXT_SIZE = 15;
// A chart that runs over more months than this is one this program did not draw: the data starts in 2026.
const MONTHS_MAXIMUM = 240;
// A round walks every world in a little over an hour, and two rounds stood two days apart at the
// closest (2026-09-12 and 2026-09-14, measured 2026-12-14 over manifest.json): a gap this long
// between two snapshots starts a new round.
const ROUND_SPAN_MILLISECONDS = 12 * 60 * 60 * 1000;

/** What the document needs of the index chart's geometry to find the round under the hand. */
export const INDEX_CHART = { width: CHART_WIDTH, plotLeft: PLOT_LEFT, plotRight: PLOT_RIGHT } as const;

/** One round on the index chart: when it started, and each drawn world's snapshot in it. */
type IndexRound = {
  readonly startedAt: number;
  readonly points: readonly { readonly world: string; readonly count: number; readonly value: number }[];
};

export function applyAllWorldsBoardIntent(state: Readonly<AllWorldsBoardState>, intent: Readonly<AllWorldsBoardIntent>): AllWorldsBoardState {
  switch (intent.kind) {
    case ALL_WORLDS_BOARD_INTENT.toggle: {
      // A second click on a picked world takes it off again, as the mockup's `toggle` does.
      const picked = state.picked.includes(intent.world) ? state.picked.filter((world) => world !== intent.world) : [...state.picked, intent.world];
      assert(picked.length <= WORLDS_MAXIMUM, "no more worlds picked than are tracked");
      return { ...state, picked };
    }
    case ALL_WORLDS_BOARD_INTENT.clear: {
      return { ...state, picked: [] };
    }
    case ALL_WORLDS_BOARD_INTENT.order: {
      return { ...state, worldOrder: intent.order };
    }
  }
}

/** A tracked world's hue is a token of its own (DESIGN.md, The worlds); one that is not tracked stays quiet. */
function pickHueClass(world: string): string {
  return TRACKED_WORLDS.some((tracked) => tracked === world) ? `world-${world}` : "";
}

export function composeAllWorldsMarkup(board: Readonly<AllWorldsBoard>, view: Readonly<ViewState>, state: Readonly<AllWorldsBoardState>): BoardMarkup {
  const title = composeBoardTitle(view);
  const line = `${composeCountedWords(view)} · każdy świat porównany ze swoją migawką: ${composeBaseWords(view)}`;
  switch (board.kind) {
    case ALL_WORLDS_BOARD.gap: {
      return { title, line, body: composeMarkup`<p class="undrawn">${GAP_WORDS[board.gap]}</p>` };
    }
    case ALL_WORLDS_BOARD.waiting: {
      return { title, line, body: composeFilesProgressMarkup(board.files) };
    }
    case ALL_WORLDS_BOARD.drawn: {
      // A world picked on another day may have left the table: only the ones still in it count as picked
      const picked = state.picked.filter((world) => board.reading.rows.some((row) => row.world === world));
      return {
        title,
        line,
        body: composeMarkup`${composeSummaryMarkup(board.reading, view)}<div class="columns">${composeTableMarkup(board.reading, picked, state.worldOrder)}${composeChartMarkup(board.chart, view, picked, state.worldOrder)}</div>${composeProfessionsMarkup(board.reading, board.files, view)}`,
      };
    }
  }
}

function composeBaseWords(view: Readonly<ViewState>): string {
  switch (view.base.kind) {
    case BASE_KIND.previous:
      return "poprzednią";
    case BASE_KIND.month:
      return "sprzed ok. 30 dni";
    case BASE_KIND.first:
      return "pierwszą";
    case BASE_KIND.day:
      return `z ${formatShortDay(view.base.day)} lub wcześniejszą`;
  }
}

/**
 * The files still to come while every world is split by profession, and their price (AGENTS.md
 * U14). It carries a `~`: levels.json prices each file by our gzip, and Pages compresses on its own.
 */
function composeFilesProgressMarkup(files: Readonly<WorldFilesProgress>): Markup {
  const remaining = files.remainingBytes > 0 ? `, zostało ~${formatBytes(files.remainingBytes)}` : "";
  return composeMarkup`<p class="quiet">Wczytywanie poziomów każdego świata, żeby podzielić je na profesje: ${formatCount(files.read + files.unread.length)} z ${formatCount(files.needed)}${remaining}.</p>`;
}

function composeSummaryMarkup(reading: Readonly<AllWorldsReading>, view: Readonly<ViewState>): Markup {
  const commonDay = reading.commonDay;
  if (commonDay === null) {
    return composeMarkup`<p class="undrawn">Żaden świat nie ma z tego dnia migawki do porównania.</p>`;
  }
  const others = reading.rows.filter(({ isOtherPeriod }) => isOtherPeriod);
  const { count, baseCount, worldCount } = reading.total;
  const change = count - baseCount;
  const percent = baseCount > 0 ? ` · ${formatSignedFraction((100 * change) / baseCount, 1)}%` : "";
  const scope = `${formatWorldCount(worldCount)} z ${formatShortDay(commonDay)}`;
  const otherNote =
    others.length === 0
      ? composeMarkup``
      : composeMarkup`<p class="notice"><strong>Nie wszystkie światy są z tego samego dnia.</strong> Z innego dnia: ${others
          .map(({ world, atDay }) => `${formatWorldName(world)} (${formatShortDay(atDay)})`)
          .join(", ")}. W tabeli mają własny okres i są poza sumą.</p>`;
  return composeMarkup`<div class="summary"><div><span class="small">Najnowsze migawki</span><strong>${scope}</strong>${
    others.length === 0 ? "" : ` · ${formatCount(others.length)} z innego dnia`
  }</div><div><span class="small">${composeCountedWords(view)}, ${composeRangeWords(view)}, ${scope}</span><strong>${formatCount(count)}</strong> <span class="${pickToneClass(change)}">${
    change > 0 ? "▲ " : change < 0 ? "▼ " : ""
  }${formatSignedCount(change)}${percent}</span></div>${otherNote}</div>`;
}

function composeTableMarkup(reading: Readonly<AllWorldsReading>, picked: readonly string[], order: RankingOrder): Markup {
  // The ranked figure, the largest first; one nobody could state goes last, and a tie keeps the reading's order
  const ranked = reading.rows.map((row) => ({ row, value: WORLD_FIGURE_BY_ORDER[order](row) }));
  const sorted = ranked.toSorted((left, right) => (right.value ?? -Infinity) - (left.value ?? -Infinity));
  const widest = Math.max(0, ...ranked.map(({ value }) => Math.abs(value ?? 0)));
  const rows = sorted.map(({ row, value }) => composeRowMarkup(row, picked, order, value, widest));
  const missing = reading.missing.map(
    ({ world, reason }) => composeMarkup`<tr class="missing"><td>${formatWorldName(world)}</td><td colspan="5" class="quiet">${MISSING_WORDS[reason]}</td></tr>`,
  );
  const smallNote = reading.rows.some(({ isSmall }) => isSmall)
    ? composeMarkup`<p class="small suspect">* Mniej niż ${formatCount(SMALL_COUNT)} graczy w tym przedziale po jednej ze stron: procent to kilka osób, nie trend.</p>`
    : composeMarkup``;
  const otherNote =
    order === RANKING_ORDER.count && reading.rows.some(({ isOtherPeriod }) => isOtherPeriod)
      ? composeMarkup`<p class="small suspect">Świat z innym okresem zmienia się przez inny czas: jego wzrost liczbowo nie stoi z resztą na równi.</p>`
      : composeMarkup``;
  return composeMarkup`<div class="column column-table">${composeOrderSwitchMarkup(order)}<div class="table-scroll"><table class="ranking"><thead><tr><th>Świat</th><th class="growth-head">${ORDER_HEADINGS[order]}</th><th class="number">Gracze</th><th class="number">Zmiana</th><th class="number">Na tydzień</th><th>Okres</th></tr></thead><tbody>${rows}${missing}</tbody></table></div>${smallNote}${otherNote}</div>`;
}

function composeRowMarkup(row: Readonly<WorldRow>, picked: readonly string[], order: RankingOrder, value: number | null, widest: number): Markup {
  const isPicked = picked.includes(row.world);
  const isOn = picked.length === 0 ? true : isPicked;
  const week = row.percentPerWeek;
  const weekText = week === null ? "—" : `${formatSignedFraction(week, 1)}%${row.isSmall ? " *" : ""}`;
  // Toned as written: a rate that rounds to ±0,0% is no rise, whatever its sign.
  const weekClass = week === null ? "quiet" : row.isSmall ? "suspect" : pickToneClass(Math.round(week * 10));
  const arrow = row.change > 0 ? "▲ " : row.change < 0 ? "▼ " : "";
  // The two days stay together; only "inny okres" may go to a line of its own.
  const period = composeMarkup`<span class="nowrap">${formatShortDay(row.baseDay)} → ${formatShortDay(row.atDay)}</span>${row.isOtherPeriod ? composeMarkup` <span class="nowrap">· inny okres</span>` : composeMarkup``}`;
  const name = composeMarkup`<button type="button" class="world-name${isOn ? "" : " quiet"}" aria-pressed="${isPicked ? "true" : "false"}"><span class="swatch swatch-world ${isOn ? pickHueClass(row.world) : ""}"></span>${formatWorldName(row.world)}</button>`;
  // The bar draws what the table is ordered by: a size in the world's hue, a growth either side of zero
  const bar =
    order === RANKING_ORDER.size
      ? composeMarkup`<div class="growth-track"><div class="size-fill ${isOn ? pickHueClass(row.world) : "quiet"}" style="width: ${formatDecimal(widest > 0 ? (100 * row.count) / widest : 0, 1)}%"></div></div>`
      : composeGrowthBarMarkup(value, widest, order === RANKING_ORDER.percent ? weekClass : pickToneClass(row.change));
  return composeMarkup`<tr data-world-pick="${row.world}" aria-selected="${isPicked ? "true" : "false"}"><td class="world">${name}</td><td class="growth">${bar}</td><td class="number">${formatCount(row.count)}</td><td class="number ${pickToneClass(row.change)}">${arrow}${formatSignedCount(row.change)}</td><td class="number ${weekClass}">${weekText}</td><td class="period ${row.isOtherPeriod ? "suspect" : "quiet"}">${period}</td></tr>`;
}

function composeChartMarkup(chart: Readonly<IndexChart> | null, view: Readonly<ViewState>, picked: readonly string[], order: RankingOrder): Markup {
  const figure = CHART_FIGURE_BY_ORDER[order];
  const hint = picked.length === 0 ? "wszystkie światy" : `wybrane: ${picked.join(", ")}`;
  const clear = picked.length === 0 ? composeMarkup`` : composeMarkup`<button type="button" data-world-clear>Pokaż wszystkie</button>`;
  const title = composeMarkup`<div class="chart-head"><h2>Porównanie światów w czasie <span class="quiet">· ${composeRangeWords(view)} · ${figure.heading}</span></h2><span class="small">${hint}</span>${clear}</div>`;
  if (chart === null) {
    return composeMarkup`<section class="column column-wide">${title}<p class="quiet">Nie ma czego narysować.</p></section>`;
  }
  const drawn = chart.lines.flatMap((line) => {
    const values = figure.calculateValues(line);
    return values === null ? [] : [{ world: line.world, startedAt: line.startedAt, counts: line.counts, values }];
  });
  const undrawn = chart.lines.filter((line) => figure.calculateValues(line) === null).map(({ world }) => world);
  const shown = picked.length === 0 ? drawn : drawn.filter(({ world }) => picked.includes(world));

  // The value axis over the lines shown, so a few worlds picked are read on their own scale: a round step leaving about six lines
  const { floor, ceiling, step, lineCount } = calculateValueAxis(shown.flatMap(({ values }) => values));
  const calculateY = (value: number) => PLOT_TOP + ((ceiling - value) / (ceiling - floor)) * (PLOT_BOTTOM - PLOT_TOP);
  const span = Math.max(chart.end - chart.start, 1);
  const calculateX = (milliseconds: number) => PLOT_LEFT + ((milliseconds - chart.start) / span) * (PLOT_RIGHT - PLOT_LEFT);
  const grid = Array.from({ length: lineCount }, (_, index) => {
    const value = floor + index * step;
    const y = formatDecimal(calculateY(value), 1);
    // A growth's zero is the world's first snapshot, the line the rest are read against; a step's sum may miss it by a rounding
    const isBase = figure.isGrowth ? Math.abs(value) < step / 2 : false;
    const label = figure.formatValue(isBase ? 0 : value);
    return composeMarkup`<line class="chart-grid${isBase ? " chart-grid-base" : ""}" x1="${formatInteger(PLOT_LEFT)}" x2="${formatInteger(PLOT_RIGHT)}" y1="${y}" y2="${y}"/><text class="chart-text" x="0" y="${formatDecimal(calculateY(value) + 5, 1)}" font-size="${formatInteger(CHART_TEXT_SIZE)}">${label}</text>`;
  });

  // The months under the axis, each at its first day
  const months = [];
  const startDay = encodeIsoDay(chart.start);
  let year = assertDefined(parseInteger(startDay.slice(0, 4)), "a day's year");
  let month = assertDefined(parseInteger(startDay.slice(5, 7)), "a day's month");
  for (let index = 0; index < MONTHS_MAXIMUM; index += 1) {
    month += 1;
    if (month > MONTH_ABBREVIATIONS.length) {
      month = 1;
      year += 1;
    }
    const first = assertDefined(parseTimestamp(`${formatInteger(year)}-${formatInteger(month).padStart(2, "0")}-01T00:00:00.000Z`), "the first of a month is a time");
    if (first > chart.end) {
      break;
    }
    months.push(
      composeMarkup`<text class="chart-text" x="${formatDecimal(calculateX(first) - 10, 1)}" y="${formatInteger(AXIS_TEXT_TOP)}" font-size="${formatInteger(CHART_TEXT_SIZE)}">${assertDefined(MONTH_ABBREVIATIONS[month - 1], "twelve months")}</text>`,
    );
  }

  // Each line, its end, and its name right of the plot, pushed apart so no two names overlap. A
  // line past a picked world's axis is cut at the plot, and its name stands at the plot's edge.
  const ends = drawn.map(({ world, startedAt, values }) => ({
    world,
    points: startedAt.map((milliseconds, index) => `${formatDecimal(calculateX(milliseconds), 1)},${formatDecimal(calculateY(assertDefined(values[index], "a value per point")), 1)}`).join(" "),
    endX: calculateX(assertDefined(startedAt.at(-1), "a line has a point")),
    endY: calculateY(assertDefined(values.at(-1), "a line has a point")),
  }));
  const calculateEdgeY = (y: number) => Math.min(Math.max(y, PLOT_TOP), PLOT_BOTTOM);
  const labelHeights = calculateLabelHeights(
    ends.map(({ endY }) => calculateEdgeY(endY)),
    LABEL_SPACING,
    LABEL_TOP,
    LABEL_BOTTOM,
  );
  const rise = figure.pickRise(chart);
  const fall = figure.pickFall(chart);
  const lines = ends
    .map((end, index) => {
      const isPicked = picked.includes(end.world);
      const isOn = picked.length === 0 ? true : isPicked;
      const sign = end.world === rise ? "▲ " : end.world === fall ? "▼ " : "";
      const labelY = assertDefined(labelHeights[index], "a name per line");
      const state = isPicked ? "index-line-picked" : isOn ? "" : "index-line-off";
      return {
        // Greyed lines go first, then the shown ones, the picked last, so nothing crosses over a picked line
        order: isPicked ? 2 : isOn ? 1 : 0,
        markup: composeMarkup`<g class="index-line ${state} ${isOn ? pickHueClass(end.world) : ""}" data-world-pick="${end.world}"><polyline class="index-hit" points="${end.points}" clip-path="url(#index-plot)"/><polyline class="index-visible" points="${end.points}" clip-path="url(#index-plot)"/><circle cx="${formatDecimal(end.endX, 1)}" cy="${formatDecimal(end.endY, 1)}" r="3" clip-path="url(#index-plot)"/><line class="index-leader" x1="${formatDecimal(end.endX, 1)}" y1="${formatDecimal(calculateEdgeY(end.endY), 1)}" x2="${formatInteger(LABEL_LINE_LEFT)}" y2="${formatDecimal(labelY, 1)}"/><text x="${formatInteger(LABEL_LEFT)}" y="${formatDecimal(labelY + 5, 1)}" font-size="${formatInteger(CHART_TEXT_SIZE)}">${sign}${formatWorldName(end.world)}</text></g>`,
      };
    })
    .sort((left, right) => left.order - right.order)
    .map(({ markup }) => markup);
  const plot = composeMarkup`<defs><clipPath id="index-plot"><rect x="${formatInteger(PLOT_LEFT - CLIP_MARGIN)}" y="${formatInteger(PLOT_TOP - CLIP_MARGIN)}" width="${formatInteger(PLOT_RIGHT - PLOT_LEFT + 2 * CLIP_MARGIN)}" height="${formatInteger(PLOT_BOTTOM - PLOT_TOP + 2 * CLIP_MARGIN)}"/></clipPath></defs>`;

  // The rounds the hand can point at: a dashed guide at one, and a tooltip with every world shown in it
  const rounds = foldIndexRounds(shown);
  const roundXs = rounds.map(({ startedAt }) => formatInteger(Math.round(calculateX(startedAt)))).join(",");
  const guide = composeMarkup`<line class="index-guide" data-index-guide x1="0" x2="0" y1="${formatInteger(PLOT_TOP)}" y2="${formatInteger(PLOT_BOTTOM)}" visibility="hidden"/>`;
  const tips = rounds.map(
    ({ startedAt, points }, round) =>
      composeMarkup`<div class="tip-content" data-index-round="${formatInteger(round)}"><strong>${formatLongDay(encodeIsoDay(startedAt))}</strong>${points.map(({ world, count, value }) => {
        const tip = figure.formatTip === null ? null : figure.formatTip(value);
        const growth = tip === null ? composeMarkup`` : composeMarkup`<span class="${pickToneClass(tip.tone)}">${tip.text}</span>`;
        return composeMarkup`<div class="tip-row" data-tip-world="${world}"><span class="swatch swatch-world ${pickHueClass(world)}"></span><span>${formatWorldName(world)}</span><span>${formatCount(count)}</span>${growth}</div>`;
      })}</div>`,
  );

  const label = `${figure.label}, ${composeRangeWords(view)}, od ${formatShortDay(encodeIsoDay(chart.start))} do ${formatShortDay(encodeIsoDay(chart.end))}`;
  const named = [
    picked.length === 0 ? "" : "Oś mieści tylko wybrane światy.",
    rise === null ? "" : `▲ ${figure.riseWords}: ${formatWorldName(rise)}.`,
    fall === null ? "" : `▼ ${figure.fallWords}: ${formatWorldName(fall)}.`,
    undrawn.length === 0 ? "" : `Bez linii (0 graczy w pierwszej migawce): ${undrawn.join(", ")}.`,
  ].filter((sentence) => sentence !== "");
  return composeMarkup`<section class="column column-wide">${title}<svg class="index-chart" viewBox="0 0 ${formatInteger(CHART_WIDTH)} ${formatInteger(CHART_HEIGHT)}" role="img" aria-label="${label}" data-round-xs="${roundXs}" data-hovered="">${plot}${grid}${months}${guide}${lines}</svg><div class="index-tips">${tips}</div><p class="small">${figure.caption} ${named.join(" ")} Najedź na wykres, żeby zobaczyć liczby z jednego dnia; kliknij linię, podpis albo wiersz tabeli, kolejne kliknięcia dokładają światy.</p></section>`;
}

/**
 * The rounds among the lines shown, each with every world's snapshot in it, the highest first as
 * the lines stand at that round. A round runs on while no two snapshots stand more than
 * `ROUND_SPAN_MILLISECONDS` apart; a world walked twice in one is told by its later snapshot.
 */
function foldIndexRounds(lines: readonly { readonly world: string; readonly startedAt: readonly number[]; readonly counts: readonly number[]; readonly values: readonly number[] }[]): readonly IndexRound[] {
  const times = lines.flatMap(({ startedAt }) => startedAt).toSorted((left, right) => left - right);
  const starts = times.filter((time, at) => (at === 0 ? true : time - assertDefined(times[at - 1], "a time before") > ROUND_SPAN_MILLISECONDS));
  return starts.map((start, round) => {
    const next = starts[round + 1] ?? Infinity;
    const points = lines.flatMap(({ world, startedAt, counts, values }) => {
      const at = startedAt.findLastIndex((time) => (time < start ? false : time < next));
      if (at < 0) {
        return [];
      }
      return [{ world, count: assertDefined(counts[at], "a count per point"), value: assertDefined(values[at], "a value per point") }];
    });
    assert(points.length > 0, "a round holds the snapshot that started it");
    return { startedAt: start, points: points.toSorted((left, right) => right.value - left.value) };
  });
}

function composeProfessionsMarkup(reading: Readonly<AllWorldsReading>, files: Readonly<WorldFilesProgress>, view: Readonly<ViewState>): Markup {
  const kept = view.professions.length === PROFESSIONS.length ? "" : ` (${composeProfessionNames(view.professions)})`;
  const scope = reading.commonDay === null ? "" : `, ${formatWorldCount(reading.total.worldCount)} z ${formatShortDay(reading.commonDay)}`;
  const title = composeMarkup`<h2>Profesje${kept}, ${composeRangeWords(view)}${scope}</h2>`;
  const shares = reading.professions;
  if (shares === null) {
    if (files.unread.length > 0) {
      return composeMarkup`<section class="part">${title}<p class="undrawn">Nie udało się wczytać poziomów: ${files.unread.join(", ")}, więc profesji w tym przedziale nie da się policzyć.</p></section>`;
    }
    return composeMarkup`<section class="part">${title}${composeFilesProgressMarkup(files)}</section>`;
  }
  return composeMarkup`<section class="part">${title}<p class="small">Udział wśród ${view.days === null ? "wszystkich postaci" : `graczy ${formatDaysWords(view.days)}`} ze wszystkich sześciu profesji na tych poziomach; zmiana i kreska od migawek porównania tych światów.</p>${composeProfessionRankingsMarkup(shares, view.professions)}</section>`;
}
