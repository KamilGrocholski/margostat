/**
 * A count against its comparison, and the professions' shares against theirs: the figures every
 * board puts beside a count (design §3.1). A change per week runs over the real time between the
 * two walks (`CONTEXT.md`, **Change per week**), because rounds are uneven.
 */

import { assert, assertDefined } from "@/libs/assert.ts";
import { MILLISECONDS_PER_DAY } from "@/libs/timestamp.ts";
import { PROFESSIONS } from "@/libs/vocabulary.ts";

export type Comparison = {
  readonly count: number;
  readonly baseCount: number;
  readonly change: number;
  /** `null` against a comparison of nobody: a percentage of none states nothing. */
  readonly percent: number | null;
  readonly percentPerWeek: number | null;
};

export type ProfessionShare = {
  readonly count: number;
  readonly baseCount: number | null;
  /** The change of the count, in percent of the compared one; `null` without a comparison or against nobody. */
  readonly percent: number | null;
  /** Of all six professions' counted players, whatever the bar keeps (AGENTS.md U10); `null` where nobody is counted. */
  readonly share: number | null;
  readonly baseShare: number | null;
  /** Percentage points; `null` where either share is. */
  readonly sharePoints: number | null;
};

const MILLISECONDS_PER_WEEK = 7 * MILLISECONDS_PER_DAY;

export function foldComparison(
  counts: readonly number[],
  startedAt: readonly number[],
  atIndex: number,
  baseIndex: number,
): Comparison {
  assert(counts.length === startedAt.length, "a count per snapshot");
  assert(baseIndex >= 0, "the comparison is a snapshot");
  assert(baseIndex < atIndex, "and an earlier one");
  const count = assertDefined(counts[atIndex], "the picked snapshot has a count");
  const baseCount = assertDefined(counts[baseIndex], "the comparison has a count");
  const elapsed = assertDefined(startedAt[atIndex], "the picked walk began") - assertDefined(startedAt[baseIndex], "the compared walk began");
  assert(elapsed > 0, "a later snapshot began later");
  const percent = baseCount > 0 ? (100 * (count - baseCount)) / baseCount : null;
  return {
    count,
    baseCount,
    change: count - baseCount,
    percent,
    percentPerWeek: percent === null ? null : percent / (elapsed / MILLISECONDS_PER_WEEK),
  };
}

/** Each profession's count and share in one snapshot, against the comparison where there is one. */
export function foldProfessionShares(counts: readonly number[], baseCounts: readonly number[] | null): readonly ProfessionShare[] {
  assert(counts.length === PROFESSIONS.length, "a count per profession");
  if (baseCounts !== null) {
    assert(baseCounts.length === PROFESSIONS.length, "a compared count per profession");
  }
  const total = counts.reduce((sum, count) => sum + count, 0);
  const baseTotal = baseCounts === null ? 0 : baseCounts.reduce((sum, count) => sum + count, 0);
  return counts.map((count, index) => {
    const baseCount = baseCounts === null ? null : assertDefined(baseCounts[index], "a compared count per profession");
    const share = total > 0 ? (100 * count) / total : null;
    const baseShare = baseCount !== null ? (baseTotal > 0 ? (100 * baseCount) / baseTotal : null) : null;
    return {
      count,
      baseCount,
      percent: baseCount === null ? null : baseCount > 0 ? (100 * (count - baseCount)) / baseCount : null,
      share,
      baseShare,
      sharePoints: share === null ? null : baseShare === null ? null : share - baseShare,
    };
  });
}
