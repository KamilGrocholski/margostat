import { describe, expect, test } from "bun:test";
import { attempt, Caught } from "@/libs/errors.ts";

describe("attempt", () => {
  test("answers what the call returned", () => {
    expect(attempt(() => 42)).toBe(42);
  });

  // Zero is a value like any other, not a sign that nothing came back (W4).
  test("answers 0 as 0, not as a failure", () => {
    expect(attempt(() => 0)).toBe(0);
  });

  test("answers a Caught holding exactly what was thrown", () => {
    const thrown = new RangeError("out of range");
    const answer = attempt((): number => {
      throw thrown;
    });

    expect(answer).toBeInstanceOf(Caught);
    expect((answer as Caught).cause).toBe(thrown);
    expect((answer as Caught).name).toBe("Caught");
  });

  test("holds a throw that is not an Error", () => {
    const answer = attempt((): number => {
      throw "a string";
    });

    expect((answer as Caught).cause).toBe("a string");
  });
});
