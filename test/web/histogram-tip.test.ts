import { describe, expect, test } from "bun:test";
import { Window } from "happy-dom";
import { composeHistogramTip, type HistogramTip } from "@/web/histogram-tip.ts";

// Seventy levels, each holding as many players as its number: 2 485 in all. Level 64's six
// professions are 16, 32, 0, 0, 12 and 4.
const COUNTS = Array.from({ length: 70 }, (_, index) => index + 1);
const AT_64 = [16, 32, 0, 0, 12, 4];
const PROFESSION_COUNTS = COUNTS.map((count, index) => (index === 63 ? AT_64 : [count, 0, 0, 0, 0, 0]));

function draw(patch: Partial<HistogramTip>) {
  const tip: HistogramTip = { level: 64, counts: COUNTS, professionCounts: PROFESSION_COUNTS, professions: [1, 2, 3, 4, 5, 6], who: "online ≤ 30 dni", ...patch };
  const window = new Window();
  window.document.body.innerHTML = composeHistogramTip(tip).html;
  const document = window.document;
  const spans = (selector: string) => [...document.querySelectorAll(selector)].map((row) => [...row.children].map((cell) => cell.textContent!.replace(/ /g, " ")));
  return {
    document,
    heading: document.querySelector("strong")!.textContent,
    counted: document.querySelector("strong + div")!.textContent!.replace(/ /g, " "),
    professions: spans(".tip-row").map((cells) => cells.slice(1)),
    groups: [...document.querySelectorAll(".tip-group")].map((group) => group.textContent),
    ranges: spans(".tip-range"),
  };
}

describe("a level's tooltip", () => {
  test("its count against every level, and who is counted", () => {
    const { heading, counted } = draw({});
    expect(heading).toBe("Poziom 64");
    // 64 of 2 485 is 2,58%
    expect(counted).toBe("64 postaci online ≤ 30 dni · 2,6% wszystkich poziomów");
    expect(draw({ level: 1, who: "" }).counted).toBe("1 postać · 0,0% wszystkich poziomów");
  });

  test("each kept profession on the level, the most first, a share of all six", () => {
    // Paladyn and Tropiciel tie at zero and keep the game's order
    expect(draw({}).professions).toEqual([
      ["Mag", "32", "50,0%"],
      ["Wojownik", "16", "25,0%"],
      ["Tancerz ostrzy", "12", "18,8%"],
      ["Łowca", "4", "6,3%"],
      ["Paladyn", "0", "0,0%"],
      ["Tropiciel", "0", "0,0%"],
    ]);
    // Narrowed to Mag: still half of the level, not all of it (U10)
    expect(draw({ professions: [2] }).professions).toEqual([["Mag", "32", "50,0%"]]);
  });

  test("every named range the level falls in, grouped, with the level's share of it", () => {
    const { groups, ranges } = draw({});
    // No Blood Bath takes 64: Torneg ends at 59 and Thuzal starts at 70
    expect(groups).toEqual(["Kolosy", "Tytani", "Kopalnie", "Elity II"]);
    expect(ranges).toEqual([
      // 49 + … + 70, cut to the top: 1 309, and 64 of it is 4,89%
      ["Regulus Mętnooki 49–88", "4,9%", "z 1309"],
      // 38 + … + 64 = 1 377, and 64 of it is 4,65%
      ["Dziewicza Orlica 38–64", "4,6%", "z 1377"],
      // 57 + … + 70 = 889, and 64 of it is 7,20%
      ["Zabójczy królik 57–83", "7,2%", "z 889"],
      // 57 + … + 64 = 484, and 64 of it is 13,22%
      ["Krwawego Szaleństwa 57–64", "13,2%", "z 484"],
      // Every elite whose level is within 13 of 64, in margohelp's order; Owadzia Matka 45–71 cut to 70: 1 495
      ["Razuglag Oklash 38–64", "4,6%", "z 1377"],
      ["Agar 38–64", "4,6%", "z 1377"],
      ["Foverk Turrim 44–70", "4,2%", "z 1539"],
      ["Owadzia Matka 45–71", "4,3%", "z 1495"],
      ["Vari Kruger 53–79", "5,8%", "z 1107"],
      ["Furruk Kozug 53–79", "5,8%", "z 1107"],
      ["Jotun 57–83", "7,2%", "z 889"],
      ["Tollok Atamatu 60–86", "9,0%", "z 715"],
      ["Tollok Utumutu 60–86", "9,0%", "z 715"],
      // 62 + … + 70 = 594, and 64 of it is 10,77%
      ["Lisz 62–88", "10,8%", "z 594"],
    ]);
  });

  test("a level in no named range has no such part, and the lowest named level has one", () => {
    const { document, ranges } = draw({ level: 9 });
    expect(ranges).toEqual([]);
    expect(document.querySelector(".tip-total")).toBeNull();
    // Mushita, level 23, reaches down to 10: 10 + … + 36 = 621, and 10 of it is 1,61%
    expect(draw({ level: 10 }).ranges).toEqual([["Mushita 10–36", "1,6%", "z 621"]]);
  });

  test("nobody on a level is zero players and no share, and a file without professions says where they are", () => {
    const empty = COUNTS.map((count, index) => (index === 9 ? 0 : count));
    const { counted, professions } = draw({ level: 10, counts: empty, professionCounts: empty.map((count) => [count, 0, 0, 0, 0, 0]), professions: [1] });
    expect(counted).toBe("0 postaci online ≤ 30 dni · 0,0% wszystkich poziomów");
    expect(professions).toEqual([["Wojownik", "0", "—"]]);
    const summed = draw({ professionCounts: null });
    expect(summed.professions).toEqual([]);
    expect(summed.document.body.textContent).toContain("Profesje poziomu: w zakładce świata.");
  });

  test("an open range reads from its floor upwards and is cut to the top", () => {
    const counts = Array.from({ length: 300 }, () => 1);
    const { ranges } = draw({ level: 290, counts, professionCounts: null });
    // Tanroth 287+: levels 287 to 300, fourteen players, one of them on 290
    expect(ranges).toContainEqual(["Tanroth 287+", "7,1%", "z 14"]);
  });
});
