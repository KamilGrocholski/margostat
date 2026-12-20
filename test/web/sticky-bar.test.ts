import { describe, expect, test } from "bun:test";
import { LEVEL_BAR_GAP, type LevelBar } from "@/web/fold-level-bar.ts";
import { DROP_REASON } from "@/web/page-address.ts";
import { TAB, VIEW_STATE_DEFAULT, type ViewState } from "@/web/view-state.ts";
import { composeBar, composeRangeTitle, composeSelection, formatLongDay, LEVEL_FILE_STATE } from "@/web/sticky-bar.ts";

const view = (patch: Partial<ViewState>): ViewState => ({ ...VIEW_STATE_DEFAULT, ...patch });
const DAYS = ["2026-04-17", "2026-12-02", "2026-12-13"];

// Ten levels: level 4 holds a hundred times level 1, level 7 nobody.
const levelBar = (patch: Partial<LevelBar> = {}): LevelBar => ({
  top: 10,
  counts: [1, 2, 3, 100, 5, 6, 0, 8, 9, 10],
  professionCounts: null,
  gap: null,
  isProfessionSplit: true,
  atDay: "2026-12-13",
  baseDay: "2026-12-02",
  worldCount: 1,
  ...patch,
});

describe("the range's title", () => {
  test("every level, one level, a plain range", () => {
    expect(composeRangeTitle(1, 395, 395)).toBe("Wszystkie (1–395)");
    expect(composeRangeTitle(64, 64, 395)).toBe("Tylko poziom 64");
    expect(composeRangeTitle(100, 200, 395)).toBe("100–200");
    expect(composeRangeTitle(1, 1, null)).toBe("Wszystkie poziomy");
  });

  test("a named range by its name, cut to the board's top and saying so", () => {
    expect(composeRangeTitle(22, 61, 395)).toBe("Mamlambo · 22–61");
    expect(composeRangeTitle(300, 395, 395)).toBe("Krwawej Pychy · 300–395 (mapa 300–500)");
    expect(composeRangeTitle(300, 500, 500)).toBe("Krwawej Pychy · 300–500");
    expect(composeRangeTitle(265, 395, 395)).toBe("Wernoradzki Drakolisz · 265+");
    // An elite whose map is limited says "mapa"; one without a limit has only our level ± 13 to cut.
    expect(composeRangeTitle(257, 270, 270)).toBe("Fovos · 257–270 (mapa 257–283)");
    expect(composeRangeTitle(274, 290, 290)).toBe("Nymphemonia · 274–290 (przedział 274–300)");
    // A range reaching past the top is not the named range: 300–394 on a top of 395 is no map.
    expect(composeRangeTitle(300, 394, 395)).toBe("300–394");
  });
});

describe("the bar composed", () => {
  test("a narrowed range: the fields, the named range, the count inside it, and the histogram's square roots", () => {
    const bar = composeBar(view({ range: { from: 4, to: 6 } }), levelBar(), DAYS, []);
    expect([bar.top, bar.from, bar.to, bar.fromText, bar.toText, bar.singleText, bar.isNarrowed]).toEqual([10, 4, 6, "4", "6", "", true]);
    expect(bar.summary).toBe("111 postaci online ≤ 30 dni");
    expect(bar.presetValue).toBe("");
    // Level 4 stands the full 56 units, level 1 a tenth of it, level 7 draws nothing.
    expect(bar.histogram!.path).toBe("M50.00 56v-5.6M150.00 56v-7.9M250.00 56v-9.7M350.00 56v-56.0M450.00 56v-12.5M550.00 56v-13.7M750.00 56v-15.8M850.00 56v-16.8M950.00 56v-17.7");
    expect(bar.histogram!.ticks).toEqual([{ left: "0.00%", label: "1" }, { left: "95.00%", label: "10" }]);
    expect(bar.histogramNote).toBe("");
  });

  test("the ticks of a real board: level 1, every hundred clear of the top, and the top", () => {
    const top = (level: number) => composeBar(view({}), levelBar({ top: level, counts: new Array(level).fill(1) }), DAYS, []).histogram!.ticks.map(({ label }) => label);
    expect(top(395)).toEqual(["1", "100", "200", "300", "395"]);
    expect(top(420)).toEqual(["1", "100", "200", "300", "420"]);
    expect(top(1)).toEqual(["1"]);
  });

  test("a range wider than the board is cut to its top", () => {
    const bar = composeBar(view({ range: { from: 5, to: 400 } }), levelBar(), DAYS, []);
    expect([bar.from, bar.to, bar.title]).toEqual([5, 10, "5–10"]);
  });

  test("before its file the top is unknown, the fields wait and the histogram stands empty; a failure or a gap says why", () => {
    const bar = composeBar(view({}), LEVEL_FILE_STATE.reading, DAYS, []);
    // The board below says "Ładowanie…": the bar keeps its height and says nothing twice
    expect([bar.top, bar.fromText, bar.toText, bar.histogram, bar.isHistogramWaiting, bar.histogramNote]).toEqual([null, "", "", null, true, ""]);
    const failed = composeBar(view({}), LEVEL_FILE_STATE.failed, DAYS, []);
    expect([failed.isHistogramWaiting, failed.histogramNote]).toEqual([false, "Nie udało się wczytać poziomów."]);
    expect(composeBar(view({}), levelBar(), DAYS, []).isHistogramWaiting).toBe(false);
    expect(composeBar(view({ days: 14 }), levelBar({ counts: null, gap: LEVEL_BAR_GAP.daysBetweenPresets }), DAYS, []).histogramNote).toStartWith("Wykres poziomów liczy tylko");
  });

  test("every world cannot split a level by profession, and the summary says so", () => {
    const bar = composeBar(view({ professions: [1] }), levelBar({ isProfessionSplit: false, worldCount: 20, baseDay: null }), DAYS, []);
    expect(bar.summary).toBe("144 postaci online ≤ 30 dni, wszystkie profesje");
    expect(bar.periodLine).toBe("Suma 20 światów z migawką z 13 grudnia 2026.");
  });

  test("the days, newest first, and the comparisons before the day the page stands on", () => {
    const bar = composeBar(view({ tab: TAB.world, world: "brutal", day: "2026-12-02" }), levelBar({ atDay: "2026-12-02", baseDay: "2026-04-17" }), DAYS, []);
    expect(bar.dayOptions.map(({ text }) => text)).toEqual(["13 grudnia 2026 (najnowsza)", "2 grudnia 2026", "17 kwietnia 2026"]);
    expect([bar.dayValue, bar.newestDay]).toEqual(["2026-12-02", "2026-12-13"]);
    expect(bar.baseOptions.map(({ value }) => value)).toEqual(["prev", "month", "first", "2026-04-17"]);
    expect(bar.baseOptions[2]!.text).toBe("pierwszą migawką (17 kwietnia 2026)");
    expect(bar.periodLine).toBe("Migawka z 2 grudnia 2026 wobec 17 kwietnia 2026.");
  });

  test("a day past the newest stands on the newest; a compared day not on the list is still offered", () => {
    const bar = composeBar(view({ day: "2030-01-01", base: { kind: "day", day: "2026-05-01" } }), levelBar(), DAYS, []);
    expect(bar.dayValue).toBe("2026-12-13");
    expect(bar.dayOptions.map(({ value }) => value)).toEqual(["2026-12-13", "2026-12-02", "2026-04-17"]);
    expect(bar.baseValue).toBe("2026-05-01");
    expect(bar.baseOptions.map(({ value }) => value)).toContain("2026-05-01");
  });

  test("\"Ostatnio online\": the presets, and a typed number as an option of its own", () => {
    expect(composeBar(view({}), levelBar(), DAYS, []).daysOptions.map(({ value }) => value)).toEqual(["0", "7", "30", "wszyscy"]);
    const typed = composeBar(view({ days: 14 }), levelBar({ counts: null, gap: LEVEL_BAR_GAP.daysBetweenPresets }), DAYS, []);
    expect(typed.daysOptions.map(({ text }) => text)).toEqual(["online dziś", "online ≤ 7 dni", "online ≤ 30 dni", "wszyscy", "online ≤ 14 dni"]);
    expect(typed.daysValue).toBe("14");
    expect(composeBar(view({ days: null }), levelBar(), DAYS, []).summary).toBe("144 postaci");
    expect(composeBar(view({ days: 0 }), levelBar(), DAYS, []).summary).toBe("144 postaci online dziś");
    // Every world's bar counts past ten thousand, grouped as a Polish reader groups them.
    expect(composeBar(view({ days: null }), levelBar({ counts: [180_000, 9] }), DAYS, []).summary).toBe("180\u00a0009 postaci");
  });

  test("what an old link asked for and the page dropped, in a player's words, once per reason", () => {
    const bar = composeBar(view({}), levelBar(), DAYS, [
      { parameter: "udzial", reason: DROP_REASON.retired },
      { parameter: "minHonor", reason: DROP_REASON.retired },
      { parameter: "maxHonor", reason: DROP_REASON.retired },
      { parameter: "world", reason: DROP_REASON.unknownWorld },
      { parameter: "od", reason: DROP_REASON.unreadable },
    ]);
    expect(bar.droppedLine).toBe(
      "Ten link zawierał coś, czego strona już nie ma: udział procentowy, filtr honoru. Świata z tego linku nie ma na liście. Części linku nie udało się odczytać, więc strona przyjęła domyślne: poziom od.",
    );
    expect(composeBar(view({}), levelBar(), DAYS, []).droppedLine).toBe("");
  });
});

describe("the pieces painted during a drag", () => {
  test("the selection covers its levels, the shades the rest", () => {
    expect(composeSelection(3, 5, 10)).toEqual({ leftWidth: "200.0", rightX: "500.0", rightWidth: "500.0", x: "200.0", width: "300.0" });
    expect(composeSelection(1, 10, 10)).toEqual({ leftWidth: "0.0", rightX: "1000.0", rightWidth: "0.0", x: "0.0", width: "1000.0" });
  });

  test("a day in the player's words", () => {
    expect(formatLongDay("2026-08-01")).toBe("1 sierpnia 2026");
    expect(formatLongDay("2026-01-31")).toBe("31 stycznia 2026");
  });
});

describe("the histogram's marks and tooltip", () => {
  test("each Elity II range marked under the axis, cut to the board's top, and one past it not marked", () => {
    const counts = new Array(200).fill(1);
    const marks = composeBar(view({}), levelBar({ top: 200, counts }), DAYS, []).histogram!.marks;
    // Only the nine whose map is limited, of 109: Mushita 10–36 is not among them. Of the nine,
    // Tolypeutes 232–258 and Fovos 257–283 start past 200.
    expect(marks.map(({ title }) => title)).toEqual([
      "Elity II: Agar, 38–64",
      "Elity II: Morthen, 76–102",
      "Elity II: Goplana, 80–106",
      "Elity II: Kambion, 88–114",
      "Elity II: Wrzosera, 164–190",
      "Elity II: Cerasus, 180–206",
      "Elity II: Sataniel skrytobójca, 191–217",
    ]);
    // 5 units a level: Agar starts after 37 levels and spans 27; Sataniel is cut at 200, 10 levels.
    expect(marks[0]).toMatchObject({ x: "185.0", width: "135.0" });
    expect(marks.at(-1)).toMatchObject({ x: "950.0", width: "50.0" });
  });

  test("the counts a hover reads are the board's, one per level", () => {
    const counts = [3, 0, 7];
    expect(composeBar(view({}), levelBar({ top: 3, counts }), DAYS, []).histogram!.counts).toEqual(counts);
  });

  test("a hover's tooltip is handed the levels by profession and who is counted", () => {
    const professionCounts = [
      [1, 0, 0, 0, 0, 0],
      [0, 2, 0, 0, 0, 0],
    ];
    const histogram = composeBar(view({ days: 7 }), levelBar({ top: 2, counts: [1, 2], professionCounts }), DAYS, []).histogram!;
    expect(histogram.professionCounts).toEqual(professionCounts);
    expect(histogram.who).toBe("online ≤ 7 dni");
    expect(composeBar(view({ days: null }), levelBar(), DAYS, []).histogram!.who).toBe("");
  });
});
