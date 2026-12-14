import { describe, expect, test } from "bun:test";
import { AssertionFailure } from "@/lib/assert.ts";
import { checkPopulation } from "@/scraper/check-population.ts";
import { DROP_THRESHOLD_DEFAULT } from "@/scraper/parse-scrape-command.ts";
import transcript from "@/test/transcripts/population-check.json";

// What main:src/snapshot.ts answered, transcribed on 2026-12-14 before the reference tree was deleted (W8).
describe("as the reference answered", () => {
  test("every count around every previous one, at every threshold, answers the same, sentence and all", () => {
    let flagged = 0;
    for (const [count, previousCount, threshold, expected] of transcript.grid) {
      const drop = checkPopulation(count as number, previousCount as number | null, threshold as number);
      expect([count, previousCount, threshold, drop]).toEqual([count, previousCount, threshold, expected]);
      if (drop !== null) flagged += 1;
    }
    // Both sides of the threshold were asked about, not only the quiet one.
    expect(flagged).toBeGreaterThan(20);
  });

  // Every published snapshot the transcript names, against the one before it, as a round would have asked.
  test("over every pair of consecutive published snapshots, the two agree", async () => {
    for (const [file, count, previousCount, expected] of transcript.published) {
      expect((await Bun.file(`public/worlds/${file}`).json()).count).toBe(count);
      expect([file, checkPopulation(count as number, previousCount as number | null, DROP_THRESHOLD_DEFAULT)]).toEqual([file, expected]);
    }
    expect(transcript.published.length).toBeGreaterThan(400);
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
