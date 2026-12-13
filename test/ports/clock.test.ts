import { expect, test } from "bun:test";
import { initSystemClock } from "@/src/ports/clock.ts";

test("the system clock reads the platform's now", () => {
  const before = Date.now();
  const now = initSystemClock().readNowMilliseconds();
  expect(now).toBeGreaterThanOrEqual(before);
  expect(now).toBeLessThanOrEqual(Date.now());
});
