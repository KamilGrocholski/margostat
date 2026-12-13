/**
 * Which snapshot of one world stands for the day the page stands on, and which one it is compared
 * with (`CONTEXT.md`, **Day** and **Comparison**), and the day most worlds stand on. A world's days
 * are the UTC days of its snapshots' `startedAt`, in the aggregate's order. The behaviour is the
 * mockups' `pickAt`, `pickBase` and `readPeriod` (`design/2026-12-13-redesign/gen/picker.py`), the
 * reference for behaviour (design §8).
 */

import { assert, assertDefined } from "@/libs/assert.ts";
import { MILLISECONDS_PER_DAY, parseTimestamp } from "@/libs/timestamp.ts";
import { BASE_KIND, type Base } from "@/src/core/view-state.ts";
import { SNAPSHOTS_MAXIMUM } from "@/src/core/encode-snapshot-files.ts";

// "Sprzed ok. 30 dni": the snapshot whose day lies nearest this many days back.
const MONTH_DAYS = 30;

/** The last snapshot from the day or earlier; `null` where the world was not tracked yet. */
export function pickSnapshot(days: readonly string[], at: string): number | null {
  assert(days.length <= SNAPSHOTS_MAXIMUM, "a world holds no more snapshots than the bound");
  let picked: number | null = null;
  for (const [index, day] of days.entries()) {
    if (index > 0) {
      assert(assertDefined(days[index - 1], "a snapshot before this one") <= day, "a world's days run in its snapshots' order");
    }
    if (day <= at) {
      picked = index;
    }
  }
  return picked;
}

/**
 * The snapshot `atIndex` is compared with, or `null` where it is the world's first, or no snapshot
 * stands on or before a chosen day. `readPeriod` turns a chosen day not before the page's day into
 * the previous snapshot; the search below answers that by itself, since every snapshot before the
 * picked one stands on or before that day.
 */
export function pickBase(days: readonly string[], atIndex: number, base: Readonly<Base>): number | null {
  assert(Number.isSafeInteger(atIndex), "a snapshot is picked by its index");
  assert(atIndex >= 0, "from the first");
  assert(atIndex < days.length, "to the last");
  if (atIndex === 0) {
    return null;
  }
  switch (base.kind) {
    case BASE_KIND.previous: {
      return atIndex - 1;
    }
    case BASE_KIND.first: {
      return 0;
    }
    case BASE_KIND.month: {
      // Ties keep the earlier snapshot, as `pickBase`'s strict `<` does.
      const atDay = calculateDayNumber(assertDefined(days[atIndex], "the picked snapshot has a day"));
      let picked = 0;
      let pickedDistance = Infinity;
      for (const [index, day] of days.slice(0, atIndex).entries()) {
        const distance = Math.abs(atDay - calculateDayNumber(day) - MONTH_DAYS);
        if (distance < pickedDistance) {
          picked = index;
          pickedDistance = distance;
        }
      }
      return picked;
    }
    case BASE_KIND.day: {
      let picked: number | null = null;
      for (const [index, day] of days.slice(0, atIndex).entries()) {
        if (day <= base.day) {
          picked = index;
        }
      }
      return picked;
    }
  }
}

/** The days since 1970-01-01 a UTC day stands at: two of them subtract to the whole days between. */
export function calculateDayNumber(day: string): number {
  return assertDefined(parseTimestamp(`${day}T00:00:00.000Z`), "a snapshot's day is a UTC day") / MILLISECONDS_PER_DAY;
}

/**
 * The day most of the worlds' picked snapshots stand on; ties go to the newer day, `null` where
 * there is none. The mockups took the first in an order nobody chose; the newer day is the one the
 * page asked about.
 */
export function pickCommonDay(days: readonly string[]): string | null {
  let common: string | null = null;
  let commonCount = 0;
  for (const day of days) {
    const count = days.filter((other) => other === day).length;
    if (count > commonCount) {
      common = day;
      commonCount = count;
      continue;
    }
    if (count === commonCount) {
      if (day > assertDefined(common, "a day as common was met before")) {
        common = day;
      }
    }
  }
  return common;
}
