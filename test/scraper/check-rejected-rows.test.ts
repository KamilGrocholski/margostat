import { describe, expect, test } from "bun:test";
import { checkRejectedRows, LadderRowsRejected, REJECTED_SHARE_MAXIMUM } from "@/scraper/check-rejected-rows.ts";
import type { LadderRow } from "@/shared/encode-snapshot-files.ts";
import { REJECTION, type LadderTable, type RejectedRow } from "@/scraper/parse-ladder-page.ts";

const ROW: LadderRow = { name: "essobe", charId: 729, level: 378, profession: 4, honor: 9550, days: 0 };

function composeTable(rowCount: number, rejectedCount: number): LadderTable {
  const rejected: RejectedRow[] = Array.from({ length: rejectedCount }, (_, index) => ({
    index,
    reason: REJECTION.honor,
    found: "brak",
  }));
  return { rows: Array.from({ length: rowCount }, () => ROW), rejected, totalPages: 1 };
}

// The reference's rule, as world-scraper.ts writes it: errors / max(1, rows + errors) > 0.01.
function isOverReference(rowCount: number, rejectedCount: number): boolean {
  return rejectedCount / Math.max(1, rowCount + rejectedCount) > 0.01;
}

describe("checkRejectedRows", () => {
  test.each([
    [100, 0],
    [99, 1],
    [98, 2],
    [1, 0],
    [1, 1],
    [199, 1],
    [198, 2],
    [197, 3],
  ])("%p read and %p rejected answers as the reference decides", (rowCount, rejectedCount) => {
    const breach = checkRejectedRows(composeTable(rowCount, rejectedCount));
    expect(breach !== null).toBe(isOverReference(rowCount, rejectedCount));
  });

  test("one strange row of a hundred passes, and two take the page (R4)", () => {
    expect(REJECTED_SHARE_MAXIMUM).toBe(0.01);
    expect(checkRejectedRows(composeTable(99, 1))).toBeNull();

    const breach = checkRejectedRows(composeTable(98, 2));
    expect(breach).toBeInstanceOf(LadderRowsRejected);
    expect(breach?.first).toEqual({ index: 0, reason: REJECTION.honor, found: "brak" });
    expect(breach?.message).toContain("2 of 100 rows rejected");
  });
});
