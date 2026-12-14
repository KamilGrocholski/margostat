import { describe, expect, test } from "bun:test";
import { Window } from "happy-dom";
import { ALL_WORLDS_BOARD, MISSING_REASON, type AllWorldsBoard, type IndexChart, type WorldRow } from "@/src/core/fold-all-worlds.ts";
import { LEVEL_BAR_GAP } from "@/src/core/fold-level-bar.ts";
import { VIEW_STATE_DEFAULT } from "@/src/core/view-state.ts";
import {
  ALL_WORLDS_BOARD_INTENT,
  ALL_WORLDS_BOARD_STATE_DEFAULT,
  applyAllWorldsBoardIntent,
  composeAllWorldsMarkup,
  type AllWorldsBoardState,
} from "@/src/ui/all-worlds-board.ts";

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

const DAY = 86_400_000;
const START = Date.parse("2026-11-01T00:00:00.000Z");
// Three worlds on the chart: aether rose, brutal fell, and "stara" is no tracked world.
const CHART: IndexChart = {
  start: START,
  end: START + 20 * DAY,
  lines: [
    { world: "aether", startedAt: [START, START + 20 * DAY], counts: [50, 60], indexes: [100, 120], isOtherPeriod: false },
    { world: "brutal", startedAt: [START, START + 20 * DAY], counts: [50, 40], indexes: [100, 80], isOtherPeriod: false },
    { world: "stara", startedAt: [START, START + 10 * DAY], counts: [50, 50], indexes: [100, 100], isOtherPeriod: false },
  ],
  riser: "aether",
  faller: "brutal",
};

const board = (rows: WorldRow[], chart: IndexChart | null = null): AllWorldsBoard => ({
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
  chart,
  files: { needed: 2, read: 1, unread: [], remainingBytes: 40_000 },
});

function draw(drawn: AllWorldsBoard, state: AllWorldsBoardState = ALL_WORLDS_BOARD_STATE_DEFAULT) {
  const window = new Window();
  window.document.body.innerHTML = composeAllWorldsMarkup(drawn, VIEW_STATE_DEFAULT, state).html;
  const document = window.document;
  const cells = [...document.querySelectorAll("tbody tr")].map((tableRow) => [...tableRow.querySelectorAll("td")].map((cell) => `${cell.className}|${cell.textContent}`));
  // Each line as drawn, in drawing order: its world and its classes
  const lines = [...document.querySelectorAll(".index-line")].map((line) => `${line.getAttribute("data-world-pick")}|${line.getAttribute("class")!.split(/\s+/).filter(Boolean).join(" ")}`);
  const swatches = [...document.querySelectorAll("tr[data-world-pick]")].map((tableRow) => `${tableRow.getAttribute("data-world-pick")}|${tableRow.getAttribute("aria-selected")}|${tableRow.querySelector(".swatch")!.getAttribute("class")!.split(/\s+/).filter(Boolean).join(" ")}`);
  return { text: document.body.textContent!, cells, lines, swatches, document };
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

describe("the worlds a click puts on the chart", () => {
  const rows = [row({}), row({ world: "brutal", change: -20 }), row({ world: "stara" })];

  test("with none picked every world is drawn in its hue, a world nobody tracks quiet, and each line can be clicked", () => {
    const { lines, swatches, text, document } = draw(board(rows, CHART));
    expect(lines).toEqual(["aether|index-line world-aether", "brutal|index-line world-brutal", "stara|index-line"]);
    expect(swatches).toEqual(["aether|false|swatch swatch-world world-aether", "brutal|false|swatch swatch-world world-brutal", "stara|false|swatch swatch-world"]);
    expect(text).toContain("wszystkie światy");
    expect(document.querySelector("[data-world-clear]")).toBeNull();
    // The fastest riser and faller keep their sign at the line's end
    expect([...document.querySelectorAll(".index-line text")].map((label) => label.textContent)).toEqual(["▲ aether", "▼ brutal", "stara"]);
  });

  test("picked, a world is drawn last and thick, the rest grey, and the chart can be shown whole again", () => {
    const { lines, swatches, text, document } = draw(board(rows, CHART), { picked: ["brutal"] });
    expect(lines).toEqual(["aether|index-line index-line-off", "stara|index-line index-line-off", "brutal|index-line index-line-picked world-brutal"]);
    expect(swatches).toEqual(["aether|false|swatch swatch-world", "brutal|true|swatch swatch-world world-brutal", "stara|false|swatch swatch-world"]);
    expect(document.querySelector('tr[data-world-pick="brutal"] .world-name')!.getAttribute("aria-pressed")).toBe("true");
    expect(document.querySelector('tr[data-world-pick="aether"] .world-name')!.getAttribute("class")).toBe("world-name quiet");
    expect(text).toContain("wybrane: brutal");
    expect(document.querySelector("[data-world-clear]")!.textContent).toBe("Pokaż wszystkie");
  });

  test("a world picked that is no longer in the table picks nothing", () => {
    const { lines, text } = draw(board(rows, CHART), { picked: ["zorza"] });
    expect(lines.every((line) => !line.includes("index-line-off"))).toBe(true);
    expect(text).toContain("wszystkie światy");
  });

  test("a click adds a world, a second takes it off, and clearing shows every world", () => {
    const one = applyAllWorldsBoardIntent(ALL_WORLDS_BOARD_STATE_DEFAULT, { kind: ALL_WORLDS_BOARD_INTENT.toggle, world: "aether" });
    const two = applyAllWorldsBoardIntent(one, { kind: ALL_WORLDS_BOARD_INTENT.toggle, world: "brutal" });
    expect(two.picked).toEqual(["aether", "brutal"]);
    expect(applyAllWorldsBoardIntent(two, { kind: ALL_WORLDS_BOARD_INTENT.toggle, world: "aether" }).picked).toEqual(["brutal"]);
    expect(applyAllWorldsBoardIntent(two, { kind: ALL_WORLDS_BOARD_INTENT.clear }).picked).toEqual([]);
  });
});
