/**
 * What the sticky bar's histogram tells of the level under the hand: how many are counted there
 * and what share of every level that is, the professions standing on it, and its share of each
 * named range it falls in (colossi, titans, the Blood Baths, the mines, the Elites II). A hover
 * writes it straight into the document from what the bar already holds, and recomputes no board
 * (AGENTS.md U15). Asked for by the maintainer on 2026-12-14.
 */

import { formatInteger } from "@/libs/number-text.ts";
import { PROFESSIONS, type ProfessionId } from "@/libs/vocabulary.ts";
import { formatCount, formatFraction } from "@/src/ui/count-text.ts";
import { PROFESSION_LETTER } from "@/src/ui/counted-words.ts";
import { composeMarkup, type Markup } from "@/src/ui/markup.ts";
import { NAMED_RANGE_GROUPS } from "@/src/ui/named-ranges.ts";

/** One level of the histogram, and everything around it that its tooltip reads. */
export type HistogramTip = {
  /** 1 to the length of `counts`. */
  readonly level: number;
  /** Each level's counted players, index 0 for level 1, up to the board's top. */
  readonly counts: readonly number[];
  /** Each level's six professions; `null` where the file sums them by level (`levels.json`). */
  readonly professionCounts: readonly (readonly number[])[] | null;
  /** The professions the bar keeps. */
  readonly professions: readonly ProfessionId[];
  /** Who is counted beyond "postaci": "online ≤ 30 dni", or nothing for everyone. */
  readonly who: string;
};

export function composeHistogramTip(tip: Readonly<HistogramTip>): Markup {
  const heading = composeMarkup`<strong>Poziom ${formatInteger(tip.level)}</strong>`;
  const count = tip.counts[tip.level - 1];
  if (count === undefined) {
    return heading;
  }
  const top = tip.counts.length;
  const sumLevels = (low: number, high: number) => tip.counts.slice(low - 1, high).reduce((sum, levelCount) => sum + levelCount, 0);

  // The level against every level
  const total = sumLevels(1, top);
  const noun = count === 1 ? "postać" : "postaci";
  const share = total > 0 ? ` · ${formatFraction((100 * count) / total, 1)}% wszystkich poziomów` : "";
  const counted = composeMarkup`<div>${formatCount(count)} ${noun}${tip.who === "" ? "" : ` ${tip.who}`}${share}</div>`;

  // The professions on the level, each a share of all six (AGENTS.md U10)
  const atLevel = tip.professionCounts?.[tip.level - 1] ?? null;
  const professions =
    atLevel === null
      ? composeMarkup`<div class="quiet">Profesje poziomu: w zakładce świata.</div>`
      : composeProfessionRowsMarkup(atLevel, tip.professions);

  // Each named range the level falls in, an open one cut to the top, and the level's share of it
  const groups = NAMED_RANGE_GROUPS.flatMap(({ label, ranges }) => {
    const rows = ranges.flatMap(({ name, from, to }) => {
      const high = Math.min(to ?? top, top);
      if (tip.level < from) {
        return [];
      }
      if (tip.level > high) {
        return [];
      }
      const inRange = sumLevels(from, high);
      const rangeShare = inRange > 0 ? `${formatFraction((100 * count) / inRange, 1)}%` : "—";
      return [
        composeMarkup`<div class="tip-range"><span>${name} <span class="quiet">${to === null ? `${formatInteger(from)}+` : `${formatInteger(from)}–${formatInteger(to)}`}</span></span><span class="number">${rangeShare}</span><span class="number quiet">z ${formatCount(inRange)}</span></div>`,
      ];
    });
    return rows.length === 0 ? [] : [composeMarkup`<div class="tip-group quiet">${label}</div>${rows}`];
  });
  const ranges = groups.length === 0 ? composeMarkup`` : composeMarkup`<div class="tip-total">${groups}</div>`;
  return composeMarkup`${heading}${counted}${professions}${ranges}`;
}

function composeProfessionRowsMarkup(atLevel: readonly number[], kept: readonly ProfessionId[]): Markup {
  const six = atLevel.reduce((sum, count) => sum + count, 0);
  // The most numerous first, as a bar's tooltip on Poziomy; a tie keeps the game's order
  const rows = PROFESSIONS.flatMap(({ id, name }, index) => {
    if (!kept.includes(id)) {
      return [];
    }
    const count = atLevel[index] ?? null;
    if (count === null) {
      return [];
    }
    return [{ id, name, count }];
  })
    .sort((left, right) => right.count - left.count)
    .map(({ id, name, count }) => {
      // Nobody on the level: zero players, and no share to speak of (AGENTS.md U6)
      const share = six > 0 ? `${formatFraction((100 * count) / six, 1)}%` : "—";
      return composeMarkup`<div class="tip-row"><span class="swatch swatch-${PROFESSION_LETTER[id]}"></span><span>${name}</span><span class="number">${formatCount(count)}</span><span class="number quiet">${share}</span></div>`;
    });
  return composeMarkup`${rows}`;
}
