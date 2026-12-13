/**
 * "Wszystkie światy" (design §3.1): every world against its own comparison, ranked by its change
 * per week, and the sums over the worlds that stand on the most common day. A world whose
 * snapshot stands on another day is marked "inny okres" and left out of every sum, so a sum never
 * adds two different moments (`CONTEXT.md`, **Day**). The behaviour is the board's `renderVals`
 * (`design/2026-12-13-redesign/Wszystkie-swiaty-2.dc.html`).
 */

import { assert, assertDefined } from "@/libs/assert.ts";
import { encodeIsoDay } from "@/libs/timestamp.ts";
import { compareText } from "@/libs/text-order.ts";
import { PROFESSIONS } from "@/libs/vocabulary.ts";
import { foldComparison, foldProfessionShares, type Comparison, type ProfessionShare } from "@/src/core/fold-comparison.ts";
import { pickBase, pickCommonDay, pickSnapshot } from "@/src/core/pick-snapshot.ts";
import type { WorldCounts } from "@/src/core/tally-levels.ts";
import type { Base } from "@/src/core/view-state.ts";
import { WORLDS_MAXIMUM } from "@/src/core/tracked-worlds.ts";

export type WorldSeries = {
  readonly world: string;
  /** Each snapshot's `startedAt`, in the aggregate's order. */
  readonly startedAt: readonly number[];
  readonly counts: WorldCounts;
};

export type WorldRow = Comparison & {
  readonly world: string;
  readonly atIndex: number;
  readonly baseIndex: number;
  readonly atDay: string;
  readonly baseDay: string;
  /** Fewer than `SMALL_COUNT` on either side: a percentage of a few players, not a trend. */
  readonly isSmall: boolean;
  /** Stands on another day than the common one, and is in no sum. */
  readonly isOtherPeriod: boolean;
};

export const MISSING_REASON = { notTracked: "notTracked", noBase: "noBase" } as const;

export type MissingReason = (typeof MISSING_REASON)[keyof typeof MISSING_REASON];

export type MissingWorld = { readonly world: string; readonly reason: MissingReason };

export type AllWorldsReading = {
  readonly commonDay: string | null;
  /** By change per week, the largest first; then by count. */
  readonly rows: readonly WorldRow[];
  readonly missing: readonly MissingWorld[];
  /** Over the worlds on the common day. */
  readonly total: { readonly count: number; readonly baseCount: number; readonly worldCount: number };
  /** Over the same worlds; `null` where one of them cannot split the range by profession. */
  readonly professions: readonly ProfessionShare[] | null;
};

/** A row before the common day is known, holding what the sums need. */
type PickedRow = Omit<WorldRow, "isOtherPeriod"> & { readonly professionCounts: readonly (readonly number[])[] | null };

/** The board's `SMALL`: under it, the table marks a world's percentage "*". */
export const SMALL_COUNT = 50;

export function foldAllWorlds(worlds: readonly WorldSeries[], at: string, base: Readonly<Base>): AllWorldsReading {
  assert(worlds.length <= WORLDS_MAXIMUM, "no more worlds than are tracked");

  // Each world's snapshot on the day, and its comparison
  const compared = worlds.map((series): { missing: MissingWorld | null; row: PickedRow | null } => {
    assert(series.counts.counts.length === series.startedAt.length, "a count per snapshot");
    const days = series.startedAt.map(encodeIsoDay);
    const atIndex = pickSnapshot(days, at);
    if (atIndex === null) {
      return { missing: { world: series.world, reason: MISSING_REASON.notTracked }, row: null };
    }
    const baseIndex = pickBase(days, atIndex, base);
    if (baseIndex === null) {
      return { missing: { world: series.world, reason: MISSING_REASON.noBase }, row: null };
    }
    const comparison = foldComparison(series.counts.counts, series.startedAt, atIndex, baseIndex);
    const row = {
      ...comparison,
      world: series.world,
      atIndex,
      baseIndex,
      atDay: assertDefined(days[atIndex], "the picked snapshot has a day"),
      baseDay: assertDefined(days[baseIndex], "the comparison has a day"),
      isSmall: Math.max(comparison.count, comparison.baseCount) < SMALL_COUNT,
      professionCounts: series.counts.professionCounts,
    };
    return { missing: null, row };
  });
  const missing = compared.flatMap(({ missing }) => (missing === null ? [] : [missing]));
  const picked = compared.flatMap(({ row }) => (row === null ? [] : [row]));

  // The common day, and the sums over the worlds on it
  const commonDay = pickCommonDay(picked.map(({ atDay }) => atDay));
  const common = picked.filter(({ atDay }) => atDay === commonDay);
  const total = {
    count: common.reduce((sum, row) => sum + row.count, 0),
    baseCount: common.reduce((sum, row) => sum + row.baseCount, 0),
    worldCount: common.length,
  };
  const isSplit = common.every(({ professionCounts }) => professionCounts !== null);
  const professions = isSplit
    ? foldProfessionShares(
        PROFESSIONS.map((_, profession) => common.reduce((sum, row) => sum + tallyProfession(row, profession, row.atIndex), 0)),
        PROFESSIONS.map((_, profession) => common.reduce((sum, row) => sum + tallyProfession(row, profession, row.baseIndex), 0)),
      )
    : null;

  const rows = picked
    .map(({ professionCounts: _, ...row }) => ({ ...row, isOtherPeriod: row.atDay !== commonDay }))
    .sort(compareWorldRows);
  return { commonDay, rows, missing, total, professions };
}

function tallyProfession(
  row: Readonly<PickedRow>,
  profession: number,
  snapshot: number,
): number {
  const series = assertDefined(row.professionCounts, "a world split by profession")[profession];
  return assertDefined(series?.[snapshot], "a count per profession and snapshot");
}

function compareWorldRows(left: Readonly<WorldRow>, right: Readonly<WorldRow>): number {
  const leftWeek = left.percentPerWeek ?? -Infinity;
  const rightWeek = right.percentPerWeek ?? -Infinity;
  if (leftWeek !== rightWeek) {
    return rightWeek > leftWeek ? 1 : -1;
  }
  if (left.count !== right.count) {
    return right.count - left.count;
  }
  return compareText(left.world, right.world);
}
