/**
 * "Świat → Historia" drawn (design §3.1): the summary, the change table, and the three charts
 * Chart.js draws: the counted players, those seen within the activity threshold, and the
 * professions, over the world's whole history. This module composes the markup and what each chart
 * shows; `document.ts` hands the charts to Chart.js. On the filtered path the status line says what
 * the files still on their way cost (AGENTS.md U14), and a file that failed leaves a hole (U7).
 */

import { assertDefined } from "@/libs/assert.ts";
import { formatInteger } from "@/libs/number-text.ts";
import { encodeIsoDay } from "@/libs/timestamp.ts";
import { ACTIVITY_THRESHOLDS, PROFESSIONS, THRESHOLD, type Threshold } from "@/libs/vocabulary.ts";
import { HISTORY_BOARD, HISTORY_GAP, HISTORY_PATH, type HistoryBoard, type HistoryGap, type HistoryReading } from "@/src/core/fold-history-board.ts";
import type { ViewState } from "@/src/core/view-state.ts";
import { composeBoardTitle, composeStandInBoard, type BoardMarkup } from "@/src/ui/board-status.ts";
import { formatBytes, formatCount, formatFraction, formatShortDay, formatSignedCount, formatSignedFraction, pickToneClass } from "@/src/ui/count-text.ts";
import { composeCountedWords, composeRangeWords, PROFESSION_LETTER } from "@/src/ui/counted-words.ts";
import { composeMarkup, type Markup } from "@/src/ui/markup.ts";
import { formatLongDay } from "@/src/ui/sticky-bar.ts";

export const HISTORY_CHART = { population: "population", active: "active", professions: "professions" } as const;

export type HistoryChartKey = (typeof HISTORY_CHART)[keyof typeof HISTORY_CHART];

/** One line of a chart: its name, the token it is drawn in, and its points, a suspect one marked (U5). */
export type HistorySeries = {
  readonly label: string;
  /** A token of `DESIGN.md`, without its `--`. */
  readonly token: string;
  readonly points: readonly { readonly x: number; readonly y: number }[];
  readonly suspect: readonly boolean[];
};

export type HistoryChart = {
  readonly key: HistoryChartKey;
  readonly title: string;
  readonly series: readonly HistorySeries[];
  /** The aggregate's first and last walk (U8). */
  readonly axisMinimum: number;
  readonly axisMaximum: number;
  /** Every snapshot of the aggregate, read or not, so a hole keeps its date on the axis. */
  readonly ticks: readonly number[];
  readonly isLegendShown: boolean;
  /** Per point, the tooltip's heading: the day and the UTC hour, which explains a jump in "last online". */
  readonly tipTitles: readonly string[];
  /** Per point, the tooltip's footer: a suspect snapshot says so, the rest say nothing. */
  readonly tipFooters: readonly string[];
};

export const THRESHOLD_WORDS: Readonly<Record<Threshold, string>> = {
  [THRESHOLD.lastDay]: "< 24h",
  [THRESHOLD.lastWeek]: "≤ 7 dni",
  [THRESHOLD.lastMonth]: "≤ 30 dni",
};

const GAP_WORDS: Readonly<Record<HistoryGap, string>> = {
  [HISTORY_GAP.notInTrends]: "Ten świat nie ma jeszcze żadnej migawki w historii.",
  [HISTORY_GAP.filesOutOfStep]: "Pliki strony są właśnie aktualizowane; odśwież stronę za chwilę.",
};

export function composeHistoryMarkup(board: Readonly<HistoryBoard>, view: Readonly<ViewState>): BoardMarkup {
  switch (board.kind) {
    case HISTORY_BOARD.gap: {
      return composeStandInBoard(view, composeMarkup`<p class="undrawn">${GAP_WORDS[board.gap]}</p>`);
    }
    case HISTORY_BOARD.drawn: {
      const reading = board.reading;
      const charts = composeHistoryCharts(reading, view).map(
        ({ key }) => composeMarkup`<div class="chart-box"><canvas data-chart="${key}"></canvas></div>`,
      );
      return {
        title: composeBoardTitle(view),
        line: `${composeCountedWords(view)}, ${composeRangeWords(view)} · cała historia świata`,
        body: composeMarkup`${composeStatusMarkup(reading)}${composeSummaryMarkup(reading)}${composeThresholdMarkup(reading)}<div class="charts">${charts}</div>${composeChangeTableMarkup(reading)}`,
      };
    }
  }
}

/** What each chart draws; one with nothing to draw is not drawn. */
export function composeHistoryCharts(reading: Readonly<HistoryReading>, view: Readonly<ViewState>): readonly HistoryChart[] {
  const axisMinimum = assertDefined(reading.axis[0], "the aggregate holds a snapshot");
  const axisMaximum = assertDefined(reading.axis.at(-1), "the aggregate holds a snapshot");
  const isFiltered = reading.path !== HISTORY_PATH.aggregate;
  const suspect = reading.points.map(({ isSuspect }) => isSuspect);
  const tipTitles = reading.points.map(({ startedAt }) => `${formatLongDay(encodeIsoDay(startedAt))} (${formatUtcTime(startedAt)} UTC)`);
  const tipFooters = reading.points.map(({ isSuspect }) => (isSuspect ? "⚠ migawka może być obcięta" : ""));
  const compose = (key: HistoryChartKey, title: string, series: readonly HistorySeries[], isLegendShown: boolean): HistoryChart => ({
    key,
    title,
    series,
    axisMinimum,
    axisMaximum,
    ticks: reading.axis,
    isLegendShown,
    tipTitles,
    tipFooters,
  });
  const population = compose(
    HISTORY_CHART.population,
    isFiltered ? "Pasujących filtrowi w czasie" : "Populacja świata w czasie",
    [{ label: isFiltered ? "Pasujących" : "Populacja", token: "accent", points: reading.points.map(({ startedAt, total }) => ({ x: startedAt, y: total })), suspect }],
    false,
  );
  const threshold = reading.threshold;
  const active =
    threshold === null
      ? []
      : [
          compose(
            HISTORY_CHART.active,
            `Aktywni ${THRESHOLD_WORDS[threshold]} w czasie`,
            [
              {
                label: `Aktywni ${THRESHOLD_WORDS[threshold]}`,
                token: "rise",
                points: reading.points.map(({ startedAt, active: count }) => ({ x: startedAt, y: assertDefined(count, "a point has a count at the threshold drawn") })),
                suspect,
              },
            ],
            false,
          ),
        ];
  const professions = compose(
    HISTORY_CHART.professions,
    "Profesje w czasie",
    PROFESSIONS.flatMap(({ id, name }, index) =>
      view.professions.includes(id)
        ? [
            {
              label: name,
              token: `profession-${PROFESSION_LETTER[id]}`,
              points: reading.points.map(({ startedAt, byProfession }) => ({ x: startedAt, y: assertDefined(byProfession[index], "a count per profession") })),
              suspect,
            },
          ]
        : [],
    ),
    true,
  );
  return [population, ...active, professions];
}

/** "14:05", the UTC hour and minute a walk began. */
export function formatUtcTime(milliseconds: number): string {
  const date = new Date(milliseconds);
  const pad = (value: number) => (value < 10 ? `0${formatInteger(value)}` : formatInteger(value));
  return `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}`;
}

function composeStatusMarkup(reading: Readonly<HistoryReading>): Markup {
  if (reading.path !== HISTORY_PATH.filterFiles) {
    return composeMarkup``;
  }
  const loaded = reading.points.length;
  const all = reading.axis.length;
  const waiting = reading.waitingCount > 0 ? `, w drodze ${formatCount(reading.waitingCount)} za ~${formatBytes(reading.priceBytes)}` : "";
  const failed =
    reading.failedCount > 0
      ? composeMarkup` <span class="suspect">${formatCount(reading.failedCount)} nie udało się wczytać: w tych miejscach wykres ma dziurę.</span>`
      : composeMarkup``;
  return composeMarkup`<p class="small" data-history-status>Ta liczba dni czyta każdą migawkę świata osobno: wczytano ${formatCount(loaded)} z ${formatCount(all)}${waiting}.${failed}</p>`;
}

function composeSummaryMarkup(reading: Readonly<HistoryReading>): Markup {
  const summary = reading.summary;
  if (summary === null) {
    return composeMarkup`<p class="quiet">Żadna migawka nie jest jeszcze wczytana.</p>`;
  }
  const first = assertDefined(reading.points[0], "a summary has a first point");
  const percent = summary.percent === null ? "" : ` (${formatSignedFraction(summary.percent, 1)}%)`;
  return composeMarkup`<div class="summary"><div><span class="quiet">Ostatnia migawka</span> <strong>${formatCount(summary.total)}</strong></div><div><span class="quiet">Zmiana od ${formatLongDay(encodeIsoDay(first.startedAt))}</span> <strong class="${pickToneClass(summary.change)}">${formatSignedCount(summary.change)}${percent}</strong></div><div><span class="quiet">Migawek</span> <strong>${formatCount(summary.points)}</strong> <span class="quiet">w ${formatCount(Math.round(summary.days))} dni</span></div></div>`;
}

/** The thresholds that still say something under "Ostatnio online" (U11), the one drawn pressed. */
function composeThresholdMarkup(reading: Readonly<HistoryReading>): Markup {
  const buttons = ACTIVITY_THRESHOLDS.flatMap(({ key }) =>
    reading.usableThresholds.includes(key)
      ? [composeMarkup`<button class="chip" type="button" data-threshold="${key}" aria-pressed="${key === reading.threshold ? "true" : "false"}">${THRESHOLD_WORDS[key]}</button>`]
      : [],
  );
  if (buttons.length === 0) {
    return composeMarkup`<p class="small">Przy tej liczbie dni każdy próg aktywności liczy tych samych graczy co filtr, więc wykres aktywnych jest pominięty.</p>`;
  }
  return composeMarkup`<div class="chips" role="group" aria-label="Próg aktywności"><span class="quiet">Próg aktywności</span>${buttons}</div>`;
}

/** The newest at the top; the oldest has no change, which is unknown and not zero (U6). */
function composeChangeTableMarkup(reading: Readonly<HistoryReading>): Markup {
  const rows = reading.points
    .map((point, index) => ({ point, change: assertDefined(reading.changes[index], "a change row per point") }))
    .reverse()
    .map(({ point, change }) => {
      const mark = point.isSuspect ? composeMarkup` <span class="suspect" title="migawka może być obcięta">⚠</span>` : composeMarkup``;
      const perDay = change.perDay === null ? "—" : formatSignedFraction(change.perDay, 1);
      return composeMarkup`<tr><td>${formatShortDay(encodeIsoDay(point.startedAt))}.${encodeIsoDay(point.startedAt).slice(0, 4)}${mark}</td><td class="number">${change.days === null ? "—" : formatFraction(change.days, 1)}</td><td class="number">${formatCount(change.total)}</td><td class="number ${pickToneClass(change.change ?? 0)}">${change.change === null ? "—" : formatSignedCount(change.change)}</td><td class="number ${pickToneClass(change.perDay ?? 0)}">${perDay}</td></tr>`;
    });
  return composeMarkup`<section class="part"><h2>Zmiany między migawkami <span class="quiet">· ${formatInteger(reading.points.length)} migawek</span></h2><div class="table-scroll"><table class="ranking"><thead><tr><th>Migawka</th><th class="number">Odstęp (dni)</th><th class="number">Gracze</th><th class="number">Zmiana</th><th class="number">Na dobę</th></tr></thead><tbody>${rows}</tbody></table></div></section>`;
}
