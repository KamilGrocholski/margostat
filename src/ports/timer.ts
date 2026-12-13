/**
 * Waiting, as a port: the pause between pages and before a retry (AGENTS.md R1–R3). A walk asks
 * for each wait, so a simulated timer can record them and let a test replay a round in no time.
 */

import { assert } from "@/libs/assert.ts";

export interface Timer {
  wait(milliseconds: number): Promise<void>;
}

export function initSystemTimer(): Timer {
  return {
    wait: async (milliseconds) => {
      assert(Number.isSafeInteger(milliseconds), "a wait is a whole number of milliseconds");
      assert(milliseconds >= 0, "of none or more");
      await Bun.sleep(milliseconds);
    },
  };
}
