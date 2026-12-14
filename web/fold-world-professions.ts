/**
 * "Świat → Profesje" (design §3.1): each profession among one world's counted players, its count
 * and change against the comparison, its share of all six and the change of that share, the shares
 * over time, and the new characters since the previous snapshot, whatever the comparison (design
 * §4.2). Counted from `levels/<world>.json`. The behaviour is the board's `renderVals`
 * (`design/2026-12-13-redesign/Swiat-profesje.dc.html`).
 */

import { assert, assertDefined } from "@/lib/assert.ts";
import { encodeIsoDay } from "@/lib/timestamp.ts";
import { PROFESSIONS, type ProfessionId } from "@/shared/vocabulary.ts";
import { foldProfessionShares, type ProfessionShare } from "@/web/fold-comparison.ts";
import { LEVEL_BAR_GAP, type LevelBarGap } from "@/web/fold-level-bar.ts";
import type { WorldLevels } from "@/shared/fold-levels.ts";
import { pickStartedAt, type Manifest } from "@/shared/parse-manifest.ts";
import { calculateDayNumber, pickBase, pickSnapshot } from "@/web/pick-snapshot.ts";
import { pickClassCount, tallyWorldLevels } from "@/web/tally-levels.ts";
import type { ViewState } from "@/web/view-state.ts";

export type TimedShare = { readonly startedAt: number; readonly share: number };

/** One profession's share of all six over time; a snapshot that counted nobody has no point (U7). */
export type ShareLine = { readonly id: ProfessionId; readonly name: string; readonly points: readonly TimedShare[]; readonly last: TimedShare };

export type ShareSeries = {
  /** The world's first walk and the picked one: the period the chart describes (AGENTS.md U8). */
  readonly start: number;
  readonly end: number;
  /** All six, in `PROFESSIONS`' order, or none where no snapshot up to the picked one counted anybody. */
  readonly lines: readonly ShareLine[];
};

export type NewCharacterCount = {
  readonly id: ProfessionId;
  readonly name: string;
  readonly count: number;
  /** The profession's share of the counted players at the picked snapshot, the bar's mark; `null` where nobody is counted. */
  readonly share: number | null;
};

export type NewCharacters = {
  /** The previous snapshot's day, whatever the comparison; `null` at the world's first. */
  readonly sinceDay: string | null;
  /**
   * All six, in `PROFESSIONS`' order, in the range, whatever "Ostatnio online" says: a character
   * that is new was online to be made. `null` where the pair cannot tell characters apart, and at
   * the world's first snapshot. A count is "około" (AGENTS.md R6).
   */
  readonly professions: readonly NewCharacterCount[] | null;
  /** The first day this world's file tells new characters on; `null` where it tells none. */
  readonly firstStatedDay: string | null;
};

export type WorldProfessionsReading = {
  readonly atDay: string;
  /** The professions the bar keeps, summed. */
  readonly total: number;
  /**
   * The compared snapshot's day, the whole days between the two snapshots' days, and its total;
   * `null` at the world's first snapshot, or where no snapshot stands on or before a chosen day.
   */
  readonly comparison: { readonly day: string; readonly elapsedDays: number; readonly total: number } | null;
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

  // The six professions at a snapshot, and their shares over time up to the picked one
  const professionsAt = (snapshot: number) =>
    counts.professionCounts.map((series) => assertDefined(series[snapshot], "a count per profession and snapshot"));
  const atCounts = professionsAt(atIndex);
  const sharesBySnapshot = startedAt.slice(0, atIndex + 1).flatMap((milliseconds, snapshot) => {
    const six = professionsAt(snapshot);
    const sum = six.reduce((total, count) => total + count, 0);
    return sum > 0 ? [{ startedAt: milliseconds, six: six.map((count) => (100 * count) / sum) }] : [];
  });
  const lines = PROFESSIONS.flatMap(({ id, name }, profession) => {
    const points = sharesBySnapshot.map(({ startedAt: milliseconds, six }) => ({ startedAt: milliseconds, share: assertDefined(six[profession], "a share per profession") }));
    const last = points.at(-1);
    return last === undefined ? [] : [{ id, name, points, last }];
  });
  const composeComparison = (index: number) => {
    const day = assertDefined(days[index], "the comparison has a day");
    return { day, elapsedDays: calculateDayNumber(atDay) - calculateDayNumber(day), total: assertDefined(counts.counts[index], "a count per snapshot") };
  };
  const professions = foldProfessionShares(atCounts, baseIndex === null ? null : professionsAt(baseIndex));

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
    professions: stated[atIndex]
      ? PROFESSIONS.map(({ id, name }, profession) => ({
          id,
          name,
          count: assertDefined(counts.newCharacters[profession]?.[atIndex], "a told count per profession"),
          share: assertDefined(professions[profession], "a share per profession").share,
        }))
      : null,
    firstStatedDay: firstStated < 0 ? null : assertDefined(days[firstStated], "a told snapshot has a day"),
  };

  return {
    kind: WORLD_PROFESSIONS_BOARD.drawn,
    reading: {
      atDay,
      total: assertDefined(counts.counts[atIndex], "a count per snapshot"),
      comparison: baseIndex === null ? null : composeComparison(baseIndex),
      professions,
      isSmall: atCounts.reduce((total, count) => total + count, 0) < SHARE_SMALL_COUNT,
      shares: {
        start: assertDefined(startedAt[0], "a world file holds a snapshot"),
        end: assertDefined(startedAt[atIndex], "the picked snapshot began at a time"),
        lines,
      },
      newCharacters,
    },
  };
}
