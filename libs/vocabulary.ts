/**
 * The closed sets the data is counted in (design §9.2). For now the professions: their ids as
 * the files store them, and their names in the game's own Polish, which a player reads and the
 * ranking prints in a `title` (AGENTS.md L2).
 */

/** Six is a fact of the game, not a number we chose. */
export const PROFESSIONS = [
  { id: 1, name: "Wojownik" },
  { id: 2, name: "Mag" },
  { id: 3, name: "Paladyn" },
  { id: 4, name: "Tropiciel" },
  { id: 5, name: "Tancerz ostrzy" },
  { id: 6, name: "Łowca" },
] as const;

export type ProfessionId = (typeof PROFESSIONS)[number]["id"];
