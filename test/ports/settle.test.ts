import { describe, expect, test } from "bun:test";
import { Caught } from "@/libs/errors.ts";
import { settle } from "@/src/ports/settle.ts";

describe("settle", () => {
  test("answers what the promise resolved to, 0 included", async () => {
    expect(await settle(() => Promise.resolve(42))).toBe(42);
    expect(await settle(() => Promise.resolve(0))).toBe(0);
  });

  test("answers a Caught holding exactly what the promise was rejected with", async () => {
    const reason = new TypeError("fetch failed");
    const answer = await settle((): Promise<number> => Promise.reject(reason));
    expect(answer).toBeInstanceOf(Caught);
    expect((answer as Caught).cause).toBe(reason);
  });

  test("answers a Caught where the start throws before handing a promise back", async () => {
    const answer = await settle((): Promise<number> => {
      throw new RangeError("before the promise");
    });
    expect(answer).toBeInstanceOf(Caught);
    expect((answer as Caught).cause).toBeInstanceOf(RangeError);
  });
});
