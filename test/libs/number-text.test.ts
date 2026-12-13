import { describe, expect, test } from "bun:test";
import { AssertionFailure } from "@/libs/assert.ts";
import { formatDecimal, formatInteger, parseInteger, parseIntegerValue, parseSignedDecimal } from "@/libs/number-text.ts";
import { getFiniteNumberFromText, getIntegerFromText } from "@/src/lib/number.ts";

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

describe("parseIntegerValue", () => {
  test.each([
    [0, 0],
    [1, 1],
    [-35, -35],
  ] as const)("%p → %p", (value, expected) => {
    expect(parseIntegerValue(value)).toBe(expected);
  });

  // A string of digits is text, not a value: JSON this program wrote carries numbers.
  test.each([["5"], [1.5], [Number.NaN], [Infinity], [null], [undefined], [{}], [9007199254740992]])(
    "%p is null",
    (value) => {
      expect(parseIntegerValue(value)).toBeNull();
    },
  );
});

describe("the writers assert (E8)", () => {
  test("an integer and a decimal are written as the platform writes them", () => {
    expect(formatInteger(-35)).toBe("-35");
    expect(formatInteger(0)).toBe("0");
    expect(formatDecimal(5.01, 1)).toBe("5.0");
    expect(formatDecimal(100, 1)).toBe("100.0");
  });

  test("a number that is not one, or not whole, is a broken invariant", () => {
    expect(() => formatInteger(1.5)).toThrow(AssertionFailure);
    expect(() => formatInteger(Number.NaN)).toThrow(AssertionFailure);
    expect(() => formatDecimal(Number.NaN, 1)).toThrow(AssertionFailure);
    expect(() => formatDecimal(1, -1)).toThrow(AssertionFailure);
    expect(() => formatDecimal(1e21, 1)).toThrow(AssertionFailure);
  });
});

describe("parseSignedDecimal reads what the old page's links carried, as the old page read it", () => {
  test.each([
    ["0.05", 0.05],
    ["1", 1],
    ["0", 0],
    ["-0.5", -0.5],
    ["-35", -35],
    ["49.5", 49.5],
    ["", null],
    [" 7", null],
    ["+7", null],
    [".5", null],
    ["5.", null],
    ["1e3", null],
    ["0x1", null],
    ["--5", null],
    ["9".repeat(400), null],
  ] as const)("%p → %p", (text, expected) => {
    expect(parseSignedDecimal(text)).toBe(expected);
    expect(parseSignedDecimal(text)).toBe(getFiniteNumberFromText(text));
  });
});
