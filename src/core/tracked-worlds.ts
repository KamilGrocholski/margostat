/**
 * The worlds a round walks when none is named. Adding or removing one is the maintainer's call
 * (AGENTS.md, _Ask first_): one that leaves stops being scraped, and one that joins starts a
 * history that cannot be backfilled.
 */

export const TRACKED_WORLDS = [
  "aether",
  "aldous",
  "berufs",
  "brutal",
  "classic",
  "fobos",
  "gefion",
  "gordion",
  "hutena",
  "jaruna",
  "katahha",
  "lelwani",
  "luvia",
  "majuna",
  "nomada",
  "perkun",
  "tarhuna",
  "telawel",
  "tempest",
  "zemyna",
  "zorza",
] as const;

// 21 tracked on 2026-12-13 (design §9.3).
export const WORLDS_MAXIMUM = 64;
