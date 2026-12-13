/**
 * The game's named level ranges the bar offers as a ready range: colossi, titans, the Blood Baths,
 * the mines and the Elites II that limit entry to their map. Each group cites where it was read
 * and when (V1); the names are the game's, in its Polish (L2). Core takes a range as two numbers
 * and knows none of these names. Gathered in `design/2026-12-13-redesign/README.md`.
 */

export type NamedRange = {
  readonly name: string;
  readonly from: number;
  /** `null`: open upwards, "od N lvl, bez ograniczeń", to the highest level in the data. */
  readonly to: number | null;
};

export type NamedRangeGroup = { readonly label: string; readonly ranges: readonly NamedRange[] };

const composeOpenRange = (name: string, from: number): NamedRange => ({ name, from, to: null });
const composeClosedRange = (name: string, from: number, to: number): NamedRange => ({ name, from, to });

export const NAMED_RANGE_GROUPS: readonly NamedRangeGroup[] = [
  {
    // Each colossus's "Dostęp do mapy", https://margohelp.pl/kolosi and every /mob/<id> it lists, read 2026-12-13.
    label: "Kolosy",
    ranges: [
      composeClosedRange("Mamlambo", 22, 61),
      composeClosedRange("Regulus Mętnooki", 49, 88),
      composeClosedRange("Amaimon Soploręki", 69, 108),
      composeClosedRange("Umibozu", 100, 139),
      composeClosedRange("Vashkar", 130, 169),
      composeClosedRange("Hydrokora Chimeryczna", 153, 192),
      composeClosedRange("Lulukav", 176, 215),
      composeClosedRange("Arachin Podstępny", 199, 238),
      composeClosedRange("Reuzen", 230, 269),
      composeOpenRange("Wernoradzki Drakolisz", 265),
    ],
  },
  {
    // Each titan's "Dostęp do mapy", https://margohelp.pl/tytani and every /mob/<id> it lists, read 2026-12-13.
    label: "Tytani",
    ranges: [
      composeClosedRange("Dziewicza Orlica", 38, 64),
      composeClosedRange("Zabójczy królik", 57, 83),
      composeClosedRange("Renegat Baulus", 88, 114),
      composeClosedRange("Piekielny Arcymag", 118, 144),
      composeClosedRange("Versus Zoons", 141, 167),
      composeClosedRange("Łowczyni Wspomnień", 164, 190),
      composeClosedRange("Przyzywacz Demonów", 191, 217),
      composeClosedRange("Maddok Magua", 218, 244),
      composeClosedRange("Tezcatlipoca", 245, 271),
      composeOpenRange("Barbatos Smoczy Strażnik", 272),
      composeOpenRange("Tanroth", 287),
    ],
  },
  {
    // The forum's "Dane o Krwawych Łaźniach", https://forum.margonem.pl/?task=forum&show=posts&id=492294,
    // last edited 2026-07-06, read 2026-12-13. Entry is limited to the bracket; 60–69 belongs to none.
    label: "Krwawa Łaźnia",
    ranges: [
      composeClosedRange("Werbin", 30, 40),
      composeClosedRange("Torneg", 41, 59),
      composeClosedRange("Thuzal", 70, 85),
      composeClosedRange("Mythar", 100, 120),
      composeClosedRange("Eder", 130, 150),
      composeClosedRange("Karka-han", 160, 180),
      composeClosedRange("Nithal", 190, 210),
      composeClosedRange("Tuzmer", 215, 245),
      composeClosedRange("Port Tuzmer", 250, 280),
    ],
  },
  {
    // The forum's "Dane o Krwawych Kopalniach", https://forum.margonem.pl/?task=forum&show=posts&id=516081,
    // edits dated 2026-05-11, read 2026-12-13: each mine's "Dostępność".
    label: "Kopalnie",
    ranges: [
      composeClosedRange("Krwawej Zemsty", 36, 43),
      composeClosedRange("Krwawego Szaleństwa", 57, 64),
      composeClosedRange("Krwawego Opętania", 76, 83),
      composeClosedRange("Krwawej Arogancji", 107, 114),
      composeClosedRange("Krwawej Pychy", 300, 500),
    ],
  },
  {
    // margohelp.pl, read 2026-12-13: only the nine elites whose description limits entry to the map.
    // Morthen alone is stated as a range, 76–102; the other eight as "do X", and their lower bound
    // X − 26 is ours, from Morthen's width, which every titan range shares.
    label: "Elity II",
    ranges: [
      composeClosedRange("Agar", 38, 64),
      composeClosedRange("Morthen", 76, 102),
      composeClosedRange("Goplana", 80, 106),
      composeClosedRange("Kambion", 92, 118),
      composeClosedRange("Wrzosera", 164, 190),
      composeClosedRange("Cerasus", 180, 206),
      composeClosedRange("Sataniel skrytobójca", 191, 217),
      composeClosedRange("Tolypeutes", 232, 258),
      composeClosedRange("Fovos", 257, 283),
    ],
  },
];
