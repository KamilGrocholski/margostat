/**
 * "Świat → Poziomy" drawn (design §3.1): the named ranges to pick from, "Otchłań", the range against
 * the comparison and the first snapshot, its levels as bars and as a table by count or by change,
 * the professions of the range or of one level, and every named range in one table. The behaviour
 * is the board's `renderVals` (`design/2026-12-13-redesign/Swiat-poziomy.dc.html`). The level the
 * board focuses, what the table's cells show and "Otchłań"'s level are the board's own, not the
 * address's, as the mockup keeps them.
 */

import { assert, assertDefined } from "@/libs/assert.ts";
import { formatDecimal, formatInteger } from "@/libs/number-text.ts";
import { PROFESSIONS } from "@/libs/vocabulary.ts";
import { LEVEL_BAR_GAP, type LevelBarGap } from "@/src/core/fold-level-bar.ts";
import {
  ABYSS_LEVEL_DEFAULT,
  calculateAbyssRange,
  WORLD_LEVELS_BOARD,
  type AskedRange,
  type WorldLevelsBoard,
  type WorldLevelsReading,
} from "@/src/core/fold-world-levels.ts";
import type { ViewState } from "@/src/core/view-state.ts";
import { composeBoardHeadingMarkup } from "@/src/ui/board-status.ts";
import { formatCount, formatFraction, formatShortDay, formatSignedCount, formatSignedFraction, pickToneClass } from "@/src/ui/count-text.ts";
import { composeCountedWords, PROFESSION_LETTER } from "@/src/ui/counted-words.ts";
import { composeMarkup, type Markup } from "@/src/ui/markup.ts";
import { NAMED_RANGE_GROUPS } from "@/src/ui/named-ranges.ts";
import { formatLongDay } from "@/src/ui/sticky-bar.ts";
import { composeShareRowMarkup } from "@/src/ui/world-professions-board.ts";

export const LEVEL_CELLS = { count: "count", change: "change" } as const;

export type LevelCells = (typeof LEVEL_CELLS)[keyof typeof LEVEL_CELLS];

/** What the board keeps of its own between frames. */
export type LevelsBoardState = {
  /** The level whose professions the board shows; `null` for the whole range. */
  readonly focus: number | null;
  readonly cells: LevelCells;
  /** The level "Otchłań"'s opponents are worked out for. */
  readonly abyssLevel: number;
};

export const LEVELS_BOARD_STATE_DEFAULT: LevelsBoardState = { focus: null, cells: LEVEL_CELLS.count, abyssLevel: ABYSS_LEVEL_DEFAULT };

export const LEVELS_BOARD_INTENT = { focus: "focus", cells: "cells", abyss: "abyss" } as const;

export type LevelsBoardIntent =
  | { readonly kind: typeof LEVELS_BOARD_INTENT.focus; readonly level: number | null }
  | { readonly kind: typeof LEVELS_BOARD_INTENT.cells; readonly cells: LevelCells }
  | { readonly kind: typeof LEVELS_BOARD_INTENT.abyss; readonly level: number };

/** Every named range, in the order the table draws them, as core takes them. */
export const NAMED_RANGES_ASKED: readonly AskedRange[] = NAMED_RANGE_GROUPS.flatMap(({ ranges }) => ranges.map(({ from, to }) => ({ from, to })));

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
    case LEVELS_BOARD_INTENT.cells: {
      return { ...state, cells: intent.cells };
    }
    case LEVELS_BOARD_INTENT.abyss: {
      return { ...state, abyssLevel: intent.level };
    }
  }
}

export function composeWorldLevelsMarkup(board: Readonly<WorldLevelsBoard>, view: Readonly<ViewState>, state: Readonly<LevelsBoardState>): Markup {
  const heading = composeBoardHeadingMarkup(view);
  switch (board.kind) {
    case WORLD_LEVELS_BOARD.gap: {
      return composeMarkup`${heading}<p class="undrawn">${GAP_WORDS[board.gap]}</p>`;
    }
    case WORLD_LEVELS_BOARD.drawn: {
      const reading = board.reading;
      const period =
        reading.baseDay === null
          ? `migawka z ${formatLongDay(reading.atDay)}, bez porównania`
          : `${formatLongDay(reading.atDay)} wobec ${formatLongDay(reading.baseDay)}`;
      return composeMarkup`${heading}<p class="small">${composeCountedWords(view)}, poziom po poziomie · ${period}</p>${composeChipsMarkup(reading, state)}${composeTilesMarkup(reading)}${composeBarsMarkup(reading, view, state)}${composeProfessionsMarkup(reading, view)}${composeLevelTableMarkup(reading, view, state)}${composeRangeTablesMarkup(reading)}`;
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

function composeChipsMarkup(reading: Readonly<WorldLevelsReading>, state: Readonly<LevelsBoardState>): Markup {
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
  return composeMarkup`<section class="part"><h2>Gotowe przedziały <span class="quiet">· kliknij, żeby ustawić poziomy na całej stronie</span></h2>${groups}<div class="chips"><span class="quiet">Otchłań</span><label class="stacked">Twój poziom<input class="level" type="text" inputmode="numeric" autocomplete="off" data-abyss value="${formatInteger(state.abyssLevel)}"></label><button class="chip" type="button" data-abyss-range ${composeRangeButtonAttributes(abyss.from, abyss.to)}>${abyssText}</button></div><p class="small">Otchłań: górna granica według pomocy gry (do 110% poziomu, od 5 do 15 poziomów, powyżej 300 liczy się jak 300); dolną wyliczamy sami z tej samej zasady.</p></section>`;
}

function composeTilesMarkup(reading: Readonly<WorldLevelsReading>): Markup {
  const { count, baseCount, firstCount, baseDay, series } = reading;
  const change =
    baseCount === null
      ? composeMarkup`<span class="quiet">bez porównania</span>`
      : composeMarkup`<span class="${pickToneClass(count - baseCount)}">${formatChangeText(count - baseCount, baseCount)} od ${formatLongDay(assertDefined(baseDay, "a compared count has its day"))}</span>`;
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
function composeBarsMarkup(reading: Readonly<WorldLevelsReading>, view: Readonly<ViewState>, state: Readonly<LevelsBoardState>): Markup {
  const kept = PROFESSIONS.flatMap(({ id }, index) => (view.professions.includes(id) ? [{ letter: PROFESSION_LETTER[id], index }] : []));
  const sumKept = (counts: readonly number[]) => kept.reduce((sum, { index }) => sum + assertDefined(counts[index], "a count per profession"), 0);
  const highest = Math.max(1, ...reading.levels.map(({ counts, baseCounts }) => Math.max(sumKept(counts), baseCounts === null ? 0 : sumKept(baseCounts))));
  const bars = reading.levels.map(({ level, counts, baseCounts }) => {
    const total = sumKept(counts);
    const parts = kept.map(({ letter, index }) => {
      const count = assertDefined(counts[index], "a count per profession");
      return count === 0 ? composeMarkup`` : composeMarkup`<div class="swatch-${letter}" style="flex-grow: ${formatInteger(count)}"></div>`;
    });
    const mark =
      baseCounts === null
        ? composeMarkup``
        : composeMarkup`<div class="level-bar-base" style="bottom: ${formatDecimal((100 * sumKept(baseCounts)) / highest, 1)}%"></div>`;
    // The tooltip: each kept profession someone stood on, the most first, its share of the level and its change
    const tipRows = kept
      .map(({ letter, index }) => ({
        letter,
        name: assertDefined(PROFESSIONS[index], "a profession per index").name,
        now: assertDefined(counts[index], "a count per profession"),
        before: baseCounts === null ? null : assertDefined(baseCounts[index], "a compared count per profession"),
      }))
      .filter(({ now, before }) => now > 0 || (before ?? 0) > 0)
      .sort((left, right) => right.now - left.now)
      .map(({ letter, name, now, before }) => {
        const share = total > 0 ? `${formatFraction((100 * now) / total, 1)}%` : "—";
        const change = before === null ? composeMarkup`` : composeMarkup`<span class="${pickToneClass(now - before)}">${formatSignedCount(now - before)}</span>`;
        return composeMarkup`<div class="tip-row"><span class="swatch swatch-${letter}"></span><span>${name}</span><span class="number">${formatCount(now)}</span><span class="number quiet">${share}</span>${change}</div>`;
      });
    const baseTotal = baseCounts === null ? null : sumKept(baseCounts);
    const tipTotal =
      baseTotal === null
        ? composeMarkup`Razem: ${formatCount(total)}`
        : composeMarkup`Razem: ${formatCount(total)} · <span class="${pickToneClass(total - baseTotal)}">${formatSignedCount(total - baseTotal)}</span>`;
    const tipWhen = reading.baseDay === null ? formatLongDay(reading.atDay) : `${formatLongDay(reading.atDay)} · zmiana od ${formatLongDay(reading.baseDay)}`;
    const tip = composeMarkup`<div class="tip-content"><strong>Poziom ${formatInteger(level)}</strong><div class="quiet">${tipWhen}</div>${tipRows}<div class="tip-total">${tipTotal}</div></div>`;
    return composeMarkup`<div class="level-bar" data-tip data-level-focus="${formatInteger(level)}" aria-pressed="${state.focus === level ? "true" : "false"}" aria-label="Poziom ${formatInteger(level)}: ${formatCount(total)}"><div class="level-bar-fill" style="height: ${formatDecimal((100 * total) / highest, 1)}%">${parts}</div>${mark}${tip}</div>`;
  });
  const baseWords = reading.baseDay === null ? "" : `, kreska: ${formatLongDay(reading.baseDay)}`;
  return composeMarkup`<section class="part"><h2>Poziom po poziomie w przedziale <span class="quiet">· słupek: ${formatLongDay(reading.atDay)} w kolorach profesji${baseWords}</span></h2><div class="level-bars">${bars}</div><div class="ticks-row small"><span>${formatInteger(reading.from)}</span><span>najwięcej na poziomie ${formatInteger(reading.peakLevel)}</span><span>${formatInteger(reading.to)}</span></div></section>`;
}

function composeProfessionsMarkup(reading: Readonly<WorldLevelsReading>, view: Readonly<ViewState>): Markup {
  const sixCount = reading.professions.reduce((sum, { count }) => sum + count, 0);
  const what =
    reading.focus === null
      ? `przedział ${formatRangeText(reading.from, reading.to)} (${formatCount(sixCount)} graczy)`
      : `poziom ${formatInteger(reading.focus)} (${formatCount(sixCount)} graczy)`;
  const back =
    reading.focus === null
      ? composeMarkup``
      : composeMarkup`<button class="chip" type="button" data-level-focus="">← cały przedział ${formatRangeText(reading.from, reading.to)}</button>`;
  const rows = PROFESSIONS.flatMap(({ id, name }, index) =>
    view.professions.includes(id) ? [{ id, name, share: assertDefined(reading.professions[index], "a share per profession") }] : [],
  ).sort((left, right) => (right.share.sharePoints ?? -Infinity) - (left.share.sharePoints ?? -Infinity));
  const small = reading.isSmall
    ? composeMarkup`<p class="small suspect">Tylko ${formatCount(sixCount)} graczy: każda zmiana udziału to kilka osób, nie trend.</p>`
    : composeMarkup``;
  return composeMarkup`<section class="part"><h2>Profesje: ${what}</h2>${back}<div class="table-scroll"><table class="ranking"><thead><tr><th>Profesja</th><th class="number">Gracze</th><th class="number">Zmiana</th><th class="number">Udział</th><th class="number">Udział, zmiana</th></tr></thead><tbody>${rows.map(
    ({ id, name, share }) => composeShareRowMarkup(name, PROFESSION_LETTER[id], share),
  )}</tbody></table></div>${small}</section>`;
}

function composeLevelTableMarkup(reading: Readonly<WorldLevelsReading>, view: Readonly<ViewState>, state: Readonly<LevelsBoardState>): Markup {
  const kept = PROFESSIONS.flatMap(({ id, name }, index) => (view.professions.includes(id) ? [{ letter: PROFESSION_LETTER[id], name, index }] : []));
  const isChange = state.cells === LEVEL_CELLS.change ? reading.baseDay !== null : false;
  const pickKept = (counts: readonly number[]) => kept.map(({ index }) => assertDefined(counts[index], "a count per profession"));
  const sum = (counts: readonly number[]) => counts.reduce((total, count) => total + count, 0);

  // A row per level someone stood on in either snapshot; the rest are counted in the note
  const rows = reading.levels.flatMap(({ level, counts, baseCounts }) => {
    const now = pickKept(counts);
    const before = baseCounts === null ? null : pickKept(baseCounts);
    if (sum(now) === 0) {
      if (before === null) {
        return [];
      }
      if (sum(before) === 0) {
        return [];
      }
    }
    const most = Math.max(...now);
    const cells = now.map((count, index) => {
      if (isChange) {
        const change = count - assertDefined(before?.[index], "a compared count per profession");
        return change === 0 ? composeMarkup`<td class="number quiet">·</td>` : composeMarkup`<td class="number ${pickToneClass(change)}">${formatSignedCount(change)}</td>`;
      }
      if (count === 0) {
        return composeMarkup`<td class="number quiet">·</td>`;
      }
      return count === most ? composeMarkup`<td class="number"><strong>${formatCount(count)}</strong></td>` : composeMarkup`<td class="number">${formatCount(count)}</td>`;
    });
    const total = isChange
      ? composeMarkup`<td class="number ${pickToneClass(sum(now) - sum(before ?? []))}">${formatSignedCount(sum(now) - sum(before ?? []))}</td>`
      : composeMarkup`<td class="number">${formatCount(sum(now))}</td>`;
    return [
      composeMarkup`<tr class="level-row" data-level-focus="${formatInteger(level)}" aria-selected="${reading.focus === level ? "true" : "false"}"><td class="number">${formatInteger(level)}</td>${total}${cells}</tr>`,
    ];
  });
  const empty = reading.levels.length - rows.length;

  // The range summed, by count or by change
  const rangeNow = kept.map(({ index }) => sum(reading.levels.map(({ counts }) => assertDefined(counts[index], "a count per profession"))));
  const rangeBefore =
    reading.baseDay === null
      ? null
      : kept.map(({ index }) => sum(reading.levels.map(({ baseCounts }) => assertDefined(baseCounts?.[index], "a compared count per profession"))));
  const footCells = rangeNow.map((count, index) => {
    if (isChange) {
      const change = count - assertDefined(rangeBefore?.[index], "a compared sum per profession");
      return composeMarkup`<td class="number ${pickToneClass(change)}">${formatSignedCount(change)}</td>`;
    }
    return composeMarkup`<td class="number">${formatCount(count)}</td>`;
  });
  const footTotal = isChange
    ? composeMarkup`<td class="number ${pickToneClass(sum(rangeNow) - sum(rangeBefore ?? []))}">${formatSignedCount(sum(rangeNow) - sum(rangeBefore ?? []))}</td>`
    : composeMarkup`<td class="number">${formatCount(sum(rangeNow))}</td>`;

  const toggle =
    reading.baseDay === null
      ? composeMarkup``
      : composeMarkup`<div class="chips" role="group" aria-label="Co pokazać w komórkach"><button class="chip" type="button" data-level-cells="${LEVEL_CELLS.count}" aria-pressed="${isChange ? "false" : "true"}">Liczby ${formatShortDay(reading.atDay)}</button><button class="chip" type="button" data-level-cells="${LEVEL_CELLS.change}" aria-pressed="${isChange ? "true" : "false"}">Zmiana od ${formatShortDay(reading.baseDay)}</button></div>`;
  const what = isChange
    ? `Zmiana liczby graczy od ${formatLongDay(assertDefined(reading.baseDay, "a change has its comparison"))}, poziom po poziomie.`
    : "Pogrubiona: najliczniejsza profesja na poziomie.";
  const emptyWords = empty > 0 ? ` ${formatLevelCount(empty)} bez graczy w obu migawkach — pominięte.` : "";
  return composeMarkup`<section class="part"><h2>Profesje poziom po poziomie <span class="quiet">· kliknij poziom, żeby zobaczyć jego profesje wyżej</span></h2>${toggle}<div class="table-scroll"><table class="ranking"><thead><tr><th class="number">Poziom</th><th class="number">Razem</th>${kept.map(
    ({ letter, name }) => composeMarkup`<th class="number"><span class="swatch swatch-${letter}"></span> ${name}</th>`,
  )}</tr></thead><tbody>${rows}</tbody><tfoot><tr><td class="number">${formatRangeText(reading.from, reading.to)}</td>${footTotal}${footCells}</tr></tfoot></table></div><p class="small">${what}${emptyWords}</p></section>`;
}

/** A count of levels with the noun in its Polish plural: one, two to four but not twelve to fourteen, and the rest. */
export function formatLevelCount(count: number): string {
  assert(count >= 1, "a count of levels left out is some");
  const lastDigit = count % 10;
  const lastTwoDigits = count % 100;
  if (count === 1) {
    return "1 poziom";
  }
  if (lastDigit >= 2) {
    if (lastDigit <= 4) {
      if (lastTwoDigits < 12) {
        return `${formatCount(count)} poziomy`;
      }
      if (lastTwoDigits > 14) {
        return `${formatCount(count)} poziomy`;
      }
    }
  }
  return `${formatCount(count)} poziomów`;
}

function composeRangeTablesMarkup(reading: Readonly<WorldLevelsReading>): Markup {
  assert(reading.ranges.length === NAMED_RANGES_ASKED.length, "a count per named range");
  const since = formatShortDay(reading.firstDay);
  let next = 0;
  const tables = NAMED_RANGE_GROUPS.map(({ label, ranges }) => {
    const rows = ranges.map(({ name, from, to }) => {
      const counts = assertDefined(reading.ranges[next], "a count per named range");
      next += 1;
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
    return composeMarkup`<div class="column table-scroll"><table class="ranking"><thead><tr><th>${label}</th><th class="number">Mapa</th><th class="number">Gracze</th><th class="number">Zmiana</th><th class="number">Od ${since}</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  });
  const against = reading.baseDay === null ? "" : `${formatLongDay(reading.atDay)} wobec ${formatLongDay(reading.baseDay)} i `;
  return composeMarkup`<section class="part"><h2>Wszystkie przedziały naraz <span class="quiet">· ${against}od ${formatLongDay(reading.firstDay)}</span></h2><div class="columns">${tables}</div></section>`;
}
