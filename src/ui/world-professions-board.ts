/**
 * "Świat → Profesje" drawn (design §3.1): what each profession gains and loses against the
 * comparison, its share over time, and the new characters since the previous snapshot, composed as
 * markup from the board's reading. The behaviour is the board's `renderVals`
 * (`design/2026-12-13-redesign/Swiat-profesje.dc.html`). Only the professions the bar keeps are
 * drawn, and a share stays of all six (AGENTS.md U10).
 */

import { assertDefined } from "@/libs/assert.ts";
import { formatDecimal, formatInteger } from "@/libs/number-text.ts";
import { encodeIsoDay } from "@/libs/timestamp.ts";
import { PROFESSIONS } from "@/libs/vocabulary.ts";
import type { ProfessionShare } from "@/src/core/fold-comparison.ts";
import { LEVEL_BAR_GAP, type LevelBarGap } from "@/src/core/fold-level-bar.ts";
import {
  WORLD_PROFESSIONS_BOARD,
  type NewCharacters,
  type ShareSeries,
  type WorldProfessionsBoard,
  type WorldProfessionsReading,
} from "@/src/core/fold-world-professions.ts";
import type { ViewState } from "@/src/core/view-state.ts";
import { composeBoardTitle, composeStandInBoard, type BoardMarkup } from "@/src/ui/board-status.ts";
import { calculateLabelHeights, calculateValueAxis } from "@/src/ui/chart-layout.ts";
import { formatCount, formatFraction, formatShortDay, formatSignedCount, formatSignedFraction, pickToneClass } from "@/src/ui/count-text.ts";
import { composeCountedWords, composeRangeWords, PROFESSION_LETTER } from "@/src/ui/counted-words.ts";
import { composeMarkup, type Markup } from "@/src/ui/markup.ts";
import { formatDaysWords, formatLongDay } from "@/src/ui/sticky-bar.ts";

const GAP_WORDS: Readonly<Record<LevelBarGap, string>> = {
  [LEVEL_BAR_GAP.daysBetweenPresets]:
    "Profesje świata liczą tylko graczy online dziś, ≤ 7 dni, ≤ 30 dni albo wszystkich: wybierz jedną z tych wartości w „Ostatnio online”.",
  [LEVEL_BAR_GAP.notTrackedYet]: "Z tego dnia nie ma jeszcze migawki tego świata.",
  [LEVEL_BAR_GAP.filesOutOfStep]: "Pliki strony są właśnie aktualizowane; odśwież stronę za chwilę.",
};

// The share chart's geometry, in its viewBox: the plot, and the names standing right of it.
const CHART_WIDTH = 1000;
const CHART_HEIGHT = 330;
const PLOT_LEFT = 58;
const PLOT_RIGHT = 790;
const PLOT_TOP = 12;
const PLOT_BOTTOM = 292;
const LABEL_LINE_LEFT = 812;
const LABEL_SWATCH_LEFT = 818;
const LABEL_LEFT = 834;
const LABEL_SPACING = 20;
const LABEL_TOP = 10;
const LABEL_BOTTOM = 296;
const AXIS_TEXT_TOP = 322;
// In viewBox units, as the index chart's, so the text scales with the chart.
const CHART_TEXT_SIZE = 15;
const SWATCH_SIZE = 10;

export function composeWorldProfessionsMarkup(board: Readonly<WorldProfessionsBoard>, view: Readonly<ViewState>): BoardMarkup {
  switch (board.kind) {
    case WORLD_PROFESSIONS_BOARD.gap: {
      return composeStandInBoard(view, composeMarkup`<p class="undrawn">${GAP_WORDS[board.gap]}</p>`);
    }
    case WORLD_PROFESSIONS_BOARD.drawn: {
      const reading = board.reading;
      const line = `${composeCountedWords(view)}, ${composeRangeWords(view)} · ${composePeriodWords(reading)}`;
      return { title: composeBoardTitle(view), line, body: composeMarkup`${composeTableMarkup(reading, view)}<div class="columns">${composeChartMarkup(reading.shares, view)}${composeNewCharactersMarkup(reading, view)}</div>` };
    }
  }
}

function composePeriodWords(reading: Readonly<WorldProfessionsReading>): string {
  const { baseDay, elapsedDays } = reading;
  if (baseDay === null) {
    return `migawka z ${formatLongDay(reading.atDay)}, bez porównania`;
  }
  const elapsed = elapsedDays === 1 ? "1 dzień" : `${formatCount(assertDefined(elapsedDays, "a comparison is some days back"))} dni`;
  return `${formatLongDay(reading.atDay)} wobec ${formatLongDay(baseDay)} (${elapsed})`;
}

function composeTableMarkup(reading: Readonly<WorldProfessionsReading>, view: Readonly<ViewState>): Markup {
  const { total, baseTotal, baseDay } = reading;
  const change = baseTotal === null ? "" : `, ${formatSignedCount(total - baseTotal)} od ${formatShortDay(assertDefined(baseDay, "a compared total has its day"))}`;
  // The share's change ranks the rows, and a profession with none keeps its place after them.
  const rows = PROFESSIONS.flatMap(({ id, name }, index) => {
    if (!view.professions.includes(id)) {
      return [];
    }
    return [{ id, name, share: assertDefined(reading.professions[index], "a share per profession") }];
  }).sort((left, right) => (right.share.sharePoints ?? -Infinity) - (left.share.sharePoints ?? -Infinity));
  const sixCount = reading.professions.reduce((sum, { count }) => sum + count, 0);
  const smallNote = reading.isSmall
    ? composeMarkup`<p class="small suspect">Na tych poziomach liczy się tylko ${formatCount(sixCount)} postaci ze wszystkich profesji: zmiana udziału to kilka osób, nie trend.</p>`
    : composeMarkup``;
  return composeMarkup`<section class="part"><h2>Co zyskuje, co traci <span class="quiet">· razem ${formatCount(total)}${change}</span></h2><div class="table-scroll"><table class="ranking"><thead><tr><th>Profesja</th><th class="number">Gracze</th><th class="number">Zmiana</th><th class="number">Udział</th><th class="number">Udział, zmiana</th></tr></thead><tbody>${rows.map(
    ({ id, name, share }) => composeShareRowMarkup(name, PROFESSION_LETTER[id], share),
  )}</tbody></table></div>${smallNote}</section>`;
}

/** One profession's row: its count, change, share and change of share, toned as written. */
export function composeShareRowMarkup(name: string, letter: string, share: Readonly<ProfessionShare>): Markup {
  const change = share.baseCount === null ? null : share.count - share.baseCount;
  const changeText = change === null ? "—" : `${change > 0 ? "▲ " : change < 0 ? "▼ " : ""}${formatSignedCount(change)}`;
  const points = share.sharePoints;
  // Toned as written: a change that rounds to ±0,00 pp is no rise, whatever its sign.
  const pointsClass = points === null ? "quiet" : pickToneClass(Math.round(points * 100));
  return composeMarkup`<tr data-profession="${letter}"><td><span class="swatch swatch-${letter}"></span> ${name}</td><td class="number">${formatCount(share.count)}</td><td class="number ${pickToneClass(change ?? 0)}">${changeText}</td><td class="number">${share.share === null ? "—" : `${formatFraction(share.share, 1)}%`}</td><td class="number ${pointsClass}">${points === null ? "—" : `${formatSignedFraction(points, 2)} pp`}</td></tr>`;
}

function composeChartMarkup(series: Readonly<ShareSeries>, view: Readonly<ViewState>): Markup {
  const title = composeMarkup`<h2>Udział profesji w czasie <span class="quiet">· ${composeRangeWords(view)}</span></h2>`;
  const start = assertDefined(series.startedAt[0], "a world file holds a snapshot");
  const end = assertDefined(series.startedAt.at(-1), "a world file holds a snapshot");
  const kept = PROFESSIONS.flatMap(({ id, name }, profession) => {
    if (!view.professions.includes(id)) {
      return [];
    }
    // A snapshot that counted nobody has no point (AGENTS.md U7).
    const points = series.startedAt.flatMap((milliseconds, snapshot) => {
      const shares = series.shares[snapshot] ?? null;
      return shares === null ? [] : [{ milliseconds, share: assertDefined(shares[profession], "a share per profession") }];
    });
    return points.length === 0 ? [] : [{ letter: PROFESSION_LETTER[id], name, points }];
  });
  if (kept.length === 0) {
    return composeMarkup`<section class="column column-wide">${title}<p class="quiet">Na tych poziomach nikt nie był liczony w żadnej migawce.</p></section>`;
  }

  // The share axis, and the time axis from the world's first walk to the picked one (AGENTS.md U8)
  const { floor, ceiling, step, lineCount } = calculateValueAxis(kept.flatMap(({ points }) => points.map(({ share }) => share)));
  const calculateY = (share: number) => PLOT_TOP + ((ceiling - share) / (ceiling - floor)) * (PLOT_BOTTOM - PLOT_TOP);
  const span = Math.max(end - start, 1);
  const calculateX = (milliseconds: number) => PLOT_LEFT + ((milliseconds - start) / span) * (PLOT_RIGHT - PLOT_LEFT);
  const grid = Array.from({ length: lineCount }, (_, index) => {
    const share = floor + index * step;
    const y = formatDecimal(calculateY(share), 1);
    const label = `${Number.isInteger(share) ? formatCount(share) : formatFraction(share, 1)}%`;
    return composeMarkup`<line class="chart-grid" x1="${formatInteger(PLOT_LEFT)}" x2="${formatInteger(PLOT_RIGHT)}" y1="${y}" y2="${y}"/><text class="chart-text" x="0" y="${formatDecimal(calculateY(share) + 5, 1)}" font-size="${formatInteger(CHART_TEXT_SIZE)}">${label}</text>`;
  });
  const days = composeMarkup`<text class="chart-text" x="${formatInteger(PLOT_LEFT)}" y="${formatInteger(AXIS_TEXT_TOP)}" font-size="${formatInteger(CHART_TEXT_SIZE)}">${formatShortDay(encodeIsoDay(start))}</text><text class="chart-text" x="${formatInteger(PLOT_RIGHT)}" y="${formatInteger(AXIS_TEXT_TOP)}" font-size="${formatInteger(CHART_TEXT_SIZE)}" text-anchor="end">${formatShortDay(encodeIsoDay(end))}</text>`;

  // Each profession's line, its end, and its name and last share right of the plot, pushed apart
  const ends = kept.map(({ points }) => {
    const last = assertDefined(points.at(-1), "a drawn line has a point");
    return { x: calculateX(last.milliseconds), y: calculateY(last.share), share: last.share };
  });
  const labelHeights = calculateLabelHeights(
    ends.map(({ y }) => y),
    LABEL_SPACING,
    LABEL_TOP,
    LABEL_BOTTOM,
  );
  const lines = kept.map(({ letter, name, points }, index) => {
    const lineEnd = assertDefined(ends[index], "an end per line");
    const labelY = assertDefined(labelHeights[index], "a name per line");
    const polyline = points.map(({ milliseconds, share }) => `${formatDecimal(calculateX(milliseconds), 1)},${formatDecimal(calculateY(share), 1)}`).join(" ");
    return composeMarkup`<g class="share-line-${letter}"><polyline points="${polyline}"/><circle cx="${formatDecimal(lineEnd.x, 1)}" cy="${formatDecimal(lineEnd.y, 1)}" r="3"/><line class="share-leader" x1="${formatDecimal(lineEnd.x, 1)}" y1="${formatDecimal(lineEnd.y, 1)}" x2="${formatInteger(LABEL_LINE_LEFT)}" y2="${formatDecimal(labelY, 1)}"/><rect x="${formatInteger(LABEL_SWATCH_LEFT)}" y="${formatDecimal(labelY - SWATCH_SIZE / 2, 1)}" width="${formatInteger(SWATCH_SIZE)}" height="${formatInteger(SWATCH_SIZE)}"/><text class="share-name" x="${formatInteger(LABEL_LEFT)}" y="${formatDecimal(labelY + 5, 1)}" font-size="${formatInteger(CHART_TEXT_SIZE)}">${name} ${formatFraction(lineEnd.share, 1)}%</text></g>`;
  });

  const who = view.days === null ? "wszystkich postaci" : `graczy ${formatDaysWords(view.days)}`;
  const label = `Udział każdej profesji wśród ${who}, ${composeRangeWords(view)}, od ${formatShortDay(encodeIsoDay(start))} do ${formatShortDay(encodeIsoDay(end))}`;
  return composeMarkup`<section class="column column-wide">${title}<svg class="share-chart" viewBox="0 0 ${formatInteger(CHART_WIDTH)} ${formatInteger(CHART_HEIGHT)}" role="img" aria-label="${label}">${grid}${days}${lines}</svg><p class="small">Udział wśród ${who} ze wszystkich sześciu profesji na tych poziomach, w każdej migawce od ${formatLongDay(encodeIsoDay(start))}.</p></section>`;
}

/**
 * Since the previous snapshot, whatever the comparison (design §4.2), and "około": a character
 * the previous walk missed reads as new (AGENTS.md R6). A snapshot that cannot tell characters
 * apart says so rather than showing 0 (design §3.4).
 */
function composeNewCharactersMarkup(reading: Readonly<WorldProfessionsReading>, view: Readonly<ViewState>): Markup {
  const fresh: Readonly<NewCharacters> = reading.newCharacters;
  const who = view.days === null ? "wszystkich postaci" : `graczy ${formatDaysWords(view.days)}`;
  const note = composeMarkup`<p class="small">Postacie, których nie było w poprzedniej migawce, ${composeRangeWords(view)}. Kreska: udział profesji wśród ${who} na tych poziomach.</p>`;
  const sinceDay = fresh.sinceDay;
  if (sinceDay === null) {
    return composeMarkup`<section class="column"><h2>Nowe postacie</h2>${note}<p class="quiet">To pierwsza migawka tego świata: nie ma poprzedniej, z którą można porównać.</p></section>`;
  }
  const counts = fresh.counts;
  if (counts === null) {
    // Before the first snapshot that tells them, the day it starts is the useful thing to say.
    const firstStatedDay = fresh.firstStatedDay ?? reading.atDay;
    const missing =
      firstStatedDay > reading.atDay
        ? `Dla migawek sprzed ${formatLongDay(firstStatedDay)} nie da się wskazać nowych postaci.`
        : "Dla tej migawki nie da się wskazać nowych postaci.";
    return composeMarkup`<section class="column"><h2>Nowe postacie</h2>${note}<p class="quiet">${missing}</p></section>`;
  }

  // Each kept profession's new characters, on one scale with its share among the counted players
  const sixTotal = counts.reduce((sum, count) => sum + count, 0);
  const rows = PROFESSIONS.flatMap(({ id, name }, index) =>
    view.professions.includes(id)
      ? [
          {
            letter: PROFESSION_LETTER[id],
            name,
            count: assertDefined(counts[index], "a count per profession"),
            share: assertDefined(reading.professions[index], "a share per profession").share,
          },
        ]
      : [],
  );
  const keptTotal = rows.reduce((sum, { count }) => sum + count, 0);
  const title = `Nowe postacie od ${formatLongDay(sinceDay)}: ${keptTotal > 0 ? `około ${formatCount(keptTotal)}` : "żadnej"}`;
  if (keptTotal === 0) {
    return composeMarkup`<section class="column"><h2>${title}</h2>${note}</section>`;
  }
  // The widest bar is the largest share of the new; the mark is the share of the counted on the same scale.
  const widest = Math.max(...rows.map(({ count }) => count)) / sixTotal;
  const bars = rows.map(({ letter, name, count, share }) => {
    const freshShare = count / sixTotal;
    const width = `${formatDecimal((100 * freshShare) / widest, 1)}%`;
    const mark =
      share === null
        ? composeMarkup``
        : composeMarkup`<div class="fresh-mark" style="left: ${formatDecimal(Math.min(100, share / widest), 1)}%"></div>`;
    return composeMarkup`<div class="fresh-row" data-profession="${letter}"><span>${name}</span><div class="fresh-track"><div class="fresh-fill swatch-${letter}" style="width: ${width}"></div>${mark}</div><span class="number">${formatCount(count)} · ${formatInteger(Math.round(100 * freshShare))}%</span></div>`;
  });
  return composeMarkup`<section class="column"><h2>${title}</h2>${note}<div class="fresh">${bars}</div></section>`;
}
