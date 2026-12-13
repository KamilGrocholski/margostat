import { describe, expect, test } from "bun:test";
import { PAGES_MAXIMUM, ROWS_PER_PAGE } from "@/src/core/parse-ladder-page.ts";
import { parseSnapshotCount } from "@/src/core/parse-snapshot-count.ts";

describe("parseSnapshotCount", () => {
  test.each([
    ['{"schema":3,"count":0}', 0],
    ['{"schema":3,"count":1}', 1],
    ['{"count":38695,"level":[]}', 38695],
    [`{"count":${ROWS_PER_PAGE * PAGES_MAXIMUM}}`, ROWS_PER_PAGE * PAGES_MAXIMUM],
  ] as const)("%p → %p", (text, expected) => {
    expect(parseSnapshotCount(text)).toBe(expected);
  });

  test.each([
    ['{"schema":3,"count":38695,"level":[395,378', "a write cut off"],
    ["", "an empty file"],
    ["null", "the document null"],
    ["[1,2]", "an array"],
    ['{"schema":3}', "no count"],
    ['{"count":"5"}', "a count written as text, which no walk writes"],
    ['{"count":-1}', "a count below nothing"],
    ['{"count":1.5}', "a count that is not whole"],
    [`{"count":${ROWS_PER_PAGE * PAGES_MAXIMUM + 1}}`, "a count past what a walk can read"],
  ])("%p is null: %s", (text) => {
    expect(parseSnapshotCount(text)).toBeNull();
  });
});
