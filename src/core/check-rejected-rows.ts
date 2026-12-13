/**
 * Whether a page rejected so many rows that the markup must have changed (AGENTS.md R4). One
 * strange row must not take down a world; past 1% of a page, the page is taken to be one this
 * parser no longer reads, and the walk retries it and then gives the world up.
 */

import { assert } from "@/libs/assert.ts";
import { formatInteger } from "@/libs/number-text.ts";
import { MargoStatToolError, TOOL_FAILURE_CODE } from "@/src/core/margostat-tool-error.ts";
import type { LadderTable, RejectedRow } from "@/src/core/parse-ladder-page.ts";

export class LadderRowsRejected extends MargoStatToolError {
  readonly first: RejectedRow;

  constructor(rejectedCount: number, readCount: number, first: RejectedRow) {
    super(
      TOOL_FAILURE_CODE.ladderRowsRejected,
      `${formatInteger(rejectedCount)} of ${formatInteger(readCount)} rows rejected, the first (row ${formatInteger(first.index)}) for its ${first.reason}: the markup changed`,
      {},
    );
    this.first = first;
  }
}

// The reference tree's threshold.
export const REJECTED_SHARE_MAXIMUM = 0.01;

export function checkRejectedRows(table: LadderTable): LadderRowsRejected | null {
  const readCount = table.rows.length + table.rejected.length;
  assert(table.rows.length >= 1, "a table answered by the parse holds at least one row");

  const first = table.rejected[0];
  if (first === undefined) {
    return null;
  }
  if (table.rejected.length / readCount <= REJECTED_SHARE_MAXIMUM) {
    return null;
  }
  return new LadderRowsRejected(table.rejected.length, readCount, first);
}
