import { describe, expect, test } from "bun:test";
import { Window } from "happy-dom";
import { LEVEL_BAR_GAP } from "@/src/core/fold-level-bar.ts";
import { foldProfessionShares } from "@/src/core/fold-comparison.ts";
import { WORLD_PROFESSIONS_BOARD, type WorldProfessionsBoard, type WorldProfessionsReading } from "@/src/core/fold-world-professions.ts";
import { VIEW_STATE_DEFAULT, type ViewState } from "@/src/core/view-state.ts";
import { composeWorldProfessionsMarkup } from "@/src/ui/world-professions-board.ts";
import { composeMarkup } from "@/src/ui/markup.ts";

const DAY = 24 * 60 * 60 * 1000;
const view = (patch: Partial<ViewState> = {}): ViewState => ({ ...VIEW_STATE_DEFAULT, tab: "swiat", world: "aether", ...patch });

// Wojownik gains a share, Mag loses one, Paladyn's share holds to the hundredth, the rest are nobody.
const now = [600, 200, 200, 0, 0, 0];
const before = [500, 250, 199, 0, 0, 0];
const reading = (patch: Partial<WorldProfessionsReading> = {}): WorldProfessionsReading => ({
  atDay: "2026-12-13",
  baseDay: "2026-12-02",
  elapsedDays: 11,
  total: 1000,
  baseTotal: 949,
  professions: foldProfessionShares(now, before),
  isSmall: false,
  shares: { startedAt: [0, 11 * DAY], shares: [[52.7, 26.3, 21, 0, 0, 0], [60, 20, 20, 0, 0, 0]] },
  newCharacters: { sinceDay: "2026-12-02", counts: [30, 10, 0, 0, 0, 0], firstStatedDay: "2026-08-16" },
  ...patch,
});
const board = (patch: Partial<WorldProfessionsReading> = {}): WorldProfessionsBoard => ({ kind: WORLD_PROFESSIONS_BOARD.drawn, reading: reading(patch) });

function draw(drawn: WorldProfessionsBoard, shown: ViewState = view()) {
  const window = new Window();
  // The title and its line stand above the bar on the page; here they head the board as they did
  const board = composeWorldProfessionsMarkup(drawn, shown);
  window.document.body.innerHTML = composeMarkup`<h1>${board.title}</h1><p class="small">${board.line}</p>${board.body}`.html;
  const document = window.document;
  return {
    text: document.body.textContent!.replace(/ /g, " "),
    cells: [...document.querySelectorAll("tbody tr")].map((row) => [...row.querySelectorAll("td")].map((cell) => `${cell.className}|${cell.textContent!.trim()}`)),
    lines: [...document.querySelectorAll(".share-chart g")].map((line) => [line.getAttribute("class"), line.querySelector("polyline")!.getAttribute("points")!.split(" ").length]),
    fresh: [...document.querySelectorAll(".fresh-row")].map((row) => [
      row.getAttribute("data-profession"),
      row.querySelector(".fresh-fill")!.getAttribute("style"),
      row.querySelector(".fresh-mark")?.getAttribute("style") ?? null,
      row.querySelector(".number")!.textContent,
    ]),
  };
}

describe("the table", () => {
  test("ranks by the change of share, toned as written, with every change signed", () => {
    const { cells, text } = draw(board());
    // 600 of 1000 against 500 of 949: +7,31 pp. Nobody's share holds at ±0,00 and ranks above a loss.
    expect(cells.map((row) => row.slice(1))).toEqual([
      ["number|600", "number rise|▲ +100", "number|60,0%", "number rise|+7,31 pp"],
      ["number|0", "number quiet|±0", "number|0,0%", "number quiet|±0,00 pp"],
      ["number|0", "number quiet|±0", "number|0,0%", "number quiet|±0,00 pp"],
      ["number|0", "number quiet|±0", "number|0,0%", "number quiet|±0,00 pp"],
      ["number|200", "number rise|▲ +1", "number|20,0%", "number fall|−0,97 pp"],
      ["number|200", "number fall|▼ −50", "number|20,0%", "number fall|−6,34 pp"],
    ]);
    expect(cells.map(([name]) => name!.split("|")[1])).toEqual(["Wojownik", "Tropiciel", "Tancerz ostrzy", "Łowca", "Paladyn", "Mag"]);
    expect(text).toContain("Co zyskuje, co traci · razem 1000, +51 od 02.12");
    expect(text).toContain("Gracze online ≤ 30 dni, wszystkie poziomy · 13 grudnia 2026 wobec 2 grudnia 2026 (11 dni)");
  });

  test("a change of share that rounds to ±0,00 pp is no fall, whatever its sign", () => {
    const { cells } = draw(board({ professions: foldProfessionShares([1000, 1, 0, 0, 0, 0], [1001, 1, 0, 0, 0, 0]) }));
    const mag = cells.find(([name]) => name!.endsWith("Mag"))!;
    expect(mag[4]).toBe("number quiet|±0,00 pp");
  });

  test("only the professions the bar keeps, and a first snapshot with nothing to compare", () => {
    const { cells, text } = draw(board({ baseDay: null, baseTotal: null, elapsedDays: null, professions: foldProfessionShares(now, null) }), view({ professions: [2, 3] }));
    expect(cells.map((row) => row.map((cell) => cell.split("|")[1]))).toEqual([
      ["Mag", "200", "—", "20,0%", "—"],
      ["Paladyn", "200", "—", "20,0%", "—"],
    ]);
    expect(text).toContain("Co zyskuje, co traci · razem 1000");
    expect(text).toContain("Gracze online ≤ 30 dni, Mag, Paladyn, wszystkie poziomy · migawka z 13 grudnia 2026, bez porównania");
  });

  test("a small world is marked under the table, and one day is a day", () => {
    const { text } = draw(board({ isSmall: true, elapsedDays: 1 }));
    expect(text).toContain("Na tych poziomach liczy się tylko 1000 postaci ze wszystkich profesji: zmiana udziału to kilka osób, nie trend.");
    expect(text).toContain("(1 dzień)");
    expect(draw(board()).text).not.toContain("kilka osób");
  });
});

describe("the share chart", () => {
  test("a line per kept profession that was ever counted, with no point where nobody was", () => {
    expect(draw(board()).lines).toEqual([
      ["share-line-w", 2],
      ["share-line-m", 2],
      ["share-line-p", 2],
      ["share-line-t", 2],
      ["share-line-b", 2],
      ["share-line-h", 2],
    ]);
    const gap = draw(board({ shares: { startedAt: [0, DAY, 2 * DAY], shares: [[50, 50, 0, 0, 0, 0], null, [60, 40, 0, 0, 0, 0]] } }), view({ professions: [1, 2] }));
    expect(gap.lines).toEqual([
      ["share-line-w", 2],
      ["share-line-m", 2],
    ]);
    expect(draw(board({ shares: { startedAt: [0], shares: [null] } })).text).toContain("Na tych poziomach nikt nie był liczony w żadnej migawce.");
  });
});

describe("the new characters", () => {
  test("around a count, since the previous snapshot, each bar on the scale of the largest, its mark at the share of the counted", () => {
    const { fresh, text } = draw(board(), view({ professions: [1, 2, 3] }));
    expect(text).toContain("Nowe postacie od 2 grudnia 2026: około 40");
    // Wojownik is 75% of the new and 60% of the counted: a full bar, its mark at 60 / 75 of it.
    expect(fresh).toEqual([
      ["w", "width: 100.0%", "left: 80.0%", "30 · 75%"],
      ["m", "width: 33.3%", "left: 26.7%", "10 · 25%"],
      ["p", "width: 0.0%", "left: 26.7%", "0 · 0%"],
    ]);
  });

  test("a mark past the widest bar stops at its end", () => {
    const { fresh } = draw(board({ professions: foldProfessionShares([100, 900, 0, 0, 0, 0], null) }), view({ professions: [1, 2] }));
    expect(fresh.map(([, , mark]) => mark)).toEqual(["left: 13.3%", "left: 100.0%"]);
  });

  test("none among the kept professions is said, with no bars", () => {
    const { fresh, text } = draw(board(), view({ professions: [4] }));
    expect(text).toContain("Nowe postacie od 2 grudnia 2026: żadnej");
    expect(fresh).toEqual([]);
  });

  test("unknown is said, never drawn as 0: before the first snapshot that tells, and at the world's first", () => {
    const early = draw(board({ atDay: "2026-08-01", newCharacters: { sinceDay: "2026-07-21", counts: null, firstStatedDay: "2026-08-16" } }));
    expect(early.text).toContain("Dla migawek sprzed 16 sierpnia 2026 nie da się wskazać nowych postaci.");
    expect(early.fresh).toEqual([]);
    expect(early.text).not.toContain("około");
    const later = draw(board({ newCharacters: { sinceDay: "2026-12-02", counts: null, firstStatedDay: "2026-08-16" } }));
    expect(later.text).toContain("Dla tej migawki nie da się wskazać nowych postaci.");
    const first = draw(board({ newCharacters: { sinceDay: null, counts: null, firstStatedDay: null } }));
    expect(first.text).toContain("To pierwsza migawka tego świata");
  });
});

test("what cannot be counted is said in the board's place, under its heading", () => {
  const { text, cells } = draw({ kind: WORLD_PROFESSIONS_BOARD.gap, gap: LEVEL_BAR_GAP.daysBetweenPresets });
  expect(cells).toEqual([]);
  expect(text).toStartWith("aether · Profesje");
  expect(text).toContain("Profesje świata liczą tylko graczy online dziś, ≤ 7 dni, ≤ 30 dni albo wszystkich");
});
