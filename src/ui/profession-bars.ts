/**
 * The professions as a short ranking of bars, the most numerous on top: each kept profession's
 * share of all six (AGENTS.md U10) as a bar in its colour, its share at the comparison as a mark
 * on the same scale, then its count and share, and its change. "Świat → Profesje", "Świat → Poziomy"
 * and "Wszystkie światy" draw their professions with it, so one choice reads one way everywhere.
 */

import { formatDecimal } from "@/libs/number-text.ts";
import { PROFESSIONS, type ProfessionId } from "@/libs/vocabulary.ts";
import type { ProfessionShare } from "@/src/core/fold-comparison.ts";
import { formatCount, formatFraction, formatSignedCount, formatSignedFraction, pickToneClass } from "@/src/ui/count-text.ts";
import { PROFESSION_LETTER } from "@/src/ui/counted-words.ts";
import { composeMarkup, type Markup } from "@/src/ui/markup.ts";

/** `shares` holds all six in the game's order; `kept` are the professions the bar keeps. */
export function composeProfessionBarsMarkup(shares: readonly Readonly<ProfessionShare>[], kept: readonly ProfessionId[]): Markup {
  // The most numerous first, as the tooltips; a tie keeps the game's order, which toSorted keeps stable
  const rows = PROFESSIONS.flatMap(({ id, name }, index) => {
    const share = shares[index] ?? null;
    if (share === null) {
      return [];
    }
    return kept.includes(id) ? [{ letter: PROFESSION_LETTER[id], name, share }] : [];
  }).toSorted((left, right) => right.share.count - left.share.count);

  // One scale for the bars and the marks: the widest of either, so a mark never stands past its track
  const widest = Math.max(0, ...rows.flatMap(({ share }) => [share.share ?? 0, share.baseShare ?? 0]));
  const calculateWidth = (value: number) => `${formatDecimal((100 * value) / widest, 1)}%`;
  const bars = rows.map(({ letter, name, share }) => {
    const fill =
      share.share === null ? composeMarkup`` : composeMarkup`<div class="profession-bar-fill swatch-${letter}" style="width: ${widest > 0 ? calculateWidth(share.share) : "0.0%"}"></div>`;
    const mark =
      share.baseShare === null ? composeMarkup`` : composeMarkup`<div class="profession-bar-base" style="left: ${widest > 0 ? calculateWidth(share.baseShare) : "0.0%"}"></div>`;
    const shareText = share.share === null ? "—" : `${formatFraction(share.share, 1)}%`;
    return composeMarkup`<div class="profession-bar" data-profession="${letter}"><span>${name}</span><div class="profession-bar-track">${fill}${mark}</div><span class="number">${formatCount(share.count)} · ${shareText}</span>${composeChangeMarkup(share)}</div>`;
  });
  return composeMarkup`<div class="profession-bars">${bars}</div>`;
}

function composeChangeMarkup(share: Readonly<ProfessionShare>): Markup {
  if (share.baseCount === null) {
    return composeMarkup`<span class="number quiet">—</span>`;
  }
  const change = share.count - share.baseCount;
  const changeText = `${change > 0 ? "▲ " : change < 0 ? "▼ " : ""}${formatSignedCount(change)}`;
  const points = share.sharePoints;
  if (points === null) {
    return composeMarkup`<span class="number"><span class="${pickToneClass(change)}">${changeText}</span></span>`;
  }
  // Toned as written: a change that rounds to ±0,00 pp is no rise, whatever its sign.
  return composeMarkup`<span class="number"><span class="${pickToneClass(change)}">${changeText}</span>, <span class="${pickToneClass(Math.round(points * 100))}">${formatSignedFraction(points, 2)} pp</span></span>`;
}
