/**
 * JSON read out of text and written back (AGENTS.md C12). It owns `JSON.parse`, which throws on
 * text that is not JSON and answers `any`, and `JSON.stringify`, which answers `undefined` rather
 * than text for a value JSON cannot carry and writes `NaN` and `Infinity` as `null`, a value
 * nobody wrote. Reading answers a `Caught` beside the value, because `null` is a JSON value of
 * its own (E6); writing asserts, because the value is ours by then (E8).
 * A number's finiteness is its caller's to assert: checking it here would mean walking the
 * value, and a walk of a nested value is recursion (S1).
 */

import { assert } from "@/libs/assert.ts";
import { attempt, Caught } from "@/libs/errors.ts";

export type JsonValue = null | boolean | number | string | readonly JsonValue[] | JsonRecord;

export type JsonRecord = { readonly [key: string]: JsonValue };

// What JSON.stringify indents by at most (ECMA-262 2025 §25.5.2.2, read 2026-12-13).
const INDENT_SPACES_MAXIMUM = 10;

/**
 * `JSON.parse` answers `any`, and what it answers is a JSON value by its own definition, so the
 * type stated here is the one thing the parse guarantees; every field is still read by a guard.
 */
export function parseJson(text: string): JsonValue | Caught {
  return attempt((): JsonValue => JSON.parse(text));
}

export function isJsonRecord(value: JsonValue): value is JsonRecord {
  if (value === null) {
    return false;
  }
  if (Array.isArray(value)) {
    return false;
  }
  return typeof value === "object";
}

export function encodeJson(value: JsonValue, indentSpaces: number): string {
  assert(Number.isSafeInteger(indentSpaces), "text is indented by a whole count of spaces");
  assert(indentSpaces >= 0, "of none or more");
  assert(indentSpaces <= INDENT_SPACES_MAXIMUM, "and no more than the platform writes");
  const text: string | undefined = JSON.stringify(value, null, indentSpaces);
  assert(text !== undefined, "a JSON value is written as text");
  assert(text.length > 0, "and the text says something");
  return text;
}
