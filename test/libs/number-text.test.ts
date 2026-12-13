import { describe, expect, test } from "bun:test";
import { parseInteger } from "@/libs/number-text.ts";
import { getIntegerFromText } from "@/src/lib/number.ts";

const READ = [
  ["0", 0],
  ["1", 1],
  ["-1", -1],
  ["-35", -35],
  ["600630", 600630],
  ["9007199254740991", 9007199254740991],
] as const;

// Each of these is a number `Number()` or `parseInt` would have invented.
const REFUSED = ["", " 5 ", "-", "0x10", "1e3", "12abc", "3.5", "+5", "1-2", "--5", "9007199254740993"] as const;

describe("parseInteger", () => {
  test.each(READ)("%p → %p", (text, expected) => {
    expect(parseInteger(text)).toBe(expected);
  });

  test.each([...REFUSED])("%p is refused", (text) => {
    expect(parseInteger(text)).toBeNull();
  });

  test("answers what the reference reader answers, over both tables", () => {
    for (const text of [...READ.map(([read]) => read), ...REFUSED]) {
      expect(`${text} → ${parseInteger(text)}`).toBe(`${text} → ${getIntegerFromText(text)}`);
    }
  });
});
