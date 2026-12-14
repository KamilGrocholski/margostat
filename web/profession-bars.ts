/**
 * The professions as three short rankings of bars side by side, each the largest on top: by size,
 * each kept profession's share of all six (AGENTS.md U10) in its colour with its share at the
 * comparison as a mark, then its count and share and its change in points of share; by growth in
 * percent; by growth in players, both drawn either side of zero (`ranking-order.ts`). Without a
 * comparison only the size stands. "Świat → Profesje", "Świat → Poziomy" and "Wszystkie światy"
 * draw their professions with it, so one choice reads one way everywhere.
 */

import { formatDecimal } from "@/lib/number-text.ts";
import { PROFESSIONS, type ProfessionId } from "@/shared/vocabulary.ts";
import type { ProfessionShare } from "@/web/fold-comparison.ts";
import { formatCount, formatFraction, formatSignedCount, formatSignedFraction, pickToneClass } from "@/web/count-text.ts";
import { PROFESSION_LETTER } from "@/web/counted-words.ts";
import { composeMarkup, type Markup } from "@/web/markup.ts";
import { RANKING_ORDER, type RankingOrder } from "@/web/all-worlds-board-state.ts";
import { composeGrowthBarMarkup, ORDER_WORDS } from "@/web/ranking-order.ts";

type GrowthOrder = Exclude<RankingOrder, typeof RANKING_ORDER.size>;

type ProfessionRow = { readonly letter: string; readonly name: string; readonly share: Readonly<ProfessionShare> };

// What each growth ranks a profession by; `null` where it stands against nobody or without a comparison.
const GROWTH_BY_ORDER: Readonly<Record<GrowthOrder, (share: Readonly<ProfessionShare>) => number | null>> = {
  [RANKING_ORDER.percent]: (share) => share.percent,
  [RANKING_ORDER.count]: (share) => (share.baseCount === null ? null : share.count - share.baseCount),
};

/** `shares` holds all six in the game's order; `kept` are the professions the bar keeps. */
export function composeProfessionRankingsMarkup(shares: readonly Readonly<ProfessionShare>[], kept: readonly ProfessionId[]): Markup {
  const rows = PROFESSIONS.flatMap(({ id, name }, index) => {
    const share = shares[index] ?? null;
    if (share === null) {
      return [];
    }
    return kept.includes(id) ? [{ letter: PROFESSION_LETTER[id], name, share }] : [];
  });
  // Without a comparison a growth has nothing to rank, and its ranking does not stand empty
  const hasComparison = rows.some(({ share }) => share.baseCount !== null);
  const growths = hasComparison ? [composeGrowthRankingMarkup(rows, RANKING_ORDER.percent), composeGrowthRankingMarkup(rows, RANKING_ORDER.count)] : [];
  return composeMarkup`<div class="profession-rankings">${composeSizeRankingMarkup(rows, hasComparison)}${growths}</div>`;
}

/** By size: the share as a bar in the profession's colour, the comparison's share a mark on the same scale. */
function composeSizeRankingMarkup(rows: readonly ProfessionRow[], hasComparison: boolean): Markup {
  // A tie keeps the game's order, which toSorted keeps stable
  const sorted = rows.toSorted((left, right) => right.share.count - left.share.count);
  // One scale for the bars and the marks: the widest of either, so a mark never stands past its track
  const widest = Math.max(0, ...rows.flatMap(({ share }) => [share.share ?? 0, share.baseShare ?? 0]));
  const calculateWidth = (value: number) => (widest > 0 ? `${formatDecimal((100 * value) / widest, 1)}%` : "0.0%");
  const bars = sorted.map(({ letter, name, share }) => {
    const shareText = share.share === null ? "—" : `${formatFraction(share.share, 1)}%`;
    const fill = share.share === null ? composeMarkup`` : composeMarkup`<div class="profession-bar-fill swatch-${letter}" style="width: ${calculateWidth(share.share)}"></div>`;
    const mark = share.baseShare === null ? composeMarkup`` : composeMarkup`<div class="profession-bar-base" style="left: ${calculateWidth(share.baseShare)}"></div>`;
    // Toned as written: a change that rounds to ±0,00 pp is no rise, whatever its sign.
    const points =
      share.sharePoints === null
        ? composeMarkup`<span class="number quiet">—</span>`
        : composeMarkup`<span class="number ${pickToneClass(Math.round(share.sharePoints * 100))}">${formatSignedFraction(share.sharePoints, 2)} pp</span>`;
    return composeMarkup`<div class="profession-bar" data-profession="${letter}"><span>${name}</span><div class="profession-bar-track">${fill}${mark}</div><span class="number">${formatCount(share.count)} · ${shareText}</span>${hasComparison ? points : composeMarkup``}</div>`;
  });
  return composeMarkup`<section class="profession-ranking" data-profession-ranking="${RANKING_ORDER.size}"><h3>${ORDER_WORDS[RANKING_ORDER.size]}</h3><div class="profession-bars${hasComparison ? " profession-bars-points" : ""}">${bars}</div></section>`;
}

/** By a growth: the growth either side of zero on one scale for the ranking, the largest rise on top. */
function composeGrowthRankingMarkup(rows: readonly ProfessionRow[], order: GrowthOrder): Markup {
  // One nobody could state goes last; a tie keeps the game's order
  const ranked = rows.map((row) => ({ ...row, growth: GROWTH_BY_ORDER[order](row.share) }));
  const sorted = ranked.toSorted((left, right) => (right.growth ?? -Infinity) - (left.growth ?? -Infinity));
  const widest = Math.max(0, ...ranked.map(({ growth }) => Math.abs(growth ?? 0)));
  const bars = sorted.map(({ letter, name, growth }) => {
    // Toned as written: a percent that rounds to ±0,0% is no rise, whatever its sign.
    const tone = growth === null ? "quiet" : pickToneClass(order === RANKING_ORDER.percent ? Math.round(growth * 10) : growth);
    const arrow = growth === null ? "" : growth > 0 ? "▲ " : growth < 0 ? "▼ " : "";
    const text = growth === null ? "—" : order === RANKING_ORDER.percent ? `${formatSignedFraction(growth, 1)}%` : formatSignedCount(growth);
    return composeMarkup`<div class="profession-bar" data-profession="${letter}"><span><span class="swatch swatch-${letter}"></span> ${name}</span>${composeGrowthBarMarkup(growth, widest, tone)}<span class="number ${tone}">${arrow}${text}</span></div>`;
  });
  return composeMarkup`<section class="profession-ranking" data-profession-ranking="${order}"><h3>${ORDER_WORDS[order]}</h3><div class="profession-bars">${bars}</div></section>`;
}
