/**
 * "Wszystkie światy" drawn (design §3.1): the summary, the ranked table with its marks, the chart of
 * every world as an index, and the professions, composed as markup from the board's reading. The
 * behaviour is the board's `renderVals` (`design/2026-12-13-redesign/Wszystkie-swiaty-2.dc.html`),
 * but not its 21 world hues: those are no tokens, so every line is quiet but the fastest riser and
 * faller, which take `--rise` and `--fall` with their sign, and every line is named at its end.
 */

import { assert, assertDefined } from "@/libs/assert.ts";
import { formatDecimal, formatInteger, parseInteger } from "@/libs/number-text.ts";
import { encodeIsoDay, parseTimestamp } from "@/libs/timestamp.ts";
import { PROFESSIONS, type ProfessionId } from "@/libs/vocabulary.ts";
import {
  ALL_WORLDS_BOARD,
  MISSING_REASON,
  SMALL_COUNT,
  type AllWorldsBoard,
  type AllWorldsReading,
  type IndexChart,
  type MissingReason,
  type WorldFilesProgress,
  type WorldRow,
} from "@/src/core/fold-all-worlds.ts";
import type { ProfessionShare } from "@/src/core/fold-comparison.ts";
import { LEVEL_BAR_GAP, type LevelBarGap } from "@/src/core/fold-level-bar.ts";
import { BASE_KIND, type ViewState } from "@/src/core/view-state.ts";
import {
  formatBytes,
  formatCount,
  formatFraction,
  formatShortDay,
  formatSignedCount,
  formatSignedFraction,
  formatWorldCount,
} from "@/src/ui/count-text.ts";
import { composeMarkup, type Markup } from "@/src/ui/markup.ts";
import { formatDaysWords } from "@/src/ui/sticky-bar.ts";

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

const SWATCH_BY_PROFESSION: Readonly<Record<ProfessionId, string>> = {
  1: "swatch-w",
  2: "swatch-m",
  3: "swatch-p",
  4: "swatch-t",
  5: "swatch-b",
  6: "swatch-h",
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
const AXIS_TEXT_TOP = 474;
// In viewBox units, so the text scales with the chart: at 1440 px the chart is about 0.7 of its viewBox.
const CHART_TEXT_SIZE = 15;
// Lines across the index: the step is the first of these, times a power of ten, that leaves this many or fewer.
const GRID_STEPS = [1, 2, 2.5, 5, 10] as const;
const GRID_LINES_WANTED = 6;
// A chart that runs over more months than this is one this program did not draw: the data starts in 2026.
const MONTHS_MAXIMUM = 240;

export function composeAllWorldsMarkup(board: Readonly<AllWorldsBoard>, view: Readonly<ViewState>): Markup {
  const heading = composeMarkup`<h1>Wszystkie światy</h1><p class="small">${composeCountedWords(view)} · każdy świat porównany ze swoją migawką: ${composeBaseWords(view)}</p>`;
  switch (board.kind) {
    case ALL_WORLDS_BOARD.gap: {
      return composeMarkup`${heading}<p class="undrawn">${GAP_WORDS[board.gap]}</p>`;
    }
    case ALL_WORLDS_BOARD.waiting: {
      return composeMarkup`${heading}${composeFilesProgressMarkup(board.files)}`;
    }
    case ALL_WORLDS_BOARD.drawn: {
      return composeMarkup`${heading}${composeSummaryMarkup(board.reading, view)}<div class="columns">${composeTableMarkup(board.reading)}${composeChartMarkup(board.chart, view)}</div>${composeProfessionsMarkup(board.reading, board.files, view)}`;
    }
  }
}

/** Who is counted: "Gracze online ≤ 30 dni", and the professions where the bar narrowed them. */
function composeCountedWords(view: Readonly<ViewState>): string {
  const who = view.days === null ? "Wszystkie postaci" : `Gracze ${formatDaysWords(view.days)}`;
  if (view.professions.length === PROFESSIONS.length) {
    return who;
  }
  return `${who}, ${composeProfessionNames(view.professions)}`;
}

function composeProfessionNames(professions: readonly ProfessionId[]): string {
  return PROFESSIONS.filter(({ id }) => professions.includes(id))
    .map(({ name }) => name)
    .join(", ");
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

function composeRangeWords(view: Readonly<ViewState>): string {
  const range = view.range;
  if (range === null) {
    return "wszystkie poziomy";
  }
  if (range.from === range.to) {
    return `poziom ${formatInteger(range.from)}`;
  }
  return `poziomy ${formatInteger(range.from)}–${formatInteger(range.to)}`;
}

/**
 * The files still to come while every world is split by profession, and their price (AGENTS.md
 * U14). It carries a `~`: levels.json prices each file by our gzip, and Pages compresses on its own.
 */
function composeFilesProgressMarkup(files: Readonly<WorldFilesProgress>): Markup {
  const remaining = files.remainingBytes > 0 ? `, zostało ~${formatBytes(files.remainingBytes)}` : "";
  return composeMarkup`<p class="quiet">Wczytywanie poziomów każdego świata, żeby podzielić je na profesje: ${formatCount(files.read + files.unread.length)} z ${formatCount(files.needed)}${remaining}.</p>`;
}

function composeToneClass(change: number): string {
  if (change > 0) {
    return "rise";
  }
  return change < 0 ? "fall" : "quiet";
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
          .map(({ world, atDay }) => `${world} (${formatShortDay(atDay)})`)
          .join(", ")}. W tabeli mają własny okres i są poza sumą.</p>`;
  return composeMarkup`<div class="summary"><div><span class="small">Najnowsze migawki</span><strong>${scope}</strong>${
    others.length === 0 ? "" : ` · ${formatCount(others.length)} z innego dnia`
  }</div><div><span class="small">${composeCountedWords(view)}, ${composeRangeWords(view)}, ${scope}</span><strong>${formatCount(count)}</strong> <span class="${composeToneClass(change)}">${
    change > 0 ? "▲ " : change < 0 ? "▼ " : ""
  }${formatSignedCount(change)}${percent}</span></div>${otherNote}</div>`;
}

function composeTableMarkup(reading: Readonly<AllWorldsReading>): Markup {
  const rows = reading.rows.map(composeRowMarkup);
  const missing = reading.missing.map(
    ({ world, reason }) => composeMarkup`<tr class="missing"><td>${world}</td><td colspan="4" class="quiet">${MISSING_WORDS[reason]}</td></tr>`,
  );
  const smallNote = reading.rows.some(({ isSmall }) => isSmall)
    ? composeMarkup`<p class="small suspect">* Mniej niż ${formatCount(SMALL_COUNT)} graczy w tym przedziale po jednej ze stron: procent to kilka osób, nie trend.</p>`
    : composeMarkup``;
  return composeMarkup`<div class="column"><div class="table-scroll"><table class="ranking"><thead><tr><th>Świat</th><th class="number">Gracze</th><th class="number">Zmiana</th><th class="number">Na tydzień</th><th>Okres</th></tr></thead><tbody>${rows}${missing}</tbody></table></div>${smallNote}</div>`;
}

function composeRowMarkup(row: Readonly<WorldRow>): Markup {
  const week = row.percentPerWeek;
  const weekText = week === null ? "—" : `${formatSignedFraction(week, 1)}%${row.isSmall ? " *" : ""}`;
  // Toned as written: a rate that rounds to ±0,0% is no rise, whatever its sign.
  const weekClass = week === null ? "quiet" : row.isSmall ? "suspect" : composeToneClass(Math.round(week * 10));
  const arrow = row.change > 0 ? "▲ " : row.change < 0 ? "▼ " : "";
  // The two days stay together; only "inny okres" may go to a line of its own.
  const period = composeMarkup`<span class="nowrap">${formatShortDay(row.baseDay)} → ${formatShortDay(row.atDay)}</span>${row.isOtherPeriod ? composeMarkup` <span class="nowrap">· inny okres</span>` : composeMarkup``}`;
  return composeMarkup`<tr data-world="${row.world}"><td class="world">${row.world}</td><td class="number">${formatCount(row.count)}</td><td class="number ${composeToneClass(row.change)}">${arrow}${formatSignedCount(row.change)}</td><td class="number ${weekClass}">${weekText}</td><td class="period ${row.isOtherPeriod ? "suspect" : "quiet"}">${period}</td></tr>`;
}

function composeChartMarkup(chart: Readonly<IndexChart> | null, view: Readonly<ViewState>): Markup {
  const title = composeMarkup`<h2>Porównanie światów w czasie <span class="quiet">· ${composeRangeWords(view)}</span></h2>`;
  if (chart === null) {
    return composeMarkup`<section class="column column-wide">${title}<p class="quiet">Nie ma czego narysować.</p></section>`;
  }
  const drawn = chart.lines.flatMap(({ world, startedAt, indexes }) => (indexes === null ? [] : [{ world, startedAt, indexes }]));
  const unindexed = chart.lines.filter(({ indexes }) => indexes === null).map(({ world }) => world);

  // The index axis: a round step leaving about six lines, from below the lowest point to above the highest
  const values = drawn.flatMap(({ indexes }) => indexes);
  const lowest = values.length === 0 ? 0 : Math.min(...values);
  const highest = values.length === 0 ? 100 : Math.max(...values);
  const rough = Math.max(highest - lowest, 1) / GRID_LINES_WANTED;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const step = assertDefined(
    GRID_STEPS.map((factor) => factor * magnitude).find((candidate) => candidate >= rough),
    "the last step is ten times the magnitude, past any rough step",
  );
  const floor = Math.floor(lowest / step) * step;
  const ceiling = Math.max(Math.ceil(highest / step) * step, floor + step);
  const calculateY = (value: number) => PLOT_TOP + ((ceiling - value) / (ceiling - floor)) * (PLOT_BOTTOM - PLOT_TOP);
  const span = Math.max(chart.end - chart.start, 1);
  const calculateX = (milliseconds: number) => PLOT_LEFT + ((milliseconds - chart.start) / span) * (PLOT_RIGHT - PLOT_LEFT);
  const gridCount = Math.round((ceiling - floor) / step) + 1;
  assert(gridCount <= GRID_LINES_WANTED * GRID_STEPS.length, "a round step leaves a handful of lines");
  const grid = Array.from({ length: gridCount }, (_, index) => {
    const value = floor + index * step;
    const y = formatDecimal(calculateY(value), 1);
    const label = Number.isInteger(value) ? formatCount(value) : formatFraction(value, 1);
    return composeMarkup`<line class="chart-grid" x1="${formatInteger(PLOT_LEFT)}" x2="${formatInteger(PLOT_RIGHT)}" y1="${y}" y2="${y}"/><text class="chart-text" x="0" y="${formatDecimal(calculateY(value) + 5, 1)}" font-size="${formatInteger(CHART_TEXT_SIZE)}">${label}</text>`;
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

  // Each line, its end, and its name right of the plot, pushed apart so no two names overlap
  const ends = drawn.map(({ world, startedAt, indexes }) => ({
    world,
    points: startedAt.map((milliseconds, index) => `${formatDecimal(calculateX(milliseconds), 1)},${formatDecimal(calculateY(assertDefined(indexes[index], "an index per point")), 1)}`).join(" "),
    endX: calculateX(assertDefined(startedAt.at(-1), "a line has a point")),
    endY: calculateY(assertDefined(indexes.at(-1), "a line has a point")),
    labelY: 0,
  }));
  const byHeight = [...ends].sort((left, right) => left.endY - right.endY);
  let previous = -Infinity;
  for (const end of byHeight) {
    end.labelY = Math.max(end.endY, previous + LABEL_SPACING);
    previous = end.labelY;
  }
  const overflow = (byHeight.at(-1)?.labelY ?? 0) - LABEL_BOTTOM;
  if (overflow > 0) {
    let next = Infinity;
    for (const end of byHeight.toReversed()) {
      end.labelY = Math.min(end.labelY - overflow, next - LABEL_SPACING);
      next = end.labelY;
    }
  } else {
    // Every name already stands above the bottom
  }
  const lines = ends
    .map((end) => {
      const tone = end.world === chart.riser ? "rise" : end.world === chart.faller ? "fall" : "quiet";
      const sign = tone === "rise" ? "▲ " : tone === "fall" ? "▼ " : "";
      const labelY = Math.max(LABEL_TOP, end.labelY);
      return {
        isQuiet: tone === "quiet",
        markup: composeMarkup`<g class="index-line index-line-${tone}"><polyline points="${end.points}"/><circle cx="${formatDecimal(end.endX, 1)}" cy="${formatDecimal(end.endY, 1)}" r="3"/><line class="index-leader" x1="${formatDecimal(end.endX, 1)}" y1="${formatDecimal(end.endY, 1)}" x2="${formatInteger(LABEL_LINE_LEFT)}" y2="${formatDecimal(labelY, 1)}"/><text x="${formatInteger(LABEL_LEFT)}" y="${formatDecimal(labelY + 5, 1)}" font-size="${formatInteger(CHART_TEXT_SIZE)}">${sign}${end.world}</text></g>`,
      };
    })
    // The named lines go last, so no quiet one crosses over them
    .sort((left, right) => (left.isQuiet === right.isQuiet ? 0 : left.isQuiet ? -1 : 1))
    .map(({ markup }) => markup);

  const label = `Gracze każdego świata, ${composeRangeWords(view)}, jako indeks względem jego pierwszej migawki, od ${formatShortDay(encodeIsoDay(chart.start))} do ${formatShortDay(encodeIsoDay(chart.end))}`;
  const named = [
    chart.riser === null ? "" : `▲ najszybciej rośnie: ${chart.riser}.`,
    chart.faller === null ? "" : `▼ najszybciej maleje: ${chart.faller}.`,
    unindexed.length === 0 ? "" : `Bez linii (0 graczy w pierwszej migawce): ${unindexed.join(", ")}.`,
  ].filter((sentence) => sentence !== "");
  return composeMarkup`<section class="column column-wide">${title}<svg class="index-chart" viewBox="0 0 ${formatInteger(CHART_WIDTH)} ${formatInteger(CHART_HEIGHT)}" role="img" aria-label="${label}">${grid}${months}${lines}</svg><p class="small">100 = pierwsza migawka świata w tym przedziale poziomów. ${named.join(" ")}</p></section>`;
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
  const bars = PROFESSIONS.flatMap(({ id, name }, index) => {
    if (!view.professions.includes(id)) {
      return [];
    }
    return [composeShareMarkup(name, SWATCH_BY_PROFESSION[id], assertDefined(shares[index], "a share per profession"))];
  });
  return composeMarkup`<section class="part">${title}<p class="small">Udział wśród ${view.days === null ? "wszystkich postaci" : `graczy ${formatDaysWords(view.days)}`} ze wszystkich sześciu profesji na tych poziomach; zmiana od migawek porównania tych światów.</p><div class="shares">${bars}</div></section>`;
}

function composeShareMarkup(name: string, swatch: string, share: Readonly<ProfessionShare>): Markup {
  const shareText = share.share === null ? "—" : `${formatFraction(share.share, 1)}%`;
  const change = share.baseCount === null ? null : share.count - share.baseCount;
  const changeText = change === null ? "" : formatSignedCount(change);
  const pointsText = share.sharePoints === null ? "" : `, ${formatSignedFraction(share.sharePoints, 2)} pp`;
  const width = share.share === null ? "0%" : `${formatDecimal(share.share, 1)}%`;
  return composeMarkup`<div class="share"><div class="share-line"><span><span class="swatch ${swatch}"></span> ${name}</span><span>${formatCount(share.count)} · ${shareText} <span class="${composeToneClass(share.sharePoints === null ? 0 : Math.round(share.sharePoints * 100))}">${changeText}${pointsText}</span></span></div><div class="share-track"><div class="share-fill ${swatch}" style="width: ${width}"></div></div></div>`;
}
