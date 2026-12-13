import { describe, expect, test } from "bun:test";
import { Glob } from "bun";
import { AssertionFailure } from "@/libs/assert.ts";
import { checkPopulation } from "@/src/core/check-population.ts";
import { checkPopulationDrop, DEFAULT_DROP_THRESHOLD } from "@/src/snapshot.ts";

describe("against the reference", () => {
  const previousCounts = [null, 0, 1, 2, 20, 10_000, 39_287, 82_922];
  const thresholds = [0, DEFAULT_DROP_THRESHOLD, 0.1, 0.5, 1];

  test("every count around every previous one, at every threshold, answers the same, sentence and all", () => {
    let flagged = 0;
    for (const previousCount of previousCounts) {
      const previous = previousCount ?? 100;
      const counts = [0, 1, previous - 1, previous, previous + 1, Math.floor(previous * 0.95), Math.floor(previous * 0.95) - 1, Math.floor(previous / 2)];
      for (const count of counts.filter((candidate) => candidate >= 0)) {
        for (const threshold of thresholds) {
          const drop = checkPopulation(count, previousCount, threshold);
          expect(drop).toEqual(checkPopulationDrop(count, previousCount, threshold));
          if (drop !== null) flagged += 1;
        }
      }
    }
    // Both sides of the threshold were asked about, not only the quiet one.
    expect(flagged).toBeGreaterThan(20);
  });

  // Every published world, each snapshot against the one before it, as a round would have asked.
  test("over every pair of consecutive published snapshots, the two agree", async () => {
    let pairs = 0;
    for await (const worldDirectory of new Glob("public/worlds/*").scan({ onlyFiles: false })) {
      const ids = [...new Glob(`${worldDirectory}/*.f.json`).scanSync(".")].sort();
      let previousCount: number | null = null;
      for (const file of ids) {
        const head = await Bun.file(file).slice(0, 1000).text();
        const count = Number(head.match(/"count":(\d+)/)?.[1]);
        expect(Number.isSafeInteger(count)).toBe(true);
        expect(checkPopulation(count, previousCount, DEFAULT_DROP_THRESHOLD)).toEqual(
          checkPopulationDrop(count, previousCount, DEFAULT_DROP_THRESHOLD),
        );
        previousCount = count;
        pairs += 1;
      }
    }
    expect(pairs).toBeGreaterThan(400);
  });
});

describe("the threshold, from both sides (W4)", () => {
  test("a drop of exactly the threshold is not suspect, and one character more is", () => {
    expect(checkPopulation(9500, 10_000, 0.05)).toBeNull();

    const drop = checkPopulation(9499, 10_000, 0.05);
    expect(drop).toEqual({
      reason: "populacja spadła o 5.0% względem poprzedniej migawki (10000 → 9499) — migawka może być obcięta",
      previousCount: 10_000,
      count: 9499,
      drop: 0.0501,
    });
  });

  test("no previous snapshot, a previous one of nothing, and growth are never suspect", () => {
    expect(checkPopulation(0, null, 0.05)).toBeNull();
    expect(checkPopulation(0, 0, 0.05)).toBeNull();
    expect(checkPopulation(10_000, 10_000, 0.05)).toBeNull();
    expect(checkPopulation(10_001, 10_000, 0.05)).toBeNull();
  });

  test("a world that emptied lost all of itself", () => {
    expect(checkPopulation(0, 1, 0.05)?.drop).toBe(1);
    expect(checkPopulation(0, 1, 0.05)?.reason).toContain("100.0%");
  });

  test("a threshold of 0 flags any drop, and one of 1 flags none", () => {
    expect(checkPopulation(9999, 10_000, 0)?.count).toBe(9999);
    expect(checkPopulation(0, 10_000, 1)).toBeNull();
  });

  test("a threshold outside a share, or a count below nothing, is a broken invariant", () => {
    expect(() => checkPopulation(1, 2, -0.01)).toThrow(AssertionFailure);
    expect(() => checkPopulation(1, 2, 1.01)).toThrow(AssertionFailure);
    expect(() => checkPopulation(-1, 2, 0.05)).toThrow(AssertionFailure);
    expect(() => checkPopulation(1.5, 2, 0.05)).toThrow(AssertionFailure);
  });
});
