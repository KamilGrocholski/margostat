import { describe, expect, test } from "bun:test";
import { Window } from "happy-dom";
import { PROFESSIONS, THRESHOLD } from "@/shared/vocabulary.ts";
import { HISTORY_BOARD, HISTORY_GAP, HISTORY_PATH, type HistoryBoard, type HistoryReading } from "@/web/fold-history-board.ts";
import { VIEW_STATE_DEFAULT, type ViewState } from "@/web/view-state.ts";
import { composeHistoryCharts, composeHistoryMarkup, HISTORY_CHART } from "@/web/history-board.ts";
import { composeMarkup } from "@/web/markup.ts";

const DAY = 24 * 60 * 60 * 1000;
const START = Date.UTC(2026, 3, 17, 16);
const counts = (values: number[]) => values.map((count, index) => ({ startedAt: [START, START + 20 * DAY][index]!, count }));
const view = (patch: Partial<ViewState> = {}): ViewState => ({ ...VIEW_STATE_DEFAULT, tab: "swiat", world: "aether", section: "historia", ...patch });

// Three snapshots on the axis; the middle one a hole on the filtered path, the last suspect.
const reading = (patch: Partial<HistoryReading> = {}): HistoryReading => ({
  path: HISTORY_PATH.worldFile,
  axis: [START, START + 10 * DAY, START + 20 * DAY],
  axisMinimum: START,
  axisMaximum: START + 20 * DAY,
  points: [
    { snapshot: 0, startedAt: START, total: 1000, isSuspect: false, change: { total: 1000, change: null, days: null, perDay: null } },
    { snapshot: 2, startedAt: START + 20 * DAY, total: 950, isSuspect: true, change: { total: 950, change: -50, days: 20, perDay: -2.5 } },
  ],
  active: { threshold: THRESHOLD.lastWeek, counts: counts([600, 500]) },
  professionLines: PROFESSIONS.map(({ id, name }, index) => ({ id, name, counts: counts([[400, 380], [200, 190], [100, 95], [100, 95], [100, 95], [100, 95]][index]!) })),
  usableThresholds: [THRESHOLD.lastDay, THRESHOLD.lastWeek],
  summary: { firstStartedAt: START, figures: { points: 2, total: 950, change: -50, percent: -5, days: 20 } },
  waitingCount: 0,
  priceBytes: 0,
  failedCount: 0,
  ...patch,
});
const board = (patch: Partial<HistoryReading> = {}): HistoryBoard => ({ kind: HISTORY_BOARD.drawn, reading: reading(patch) });

function draw(drawn: HistoryBoard, shown: ViewState = view()) {
  const window = new Window();
  // The title and its line stand above the bar on the page; here they head the board as they did
  const board = composeHistoryMarkup(drawn, shown);
  window.document.body.innerHTML = composeMarkup`<h1>${board.title}</h1><p class="small">${board.line}</p>${board.body}`.html;
  const document = window.document;
  return {
    document,
    text: document.body.textContent!.replace(/ /g, " "),
    rows: [...document.querySelectorAll("tbody tr")].map((row) => [...row.querySelectorAll("td")].map((cell) => `${cell.className}|${cell.textContent!.trim()}`)),
    canvases: [...document.querySelectorAll("canvas")].map((canvas) => canvas.getAttribute("data-chart")),
  };
}

describe("the charts", () => {
  test("the counted players, the active at the threshold, and the kept professions, on the aggregate's axis", () => {
    const charts = composeHistoryCharts(reading(), view({ professions: [1, 6] }));
    expect(charts.map(({ key, title, isLegendShown }) => [key, title, isLegendShown])).toEqual([
      [HISTORY_CHART.population, "Pasujących filtrowi w czasie", false],
      [HISTORY_CHART.active, "Aktywni ≤ 7 dni w czasie", false],
      [HISTORY_CHART.professions, "Profesje w czasie", true],
    ]);
    expect(charts.every(({ ticks, axisMinimum, axisMaximum }) => ticks.length === 3 && axisMinimum === START && axisMaximum === START + 20 * DAY)).toBe(true);
    expect(charts[0]!.series[0]!.points).toEqual([{ x: START, y: 1000 }, { x: START + 20 * DAY, y: 950 }]);
    expect(charts[0]!.series[0]!.suspect).toEqual([false, true]);
    expect(charts[1]!.series[0]!.points.map(({ y }) => y)).toEqual([600, 500]);
    expect(charts[2]!.series.map(({ label, token, points }) => [label, token, points.map(({ y }) => y)])).toEqual([
      ["Wojownik", "profession-w", [400, 380]],
      ["Łowca", "profession-h", [100, 95]],
    ]);
  });

  test("the aggregate is the world's population; with no threshold left there is no activity chart", () => {
    const charts = composeHistoryCharts(reading({ path: HISTORY_PATH.aggregate, active: null, usableThresholds: [] }), view({ days: null }));
    expect(charts.map(({ key }) => key)).toEqual([HISTORY_CHART.population, HISTORY_CHART.professions]);
    expect(charts[0]!.title).toBe("Populacja świata w czasie");
    expect(charts[0]!.series[0]!.label).toBe("Populacja");
  });

  test("a canvas stands for each chart, and the threshold picker offers only the usable ones", () => {
    const { canvases, document } = draw(board());
    expect(canvases).toEqual(["population", "active", "professions"]);
    expect([...document.querySelectorAll("[data-threshold]")].map((button) => [button.getAttribute("data-threshold"), button.getAttribute("aria-pressed")])).toEqual([
      ["24h", "false"],
      ["7d", "true"],
    ]);
    const none = draw(board({ active: null, usableThresholds: [] }));
    expect(none.text).toContain("każdy próg aktywności liczy tych samych graczy co filtr");
    expect(none.canvases).toEqual(["population", "professions"]);
  });
});

describe("the change table and the summary", () => {
  test("the newest at the top, the oldest with no change, a suspect snapshot marked", () => {
    const { rows } = draw(board());
    expect(rows).toEqual([
      ["|07.05.2026 ⚠", "number|20,0", "number|950", "number fall|−50", "number fall|−2,5"],
      ["|17.04.2026", "number|—", "number|1000", "number quiet|—", "number quiet|—"],
    ]);
  });

  test("first to last, and a percentage from nobody is left out rather than written as 0", () => {
    expect(draw(board()).text).toContain("Zmiana od 17 kwietnia 2026 −50 (−5,0%)");
    const fromNobody = draw(board({ summary: { firstStartedAt: START, figures: { points: 2, total: 950, change: 950, percent: null, days: 20 } } })).text;
    expect(fromNobody).toContain("+950");
    expect(fromNobody).not.toContain("%)");
  });

  test("nothing read yet says so", () => {
    expect(draw(board({ summary: null, points: [] })).text).toContain("Żadna migawka nie jest jeszcze wczytana.");
  });
});

describe("the filtered path's status line", () => {
  test("what is read, what is on its way and its price with a ~, and the holes", () => {
    const { document } = draw(board({ path: HISTORY_PATH.filterFiles, waitingCount: 4, priceBytes: 4 * 300_000, failedCount: 1 }), view({ days: 14 }));
    const status = document.querySelector("[data-history-status]")!.textContent!.replace(/ /g, " ");
    expect(status).toBe(
      "Ta liczba dni czyta każdą migawkę świata osobno: wczytano 2 z 3, w drodze 4 za ~1,1 MB. 1 nie udało się wczytać: w tych miejscach wykres ma dziurę.",
    );
    expect(draw(board({ path: HISTORY_PATH.filterFiles }), view({ days: 14 })).document.querySelector("[data-history-status]")!.textContent).toBe(
      "Ta liczba dni czyta każdą migawkę świata osobno: wczytano 2 z 3.",
    );
    expect(draw(board()).document.querySelector("[data-history-status]")).toBeNull();
  });
});

test("a gap is said under the heading", () => {
  const { document, text } = draw({ kind: HISTORY_BOARD.gap, gap: HISTORY_GAP.notInTrends });
  expect(document.querySelector("h1")!.textContent).toBe("Aether · Historia");
  expect(text).toContain("Ten świat nie ma jeszcze żadnej migawki w historii.");
});

test("each point's tooltip: its day and UTC hour, and a suspect one says it may be cut short", () => {
  const charts = composeHistoryCharts(reading(), view());
  expect(charts.every(({ tipTitles }) => tipTitles.length === 2)).toBe(true);
  expect(charts[0]!.tipTitles).toEqual(["17 kwietnia 2026 (16:00 UTC)", "7 maja 2026 (16:00 UTC)"]);
  expect(charts[0]!.tipFooters).toEqual(["", "⚠ migawka może być obcięta"]);
});
