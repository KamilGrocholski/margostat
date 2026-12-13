import { describe, expect, test } from "bun:test";
import { AssertionFailure, assert, assertDefined } from "@/libs/assert.ts";

// Carried over from test/lib.test.ts, which holds src/lib/assert.ts, the reference.

describe("assert", () => {
  test("a held invariant returns nothing and throws nothing", () => {
    expect(() => assert(true, "holds")).not.toThrow();
  });

  test("a broken invariant throws its own type, naming the invariant", () => {
    expect(() => assert(false, "the column holds a row")).toThrow(AssertionFailure);
    expect(() => assert(false, "the column holds a row")).toThrow("the column holds a row");
  });

  test("the failure is branded, because it shares a console", () => {
    expect(new AssertionFailure("x").name).toBe("MargoStat/Assertion");
  });

  test("it carries no code, because nobody handles a broken invariant", () => {
    expect("code" in new AssertionFailure("x")).toBe(false);
  });

  // Zero is a boundary (W4): a falsy condition fails like `false`, a truthy one holds.
  test.each([[0], [""], [null], [undefined], [NaN]] as const)("%p fails", (condition) => {
    expect(() => assert(condition, "holds")).toThrow(AssertionFailure);
  });

  test.each([[1], ["0"], [{}], [[]]] as const)("%p holds", (condition) => {
    expect(() => assert(condition, "holds")).not.toThrow();
  });
});

describe("assertDefined", () => {
  test("narrows away null and undefined", () => {
    expect(() => assertDefined(null, "there")).toThrow(AssertionFailure);
    expect(() => assertDefined(undefined, "there")).toThrow(AssertionFailure);
  });

  // `days: 0` is "online today" and an honor of 0 is a measurement.
  test.each([[0], [""], [false], [NaN], [-1]] as const)("%p passes: it is a value, not an absence", (value) => {
    expect(assertDefined(value, "there")).toBe(value);
  });
});
