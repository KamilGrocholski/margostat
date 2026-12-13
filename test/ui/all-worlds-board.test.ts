import { describe, expect, test } from "bun:test";
import { Window } from "happy-dom";
import { ALL_WORLDS_BOARD, MISSING_REASON, type AllWorldsBoard, type WorldRow } from "@/src/core/fold-all-worlds.ts";
import { LEVEL_BAR_GAP } from "@/src/core/fold-level-bar.ts";
import { VIEW_STATE_DEFAULT } from "@/src/core/view-state.ts";
import { composeAllWorldsMarkup } from "@/src/ui/all-worlds-board.ts";

const row = (patch: Partial<WorldRow>): WorldRow => ({
  world: "aether",
  count: 110,
  baseCount: 100,
  change: 10,
  percent: 10,
  percentPerWeek: 7,
  atIndex: 1,
  baseIndex: 0,
  atDay: "2026-12-13",
  baseDay: "2026-12-02",
  isSmall: false,
  isOtherPeriod: false,
  ...patch,
});

const board = (rows: WorldRow[]): AllWorldsBoard => ({
  kind: ALL_WORLDS_BOARD.drawn,
  reading: {
    commonDay: "2026-12-13",
    rows,
    missing: [
      { world: "luvia", reason: MISSING_REASON.notTracked },
      { world: "perkun", reason: MISSING_REASON.unread },
    ],
    total: { count: 110, baseCount: 100, worldCount: 1 },
    professions: null,
  },
  chart: null,
  files: { needed: 2, read: 1, unread: [], remainingBytes: 40_000 },
});

function draw(drawn: AllWorldsBoard) {
  const window = new Window();
  window.document.body.innerHTML = composeAllWorldsMarkup(drawn, VIEW_STATE_DEFAULT).html;
  const cells = [...window.document.querySelectorAll("tbody tr")].map((tableRow) => [...tableRow.querySelectorAll("td")].map((cell) => `${cell.className}|${cell.textContent}`));
  return { text: window.document.body.textContent!, cells };
}

describe("the table's marks", () => {
  test("a rate that rounds to ±0,0% is toned as no change, whatever its sign", () => {
    const { cells } = draw(board([row({ percentPerWeek: 0.04 }), row({ world: "brutal", percentPerWeek: -0.06, change: -1 })]));
    expect(cells.map((cells) => cells[3])).toEqual(["number quiet|±0,0%", "number fall|−0,1%"]);
  });

  test("another day is marked beside its period, a small world beside its rate, and a world left out says why", () => {
    const { cells, text } = draw(board([row({ isOtherPeriod: true, atDay: "2026-08-01", baseDay: "2026-07-21" }), row({ world: "brutal", isSmall: true })]));
    expect(cells[0]![4]).toBe("period suspect|21.07 → 01.08 · inny okres");
    expect(cells[1]![3]).toBe("number suspect|+7,0% *");
    expect(cells.slice(2)).toEqual([
      ["|luvia", "quiet|jeszcze nieśledzony"],
      ["|perkun", "quiet|nie udało się wczytać jego poziomów"],
    ]);
    expect(text).toContain("* Mniej niż 50 graczy");
    // The professions wait for the world files, counted as they come.
    expect(text).toContain("Wczytywanie poziomów każdego świata, żeby podzielić je na profesje: 1 z 2, zostało ~40 KB.");
  });

  test("what cannot be counted is said in the board's place", () => {
    const { text, cells } = draw({ kind: ALL_WORLDS_BOARD.gap, gap: LEVEL_BAR_GAP.filesOutOfStep });
    expect(cells).toEqual([]);
    expect(text).toContain("Pliki strony są właśnie aktualizowane");
  });
});
