import { describe, expect, test } from "bun:test";
import { Window, type Element as HappyElement } from "happy-dom";
import { foldProfessionShares } from "@/src/core/fold-comparison.ts";
import { LEVEL_BAR_GAP } from "@/src/core/fold-level-bar.ts";
import { WORLD_LEVELS_BOARD, type WorldLevelsBoard, type WorldLevelsReading } from "@/src/core/fold-world-levels.ts";
import { VIEW_STATE_DEFAULT, type ViewState } from "@/src/core/view-state.ts";
import {
  applyLevelsBoardIntent,
  composeWorldLevelsMarkup,
  formatLevelCount,
  LEVEL_CELLS,
  LEVELS_BOARD_INTENT,
  LEVELS_BOARD_STATE_DEFAULT,
  NAMED_RANGES_ASKED,
  type LevelsBoardState,
} from "@/src/ui/world-levels-board.ts";

const view = (patch: Partial<ViewState> = {}): ViewState => ({ ...VIEW_STATE_DEFAULT, tab: "swiat", world: "aether", section: "poziomy", range: { from: 10, to: 12 }, ...patch });

// Level 10: Wojownik 5 → 3 and Mag 1 → 2. Level 11: nobody in either. Level 12: Wojownik 0 → 4.
const levels = [
  { level: 10, counts: [3, 2, 0, 0, 0, 0], baseCounts: [5, 1, 0, 0, 0, 0] },
  { level: 11, counts: [0, 0, 0, 0, 0, 0], baseCounts: [0, 0, 0, 0, 0, 0] },
  { level: 12, counts: [4, 0, 0, 0, 0, 0], baseCounts: [0, 0, 0, 0, 0, 0] },
];
const reading = (patch: Partial<WorldLevelsReading> = {}): WorldLevelsReading => ({
  atDay: "2026-12-13",
  baseDay: "2026-12-02",
  firstDay: "2026-04-17",
  elapsedDays: 11,
  top: 395,
  from: 10,
  to: 12,
  series: [4, 6, 9],
  count: 9,
  baseCount: 6,
  firstCount: 4,
  peakLevel: 10,
  levels,
  focus: null,
  professions: foldProfessionShares([7, 2, 0, 0, 0, 0], [5, 1, 0, 0, 0, 0]),
  isSmall: true,
  ranges: NAMED_RANGES_ASKED.map((_, index) => (index === 0 ? { count: 110, baseCount: 100, firstCount: 0 } : { count: 50, baseCount: 50, firstCount: 40 })),
  ...patch,
});
const board = (patch: Partial<WorldLevelsReading> = {}): WorldLevelsBoard => ({ kind: WORLD_LEVELS_BOARD.drawn, reading: reading(patch) });

function draw(drawn: WorldLevelsBoard, shown: ViewState = view(), state: LevelsBoardState = LEVELS_BOARD_STATE_DEFAULT) {
  const window = new Window();
  window.document.body.innerHTML = composeWorldLevelsMarkup(drawn, shown, state).html;
  const document = window.document;
  const tables = [...document.querySelectorAll("table")];
  const cellsOf = (row: HappyElement) => [...row.querySelectorAll("td")].map((cell) => `${cell.className}|${cell.textContent!.trim().replace(/ /g, " ")}`);
  return {
    document,
    text: document.body.textContent!.replace(/ /g, " "),
    levelRows: [...document.querySelectorAll(".level-row")].map(cellsOf),
    levelFoot: [...(tables[1]?.querySelectorAll("tfoot td") ?? [])].map((cell) => `${cell.className}|${cell.textContent!.trim()}`),
    bars: [...document.querySelectorAll(".level-bar")].map((bar) => [
      bar.getAttribute("data-level-focus"),
      bar.querySelector(".level-bar-fill")!.getAttribute("style"),
      bar.querySelectorAll(".level-bar-fill > div").length,
      bar.querySelector(".level-bar-base")?.getAttribute("style") ?? null,
    ]),
    rangeRows: [...tables.slice(2)].flatMap((table) => [...table.querySelectorAll("tbody tr")].map(cellsOf)),
  };
}

describe("the bars", () => {
  test("one per level of the range, nobody's included, scaled to the highest of both snapshots, the comparison a mark", () => {
    const { bars } = draw(board());
    // The highest is level 10 before: 6.
    expect(bars).toEqual([
      ["10", "height: 83.3%", 2, "bottom: 100.0%"],
      ["11", "height: 0.0%", 0, "bottom: 0.0%"],
      ["12", "height: 66.7%", 1, "bottom: 0.0%"],
    ]);
  });

  test("only the kept professions are stacked, and with no comparison there is no mark", () => {
    const { bars } = draw(board({ baseDay: null, baseCount: null, levels: levels.map(({ level, counts }) => ({ level, counts, baseCounts: null })) }), view({ professions: [2] }));
    expect(bars.map(([, height, parts, mark]) => [height, parts, mark])).toEqual([
      ["height: 100.0%", 1, null],
      ["height: 0.0%", 0, null],
      ["height: 0.0%", 0, null],
    ]);
  });
});

describe("the level table", () => {
  test("by count: a level nobody stood on in either is left out and counted in the note, the most of a level in bold", () => {
    const { levelRows, levelFoot, text, document } = draw(board());
    expect(levelRows.map((row) => row.slice(0, 4))).toEqual([
      ["number|10", "number|5", "number|3", "number|2"],
      ["number|12", "number|4", "number|4", "number quiet|·"],
    ]);
    expect(document.querySelector('.level-row[data-level-focus="10"] strong')!.textContent).toBe("3");
    expect(levelFoot.slice(0, 4)).toEqual(["number|10–12", "number|9", "number|7", "number|2"]);
    expect(text).toContain("1 poziom bez graczy w obu migawkach — pominięte.");
  });

  test("by change: every cell signed and toned, and no change a dot", () => {
    const { levelRows, levelFoot, text } = draw(board(), view(), { ...LEVELS_BOARD_STATE_DEFAULT, cells: LEVEL_CELLS.change });
    expect(levelRows.map((row) => row.slice(0, 5))).toEqual([
      ["number|10", "number fall|−1", "number fall|−2", "number rise|+1", "number quiet|·"],
      ["number|12", "number rise|+4", "number rise|+4", "number quiet|·", "number quiet|·"],
    ]);
    expect(levelFoot.slice(0, 4)).toEqual(["number|10–12", "number rise|+3", "number rise|+2", "number rise|+1"]);
    expect(text).toContain("Zmiana liczby graczy od 2 grudnia 2026, poziom po poziomie.");
  });

  test("with no comparison there is no change to show, whatever the board kept", () => {
    const first = board({ baseDay: null, baseCount: null, levels: levels.map(({ level, counts }) => ({ level, counts, baseCounts: null })) });
    const { levelRows, document } = draw(first, view(), { ...LEVELS_BOARD_STATE_DEFAULT, cells: LEVEL_CELLS.change });
    expect(levelRows.map((row) => row[1])).toEqual(["number|5", "number|4"]);
    expect(document.querySelectorAll("[data-level-cells]")).toHaveLength(0);
  });

  test("only the kept professions are columns", () => {
    const { document } = draw(board(), view({ professions: [1, 6] }));
    expect([...document.querySelectorAll(".ranking")[1]!.querySelectorAll("thead th")].map((cell) => cell.textContent!.trim())).toEqual(["Poziom", "Razem", "Wojownik", "Łowca"]);
  });
});

describe("the professions and the tiles", () => {
  test("the whole range, then one level with the way back", () => {
    expect(draw(board()).text).toContain("Profesje: przedział 10–12 (9 graczy)");
    const focused = draw(board({ focus: 12 }));
    expect(focused.text).toContain("Profesje: poziom 12 (9 graczy)");
    expect(focused.document.querySelector('button[data-level-focus=""]')!.textContent).toBe("← cały przedział 10–12");
    expect(focused.document.querySelector('.level-row[data-level-focus="12"]')!.getAttribute("aria-selected")).toBe("true");
  });

  test("a small selection is said beside its table", () => {
    expect(draw(board()).text).toContain("Tylko 9 graczy: każda zmiana udziału to kilka osób, nie trend.");
    expect(draw(board({ isSmall: false })).text).not.toContain("Tylko 9 graczy");
  });

  test("the range against the comparison and against the first, each a sign and a percentage", () => {
    const { text, document } = draw(board());
    expect(text).toContain("W przedziale 10–12");
    expect(text).toContain("▲ +3 · +50,0% od 2 grudnia 2026");
    expect(text).toContain("Od 17 kwietnia 2026");
    expect(text).toContain("▲ +5 · +125,0%");
    expect(text).toContain("Przedział w 3 migawkach");
    expect(document.querySelector(".spark polyline")!.getAttribute("points")).toBe("0.0,44.0 100.0,28.0 200.0,4.0");
  });
});

describe("the named ranges", () => {
  test("a chip per range, pressed where it is the page's range, an open one to the top", () => {
    const { document } = draw(board({ from: 22, to: 61 }));
    const mamlambo = document.querySelector('.chip[data-range-from="22"][data-range-to="61"]')!;
    expect(mamlambo.getAttribute("aria-pressed")).toBe("true");
    expect(document.querySelectorAll('.chip[data-range-from][aria-pressed="true"]')).toHaveLength(1);
    expect(document.querySelector('.chip[data-range-from="287"]')!.getAttribute("data-range-to")).toBe("");
    expect(document.querySelectorAll(".chips .chip[data-range-from]").length).toBe(NAMED_RANGES_ASKED.length + 1);
  });

  test("the table: count, change with its percentage, and since the first, which is a dash against nobody", () => {
    const { rangeRows } = draw(board());
    expect(rangeRows).toHaveLength(NAMED_RANGES_ASKED.length);
    expect(rangeRows[0]).toEqual(["|Mamlambo", "number|22–61", "number|110", "number rise|▲ +10 · +10,0%", "number quiet|—"]);
    expect(rangeRows[1]).toEqual(["|Regulus Mętnooki", "number|49–88", "number|50", "number quiet|±0 · +0,0%", "number rise|+25,0%"]);
  });

  test("Otchłań: its opponents for the level kept, the lower side said to be ours", () => {
    const { document, text } = draw(board(), view(), { ...LEVELS_BOARD_STATE_DEFAULT, abyssLevel: 250 });
    expect((document.querySelector("input[data-abyss]") as unknown as HTMLInputElement).value).toBe("250");
    const chip = document.querySelector("input[data-abyss]")!.closest(".chips")!.querySelector("button")!;
    expect(chip.textContent).toBe("Przeciwnicy możliwi dla poziomu 250: 235–265");
    expect(chip.getAttribute("data-range-to")).toBe("265");
    expect(text).toContain("dolną wyliczamy sami");
    expect(draw(board(), view(), { ...LEVELS_BOARD_STATE_DEFAULT, abyssLevel: 300 }).text).toContain("Przeciwnicy możliwi dla poziomu 300: 285–300+");
  });
});

describe("the board's own state", () => {
  test("a second press on the focused level lets it go", () => {
    const focused = applyLevelsBoardIntent(LEVELS_BOARD_STATE_DEFAULT, { kind: LEVELS_BOARD_INTENT.focus, level: 64 });
    expect(focused.focus).toBe(64);
    expect(applyLevelsBoardIntent(focused, { kind: LEVELS_BOARD_INTENT.focus, level: 64 }).focus).toBeNull();
    expect(applyLevelsBoardIntent(focused, { kind: LEVELS_BOARD_INTENT.focus, level: 65 }).focus).toBe(65);
    expect(applyLevelsBoardIntent(focused, { kind: LEVELS_BOARD_INTENT.cells, cells: LEVEL_CELLS.change })).toEqual({ ...focused, cells: LEVEL_CELLS.change });
    expect(applyLevelsBoardIntent(focused, { kind: LEVELS_BOARD_INTENT.abyss, level: 120 }).abyssLevel).toBe(120);
  });

  test("levels left out are counted in Polish plurals", () => {
    expect([1, 2, 4, 5, 12, 22, 25, 112].map(formatLevelCount)).toEqual(["1 poziom", "2 poziomy", "4 poziomy", "5 poziomów", "12 poziomów", "22 poziomy", "25 poziomów", "112 poziomów"]);
  });
});

describe("a gap", () => {
  test("is said in the board's place, under its heading", () => {
    const { text, document } = draw({ kind: WORLD_LEVELS_BOARD.gap, gap: LEVEL_BAR_GAP.daysBetweenPresets });
    expect(document.querySelector("h1")!.textContent).toBe("aether · Poziomy");
    expect(text).toContain("Poziomy świata liczą tylko graczy online dziś");
    expect(document.querySelectorAll("table")).toHaveLength(0);
  });
});

describe("a bar's tooltip", () => {
  test("the level, each kept profession someone stood on, the most first, its share and change, and the total", () => {
    const { document } = draw(board());
    const tip = document.querySelector('.level-bar[data-level-focus="10"] .tip-content')!;
    expect(tip.querySelector("strong")!.textContent).toBe("Poziom 10");
    expect(tip.querySelector(".quiet")!.textContent).toBe("13 grudnia 2026 · zmiana od 2 grudnia 2026");
    expect([...tip.querySelectorAll(".tip-row")].map((row) => [...row.querySelectorAll("span")].map((span) => `${span.className}|${span.textContent}`))).toEqual([
      ["swatch swatch-w|", "|Wojownik", "number|3", "number quiet|60,0%", "fall|−2"],
      ["swatch swatch-m|", "|Mag", "number|2", "number quiet|40,0%", "rise|+1"],
    ]);
    expect(tip.querySelector(".tip-total")!.textContent).toBe("Razem: 5 · −1");
    expect(document.querySelector('.level-bar[data-level-focus="11"] .tip-row')).toBeNull();
    expect(document.querySelector('.level-bar[data-level-focus="11"]')!.hasAttribute("data-tip")).toBe(true);
  });

  test("with no comparison, no change is told", () => {
    const first = board({ baseDay: null, baseCount: null, levels: levels.map(({ level, counts }) => ({ level, counts, baseCounts: null })) });
    const tip = draw(first).document.querySelector('.level-bar[data-level-focus="10"] .tip-content')!;
    expect(tip.querySelector(".quiet")!.textContent).toBe("13 grudnia 2026");
    expect(tip.querySelector(".tip-total")!.textContent).toBe("Razem: 5");
    expect(tip.querySelectorAll(".rise, .fall")).toHaveLength(0);
  });
});
