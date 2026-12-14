/**
 * What a ranking on "Wszystkie światy" is ordered by, chosen by a switch over it: its size, its
 * growth in percent, or its growth in players. A growth is drawn as a bar either side of zero on
 * one scale for the whole ranking, so a world or a profession that grows and one that shrinks read
 * apart at a glance; a size is drawn from the left.
 */

import { formatDecimal } from "@/libs/number-text.ts";
import { composeMarkup, type Markup } from "@/src/ui/markup.ts";

export const RANKING_ORDER = { size: "size", percent: "percent", count: "count" } as const;

export type RankingOrder = (typeof RANKING_ORDER)[keyof typeof RANKING_ORDER];

export const RANKING = { worlds: "worlds", professions: "professions" } as const;

export type Ranking = (typeof RANKING)[keyof typeof RANKING];

const ORDER_WORDS: Readonly<Record<RankingOrder, string>> = {
  [RANKING_ORDER.size]: "Liczebność",
  [RANKING_ORDER.percent]: "Wzrost %",
  [RANKING_ORDER.count]: "Wzrost liczbowo",
};

/** The switch over a ranking: one button per order, the one in force pressed. */
export function composeOrderSwitchMarkup(ranking: Ranking, order: RankingOrder): Markup {
  const buttons = Object.values(RANKING_ORDER).map(
    (each) =>
      composeMarkup`<button class="chip" type="button" data-ranking="${ranking}" data-ranking-order="${each}" aria-pressed="${each === order ? "true" : "false"}">${ORDER_WORDS[each]}</button>`,
  );
  return composeMarkup`<div class="chips ranking-order" role="group" aria-label="Kolejność">${buttons}</div>`;
}

/** Whether a growth is what the order ranks by, and so what the bars draw. */
export function isGrowthOrder(order: RankingOrder): boolean {
  return order !== RANKING_ORDER.size;
}

/**
 * A growth as a bar from the middle of its track, right for a rise and left for a fall, at
 * `value / widest` of the half. `widest` is the largest magnitude of the ranking; a value nobody
 * could state draws no bar.
 */
export function composeGrowthBarMarkup(value: number | null, widest: number, toneClass: string): Markup {
  if (value === null) {
    return composeMarkup`<div class="growth-track"></div>`;
  }
  const half = widest > 0 ? (50 * Math.abs(value)) / widest : 0;
  const left = value < 0 ? 50 - half : 50;
  return composeMarkup`<div class="growth-track"><div class="growth-fill ${toneClass}" style="left: ${formatDecimal(left, 1)}%; width: ${formatDecimal(half, 1)}%"></div></div>`;
}
