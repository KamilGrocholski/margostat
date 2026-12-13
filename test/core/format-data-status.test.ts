import { describe, expect, test } from "bun:test";
import { formatByteSize, formatDataStatus, PAGES_LIMIT_BYTES, type DataStatus } from "@/src/core/format-data-status.ts";

describe("a size in bytes", () => {
  test("each rung starts at its own power of 1024, and the one below stays on the rung below", () => {
    expect(formatByteSize(0)).toBe("0 B");
    expect(formatByteSize(1)).toBe("1 B");
    expect(formatByteSize(1023)).toBe("1023 B");
    expect(formatByteSize(1024)).toBe("1.0 KB");
    expect(formatByteSize(1024 * 1024 - 1)).toBe("1024.0 KB");
    expect(formatByteSize(1024 * 1024)).toBe("1.0 MB");
    expect(formatByteSize(PAGES_LIMIT_BYTES - 1)).toBe("1024.0 MB");
    expect(formatByteSize(PAGES_LIMIT_BYTES)).toBe("1.00 GB");
  });
});

const STATUS: DataStatus = {
  publicDirectory: "public",
  worlds: [
    { world: "aether", snapshotGzipBytes: 20_000, snapshotCount: 3, historyGzipBytes: 50_000 },
    { world: "brutal", snapshotGzipBytes: 900, snapshotCount: 5, historyGzipBytes: 4_000_000 },
    { world: "celestia", snapshotGzipBytes: 900, snapshotCount: 1, historyGzipBytes: 50_000 },
  ],
  snapshotFileCount: 9,
  artefactBytes: PAGES_LIMIT_BYTES / 4,
  trendsGzipBytes: 2048,
  countedCount: 4,
  overlaps: [
    { world: "aether", id: "2026-12-01T00-00-00", overlapRows: 2 },
    { world: "brutal", id: "2026-12-02T00-00-00", overlapRows: 52 },
  ],
};

describe("the report", () => {
  test("rounds are the longest history, worlds dearest first with ties in their order, repeats largest first", () => {
    expect(formatDataStatus(STATUS)).toBe(
      [
        "",
        "Data in public/ — measured just now, not remembered",
        "",
        "  worlds     3",
        "  snapshots  9",
        "  rounds     5  (the longest history; a world that joined late has fewer)",
        "  artefact   256.0 MB of 1.00 GB — 25.0% of the Pages limit",
        "  trends     2.0 KB gzipped — what every visitor downloads",
        "",
        "What a filtering visitor downloads — AGENTS.md §9.9",
        "(one snapshot for the cross-section; the whole history once a filter moves)",
        "",
        "  world      snapshot   snapshots   whole history",
        "  brutal        900 B           5      3.8 MB gzipped",
        "  aether      19.5 KB           3     48.8 KB gzipped",
        "  celestia      900 B           1     48.8 KB gzipped",
        "",
        "  worst case  3.8 MB — brutal, the most a single filtering visitor downloads",
        "",
        "Rows a walk fetched twice and dropped before writing — AGENTS.md §9.2",
        "",
        "  counted in  4 of 9 snapshots; the rest were written before anything counted",
        "  carrying    2 snapshots, 54 rows in total",
        "",
        "  brutal    2026-12-02T00-00-00      52 rows",
        "  aether    2026-12-01T00-00-00       2 rows",
        "",
        "  A walk that repeated rows also stepped over some. Those leave no trace.",
        "",
        "",
      ].join("\n"),
    );
  });

  test("every snapshot counted and none repeating says the ranking held still; none counted says nothing more", () => {
    const still = formatDataStatus({ ...STATUS, countedCount: 9, overlaps: [] });
    expect(still).toContain("  counted in  9 of 9 snapshots\n  carrying    none — every counted walk read a ranking that held still\n\n");
    expect(still).not.toContain("the rest were written");
    const none = formatDataStatus({ ...STATUS, countedCount: 0, overlaps: [] });
    expect(none).toEndWith("  counted in  0 of 9 snapshots; the rest were written before anything counted\n\n");
  });
});
