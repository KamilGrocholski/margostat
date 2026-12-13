/**
 * "Świat → Profesje" (design §3.1): each profession among one world's counted players, its count
 * and change against the comparison, its share of all six and the change of that share, the shares
 * over time, and the new characters since the previous snapshot, whatever the comparison (design
 * §4.2). Counted from `levels/<world>.json`. The behaviour is the board's `renderVals`
 * (`design/2026-12-13-redesign/Swiat-profesje.dc.html`).
 */

import { assert, assertDefined } from "@/libs/assert.ts";
import { encodeIsoDay } from "@/libs/timestamp.ts";
import { PROFESSIONS } from "@/libs/vocabulary.ts";
import { foldProfessionShares, type ProfessionShare } from "@/src/core/fold-comparison.ts";
import { LEVEL_BAR_GAP, type LevelBarGap } from "@/src/core/fold-level-bar.ts";
import type { WorldLevels } from "@/src/core/fold-levels.ts";
import { pickStartedAt, type Manifest } from "@/src/core/parse-manifest.ts";
import { calculateDayNumber, pickBase, pickSnapshot } from "@/src/core/pick-snapshot.ts";
import { pickClassCount, tallyWorldLevels } from "@/src/core/tally-levels.ts";
import type { ViewState } from "@/src/core/view-state.ts";

export type ShareSeries = {
  /** Each snapshot's `startedAt`, from the world's first to the picked one (AGENTS.md U8). */
  readonly startedAt: readonly number[];
  /** [snapshot][profession]: each one's share of all six; `null` where nobody was counted, which draws no point (U7). */
  readonly shares: readonly (readonly number[] | null)[];
};

export type NewCharacters = {
  /** The previous snapshot's day, whatever the comparison; `null` at the world's first. */
  readonly sinceDay: string | null;
  /**
   * Each of the six professions, in the range, whatever "Ostatnio online" says: a character
   * that is new was online to be made. `null` where the pair cannot tell characters apart, and at
   * the world's first snapshot. A count is "około" (AGENTS.md R6).
   */
  readonly counts: readonly number[] | null;
  /** The first day this world's file tells new characters on; `null` where it tells none. */
  readonly firstStatedDay: string | null;
};

export type WorldProfessionsReading = {
  readonly atDay: string;
  /** `null` at the world's first snapshot, or where no snapshot stands on or before a chosen day. */
  readonly baseDay: string | null;
  /** Whole days between the two snapshots' days; `null` with no comparison. */
  readonly elapsedDays: number | null;
  /** The professions the bar keeps, summed. */
  readonly total: number;
  readonly baseTotal: number | null;
  /** All six, in `PROFESSIONS`' order, whatever the bar keeps: a share is of all six (AGENTS.md U10). */
  readonly professions: readonly ProfessionShare[];
  /** All six count fewer than `SHARE_SMALL_COUNT`: a share's change is a few players, not a trend. */
  readonly isSmall: boolean;
  readonly shares: ShareSeries;
  readonly newCharacters: NewCharacters;
};

export const WORLD_PROFESSIONS_BOARD = { gap: "gap", drawn: "drawn" } as const;

export type WorldProfessionsBoard =
  | { readonly kind: typeof WORLD_PROFESSIONS_BOARD.gap; readonly gap: LevelBarGap }
  | { readonly kind: typeof WORLD_PROFESSIONS_BOARD.drawn; readonly reading: WorldProfessionsReading };

/** The board's `isSmall`: its own bound, not "Wszystkie światy"' `SMALL_COUNT`, since a share moves faster than a count. */
export const SHARE_SMALL_COUNT = 100;

export function foldWorldProfessionsBoard(
  manifest: Readonly<Manifest>,
  levels: Readonly<WorldLevels>,
  world: string,
  view: Readonly<ViewState>,
): WorldProfessionsBoard {
  const startedAt = pickStartedAt(manifest, world, levels.id);
  if (startedAt === null) {
    return { kind: WORLD_PROFESSIONS_BOARD.gap, gap: LEVEL_BAR_GAP.filesOutOfStep };
  }
  const classCount = pickClassCount(view.days);
  if (classCount === null) {
    return { kind: WORLD_PROFESSIONS_BOARD.gap, gap: LEVEL_BAR_GAP.daysBetweenPresets };
  }
  const days = startedAt.map(encodeIsoDay);
  const atIndex = pickSnapshot(days, view.day ?? assertDefined(days.at(-1), "a world file holds a snapshot"));
  if (atIndex === null) {
    return { kind: WORLD_PROFESSIONS_BOARD.gap, gap: LEVEL_BAR_GAP.notTrackedYet };
  }
  const baseIndex = pickBase(days, atIndex, view.base);
  const counts = tallyWorldLevels(levels, view.range, classCount, view.professions);
  const atDay = assertDefined(days[atIndex], "the picked snapshot has a day");
  const baseDay = baseIndex === null ? null : assertDefined(days[baseIndex], "the comparison has a day");

  // The six professions at a snapshot, and their shares over time up to the picked one
  const professionsAt = (snapshot: number) =>
    counts.professionCounts.map((series) => assertDefined(series[snapshot], "a count per profession and snapshot"));
  const atCounts = professionsAt(atIndex);
  const shares = startedAt.slice(0, atIndex + 1).map((_, snapshot) => {
    const six = professionsAt(snapshot);
    const sum = six.reduce((total, count) => total + count, 0);
    return sum > 0 ? six.map((count) => (100 * count) / sum) : null;
  });

  // The new characters since the previous snapshot, told in every profession or in none
  const stated = levels.id.map((_, snapshot) => {
    const told = counts.newCharacters.filter((series) => series[snapshot] !== null).length;
    assert([0, PROFESSIONS.length].includes(told), "a snapshot tells new characters in every profession or in none");
    return told > 0;
  });
  assert(!stated[0], "a world's first snapshot has no previous one to be new against");
  const firstStated = stated.indexOf(true);
  const newCharacters = {
    sinceDay: atIndex === 0 ? null : assertDefined(days[atIndex - 1], "the previous snapshot has a day"),
    counts: stated[atIndex] ? counts.newCharacters.map((series) => assertDefined(series[atIndex], "a told count per profession")) : null,
    firstStatedDay: firstStated < 0 ? null : assertDefined(days[firstStated], "a told snapshot has a day"),
  };

  return {
    kind: WORLD_PROFESSIONS_BOARD.drawn,
    reading: {
      atDay,
      baseDay,
      elapsedDays: baseDay === null ? null : calculateDayNumber(atDay) - calculateDayNumber(baseDay),
      total: assertDefined(counts.counts[atIndex], "a count per snapshot"),
      baseTotal: baseIndex === null ? null : assertDefined(counts.counts[baseIndex], "a count per snapshot"),
      professions: foldProfessionShares(atCounts, baseIndex === null ? null : professionsAt(baseIndex)),
      isSmall: atCounts.reduce((total, count) => total + count, 0) < SHARE_SMALL_COUNT,
      shares: { startedAt: startedAt.slice(0, atIndex + 1), shares },
      newCharacters,
    },
  };
}
