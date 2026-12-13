/**
 * JSON written as text (AGENTS.md C12). It owns `JSON.stringify`, which answers `undefined`
 * rather than text for a value JSON cannot carry, and writes `NaN` and `Infinity` as `null`, a
 * value nobody wrote. The value is ours by the time it is written, so the writer asserts (E8).
 * A number's finiteness is its caller's to assert: checking it here would mean walking the
 * value, and a walk of a nested value is recursion (S1).
 */

import { assert } from "@/libs/assert.ts";

export type JsonValue = null | boolean | number | string | readonly JsonValue[] | { readonly [key: string]: JsonValue };

export function encodeJson(value: JsonValue): string {
  const text: string | undefined = JSON.stringify(value);
  assert(text !== undefined, "a JSON value is written as text");
  assert(text.length > 0, "and the text says something");
  return text;
}
