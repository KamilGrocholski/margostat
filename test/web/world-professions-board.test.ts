import { describe, expect, test } from "bun:test";
import { Window } from "happy-dom";
import { PROFESSIONS } from "@/shared/vocabulary.ts";
import { LEVEL_BAR_GAP } from "@/web/fold-level-bar.ts";
import { foldProfessionShares } from "@/web/fold-comparison.ts";
import { WORLD_PROFESSIONS_BOARD, type WorldProfessionsBoard, type WorldProfessionsReading } from "@/web/fold-world-professions.ts";
import { VIEW_STATE_DEFAULT, type ViewState } from "@/web/view-state.ts";
import { composeWorldProfessionsMarkup } from "@/web/world-professions-board.ts";
import { composeMarkup } from "@/web/markup.ts";

const DAY = 24 * 60 * 60 * 1000;
const view = (patch: Partial<ViewState> = {}): ViewState => ({ ...VIEW_STATE_DEFAULT, tab: "swiat", world: "aether", ...patch });

// Wojownik gains a share, Mag loses one, Paladyn's share holds to the hundredth, the rest are nobody.
const now = [600, 200, 200, 0, 0, 0];
const before = [500, 250, 199, 0, 0, 0];
// The new characters per profession, each with its share of the counted at the picked snapshot.
const freshRows = (counts: number[], counted: number[] = now) =>
  PROFESSIONS.map(({ id, name }, index) => ({ id, name, count: counts[index]!, share: foldProfessionShares(counted, null)[index]!.share }));
// Each profession's line over the snapshots, with no point where nobody was counted.
const shareSeries = (startedAt: number[], shares: (number[] | null)[]) => ({
  start: startedAt[0]!,
  end: startedAt.at(-1)!,
  lines: PROFESSIONS.flatMap(({ id, name }, profession) => {
    const points = startedAt.flatMap((milliseconds, snapshot) => (shares[snapshot] === null ? [] : [{ startedAt: milliseconds, share: shares[snapshot]![profession]! }]));
    return points.length === 0 ? [] : [{ id, name, points, last: points.at(-1)! }];
  }),
});
const reading = (patch: Partial<WorldProfessionsReading> = {}): WorldProfessionsReading => ({
  atDay: "2026-12-13",
  total: 1000,
  comparison: { day: "2026-12-02", elapsedDays: 11, total: 949 },
  professions: foldProfessionShares(now, before),
  isSmall: false,
  shares: shareSeries([0, 11 * DAY], [[52.7, 26.3, 21, 0, 0, 0], [60, 20, 20, 0, 0, 0]]),
  newCharacters: { sinceDay: "2026-12-02", professions: freshRows([30, 10, 0, 0, 0, 0]), firstStatedDay: "2026-08-16" },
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
    bars: [...document.querySelectorAll('[data-profession-ranking="size"] .profession-bar')].map((row) => {
      const [figures, points] = [...row.querySelectorAll(":scope > .number")];
      return [
        row.firstElementChild!.textContent,
        row.querySelector(".profession-bar-fill")?.getAttribute("style") ?? null,
        row.querySelector(".profession-bar-base")?.getAttribute("style") ?? null,
        figures!.textContent!.replace(/ /g, " "),
        points === undefined ? null : `${points.className}|${points.textContent!.replace(/ /g, " ")}`,
      ];
    }),
    // Each growth ranking, its rows top to bottom: the profession, then its figure's tone and text
    growths: [...document.querySelectorAll("[data-profession-ranking]")].slice(1).map((ranking) => [
      ranking.getAttribute("data-profession-ranking"),
      ...[...ranking.querySelectorAll(".profession-bar")].map((row) => {
        const figure = row.querySelector(":scope > .number")!;
        return `${row.getAttribute("data-profession")} ${figure.className}|${figure.textContent!.replace(/ /g, " ")}`;
      }),
    ]),
    lines: [...document.querySelectorAll(".share-chart g")].map((line) => [line.getAttribute("class"), line.querySelector("polyline")!.getAttribute("points")!.split(" ").length]),
    fresh: [...document.querySelectorAll(".fresh-row")].map((row) => [
      row.getAttribute("data-profession"),
      row.querySelector(".fresh-fill")!.getAttribute("style"),
      row.querySelector(".fresh-mark")?.getAttribute("style") ?? null,
      row.querySelector(".number")!.textContent,
    ]),
  };
}

describe("the bars of gains and losses", () => {
  test("the most numerous first, the share a bar, the comparison a mark on one scale, every change toned as written", () => {
    const { bars, growths, text } = draw(board());
    // 600 of 1000 against 500 of 949: +20,0% of the players, +7,31 pp of the share. The widest is Wojownik's 60%, the scale of every bar and mark.
    expect(bars).toEqual([
      ["Wojownik", "width: 100.0%", "left: 87.8%", "600 · 60,0%", "number rise|+7,31 pp"],
      ["Mag", "width: 33.3%", "left: 43.9%", "200 · 20,0%", "number fall|−6,34 pp"],
      ["Paladyn", "width: 33.3%", "left: 34.9%", "200 · 20,0%", "number fall|−0,97 pp"],
      ["Tropiciel", "width: 0.0%", "left: 0.0%", "0 · 0,0%", "number quiet|±0,00 pp"],
      ["Tancerz ostrzy", "width: 0.0%", "left: 0.0%", "0 · 0,0%", "number quiet|±0,00 pp"],
      ["Łowca", "width: 0.0%", "left: 0.0%", "0 · 0,0%", "number quiet|±0,00 pp"],
    ]);
    // Beside it the two growths, each in its own order: a percent against nobody goes last, unstated.
    expect(growths).toEqual([
      ["percent", "w number rise|▲ +20,0%", "p number rise|▲ +0,5%", "m number fall|▼ −20,0%", "t number quiet|—", "b number quiet|—", "h number quiet|—"],
      ["count", "w number rise|▲ +100", "p number rise|▲ +1", "t number quiet|±0", "b number quiet|±0", "h number quiet|±0", "m number fall|▼ −50"],
    ]);
    expect(text).toContain("Co zyskuje, co traci · razem 1000, +51 od 02.12");
    expect(text).toContain("Kreska: udział 2 grudnia 2026.");
    expect(text).toContain("Gracze online ≤ 30 dni, wszystkie poziomy · 13 grudnia 2026 wobec 2 grudnia 2026 (11 dni)");
  });

  test("a share wider at the comparison sets the scale, so no mark stands past its track", () => {
    // Mag held 90% before and holds 50% now: the scale is 90%.
    const { bars } = draw(board({ professions: foldProfessionShares([50, 50, 0, 0, 0, 0], [10, 90, 0, 0, 0, 0]) }), view({ professions: [1, 2] }));
    expect(bars.map(([name, fill, mark]) => [name, fill, mark])).toEqual([
      ["Wojownik", "width: 55.6%", "left: 11.1%"],
      ["Mag", "width: 55.6%", "left: 100.0%"],
    ]);
  });

  test("the most numerous first whatever the game's order, a tie keeping it", () => {
    const { bars } = draw(board({ professions: foldProfessionShares([10, 900, 0, 30, 30, 0], null) }), view({ professions: [1, 2, 4, 5] }));
    expect(bars.map(([name]) => name)).toEqual(["Mag", "Tropiciel", "Tancerz ostrzy", "Wojownik"]);
  });

  test("a change of share that rounds to ±0,00 pp is no fall, whatever its sign", () => {
    const { bars } = draw(board({ professions: foldProfessionShares([1000, 1, 0, 0, 0, 0], [1001, 1, 0, 0, 0, 0]) }));
    const mag = bars.find(([name]) => name === "Mag")!;
    expect(mag[4]).toBe("number quiet|±0,00 pp");
  });

  test("only the professions the bar keeps, and a first snapshot with no mark and nothing to compare", () => {
    const { bars, growths, text } = draw(board({ comparison: null, professions: foldProfessionShares(now, null) }), view({ professions: [2, 3] }));
    // No change of share, and no growth to rank: the size stands alone
    expect(bars).toEqual([
      ["Mag", "width: 100.0%", null, "200 · 20,0%", null],
      ["Paladyn", "width: 100.0%", null, "200 · 20,0%", null],
    ]);
    expect(growths).toEqual([]);
    expect(text).toContain("Co zyskuje, co traci · razem 1000");
    expect(text).not.toContain("Kreska: udział 2 grudnia 2026.");
    expect(text).toContain("Gracze online ≤ 30 dni, Mag, Paladyn, wszystkie poziomy · migawka z 13 grudnia 2026, bez porównania");
  });

  test("nobody counted on these levels: no bar and no share, which is not 0% (AGENTS.md U6)", () => {
    const { bars } = draw(board({ professions: foldProfessionShares([0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0]) }), view({ professions: [1] }));
    expect(bars).toEqual([["Wojownik", null, null, "0 · —", "number quiet|—"]]);
  });

  test("a small world is marked under the bars, and one day is a day", () => {
    const { text } = draw(board({ isSmall: true, comparison: { day: "2026-12-12", elapsedDays: 1, total: 949 } }));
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
    const gap = draw(board({ shares: shareSeries([0, DAY, 2 * DAY], [[50, 50, 0, 0, 0, 0], null, [60, 40, 0, 0, 0, 0]]) }), view({ professions: [1, 2] }));
    expect(gap.lines).toEqual([
      ["share-line-w", 2],
      ["share-line-m", 2],
    ]);
    expect(draw(board({ shares: shareSeries([0], [null]) })).text).toContain("Na tych poziomach nikt nie był liczony w żadnej migawce.");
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

  test("the most numerous first, a tie in the game's order", () => {
    const { fresh } = draw(board({ newCharacters: { sinceDay: "2026-12-02", professions: freshRows([10, 30, 0, 10, 0, 0]), firstStatedDay: "2026-08-16" } }), view({ professions: [1, 2, 3, 4] }));
    expect(fresh.map(([letter]) => letter)).toEqual(["m", "w", "t", "p"]);
  });

  test("a mark past the widest bar stops at its end", () => {
    const { fresh } = draw(board({ newCharacters: { sinceDay: "2026-12-02", professions: freshRows([30, 10, 0, 0, 0, 0], [100, 900, 0, 0, 0, 0]), firstStatedDay: "2026-08-16" } }), view({ professions: [1, 2] }));
    expect(fresh.map(([, , mark]) => mark)).toEqual(["left: 13.3%", "left: 100.0%"]);
  });

  test("none among the kept professions is said, with no bars", () => {
    const { fresh, text } = draw(board(), view({ professions: [4] }));
    expect(text).toContain("Nowe postacie od 2 grudnia 2026: żadnej");
    expect(fresh).toEqual([]);
  });

  test("unknown is said, never drawn as 0: before the first snapshot that tells, and at the world's first", () => {
    const early = draw(board({ atDay: "2026-08-01", newCharacters: { sinceDay: "2026-07-21", professions: null, firstStatedDay: "2026-08-16" } }));
    expect(early.text).toContain("Dla migawek sprzed 16 sierpnia 2026 nie da się wskazać nowych postaci.");
    expect(early.fresh).toEqual([]);
    expect(early.text).not.toContain("około");
    const later = draw(board({ newCharacters: { sinceDay: "2026-12-02", professions: null, firstStatedDay: "2026-08-16" } }));
    expect(later.text).toContain("Dla tej migawki nie da się wskazać nowych postaci.");
    const first = draw(board({ newCharacters: { sinceDay: null, professions: null, firstStatedDay: null } }));
    expect(first.text).toContain("To pierwsza migawka tego świata");
  });
});

test("what cannot be counted is said in the board's place, under its heading", () => {
  const { text, bars } = draw({ kind: WORLD_PROFESSIONS_BOARD.gap, gap: LEVEL_BAR_GAP.daysBetweenPresets });
  expect(bars).toEqual([]);
  expect(text).toStartWith("Aether · Profesje");
  expect(text).toContain("Profesje świata liczą tylko graczy online dziś, ≤ 7 dni, ≤ 30 dni albo wszystkich");
});
