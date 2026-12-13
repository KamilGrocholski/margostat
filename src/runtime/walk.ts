/**
 * The walk of one world (design §6.2): every page in order, each retried alone and never the
 * world (AGENTS.md R2), stitched (R5), held against the previous population (R8), and written as
 * one snapshot pair. It reads top-down as the changes it makes; every step it calls is pure or a
 * port. With `isCheck` it reads the first two pages and writes nothing (R9).
 */

import { assertDefined, assert } from "@/libs/assert.ts";
import { formatInteger } from "@/libs/number-text.ts";
import { encodeIsoTime } from "@/libs/timestamp.ts";
import { BACKOFF_BASE_MILLISECONDS, calculateBackoffMilliseconds, PAGE_ATTEMPTS_MAXIMUM } from "@/src/core/calculate-backoff.ts";
import { checkPopulation, type PopulationDrop } from "@/src/core/check-population.ts";
import { checkRejectedRows } from "@/src/core/check-rejected-rows.ts";
import { encodeSnapshotFiles, encodeSnapshotId } from "@/src/core/encode-snapshot-files.ts";
import { MargoStatToolError, TOOL_FAILURE_CODE } from "@/src/core/margostat-tool-error.ts";
import { PAGES_MAXIMUM } from "@/src/core/ladder-bounds.ts";
import { parseLadderPage, type LadderRow, type LadderTable } from "@/src/core/parse-ladder-page.ts";
import { stitchPages } from "@/src/core/stitch-pages.ts";
import type { Clock } from "@/src/ports/clock.ts";
import { STREAM, type Console } from "@/src/ports/console.ts";
import { LadderRefused, type LadderPort } from "@/src/ports/ladder.ts";
import type { SnapshotStore, StoreFailure } from "@/src/ports/snapshot-store.ts";
import type { Timer } from "@/src/ports/timer.ts";
import { FAILURE_FATES, FATE } from "@/src/runtime/failure-fates.ts";

export type WalkPorts = {
  readonly ladder: LadderPort;
  readonly store: SnapshotStore;
  readonly clock: Clock;
  readonly timer: Timer;
  readonly console: Console;
};

export type WalkSettings = {
  readonly intervalMilliseconds: number;
  readonly dropThreshold: number;
  readonly isCheck: boolean;
};

export type WorldWalk = {
  readonly world: string;
  /** What page 1 said the ranking holds. */
  readonly totalPages: number;
  readonly pagesRead: number;
  /** Characters kept after stitching: a floor, not a population (AGENTS.md R6). */
  readonly count: number;
  readonly firstRow: LadderRow | null;
  readonly rejectedRows: number;
  readonly overlapRows: number;
  readonly shiftedBoundaries: number;
  readonly suspect: PopulationDrop | null;
  /** Why the population guard had nothing to compare against, where it was a failure and not a new world. */
  readonly guardDisarmed: StoreFailure | null;
  /** `null` for a check, which writes nothing. */
  readonly snapshotId: string | null;
};

/** The world was given up: a page failed past its last attempt, or the store refused. */
export class WalkAbandoned extends MargoStatToolError {
  readonly world: string;

  constructor(world: string, place: string, cause: MargoStatToolError) {
    super(TOOL_FAILURE_CODE.walkAbandoned, `${world}${place}: ${cause.name}: ${cause.message}`, { cause });
    this.world = world;
  }
}

/** A check reads past page 1, because everything about pagination happens there (R9). */
export const CHECK_PAGES = 2;

export async function walkWorld(world: string, ports: WalkPorts, settings: WalkSettings): Promise<WorldWalk | WalkAbandoned> {
  const startedAtMilliseconds = ports.clock.readNowMilliseconds();
  const pages: (readonly LadderRow[])[] = [];
  let totalPages = 1;
  let pagesToRead = 1;
  let rejectedRows = 0;
  let rowsRead = 0;

  for (let page = 1; page <= pagesToRead; page += 1) {
    assert(pagesToRead <= PAGES_MAXIMUM, "a walk reads no more than PAGES_MAXIMUM pages");
    if (page > 1) {
      await ports.timer.wait(settings.intervalMilliseconds);
    }

    // One page, retried alone
    let table: LadderTable | null = null;
    let failure: MargoStatToolError | null = null;
    for (let attempt = 1; attempt <= PAGE_ATTEMPTS_MAXIMUM; attempt += 1) {
      if (failure !== null) {
        if (FAILURE_FATES[failure.code] !== FATE.retryPage) {
          break;
        }
        const suggestedMilliseconds = failure instanceof LadderRefused ? failure.retryAfterMilliseconds : null;
        const backoffMilliseconds = calculateBackoffMilliseconds(attempt - 1, suggestedMilliseconds);
        assert(backoffMilliseconds >= BACKOFF_BASE_MILLISECONDS, "a retry never waits less than our own floor (R3)");
        ports.console.write(
          STREAM.error,
          `\n  ${world} page ${formatInteger(page)}: ${failure.name}: ${failure.message}; retry ${formatInteger(attempt - 1)}/${formatInteger(PAGE_ATTEMPTS_MAXIMUM - 1)} in ${formatInteger(backoffMilliseconds)} ms\n`,
        );
        await ports.timer.wait(backoffMilliseconds);
      }
      const text = await ports.ladder.readPage(world, page);
      if (text instanceof MargoStatToolError) {
        failure = text;
        continue;
      }
      const parsed = parseLadderPage(text);
      if (parsed instanceof MargoStatToolError) {
        failure = parsed;
        continue;
      }
      const rejected = checkRejectedRows(parsed);
      if (rejected !== null) {
        failure = rejected;
        continue;
      }
      table = parsed;
      break;
    }
    if (table === null) {
      return new WalkAbandoned(world, ` page ${formatInteger(page)}`, assertDefined(failure, "a page given up failed at least once"));
    }

    // The page count is page 1's, and a later page never moves it: a walk ends where it said it would.
    if (page === 1) {
      totalPages = table.totalPages;
      pagesToRead = settings.isCheck ? Math.min(CHECK_PAGES, totalPages) : totalPages;
    }
    pages.push(table.rows);
    rejectedRows += table.rejected.length;
    rowsRead += table.rows.length;
    ports.console.write(
      STREAM.out,
      `\r  ${world}: page ${formatInteger(page)}/${formatInteger(pagesToRead)} (${formatInteger(rowsRead)} characters)`,
    );
  }

  const stitched = stitchPages(pages);
  const walk = {
    world,
    totalPages,
    pagesRead: pages.length,
    count: stitched.rows.length,
    firstRow: stitched.rows[0] ?? null,
    rejectedRows,
    overlapRows: stitched.overlapRows,
    shiftedBoundaries: stitched.shiftedBoundaries,
  };
  if (settings.isCheck) {
    return { ...walk, suspect: null, guardDisarmed: null, snapshotId: null };
  }

  // The previous population, which the guard compares against
  const previousCount = await ports.store.readLatestCount(world);
  let previous: number | null = null;
  let guardDisarmed: StoreFailure | null = null;
  if (previousCount instanceof MargoStatToolError) {
    if (FAILURE_FATES[previousCount.code] !== FATE.disarmGuard) {
      return new WalkAbandoned(world, "", previousCount);
    }
    guardDisarmed = previousCount;
    ports.console.write(
      STREAM.error,
      `\n  ${world}: ${previousCount.name}: ${previousCount.message}; the population guard has nothing to compare against\n`,
    );
  } else {
    previous = previousCount;
  }
  // The stitched count, not the walked one: a repeat was never a character.
  const suspect = checkPopulation(stitched.rows.length, previous, settings.dropThreshold);

  // The pair, written
  const snapshotId = encodeSnapshotId(startedAtMilliseconds);
  const texts = encodeSnapshotFiles(stitched.rows, {
    world,
    timestamp: snapshotId,
    startedAt: encodeIsoTime(startedAtMilliseconds),
    finishedAt: encodeIsoTime(ports.clock.readNowMilliseconds()),
    pages: totalPages,
    skippedRows: rejectedRows,
    overlapRows: stitched.overlapRows,
    suspect,
  });
  const written = await ports.store.writeSnapshot(world, snapshotId, texts);
  if (written !== null) {
    return new WalkAbandoned(world, "", written);
  }

  return { ...walk, suspect, guardDisarmed, snapshotId };
}
