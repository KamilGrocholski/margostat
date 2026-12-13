import { describe, expect, test } from "bun:test";
import { AssertionFailure } from "@/libs/assert.ts";
import { Caught } from "@/libs/errors.ts";
import { encodeJson, isJsonRecord, parseJson } from "@/libs/json-text.ts";

describe("parseJson", () => {
  test("reads a value, and the document `null` is a value, not a failure", () => {
    expect(parseJson('{"count":3}')).toEqual({ count: 3 });
    expect(parseJson("null")).toBeNull();
    expect(parseJson("0")).toBe(0);
  });

  test.each(['{"count":3', "", "undefined", "{'a':1}"])("%p is a Caught, never a throw", (text) => {
    expect(parseJson(text)).toBeInstanceOf(Caught);
  });
});

describe("isJsonRecord", () => {
  test("an object is a record, and null, an array and a scalar are not", () => {
    expect(isJsonRecord({ count: 1 })).toBe(true);
    expect(isJsonRecord({})).toBe(true);
    expect(isJsonRecord(null)).toBe(false);
    expect(isJsonRecord([1])).toBe(false);
    expect(isJsonRecord(1)).toBe(false);
    expect(isJsonRecord("{}")).toBe(false);
  });
});

describe("encodeJson", () => {
  test("writes what JSON.stringify writes, key order kept", () => {
    expect(encodeJson({ b: 1, a: [null, "x"] }, 0)).toBe('{"b":1,"a":[null,"x"]}');
    expect(encodeJson({ b: [1] }, 2)).toBe('{\n  "b": [\n    1\n  ]\n}');
  });

  test("an indent past what the platform writes, or below none, is a broken invariant", () => {
    expect(encodeJson(1, 10)).toBe("1");
    expect(() => encodeJson(1, 11)).toThrow(AssertionFailure);
    expect(() => encodeJson(1, -1)).toThrow(AssertionFailure);
  });

  test("a value JSON has no text for is a broken invariant", () => {
    expect(() => encodeJson((() => undefined) as never, 0)).toThrow(AssertionFailure);
  });
});
