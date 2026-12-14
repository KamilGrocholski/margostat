/**
 * Numbers read out of text and written back into it (AGENTS.md C12). A reader answers `null`
 * (E6) and a writer asserts (E8). It owns `Number()`, `parseInt`, `parseFloat` and unary
 * `+`, because each is a conversion rather than a parser and invents numbers nobody wrote:
 *
 *   Number("")        === 0          an empty cell becomes a measurement
 *   Number(" 5 ")     === 5          whitespace is discarded
 *   Number("0x10")    === 16         a different base is accepted silently
 *   Number("1e3")     === 1000       so is scientific notation
 *   parseInt("12abc") === 12         the tail is dropped
 */

import { assert } from "@/libs/assert.ts";

const INTEGER_TEXT = /^-?\d+$/;
const DECIMAL_TEXT = /^\d+(\.\d+)?$/;
const SIGNED_DECIMAL_TEXT = /^-?\d+(\.\d+)?$/;

/**
 * What `toFixed` writes at most, and throws a `RangeError` past (ECMA-262 2025 §21.1.3.3, read
 * 2026-10-12 for MargoMeter).
 */
const PLACES_MAXIMUM = 100;

/** Below it `toFixed` writes digits, and from it an exponent (ECMA-262 2025 §21.1.3.3). */
const FIXED_MAGNITUDE_MAXIMUM = 1e21;

/**
 * Null unless the text is a plain decimal integer that survives the round trip (E6).
 *
 * From 2^53 on the digits stop mapping one-to-one onto values, so a longer number would come
 * back as a neighbour of itself. A `charId` is nowhere near that today; the ranking is not
 * ours to make promises about.
 */
export function parseInteger(text: string): number | null {
  if (!INTEGER_TEXT.test(text)) {
    return null;
  }
  const integer = Number(text);
  if (!Number.isSafeInteger(integer)) {
    return null;
  }
  return integer;
}

/**
 * Digits, optionally a point and digits, with no sign, no exponent and no bare `.5`: a share read
 * half-way is a share nobody chose.
 */
export function parseDecimal(text: string): number | null {
  if (!DECIMAL_TEXT.test(text)) {
    return null;
  }
  const decimal = Number(text);
  // Digits never read as NaN, but enough of them read as Infinity, which states no number.
  if (!Number.isFinite(decimal)) {
    return null;
  }
  return decimal;
}

/**
 * `parseDecimal` with an optional minus: what the old page's links carry in `minLevel` and
 * `maxDays`, read as the old page read them (`main:src/lib/number.ts`, `getFiniteNumberFromText`).
 */
export function parseSignedDecimal(text: string): number | null {
  if (!SIGNED_DECIMAL_TEXT.test(text)) {
    return null;
  }
  const decimal = Number(text);
  // Digits never read as NaN, but enough of them read as Infinity, which states no number.
  if (!Number.isFinite(decimal)) {
    return null;
  }
  return decimal;
}

/**
 * An integer that arrived as a value rather than as text, from JSON. A number is taken only if it
 * is held exactly; anything else, a string of digits included, is `null`. `Number(undefined)` is
 * `NaN`, and `NaN` reaches a written file as `null`, a gap nobody notices.
 */
export function parseIntegerValue(value: unknown): number | null {
  if (typeof value !== "number") {
    return null;
  }
  if (!Number.isSafeInteger(value)) {
    return null;
  }
  return value;
}

export function formatInteger(integer: number): string {
  assert(Number.isSafeInteger(integer), "an integer written is one held exactly");
  return String(integer);
}

/**
 * Through a writer rather than interpolation: a tenth comes out as `10.000000000000002` in
 * template text, and a value that is not a number reaches the text as `NaN` with nothing marked.
 */
export function formatDecimal(decimal: number, places: number): string {
  assert(Number.isFinite(decimal), "a number written is a number");
  assert(Math.abs(decimal) < FIXED_MAGNITUDE_MAXIMUM, "and one the platform writes in digits");
  assert(Number.isSafeInteger(places), "and is written to a whole number of places");
  assert(places >= 0, "never fewer than none");
  assert(places <= PLACES_MAXIMUM, "and never more than the platform writes");
  return decimal.toFixed(places);
}
