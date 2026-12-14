import { expect, test } from "bun:test";
import { compareText } from "@/lib/text-order.ts";

// What main:src/lib/text-order.ts answered, transcribed on 2026-12-14 before the reference tree was deleted (W8).
test.each([
  ["a", "b", -1],
  ["b", "a", 1],
  ["a", "a", 0],
  ["Z", "a", -1],
  ["ł", "m", 1],
  ["2026-04-17T14:41:43.303Z", "2026-04-17T14:41:43Z", -1],
  ["", "a", -1],
] as const)("%p against %p orders %p, as the reference did", (left, right, sign) => {
  expect(Math.sign(compareText(left, right))).toBe(sign);
});

test("by code unit, not by locale: an uppercase letter precedes every lowercase one", () => {
  expect(["b", "a", "Z", "ł"].sort(compareText)).toEqual(["Z", "a", "b", "ł"]);
});
