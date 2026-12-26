import { describe, expect, test } from "bun:test";
import { Window } from "happy-dom";
import { ALL_WORLDS_BOARD, MISSING_REASON, type AllWorldsBoard, type IndexChart, type IndexLine, type WorldRow } from "@/web/fold-all-worlds.ts";
import { LEVEL_BAR_GAP } from "@/web/fold-level-bar.ts";
import { VIEW_STATE_DEFAULT } from "@/web/view-state.ts";
import {
  composeAllWorldsMarkup,
} from "@/web/all-worlds-board.ts";
import { ALL_WORLDS_BOARD_STATE_DEFAULT, RANKING_ORDER, type AllWorldsBoardState } from "@/web/all-worlds-board-state.ts";
import { composeMarkup } from "@/web/markup.ts";
import { foldProfessionShares } from "@/web/fold-comparison.ts";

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
// A world's line as the fold hands it: its counts, their change since the first, and that change in percent of it.
const indexLine = (world: string, startedAt: number[], counts: number[]): IndexLine => {
  const first = counts[0]!;
  const series = (calculateValue: (count: number) => number) => {
    const points = counts.map((count, index) => ({ startedAt: startedAt[index]!, count, value: calculateValue(count) }));
    return { points, last: points.at(-1)! };
  };
  return { world, sizes: series((count) => count), changes: series((count) => count - first), percents: first > 0 ? series((count) => (100 * count) / first - 100) : null, isOtherPeriod: false };
};
const START = Date.parse("2026-11-01T00:00:00.000Z");
// Three worlds on the chart: aether rose, brutal fell, and "stara" is no tracked world.
const CHART: IndexChart = {
  start: START,
  end: START + 20 * DAY,
  lines: [
    indexLine("aether", [START, START + 20 * DAY], [50, 60]),
    indexLine("brutal", [START, START + 20 * DAY], [50, 40]),
    indexLine("stara", [START, START + 10 * DAY], [50, 50]),
  ],
  riser: "aether",
  faller: "brutal",
  gainer: "aether",
  loser: "brutal",
};

const board = (rows: WorldRow[], chart: IndexChart | null = null): AllWorldsBoard => ({
  kind: ALL_WORLDS_BOARD.drawn,
  reading: {
    commonDay: "2026-12-13",
    commonBaseDay: "2026-12-02",
    rows,
    missing: [
      { world: "luvia", reason: MISSING_REASON.notTracked },
      { world: "perkun", reason: MISSING_REASON.unread },
    ],
    total: { count: 110, worldCount: 1, comparedCount: 110, baseCount: 100, comparedWorldCount: 1 },
    professions: null,
  },
  chart,
  files: { needed: 2, read: 1, unread: [], remainingBytes: 40_000 },
});

function draw(drawn: AllWorldsBoard, state: AllWorldsBoardState = ALL_WORLDS_BOARD_STATE_DEFAULT) {
  const window = new Window();
  // The title and its line stand above the bar on the page; here they head the board as they did
  const board = composeAllWorldsMarkup(drawn, VIEW_STATE_DEFAULT, state);
  window.document.body.innerHTML = composeMarkup`<h1>${board.title}</h1><p class="small">${board.line}</p>${board.body}`.html;
  const document = window.document;
  const cells = [...document.querySelectorAll("tbody tr")].map((tableRow) => [...tableRow.querySelectorAll("td:not(.growth)")].map((cell) => `${cell.className}|${cell.textContent}`));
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
      ["|Luvia", "quiet|jeszcze nieśledzony"],
      ["|Perkun", "quiet|nie udało się wczytać jego poziomów"],
    ]);
    expect(text).toContain("* Mniej niż 50 graczy");
    // The professions wait for the world files, counted as they come.
    expect(text).toContain("Wczytywanie poziomów każdego świata, żeby podzielić je na profesje: 1 z 2, zostało ~40 KB.");
  });

  test("a world on another day and one compared with another day are each named for what they are left out of", () => {
    const both = board([
      row({}),
      row({ world: "gefion", isOtherPeriod: true, atDay: "2026-08-01", baseDay: "2026-07-21" }),
      row({ world: "luvia", isOtherPeriod: true, baseDay: "2026-08-04" }),
    ]) as Extract<AllWorldsBoard, { kind: "drawn" }>;
    const total = { count: 810, worldCount: 2, comparedCount: 110, baseCount: 100, comparedWorldCount: 1 };
    const { document } = draw({ ...both, reading: { ...both.reading, total } });
    const summary = document.querySelector(".summary")!.textContent!;
    expect(summary).toContain("1 z innego dnia");
    expect(summary).toContain("Z innego dnia: Gefion (01.08).");
    expect(summary).toContain("Zmiana nie obejmuje: Luvia (od 04.08).");
    expect(summary).toContain("810 ▲ +10 · +10,0%");
    expect(document.querySelector(".part h2")!.textContent).toContain("1 świat z 13.12");
    expect(draw(board([row({})])).text).not.toContain("Zmiana nie obejmuje");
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
    expect([...document.querySelectorAll(".index-line text")].map((label) => label.textContent)).toEqual(["▲ Aether", "▼ Brutal", "Stara"]);
  });

  test("picked, a world is drawn last and thick, the rest grey, and the chart can be shown whole again", () => {
    const { lines, swatches, text, document } = draw(board(rows, CHART), { ...ALL_WORLDS_BOARD_STATE_DEFAULT, picked: ["brutal"] });
    expect(lines).toEqual(["aether|index-line index-line-off", "stara|index-line index-line-off", "brutal|index-line index-line-picked world-brutal"]);
    expect(swatches).toEqual(["aether|false|swatch swatch-world", "brutal|true|swatch swatch-world world-brutal", "stara|false|swatch swatch-world"]);
    expect(document.querySelector('tr[data-world-pick="brutal"] .world-name')!.getAttribute("aria-pressed")).toBe("true");
    expect(document.querySelector('tr[data-world-pick="aether"] .world-name')!.getAttribute("class")).toBe("world-name quiet");
    expect(text).toContain("wybrane: brutal");
    expect(document.querySelector("[data-world-clear]")!.textContent).toBe("Pokaż wszystkie");
  });

  test("a world picked that is no longer in the table picks nothing", () => {
    const { lines, text } = draw(board(rows, CHART), { ...ALL_WORLDS_BOARD_STATE_DEFAULT, picked: ["zorza"] });
    expect(lines.every((line) => !line.includes("index-line-off"))).toBe(true);
    expect(text).toContain("wszystkie światy");
  });
});

describe("the switch over the worlds, and the professions in three rankings", () => {
  // A small world growing fast, a large one growing by more players, and one shrinking.
  const rows = [
    row({ world: "aether", count: 110, baseCount: 100, change: 10, percent: 10, percentPerWeek: 7 }),
    row({ world: "brutal", count: 1100, baseCount: 1060, change: 40, percent: 3.8, percentPerWeek: 2.4 }),
    row({ world: "classic", count: 500, baseCount: 530, change: -30, percent: -5.7, percentPerWeek: -3.6 }),
    row({ world: "zorza", count: 0, baseCount: 0, change: 0, percent: null, percentPerWeek: null }),
  ];
  const ranked = (state: AllWorldsBoardState) => {
    const { document } = draw(board(rows), state);
    return [...document.querySelectorAll("tr[data-world-pick]")].map((tableRow) => [
      tableRow.getAttribute("data-world-pick"),
      tableRow.querySelector(".growth-fill, .size-fill")?.getAttribute("style") ?? null,
      tableRow.querySelector(".growth-fill, .size-fill")?.getAttribute("class") ?? null,
    ]);
  };
  const ordered = (worldOrder: (typeof RANKING_ORDER)[keyof typeof RANKING_ORDER]) => ({ ...ALL_WORLDS_BOARD_STATE_DEFAULT, worldOrder });

  test("by growth per week by default, a bar either side of zero on one scale, a rate nobody can state last and barless", () => {
    expect(ranked(ALL_WORLDS_BOARD_STATE_DEFAULT)).toEqual([
      ["aether", "left: 50.0%; width: 50.0%", "growth-fill rise"],
      ["brutal", "left: 50.0%; width: 17.1%", "growth-fill rise"],
      ["classic", "left: 24.3%; width: 25.7%", "growth-fill fall"],
      ["zorza", null, null],
    ]);
    const { document } = draw(board(rows));
    expect(document.querySelector('[data-ranking-order][aria-pressed="true"]')!.textContent).toBe("Wzrost %");
    expect(document.querySelector(".growth-head")!.textContent).toBe("Wzrost na tydzień");
  });

  test("by growth in players the large world leads, and by size the bar is the count in the world's hue", () => {
    expect(ranked(ordered(RANKING_ORDER.count)).map(([world, style]) => [world, style])).toEqual([
      ["brutal", "left: 50.0%; width: 50.0%"],
      ["aether", "left: 50.0%; width: 12.5%"],
      ["zorza", "left: 50.0%; width: 0.0%"],
      ["classic", "left: 12.5%; width: 37.5%"],
    ]);
    expect(ranked(ordered(RANKING_ORDER.size))).toEqual([
      ["brutal", "width: 100.0%", "size-fill world-brutal"],
      ["classic", "width: 45.5%", "size-fill world-classic"],
      ["aether", "width: 10.0%", "size-fill world-aether"],
      ["zorza", "width: 0.0%", "size-fill world-zorza"],
    ]);
  });

  test("ranked by players, a world over another period is said to stand apart", () => {
    const other = [...rows, row({ world: "gefion", isOtherPeriod: true })];
    expect(draw(board(other), ordered(RANKING_ORDER.count)).text).toContain("jego wzrost liczbowo nie stoi z resztą na równi");
    expect(draw(board(other)).text).not.toContain("nie stoi z resztą na równi");
  });

  test("the professions stand in three rankings, by size, by growth in percent and by growth in players, each by its own figure", () => {
    const withProfessions = board(rows) as Extract<AllWorldsBoard, { kind: "drawn" }>;
    // Wojownik +100 of 500 (+20%), Mag +30 of 100 (+30%), Paladyn −40 of 400 (−10%), the rest nobody
    const drawn = { ...withProfessions, reading: { ...withProfessions.reading, professions: foldProfessionShares([600, 130, 360, 0, 0, 0], [500, 100, 400, 0, 0, 0]) } };
    const { document } = draw(drawn);
    const ranking = (order: string) =>
      [...document.querySelectorAll(`[data-profession-ranking="${order}"] .profession-bar`)].map((bar) => [
        bar.getAttribute("data-profession"),
        bar.querySelector(".growth-fill")?.getAttribute("style") ?? null,
        bar.querySelector(".number:last-child")!.textContent,
      ]);
    expect([...document.querySelectorAll("[data-profession-ranking] h3")].map((heading) => heading.textContent)).toEqual(["Liczebność", "Wzrost %", "Wzrost liczbowo"]);
    expect(ranking(RANKING_ORDER.size).map(([letter]) => letter)).toEqual(["w", "p", "m", "t", "b", "h"]);
    expect(ranking(RANKING_ORDER.percent)).toEqual([
      ["m", "left: 50.0%; width: 50.0%", "▲ +30,0%"],
      ["w", "left: 50.0%; width: 33.3%", "▲ +20,0%"],
      ["p", "left: 33.3%; width: 16.7%", "▼ −10,0%"],
      ["t", null, "—"],
      ["b", null, "—"],
      ["h", null, "—"],
    ]);
    expect(ranking(RANKING_ORDER.count)).toEqual([
      ["w", "left: 50.0%; width: 50.0%", "▲ +100"],
      ["m", "left: 50.0%; width: 15.0%", "▲ +30"],
      ["t", "left: 50.0%; width: 0.0%", "±0"],
      ["b", "left: 50.0%; width: 0.0%", "±0"],
      ["h", "left: 50.0%; width: 0.0%", "±0"],
      ["p", "left: 30.0%; width: 20.0%", "▼ −40"],
    ]);
    // The professions have no switch: the only one on the board orders the worlds
    expect(document.querySelectorAll("[data-ranking-order]")).toHaveLength(3);
  });
});

describe("the index chart read as a change", () => {
  const rows = [row({}), row({ world: "brutal", change: -20 }), row({ world: "stara" })];
  // Each round's tooltip as written: its heading, then each world's name, count and change
  const roundTips = (document: ReturnType<typeof draw>["document"]) =>
    [...document.querySelectorAll("[data-index-round]")].map((tip) => [
      tip.querySelector("strong")!.textContent,
      ...[...tip.querySelectorAll(".tip-row")].map((tipRow) => [...tipRow.querySelectorAll("span")].map((cell) => cell.textContent).slice(1).join("|")),
    ]);

  test("the axis says the change since each world's first snapshot, its 0% marked as the line the rest are read against", () => {
    const { document } = draw(board(rows, CHART));
    expect([...document.querySelectorAll(".index-chart .chart-text")].slice(0, 5).map((label) => label.textContent)).toEqual(["−20%", "−10%", "0%", "+10%", "+20%"]);
    const base = [...document.querySelectorAll(".chart-grid-base")];
    expect(base).toHaveLength(1);
    // The 0% line stands where an index of 100 does: the middle of the five
    expect(base[0]).toBe(document.querySelectorAll(".chart-grid")[2]!);
  });

  test("each round has a tooltip with every world walked in it, the highest first, and its x for the hand to find", () => {
    const { document } = draw(board(rows, CHART));
    expect(roundTips(document)).toEqual([
      ["1 listopada 2026", "Aether|50|±0,0%", "Brutal|50|±0,0%", "Stara|50|±0,0%"],
      ["11 listopada 2026", "Stara|50|±0,0%"],
      ["21 listopada 2026", "Aether|60|+20,0%", "Brutal|40|−20,0%"],
    ]);
    // The plot runs from 58 to 820 over the twenty days, so the tenth stands halfway
    expect(document.querySelector(".index-chart")!.getAttribute("data-round-xs")).toBe("58,439,820");
    expect(document.querySelector('[data-index-round="2"] [data-tip-world="brutal"] span:last-child')!.getAttribute("class")).toBe("fall");
    expect(document.querySelector(".column-table .ranking")).not.toBeNull();
  });

  test("with worlds picked the tooltips tell only them, and a round none of them was walked in is no round", () => {
    const { document } = draw(board(rows, CHART), { ...ALL_WORLDS_BOARD_STATE_DEFAULT, picked: ["brutal"] });
    expect(roundTips(document)).toEqual([
      ["1 listopada 2026", "Brutal|50|±0,0%"],
      ["21 listopada 2026", "Brutal|40|−20,0%"],
    ]);
  });

  test("snapshots of one round walked hours apart are one round, and a world walked twice in it is told by the later", () => {
    const HOUR = 3_600_000;
    const chart: IndexChart = {
      ...CHART,
      lines: [
        indexLine("aether", [START, START + 2 * HOUR, START + 20 * DAY], [50, 55, 60]),
        indexLine("brutal", [START + 3 * HOUR, START + 20 * DAY + 11 * HOUR], [50, 40]),
      ],
    };
    const { document } = draw(board([row({}), row({ world: "brutal" })], chart));
    expect(roundTips(document)).toEqual([
      ["1 listopada 2026", "Aether|55|+10,0%", "Brutal|50|±0,0%"],
      ["21 listopada 2026", "Aether|60|+20,0%", "Brutal|40|−20,0%"],
    ]);
  });
});

describe("the index chart in the table's order", () => {
  const rows = [row({}), row({ world: "brutal", change: -20 }), row({ world: "stara" })];
  const ordered = (worldOrder: (typeof RANKING_ORDER)[keyof typeof RANKING_ORDER], picked: string[] = []) => ({ ...ALL_WORLDS_BOARD_STATE_DEFAULT, worldOrder, picked });
  const axis = (document: ReturnType<typeof draw>["document"]) => [...document.querySelectorAll(".index-chart > .chart-text")].map((label) => label.textContent).filter((text) => !/^[a-ząćęłńóśźż]+$/.test(text!));
  const names = (document: ReturnType<typeof draw>["document"]) => [...document.querySelectorAll(".index-line text")].map((label) => label.textContent);
  const lastRound = (document: ReturnType<typeof draw>["document"]) =>
    [...document.querySelectorAll('[data-index-round="2"] .tip-row')].map((tipRow) => [...tipRow.querySelectorAll("span")].map((cell) => cell.textContent).slice(1).join("|"));

  test("by size each line is the world's count, with no zero to read against and no world named", () => {
    const { document, text } = draw(board(rows, CHART), ordered(RANKING_ORDER.size));
    expect(axis(document)).toEqual(["40", "45", "50", "55", "60"]);
    expect(document.querySelectorAll(".chart-grid-base")).toHaveLength(0);
    expect(names(document)).toEqual(["Aether", "Brutal", "Stara"]);
    // The tooltip says the count alone, the largest first
    expect(lastRound(document)).toEqual(["Aether|60", "Brutal|40"]);
    expect(document.querySelector(".chart-head h2")!.textContent).toContain("liczba graczy");
    expect(document.querySelector(".index-chart")!.getAttribute("aria-label")).toStartWith("Liczba graczy każdego świata");
    expect(text).not.toContain("najszybciej");
  });

  test("by growth in players each line is the change since the world's first snapshot, and the leaders in players are named", () => {
    // stara gained the most players, though aether rose the fastest per week
    const { document, text } = draw(board(rows, { ...CHART, gainer: "stara", loser: "brutal" }), ordered(RANKING_ORDER.count));
    expect(axis(document)).toEqual(["−10", "−5", "0", "+5", "+10"]);
    expect(document.querySelectorAll(".chart-grid-base")).toHaveLength(1);
    expect(document.querySelectorAll(".chart-grid-base")[0]).toBe(document.querySelectorAll(".chart-grid")[2]!);
    expect(names(document)).toEqual(["Aether", "▼ Brutal", "▲ Stara"]);
    expect(lastRound(document)).toEqual(["Aether|60|+10", "Brutal|40|−10"]);
    expect(document.querySelector('[data-index-round="2"] [data-tip-world="brutal"] span:last-child')!.getAttribute("class")).toBe("fall");
    expect(text).toContain("▲ najwięcej graczy przybyło: Stara.");
    expect(text).toContain("▼ najwięcej graczy ubyło: Brutal.");
    expect(text).not.toContain("najszybciej");
    expect(document.querySelector(".chart-head h2")!.textContent).toContain("zmiana w graczach");
  });

  test("a world whose first snapshot counted nobody has no line in percent, and has one in players and by size", () => {
    const chart: IndexChart = {
      ...CHART,
      lines: [...CHART.lines, indexLine("zorza", [START, START + 20 * DAY], [0, 5])],
    };
    const lines = (order: (typeof RANKING_ORDER)[keyof typeof RANKING_ORDER]) => draw(board(rows, chart), ordered(order)).lines.map((line) => line.split("|")[0]);
    expect(lines(RANKING_ORDER.percent)).toEqual(["aether", "brutal", "stara"]);
    expect(draw(board(rows, chart)).text).toContain("Bez linii (0 graczy w pierwszej migawce): zorza.");
    expect(lines(RANKING_ORDER.count)).toEqual(["aether", "brutal", "stara", "zorza"]);
    expect(lines(RANKING_ORDER.size)).toEqual(["aether", "brutal", "stara", "zorza"]);
    expect(draw(board(rows, chart), ordered(RANKING_ORDER.count)).text).not.toContain("Bez linii");
  });

  test("with worlds picked the axis holds only them, and a line past it is cut at the plot, its name at the plot's edge", () => {
    const { document, text } = draw(board(rows, CHART), ordered(RANKING_ORDER.percent, ["brutal"]));
    expect(axis(document)).toEqual(["−20%", "−15%", "−10%", "−5%", "0%"]);
    expect(text).toContain("Oś mieści tylko wybrane światy.");
    expect(draw(board(rows, CHART)).text).not.toContain("Oś mieści");
    // aether ends at +20%, above the axis: its line is clipped to the plot, and its leader starts at the plot's top
    const aether = document.querySelector('.index-line[data-world-pick="aether"]')!;
    expect(aether.querySelector(".index-visible")!.getAttribute("clip-path")).toBe("url(#index-plot)");
    expect(aether.querySelector(".index-leader")!.getAttribute("y1")).toBe("12.0");
    expect(document.querySelector("#index-plot rect")!.getAttribute("y")).toBe("6");
    // aether picked, brutal ends at −20% far below its axis: its name stands at the bottom, and pushes no other name off its line
    const below = draw(board(rows, CHART), ordered(RANKING_ORDER.percent, ["aether"])).document;
    const nameY = (world: string) => below.querySelector(`.index-line[data-world-pick="${world}"] text`)!.getAttribute("y");
    expect([nameY("aether"), nameY("brutal"), nameY("stara")]).toEqual(["15.0", "431.0", "451.0"]);
  });
});
