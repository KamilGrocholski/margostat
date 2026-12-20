/**
 * "Świat → Poziomy" drawn (design §3.1): the named ranges to pick from, "Otchłań", the range against
 * the comparison and the first snapshot, its levels as bars, the professions of the range or of
 * one level, and every named range in one table. The behaviour is the board's `renderVals`
 * (`design/2026-12-13-redesign/Swiat-poziomy.dc.html`), without its table of professions level by
 * level, dropped by the maintainer on 2026-12-14 as too long. The level the board focuses and
 * "Otchłań"'s level are the board's own, not the address's, as the mockup keeps them.
 */

import { formatDecimal, formatInteger } from "@/lib/number-text.ts";
import { LEVEL_BAR_GAP, type LevelBarGap } from "@/web/fold-level-bar.ts";
import {
  ABYSS_LEVEL_DEFAULT,
  calculateAbyssRange,
  WORLD_LEVELS_BOARD,
  type WorldLevelsBoard,
  type WorldLevelsReading,
} from "@/web/fold-world-levels.ts";
import type { ViewState } from "@/web/view-state.ts";
import { composeBoardTitle, composeStandInBoard, type BoardMarkup } from "@/web/board-status.ts";
import { formatCount, formatFraction, formatShortDay, formatSignedCount, formatSignedFraction, pickToneClass } from "@/web/count-text.ts";
import { composeCountedWords, PROFESSION_LETTER } from "@/web/counted-words.ts";
import { composeMarkup, type Markup } from "@/web/markup.ts";
import { NAMED_RANGE_GROUPS, type NamedRange, type NamedRangeGroup } from "@/web/named-ranges.ts";
import { composeProfessionRankingsMarkup } from "@/web/profession-bars.ts";
import { formatLongDay } from "@/web/sticky-bar.ts";

/** What the board keeps of its own between frames. */
export type LevelsBoardState = {
  /** The level whose professions the board shows; `null` for the whole range. */
  readonly focus: number | null;
  /** The level "Otchłań"'s opponents are worked out for. */
  readonly abyssLevel: number;
};

export const LEVELS_BOARD_STATE_DEFAULT: LevelsBoardState = { focus: null, abyssLevel: ABYSS_LEVEL_DEFAULT };

export const LEVELS_BOARD_INTENT = { focus: "focus", abyss: "abyss" } as const;

export type LevelsBoardIntent =
  | { readonly kind: typeof LEVELS_BOARD_INTENT.focus; readonly level: number | null }
  | { readonly kind: typeof LEVELS_BOARD_INTENT.abyss; readonly level: number };

/** Every named range, in the order the table draws them, as core takes them. */
/** A named range asked of the fold, carrying the group its table stands in. */
export type NamedRangeAsked = NamedRange & { readonly group: NamedRangeGroup };

export const NAMED_RANGES_ASKED: readonly NamedRangeAsked[] = NAMED_RANGE_GROUPS.flatMap((group) => group.ranges.map((range) => ({ ...range, group })));

const GAP_WORDS: Readonly<Record<LevelBarGap, string>> = {
  [LEVEL_BAR_GAP.daysBetweenPresets]:
    "Poziomy świata liczą tylko graczy online dziś, ≤ 7 dni, ≤ 30 dni albo wszystkich: wybierz jedną z tych wartości w „Ostatnio online”.",
  [LEVEL_BAR_GAP.notTrackedYet]: "Z tego dnia nie ma jeszcze migawki tego świata.",
  [LEVEL_BAR_GAP.filesOutOfStep]: "Pliki strony są właśnie aktualizowane; odśwież stronę za chwilę.",
};

// The sparkline's viewBox, as the mockup's.
const SPARK_WIDTH = 200;
const SPARK_HEIGHT = 48;
const SPARK_FLOOR = 44;
const SPARK_SPAN = 40;

export function applyLevelsBoardIntent(state: Readonly<LevelsBoardState>, intent: Readonly<LevelsBoardIntent>): LevelsBoardState {
  switch (intent.kind) {
    case LEVELS_BOARD_INTENT.focus: {
      // A second press on the focused level lets it go, as the mockup's `pick` does.
      return { ...state, focus: intent.level === state.focus ? null : intent.level };
    }
    case LEVELS_BOARD_INTENT.abyss: {
      return { ...state, abyssLevel: intent.level };
    }
  }
}

export function composeWorldLevelsMarkup(board: Readonly<WorldLevelsBoard<NamedRangeAsked>>, view: Readonly<ViewState>, state: Readonly<LevelsBoardState>): BoardMarkup {
  switch (board.kind) {
    case WORLD_LEVELS_BOARD.gap: {
      return composeStandInBoard(view, composeMarkup`<p class="undrawn">${GAP_WORDS[board.gap]}</p>`);
    }
    case WORLD_LEVELS_BOARD.drawn: {
      const reading = board.reading;
      const period =
        reading.comparison === null
          ? `migawka z ${formatLongDay(reading.atDay)}, bez porównania`
          : `${formatLongDay(reading.atDay)} wobec ${formatLongDay(reading.comparison.day)}`;
      return {
        title: composeBoardTitle(view),
        line: `${composeCountedWords(view)}, poziom po poziomie · ${period}`,
        body: composeMarkup`${composeChipsMarkup(reading, state)}${composeTilesMarkup(reading)}${composeBarsMarkup(reading, view, state)}${composeProfessionsMarkup(reading, view)}${composeRangeTablesMarkup(reading)}`,
      };
    }
  }
}

function formatRangeText(from: number, to: number | null): string {
  return to === null ? `${formatInteger(from)}+` : `${formatInteger(from)}–${formatInteger(to)}`;
}

function composeRangeButtonAttributes(from: number, to: number | null): Markup {
  return composeMarkup`data-range-from="${formatInteger(from)}" data-range-to="${to === null ? "" : formatInteger(to)}"`;
}

/** "▲ +1 234 · +5,2%", a change and its percentage of what it is against, which may be nobody. */
function formatChangeText(change: number, against: number): string {
  const arrow = change > 0 ? "▲ " : change < 0 ? "▼ " : "";
  const percent = against > 0 ? ` · ${change >= 0 ? "+" : "−"}${formatFraction(Math.abs((100 * change) / against), 1)}%` : "";
  return `${arrow}${formatSignedCount(change)}${percent}`;
}

function composeChipsMarkup(reading: Readonly<WorldLevelsReading<NamedRangeAsked>>, state: Readonly<LevelsBoardState>): Markup {
  const groups = NAMED_RANGE_GROUPS.map(
    ({ label, ranges }) =>
      composeMarkup`<div class="chips" role="group" aria-label="${label}"><span class="quiet">${label}</span>${ranges.map(({ name, from, to }) => {
        const isOn = from === reading.from ? Math.min(to ?? reading.top, reading.top) === reading.to : false;
        return composeMarkup`<button class="chip" type="button" ${composeRangeButtonAttributes(from, to)} aria-pressed="${isOn ? "true" : "false"}">${name} <span class="quiet">${formatRangeText(from, to)}</span></button>`;
      })}</div>`,
  );
  // "Otchłań": the upper side is the game's rule, the lower side our derivation from it, and the board says so.
  const abyss = calculateAbyssRange(state.abyssLevel);
  const abyssText = `Przeciwnicy możliwi dla poziomu ${formatInteger(state.abyssLevel)}: ${formatInteger(abyss.from)}–${abyss.isOpen ? "300+" : formatInteger(abyss.to)}`;
  return composeMarkup`<section class="part"><h2>Gotowe przedziały <span class="quiet">· ustawiają poziomy na całej stronie</span></h2>${groups}<div class="chips"><span class="quiet">Otchłań</span><label class="stacked">Twój poziom<input class="level" type="text" inputmode="numeric" autocomplete="off" data-abyss value="${formatInteger(state.abyssLevel)}"></label><button class="chip" type="button" data-abyss-range ${composeRangeButtonAttributes(abyss.from, abyss.to)}>${abyssText}</button></div><p class="small">Otchłań: górna granica według pomocy gry (do 110% poziomu, od 5 do 15 poziomów, powyżej 300 liczy się jak 300); dolną wyliczamy sami z tej samej zasady.</p></section>`;
}

function composeTilesMarkup(reading: Readonly<WorldLevelsReading<NamedRangeAsked>>): Markup {
  const { count, comparison, firstCount, series } = reading;
  const change =
    comparison === null
      ? composeMarkup`<span class="quiet">bez porównania</span>`
      : composeMarkup`<span class="${pickToneClass(count - comparison.count)}">${formatChangeText(count - comparison.count, comparison.count)} od ${formatLongDay(comparison.day)}</span>`;
  const low = Math.min(...series);
  const high = Math.max(...series);
  const points = series
    .map((value, index) => {
      const x = series.length > 1 ? (index * SPARK_WIDTH) / (series.length - 1) : SPARK_WIDTH / 2;
      const y = SPARK_FLOOR - ((value - low) / (high - low || 1)) * SPARK_SPAN;
      return `${formatDecimal(x, 1)},${formatDecimal(y, 1)}`;
    })
    .join(" ");
  return composeMarkup`<div class="summary part"><div class="stacked"><span>W przedziale ${formatRangeText(reading.from, reading.to)}</span><strong>${formatCount(count)}</strong>${change}</div><div class="stacked"><span>Od ${formatLongDay(reading.firstDay)}</span><strong>${formatCount(firstCount)}</strong><span class="${pickToneClass(count - firstCount)}">${formatChangeText(count - firstCount, firstCount)}</span></div><div class="stacked"><span>Przedział w ${formatInteger(series.length)} migawkach</span><svg class="spark" viewBox="0 0 ${formatInteger(SPARK_WIDTH)} ${formatInteger(SPARK_HEIGHT)}" preserveAspectRatio="none" aria-hidden="true"><polyline points="${points}"/></svg></div></div>`;
}

/** Each level a bar in the kept professions' colours, at the picked snapshot, with the comparison as a mark. */
function composeBarsMarkup(reading: Readonly<WorldLevelsReading<NamedRangeAsked>>, view: Readonly<ViewState>, state: Readonly<LevelsBoardState>): Markup {
  const highest = Math.max(1, ...reading.levels.map(({ total, baseTotal }) => Math.max(total, baseTotal ?? 0)));
  const bars = reading.levels.map(({ level, total, baseTotal, professions }) => {
    const kept = professions.filter(({ id }) => view.professions.includes(id)).map(({ id, name, count, baseCount }) => ({ letter: PROFESSION_LETTER[id], name, now: count, before: baseCount }));
    const parts = kept.map(({ letter, now }) =>
      now === 0 ? composeMarkup`` : composeMarkup`<div class="swatch-${letter}" style="flex-grow: ${formatInteger(now)}"></div>`,
    );
    const mark =
      baseTotal === null
        ? composeMarkup``
        : composeMarkup`<div class="level-bar-base" style="bottom: ${formatDecimal((100 * baseTotal) / highest, 1)}%"></div>`;
    // The tooltip: each kept profession someone stood on, the most first, its share of the level and its change
    const tipRows = kept
      .filter(({ now, before }) => now > 0 || (before ?? 0) > 0)
      .sort((left, right) => right.now - left.now)
      .map(({ letter, name, now, before }) => {
        const share = total > 0 ? `${formatFraction((100 * now) / total, 1)}%` : "—";
        const change = before === null ? composeMarkup`` : composeMarkup`<span class="${pickToneClass(now - before)}">${formatSignedCount(now - before)}</span>`;
        return composeMarkup`<div class="tip-row"><span class="swatch swatch-${letter}"></span><span>${name}</span><span class="number">${formatCount(now)}</span><span class="number quiet">${share}</span>${change}</div>`;
      });
    const tipTotal =
      baseTotal === null
        ? composeMarkup`Razem: ${formatCount(total)}`
        : composeMarkup`Razem: ${formatCount(total)} · <span class="${pickToneClass(total - baseTotal)}">${formatSignedCount(total - baseTotal)}</span>`;
    const tipWhen = reading.comparison === null ? formatLongDay(reading.atDay) : `${formatLongDay(reading.atDay)} · zmiana od ${formatLongDay(reading.comparison.day)}`;
    const tip = composeMarkup`<div class="tip-content"><strong>Poziom ${formatInteger(level)}</strong><div class="quiet">${tipWhen}</div>${tipRows}<div class="tip-total">${tipTotal}</div></div>`;
    return composeMarkup`<div class="level-bar" data-tip data-level-focus="${formatInteger(level)}" aria-pressed="${state.focus === level ? "true" : "false"}" aria-label="Poziom ${formatInteger(level)}: ${formatCount(total)}"><div class="level-bar-fill" style="height: ${formatDecimal((100 * total) / highest, 1)}%">${parts}</div>${mark}${tip}</div>`;
  });
  const baseWords = reading.comparison === null ? "" : `, kreska: ${formatLongDay(reading.comparison.day)}`;
  return composeMarkup`<section class="part"><h2>Poziom po poziomie w przedziale <span class="quiet">· słupek: ${formatLongDay(reading.atDay)} w kolorach profesji${baseWords}</span></h2><div class="level-bars">${bars}</div><div class="ticks-row small"><span>${formatInteger(reading.from)}</span><span>najwięcej na poziomie ${formatInteger(reading.peakLevel)}</span><span>${formatInteger(reading.to)}</span></div></section>`;
}

function composeProfessionsMarkup(reading: Readonly<WorldLevelsReading<NamedRangeAsked>>, view: Readonly<ViewState>): Markup {
  const sixCount = reading.professions.reduce((sum, { count }) => sum + count, 0);
  const what =
    reading.focus === null
      ? `przedział ${formatRangeText(reading.from, reading.to)} (${formatCount(sixCount)} graczy)`
      : `poziom ${formatInteger(reading.focus)} (${formatCount(sixCount)} graczy)`;
  const back =
    reading.focus === null
      ? composeMarkup``
      : composeMarkup`<button class="chip" type="button" data-level-focus="">← cały przedział ${formatRangeText(reading.from, reading.to)}</button>`;
  const small = reading.isSmall
    ? composeMarkup`<p class="small suspect">Tylko ${formatCount(sixCount)} graczy: każda zmiana udziału to kilka osób, nie trend.</p>`
    : composeMarkup``;
  const mark = reading.comparison === null ? "" : ` Kreska: udział ${formatLongDay(reading.comparison.day)}.`;
  return composeMarkup`<section class="part"><h2>Profesje: ${what}</h2>${back}<p class="small">Udział ze wszystkich sześciu profesji.${mark}</p>${composeProfessionRankingsMarkup(reading.professions, view.professions)}${small}</section>`;
}

function composeRangeTablesMarkup(reading: Readonly<WorldLevelsReading<NamedRangeAsked>>): Markup {
  const since = formatShortDay(reading.firstDay);
  const tables = NAMED_RANGE_GROUPS.map((group) => {
    const { label } = group;
    const rows = reading.ranges.filter(({ range }) => range.group === group).map((counts) => {
      const { name, from, to } = counts.range;
      const isOn = from === reading.from ? Math.min(to ?? reading.top, reading.top) === reading.to : false;
      const change =
        counts.baseCount === null
          ? composeMarkup`<td class="number quiet">—</td>`
          : composeMarkup`<td class="number ${pickToneClass(counts.count - counts.baseCount)}">${formatChangeText(counts.count - counts.baseCount, counts.baseCount)}</td>`;
      const first =
        counts.firstCount > 0
          ? composeMarkup`<td class="number ${pickToneClass(counts.count - counts.firstCount)}">${formatSignedFraction((100 * (counts.count - counts.firstCount)) / counts.firstCount, 1)}%</td>`
          : composeMarkup`<td class="number quiet">—</td>`;
      return composeMarkup`<tr aria-selected="${isOn ? "true" : "false"}"><td><button class="link" type="button" ${composeRangeButtonAttributes(from, to)}>${name}</button></td><td class="number">${formatRangeText(from, to)}</td><td class="number">${formatCount(counts.count)}</td>${change}${first}</tr>`;
    });
    return composeMarkup`<div class="column table-scroll"><table class="ranking"><thead><tr><th>${label}</th><th class="number">${group.ranges.every(({ hasMapLimit }) => hasMapLimit) ? "Mapa" : "Przedział"}</th><th class="number">Gracze</th><th class="number">Zmiana</th><th class="number">Od ${since}</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  });
  const against = reading.comparison === null ? "" : `${formatLongDay(reading.atDay)} wobec ${formatLongDay(reading.comparison.day)} i `;
  return composeMarkup`<section class="part"><h2>Wszystkie przedziały naraz <span class="quiet">· ${against}od ${formatLongDay(reading.firstDay)}</span></h2><div class="range-tables">${tables}</div></section>`;
}
