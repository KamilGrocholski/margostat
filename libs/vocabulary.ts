/**
 * The closed sets the data is counted in (design §9.2): the professions, their ids as the files
 * store them and their names in the game's own Polish, which a player reads and the ranking
 * prints in a `title` (AGENTS.md L2); the activity buckets of "last online", and the classes the level
 * files fold them into.
 */

import { AssertionFailure, assertDefined } from "@/libs/assert.ts";

/** Six is a fact of the game, not a number we chose. */
export const PROFESSIONS = [
  { id: 1, name: "Wojownik" },
  { id: 2, name: "Mag" },
  { id: 3, name: "Paladyn" },
  { id: 4, name: "Tropiciel" },
  { id: 5, name: "Tancerz ostrzy" },
  { id: 6, name: "Łowca" },
] as const;

export type ProfessionId = (typeof PROFESSIONS)[number]["id"];

/**
 * How long ago a character was last online, in the four disjoint bands the data is counted in.
 * The fifth bucket, an account never used, is no number of days and has no bounds here. The one
 * place 7 and 30 are written.
 */
export const ACTIVITY_BUCKET_BOUNDS = [
  [0, 0],
  [1, 7],
  [8, 30],
  [31, Infinity],
] as const;

export const ACTIVITY_BUCKET_COUNT = ACTIVITY_BUCKET_BOUNDS.length + 1;

export const NEVER_ONLINE_BUCKET = ACTIVITY_BUCKET_COUNT - 1;

/**
 * An account never used: `null` in a file, `−1` once days are a typed array (`CONTEXT.md`). This
 * check comes before any threshold, because `−1 > maximum` is false and a threshold asked first
 * lets accounts never used into every activity band (AGENTS.md U9).
 */
export function isNeverOnline(days: number | null): boolean {
  if (days === null) {
    return true;
  }
  return days < 0;
}

/** 0 is under 24 hours, 1 is 1–7 days, 2 is 8–30, 3 is over 30, 4 is never online. */
export function pickActivityBucket(days: number | null): number {
  if (days === null) {
    return NEVER_ONLINE_BUCKET;
  }
  if (isNeverOnline(days)) {
    return NEVER_ONLINE_BUCKET;
  }
  for (const [bucket, bounds] of ACTIVITY_BUCKET_BOUNDS.entries()) {
    if (days <= bounds[1]) {
      return bucket;
    }
  }
  // The last band reaches Infinity, so a number of days always lands in one.
  throw new AssertionFailure("the activity bands cover every number of days of none or more");
}

/**
 * The level files' activity classes: the buckets with the two inactive ones folded together, so
 * `>30` and never online are one class (`CONTEXT.md`, design §4.2). Every `dni` preset is a sum of
 * classes: `0` the first, `7` the first two, `30` the first three, "wszyscy" all four.
 */
export const ACTIVITY_CLASS_BY_BUCKET = [0, 1, 2, 3, 3] as const;

export const ACTIVITY_CLASS_COUNT = 4;

export function pickActivityClass(days: number | null): number {
  return assertDefined(ACTIVITY_CLASS_BY_BUCKET[pickActivityBucket(days)], "every bucket has a class");
}

/**
 * Historia's activity thresholds, **cumulative**, unlike the disjoint buckets: "≤ 7 dni" is the
 * first two buckets together, and mistaking one scale for the other understates a chart by the
 * whole `<24h` bucket (`CONTEXT.md`, **Threshold**). Each key is a word of the address, `prog`,
 * kept from the links already shared (AGENTS.md L4).
 */
export const THRESHOLD = { lastDay: "24h", lastWeek: "7d", lastMonth: "30d" } as const;

export type Threshold = (typeof THRESHOLD)[keyof typeof THRESHOLD];

export const ACTIVITY_THRESHOLDS = [
  { key: THRESHOLD.lastDay, buckets: [0] },
  { key: THRESHOLD.lastWeek, buckets: [0, 1] },
  { key: THRESHOLD.lastMonth, buckets: [0, 1, 2] },
] as const;

/**
 * "≤ 7 dni" by default: "< 24h" swings by 14.7% while the population holds within 0.6%, because it
 * follows the hour and the weekday of the walk (docs/2026-08-04-spec-trends.md).
 */
export const THRESHOLD_DEFAULT = THRESHOLD.lastWeek;
