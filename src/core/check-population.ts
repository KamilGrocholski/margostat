/**
 * The population guard (AGENTS.md R8). During an outage the ranking can answer fewer pages, and
 * the snapshot is formally whole: the only sign is a population that fell further than rounds
 * move it. Such a snapshot is still written, flagged `suspect`, because losing a round hurts
 * more than a snapshot with a warning. Growth signals nothing. The reason is the Polish sentence
 * the page renders verbatim (L2).
 */

import { assert } from "@/libs/assert.ts";
import { formatDecimal, formatInteger } from "@/libs/number-text.ts";

export type PopulationDrop = {
  readonly reason: string;
  readonly previousCount: number;
  readonly count: number;
  /** The share of characters lost: 0.12 is −12%. */
  readonly drop: number;
};

export function checkPopulation(count: number, previousCount: number | null, threshold: number): PopulationDrop | null {
  assert(Number.isSafeInteger(count), "a population is a whole count");
  assert(count >= 0, "of none or more");
  // 0 flags any drop at all and 1 flags none: both are a share somebody chose on the command line.
  assert(threshold >= 0, "a drop threshold is a share of none or more");
  assert(threshold <= 1, "and of the whole population at most");

  if (previousCount === null) {
    return null;
  }
  assert(Number.isSafeInteger(previousCount), "a previous population is a whole count");
  // A previous snapshot of no characters has no share to lose.
  if (previousCount <= 0) {
    return null;
  }
  if (count >= previousCount) {
    return null;
  }

  const drop = (previousCount - count) / previousCount;
  if (drop <= threshold) {
    return null;
  }
  assert(drop <= 1, "a population cannot lose more than itself");

  return {
    reason: `populacja spadła o ${formatDecimal(drop * 100, 1)}% względem poprzedniej migawki (${formatInteger(previousCount)} → ${formatInteger(count)}) — migawka może być obcięta`,
    previousCount,
    count,
    drop,
  };
}
