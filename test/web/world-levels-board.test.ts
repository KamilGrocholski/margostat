import { describe, expect, test } from "bun:test";
import { Window, type Element as HappyElement } from "happy-dom";
import { PROFESSIONS } from "@/shared/vocabulary.ts";
import { foldProfessionShares } from "@/web/fold-comparison.ts";
import { LEVEL_BAR_GAP } from "@/web/fold-level-bar.ts";
import { WORLD_LEVELS_BOARD, type WorldLevelsBoard, type WorldLevelsReading } from "@/web/fold-world-levels.ts";
import { VIEW_STATE_DEFAULT, type ViewState } from "@/web/view-state.ts";
import {
  applyLevelsBoardIntent,
  composeWorldLevelsMarkup,
  LEVELS_BOARD_INTENT,
  LEVELS_BOARD_STATE_DEFAULT,
  NAMED_RANGES_ASKED,
  type NamedRangeAsked,
  type LevelsBoardState,
} from "@/web/world-levels-board.ts";
import { composeMarkup } from "@/web/markup.ts";

const view = (patch: Partial<ViewState> = {}): ViewState => ({ ...VIEW_STATE_DEFAULT, tab: "swiat", world: "aether", section: "poziomy", range: { from: 10, to: 12 }, ...patch });

// Level 10: Wojownik 5 → 3 and Mag 1 → 2. Level 11: nobody in either. Level 12: Wojownik 0 → 4.
const LEVELS = [
  { level: 10, counts: [3, 2, 0, 0, 0, 0], baseCounts: [5, 1, 0, 0, 0, 0] },
  { level: 11, counts: [0, 0, 0, 0, 0, 0], baseCounts: [0, 0, 0, 0, 0, 0] },
  { level: 12, counts: [4, 0, 0, 0, 0, 0], baseCounts: [0, 0, 0, 0, 0, 0] },
];
// The levels as the fold hands them: the kept professions summed, every one of the six a row.
const levelCounts = (kept: readonly number[] = VIEW_STATE_DEFAULT.professions, isCompared = true) =>
  LEVELS.map(({ level, counts, baseCounts }) => {
    const sumKept = (values: number[]) => values.reduce((sum, value, index) => (kept.includes(PROFESSIONS[index]!.id) ? sum + value : sum), 0);
    return {
      level,
      total: sumKept(counts),
      baseTotal: isCompared ? sumKept(baseCounts) : null,
      professions: PROFESSIONS.map(({ id, name }, index) => ({ id, name, count: counts[index]!, baseCount: isCompared ? baseCounts[index]! : null })),
    };
  });
const reading = (patch: Partial<WorldLevelsReading<NamedRangeAsked>> = {}): WorldLevelsReading<NamedRangeAsked> => ({
  atDay: "2026-12-13",
  comparison: { day: "2026-12-02", elapsedDays: 11, count: 6 },
  firstDay: "2026-04-17",
  top: 395,
  from: 10,
  to: 12,
  series: [4, 6, 9],
  count: 9,
  firstCount: 4,
  peakLevel: 10,
  levels: levelCounts(),
  focus: null,
  professions: foldProfessionShares([7, 2, 0, 0, 0, 0], [5, 1, 0, 0, 0, 0]),
  isSmall: true,
  ranges: NAMED_RANGES_ASKED.map((range, index) => (index === 0 ? { range, count: 110, baseCount: 100, firstCount: 0 } : { range, count: 50, baseCount: 50, firstCount: 40 })),
  ...patch,
});
const board = (patch: Partial<WorldLevelsReading<NamedRangeAsked>> = {}): WorldLevelsBoard<NamedRangeAsked> => ({ kind: WORLD_LEVELS_BOARD.drawn, reading: reading(patch) });

function draw(drawn: WorldLevelsBoard<NamedRangeAsked>, shown: ViewState = view(), state: LevelsBoardState = LEVELS_BOARD_STATE_DEFAULT) {
  const window = new Window();
  // The title and its line stand above the bar on the page; here they head the board as they did
  const board = composeWorldLevelsMarkup(drawn, shown, state);
  window.document.body.innerHTML = composeMarkup`<h1>${board.title}</h1><p class="small">${board.line}</p>${board.body}`.html;
  const document = window.document;
  const tables = [...document.querySelectorAll("table")];
  const cellsOf = (row: HappyElement) => [...row.querySelectorAll("td")].map((cell) => `${cell.className}|${cell.textContent!.trim().replace(/ /g, " ")}`);
  return {
    document,
    text: document.body.textContent!.replace(/ /g, " "),
    bars: [...document.querySelectorAll(".level-bar")].map((bar) => [
      bar.getAttribute("data-level-focus"),
      bar.querySelector(".level-bar-fill")!.getAttribute("style"),
      bar.querySelectorAll(".level-bar-fill > div").length,
      bar.querySelector(".level-bar-base")?.getAttribute("style") ?? null,
    ]),
    professionBars: [...document.querySelectorAll('[data-profession-ranking="size"] .profession-bar')].map((row) => [
      row.firstElementChild!.textContent,
      row.querySelector(".profession-bar-fill")?.getAttribute("style") ?? null,
      row.querySelector(".profession-bar-base")?.getAttribute("style") ?? null,
      [...row.querySelectorAll(":scope > .number")].map((cell) => cell.textContent!.replace(/ /g, " ")).join(" | "),
    ]),
    professionGrowths: [...document.querySelectorAll("[data-profession-ranking]")].map((ranking) =>
      [...ranking.querySelectorAll(".profession-bar")].map((row) => `${row.getAttribute("data-profession")} ${row.querySelector(":scope > .number:last-child")!.textContent}`),
    ),
    rangeRows: tables.flatMap((table) => [...table.querySelectorAll("tbody tr")].map(cellsOf)),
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
    const { bars } = draw(board({ comparison: null, levels: levelCounts([2], false) }), view({ professions: [2] }));
    expect(bars.map(([, height, parts, mark]) => [height, parts, mark])).toEqual([
      ["height: 100.0%", 1, null],
      ["height: 0.0%", 0, null],
      ["height: 0.0%", 0, null],
    ]);
  });
});

describe("no table of professions level by level", () => {
  test("it was dropped as too long (2026-12-14): the named ranges' tables are all", () => {
    const { document, text } = draw(board());
    expect(text).not.toContain("Profesje poziom po poziomie");
    expect(document.querySelectorAll("table")).toHaveLength(5);
  });
});

describe("the professions and the tiles", () => {
  test("the whole range, then one level with the way back", () => {
    expect(draw(board()).text).toContain("Profesje: przedział 10–12 (9 graczy)");
    const focused = draw(board({ focus: 12 }), view(), { ...LEVELS_BOARD_STATE_DEFAULT, focus: 12 });
    expect(focused.text).toContain("Profesje: poziom 12 (9 graczy)");
    expect(focused.document.querySelector('button[data-level-focus=""]')!.textContent).toBe("← cały przedział 10–12");
    expect(focused.document.querySelector('.level-bar[data-level-focus="12"]')!.getAttribute("aria-pressed")).toBe("true");
  });

  test("the professions as bars, the most numerous first, the comparison a mark on one scale", () => {
    const { professionBars, professionGrowths, text } = draw(board(), view({ professions: [1, 2, 3] }));
    // 7 and 2 of 9 against 5 and 1 of 6: the widest is Wojownik's 83,3% before.
    expect(professionBars).toEqual([
      ["Wojownik", "width: 93.3%", "left: 100.0%", "7 · 77,8% | −5,56 pp"],
      ["Mag", "width: 26.7%", "left: 20.0%", "2 · 22,2% | +5,56 pp"],
      ["Paladyn", "width: 0.0%", "left: 0.0%", "0 · 0,0% | ±0,00 pp"],
    ]);
    // Size, then growth in percent (Paladyn's against nobody, last), then growth in players
    expect(professionGrowths).toEqual([
      ["w −5,56 pp", "m +5,56 pp", "p ±0,00 pp"],
      ["m ▲ +100,0%", "w ▲ +40,0%", "p —"],
      ["w ▲ +2", "m ▲ +1", "p ±0"],
    ]);
    expect(text).toContain("Udział ze wszystkich sześciu profesji. Kreska: udział 2 grudnia 2026.");
  });

  test("a small selection is said beside its bars", () => {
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

  test("a table's range is its map's where the game limits every map in it, and only a range where it does not", () => {
    const { document } = draw(board());
    const headings = [...document.querySelectorAll(".range-tables thead tr")].map((row) => [...row.querySelectorAll("th")].slice(0, 2).map((cell) => cell.textContent));
    // Of the Elity II, only nine limit their map; the other hundred have our level ± 13.
    expect(headings).toEqual([
      ["Kolosy", "Mapa"],
      ["Tytani", "Mapa"],
      ["Krwawa Łaźnia", "Mapa"],
      ["Kopalnie", "Mapa"],
      ["Elity II", "Przedział"],
    ]);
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
    expect(applyLevelsBoardIntent(focused, { kind: LEVELS_BOARD_INTENT.abyss, level: 120 }).abyssLevel).toBe(120);
  });
});

describe("a gap", () => {
  test("is said in the board's place, under its heading", () => {
    const { text, document } = draw({ kind: WORLD_LEVELS_BOARD.gap, gap: LEVEL_BAR_GAP.daysBetweenPresets });
    expect(document.querySelector("h1")!.textContent).toBe("Aether · Poziomy");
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
    const first = board({ comparison: null, levels: levelCounts(VIEW_STATE_DEFAULT.professions, false) });
    const tip = draw(first).document.querySelector('.level-bar[data-level-focus="10"] .tip-content')!;
    expect(tip.querySelector(".quiet")!.textContent).toBe("13 grudnia 2026");
    expect(tip.querySelector(".tip-total")!.textContent).toBe("Razem: 5");
    expect(tip.querySelectorAll(".rise, .fall")).toHaveLength(0);
  });
});
