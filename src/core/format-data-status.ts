/**
 * What `data:status` prints (AGENTS.md V3, D8): the figures of `public/` that go stale on the next
 * round, measured when asked and never kept in prose. The measurements come in whole; this only
 * lays them out, in the reference tree's words and columns, which `test/tools/data-status.test.ts`
 * holds byte for byte against `src/data-status.ts` until that file goes.
 */

import { BYTES_IN_GIGABYTE, BYTES_IN_KILOBYTE, BYTES_IN_MEGABYTE } from "@/libs/byte-size.ts";
import { formatDecimal, formatInteger } from "@/libs/number-text.ts";

export type WorldStatus = {
  readonly world: string;
  /** The gzip size of the newest snapshot, as `trends.json` prices it. */
  readonly snapshotGzipBytes: number;
  readonly snapshotCount: number;
  /** Every `.f.json` of the world, each gzipped and summed: what a filtered history fetches. */
  readonly historyGzipBytes: number;
};

export type OverlapStatus = { readonly world: string; readonly id: string; readonly overlapRows: number };

export type DataStatus = {
  readonly publicDirectory: string;
  /** In code-unit order. */
  readonly worlds: readonly WorldStatus[];
  /** The `.f.json` files on disk, which a world that `trends.json` lags behind outnumbers. */
  readonly snapshotFileCount: number;
  readonly artefactBytes: number;
  readonly trendsGzipBytes: number;
  /** Snapshots whose file says how many rows it dropped, zero included. */
  readonly countedCount: number;
  /** Those that dropped one or more, in the order they were read. */
  readonly overlaps: readonly OverlapStatus[];
};

/** GitHub Pages refuses to publish an artefact past this. Not ours to raise. */
export const PAGES_LIMIT_BYTES = BYTES_IN_GIGABYTE;

export function formatDataStatus(status: Readonly<DataStatus>): string {
  const lines: string[] = [];
  // The number of rounds is the longest history, not an average: a world that joined late has
  // fewer snapshots without any round having been missed.
  let rounds = 0;
  for (const world of status.worlds) {
    rounds = Math.max(rounds, world.snapshotCount);
  }
  const share = formatDecimal((status.artefactBytes / PAGES_LIMIT_BYTES) * 100, 1);
  lines.push(
    "",
    `Data in ${status.publicDirectory}/ — measured just now, not remembered`,
    "",
    `  worlds     ${formatInteger(status.worlds.length)}`,
    `  snapshots  ${formatInteger(status.snapshotFileCount)}`,
    `  rounds     ${formatInteger(rounds)}  (the longest history; a world that joined late has fewer)`,
    `  artefact   ${formatByteSize(status.artefactBytes)} of ${formatByteSize(PAGES_LIMIT_BYTES)} — ${share}% of the Pages limit`,
    `  trends     ${formatByteSize(status.trendsGzipBytes)} gzipped — what every visitor downloads`,
    "",
    "What a filtering visitor downloads — AGENTS.md §9.9",
    "(one snapshot for the cross-section; the whole history once a filter moves)",
    "",
    "  world      snapshot   snapshots   whole history",
  );

  // Dearest first; a stable sort keeps worlds of one price in code-unit order.
  const dearestFirst = [...status.worlds].sort((left, right) => right.historyGzipBytes - left.historyGzipBytes);
  for (const world of dearestFirst) {
    lines.push(
      `  ${world.world.padEnd(9)} ${formatByteSize(world.snapshotGzipBytes).padStart(9)}` +
        ` ${formatInteger(world.snapshotCount).padStart(11)}   ${formatByteSize(world.historyGzipBytes).padStart(9)} gzipped`,
    );
  }
  // The worst case is the number worth carrying away: what the dearest world costs somebody who
  // moves a filter, and the figure to watch as the history grows.
  const dearest = dearestFirst[0];
  if (dearest !== undefined) {
    lines.push("", `  worst case  ${formatByteSize(dearest.historyGzipBytes)} — ${dearest.world}, the most a single filtering visitor downloads`);
  } else {
    lines.push("", "  worst case  none — no world in trends.json");
  }

  lines.push("", "Rows a walk fetched twice and dropped before writing — AGENTS.md §9.2", "");
  const counted = `  counted in  ${formatInteger(status.countedCount)} of ${formatInteger(status.snapshotFileCount)} snapshots`;
  lines.push(status.countedCount < status.snapshotFileCount ? `${counted}; the rest were written before anything counted` : counted);
  if (status.countedCount === 0) {
    lines.push("");
  } else if (status.overlaps.length === 0) {
    lines.push("  carrying    none — every counted walk read a ranking that held still", "");
  } else {
    let rows = 0;
    for (const overlap of status.overlaps) {
      rows += overlap.overlapRows;
    }
    lines.push(`  carrying    ${formatInteger(status.overlaps.length)} snapshots, ${formatInteger(rows)} rows in total`, "");
    for (const overlap of [...status.overlaps].sort((left, right) => right.overlapRows - left.overlapRows)) {
      lines.push(`  ${overlap.world.padEnd(9)} ${overlap.id.padEnd(21)} ${formatInteger(overlap.overlapRows).padStart(5)} rows`);
    }
    // The other direction of the same movement leaves nothing on the page to count, so this is a
    // floor under how far the ranking moved, never a count of what the walk missed (R6).
    lines.push("", "  A walk that repeated rows also stepped over some. Those leave no trace.", "");
  }
  return `${lines.join("\n")}\n`;
}

export function formatByteSize(bytes: number): string {
  if (bytes >= BYTES_IN_GIGABYTE) {
    return `${formatDecimal(bytes / BYTES_IN_GIGABYTE, 2)} GB`;
  }
  if (bytes >= BYTES_IN_MEGABYTE) {
    return `${formatDecimal(bytes / BYTES_IN_MEGABYTE, 1)} MB`;
  }
  if (bytes >= BYTES_IN_KILOBYTE) {
    return `${formatDecimal(bytes / BYTES_IN_KILOBYTE, 1)} KB`;
  }
  return `${formatInteger(bytes)} B`;
}
