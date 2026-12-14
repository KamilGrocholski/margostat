/**
 * A clock and a timer that move together and never sleep: a wait moves "now" forward by what it
 * asked for and is kept, so a test replays an hour-long round at once and reads every pause.
 */

import { assert } from "@/lib/assert.ts";
import type { Clock } from "@/lib/ports/clock.ts";
import type { Timer } from "@/lib/ports/timer.ts";

export type SimulatedTime = Clock &
  Timer & {
    /** Every wait asked for, in order. A copy: the simulator's own list is never handed out. */
    readWaits(): readonly number[];
  };

export function initSimulatedTime(startMilliseconds: number): SimulatedTime {
  const state = { nowMilliseconds: startMilliseconds, waits: [] as number[] };
  return {
    readNowMilliseconds: () => state.nowMilliseconds,
    wait: async (milliseconds) => {
      assert(Number.isSafeInteger(milliseconds), "a wait is a whole number of milliseconds");
      assert(milliseconds >= 0, "of none or more");
      state.waits.push(milliseconds);
      state.nowMilliseconds += milliseconds;
    },
    readWaits: () => [...state.waits],
  };
}
