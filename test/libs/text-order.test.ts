import { expect, test } from "bun:test";
import { compareText } from "@/libs/text-order.ts";
import { getTextOrder } from "@/src/lib/text-order.ts";

test.each([
  ["a", "b"],
  ["b", "a"],
  ["a", "a"],
  ["Z", "a"],
  ["ł", "m"],
  ["2026-04-17T14:41:43.303Z", "2026-04-17T14:41:43Z"],
  ["", "a"],
])("%p against %p orders as the reference does", (left, right) => {
  expect(Math.sign(compareText(left, right))).toBe(Math.sign(getTextOrder(left, right)));
});

test("by code unit, not by locale: an uppercase letter precedes every lowercase one", () => {
  expect(["b", "a", "Z", "ł"].sort(compareText)).toEqual(["Z", "a", "b", "ł"]);
});
