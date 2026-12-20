/**
 * The game's named level ranges the bar offers as a ready range: colossi, titans, the Blood Baths,
 * the mines and every Elite II. Each group cites where it was read and when (V1); the names are
 * the game's, in its Polish (L2). Core takes a range as two numbers and knows none of these names.
 * Gathered in `design/2026-12-13-redesign/README.md`.
 */

export type NamedRange = {
  readonly name: string;
  readonly from: number;
  /** `null`: open upwards, "od N lvl, bez ograniczeń", to the highest level in the data. */
  readonly to: number | null;
  /** The game keeps anyone outside the range off the map; an Elite II's range without one is ours. */
  readonly hasMapLimit: boolean;
};

export type NamedRangeGroup = { readonly label: string; readonly ranges: readonly NamedRange[] };

// Morthen, the one elite whose map limit margohelp states as a range, lets in 76–102: its level, 89, ± 13. Every
// titan range there is 27 levels wide too, and the maintainer applied the width to every elite (2026-12-20).
const ELITE_REACH_LEVELS = 13;

const composeOpenRange = (name: string, from: number): NamedRange => ({ name, from, to: null, hasMapLimit: true });
const composeClosedRange = (name: string, from: number, to: number): NamedRange => ({ name, from, to, hasMapLimit: true });
const composeEliteRange = (name: string, level: number, hasMapLimit: boolean): NamedRange => ({
  name,
  from: level - ELITE_REACH_LEVELS,
  to: level + ELITE_REACH_LEVELS,
  hasMapLimit,
});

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
    // https://margohelp.pl/elity-ii, read 2026-12-20: all 109, each name and level as the list spells it, and the
    // range its level ± 13 (ELITE_REACH_LEVELS). The nine with a map limit are those whose own /mob/<id> page limits
    // entry, read 2026-12-13 (Kambion's: "do 118 poziomu" on public worlds, where ± 13 reaches 114).
    label: "Elity II",
    ranges: [
      composeEliteRange("Mushita", 23, false),
      composeEliteRange("Kotołak Tropiciel", 27, false),
      composeEliteRange("Shae Phu", 30, false),
      composeEliteRange("Zorg Jednooki Baron", 33, false),
      composeEliteRange("Władca Rzek", 37, false),
      composeEliteRange("Gobbos", 40, false),
      composeEliteRange("Tyrtajos", 42, false),
      composeEliteRange("Szczęt alias Gładki", 47, false),
      composeEliteRange("Tollok Shimger", 47, false),
      composeEliteRange("Razuglag Oklash", 51, false),
      composeEliteRange("Agar", 51, true),
      composeEliteRange("Foverk Turrim", 57, false),
      composeEliteRange("Owadzia Matka", 58, false),
      composeEliteRange("Vari Kruger", 66, false),
      composeEliteRange("Furruk Kozug", 66, false),
      composeEliteRange("Jotun", 70, false),
      composeEliteRange("Tollok Atamatu", 73, false),
      composeEliteRange("Tollok Utumutu", 73, false),
      composeEliteRange("Lisz", 75, false),
      composeEliteRange("Grabarz świątynny", 80, false),
      composeEliteRange("Podły zbrojmistrz", 82, false),
      composeEliteRange("Wielka Stopa", 82, false),
      composeEliteRange("Choukker", 84, false),
      composeEliteRange("Nadzorczyni krasnoludów", 88, false),
      composeEliteRange("Morthen", 89, true),
      composeEliteRange("Żelazoręki Ohydziarz", 92, false),
      composeEliteRange("Leśne Widmo", 92, false),
      composeEliteRange("Goplana", 93, true),
      composeEliteRange("Gnom Figlid", 96, false),
      composeEliteRange("Centaur Zyfryd", 99, false),
      composeEliteRange("Kambion", 101, true),
      composeEliteRange("Jertek Moxos", 105, false),
      composeEliteRange("Miłośnik łowców", 108, false),
      composeEliteRange("Miłośnik rycerzy", 108, false),
      composeEliteRange("Miłośnik magii", 108, false),
      composeEliteRange("Łowca Czaszek", 112, false),
      composeEliteRange("Ozirus Władca Hieroglifów", 115, false),
      composeEliteRange("Morski Potwór", 118, false),
      composeEliteRange("Krab pustelnik", 124, false),
      composeEliteRange("Borgoros Garamir III", 124, false),
      composeEliteRange("Stworzyciel", 125, false),
      composeEliteRange("Poskramiacz hydr", 128, false),
      composeEliteRange("Pogromczyni Mantikor", 128, false),
      composeEliteRange("Pogromca gryfów", 128, false),
      composeEliteRange("Ifryt", 128, false),
      composeEliteRange("Młody Jack Truciciel", 131, false),
      composeEliteRange("Henry Kaprawe Oko", 131, false),
      composeEliteRange("Helga Opiekunka Rumu", 131, false),
      composeEliteRange("Eol", 135, false),
      composeEliteRange("Grubber Ochlaj", 136, false),
      composeEliteRange("Mistrz Worundriel", 139, false),
      composeEliteRange("Wójt Fistuła", 144, false),
      composeEliteRange("Teściowa Rumcajsa", 145, false),
      composeEliteRange("Berserker Amuno", 148, false),
      composeEliteRange("Fodug Zolash", 150, false),
      composeEliteRange("Goons Asterus", 154, false),
      composeEliteRange("Adariel", 155, false),
      composeEliteRange("Burkog Lorulk", 160, false),
      composeEliteRange("Sheba Orcza Szamanka", 160, false),
      composeEliteRange("Duch władcy klanów", 165, false),
      composeEliteRange("Bragarth myśliwy dusz", 170, false),
      composeEliteRange("Fursharag pożeracz umysłów", 170, false),
      composeEliteRange("Ziuggrael strażnik królowej", 170, false),
      composeEliteRange("Królowa Śniegu", 175, false),
      composeEliteRange("Lusgrathera królowa pramatka", 175, false),
      composeEliteRange("Chryzoprenia", 177, false),
      composeEliteRange("Wrzosera", 177, true),
      composeEliteRange("Cantedewia", 177, false),
      composeEliteRange("Ogr Stalowy Pazur", 183, false),
      composeEliteRange("Torunia Ankelwald", 186, false),
      composeEliteRange("Pięknotka Mięsożerna", 189, false),
      composeEliteRange("Breheret żelazny łeb", 192, false),
      composeEliteRange("Cerasus", 193, true),
      composeEliteRange("Mysiur myświórowy król", 197, false),
      composeEliteRange("Sadolia Nadzorczyni Hurys", 200, false),
      composeEliteRange("Bergermona Krwawa Hrabina", 204, false),
      composeEliteRange("Sataniel skrytobójca", 204, true),
      composeEliteRange("Annaniel Wysysacz Marzeń", 204, false),
      composeEliteRange("Gothardus kolekcjoner głów", 204, false),
      composeEliteRange("Zufulus smakosz serc", 205, false),
      composeEliteRange("Czempion Furboli", 210, false),
      composeEliteRange("Arachniregina Colosseus", 214, false),
      composeEliteRange("Rycerz z za małym mieczem", 214, false),
      composeEliteRange("Aldiphrin Ilythirahel", 218, false),
      composeEliteRange("Marlloth Malignitas", 220, false),
      composeEliteRange("Arytodam olbrzymi", 226, false),
      composeEliteRange("Mocny Maddoks", 231, false),
      composeEliteRange("Fangaj", 235, false),
      composeEliteRange("Luna", 237, false),
      composeEliteRange("Noumenia", 237, false),
      composeEliteRange("Dendroculus", 240, false),
      composeEliteRange("Silvanasus", 241, false),
      composeEliteRange("Tolypeutes", 245, true),
      composeEliteRange("Cuaitl Citlalin", 250, false),
      composeEliteRange("Yaotl", 258, false),
      composeEliteRange("Quetzalcoatl", 260, false),
      composeEliteRange("Wabicielka", 260, false),
      composeEliteRange("Pogardliwa Sybilla", 263, false),
      composeEliteRange("Chopesz", 267, false),
      composeEliteRange("Fovos", 270, true),
      composeEliteRange("Neferkar Set", 274, false),
      composeEliteRange("Chaegd Agnrakh", 280, false),
      composeEliteRange("Vaenra Charkhaam", 280, false),
      composeEliteRange("Terrozaur", 280, false),
      composeEliteRange("Mazurnik Przybrzeżny", 284, false),
      composeEliteRange("Nymphemonia", 287, false),
      composeEliteRange("Zorin", 300, false),
      composeEliteRange("Furion", 300, false),
      composeEliteRange("Artenius", 300, false),
    ],
  },
];
