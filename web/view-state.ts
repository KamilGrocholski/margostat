/**
 * What the page shows, as one record (design §5): the tab and the world, and everything the sticky
 * bar decides (design §3.2). It is what the address carries and what an intent changes; nothing
 * the page fetched is in it. The words a value is spelled in here are the address's (L4).
 */

import { THRESHOLD_DEFAULT, type ProfessionId, type Threshold, PROFESSIONS } from "@/shared/vocabulary.ts";

export const TAB = { allWorlds: "wszystkie", world: "swiat" } as const;

export type Tab = (typeof TAB)[keyof typeof TAB];

export const SECTION = { professions: "profesje", levels: "poziomy", history: "historia" } as const;

export type Section = (typeof SECTION)[keyof typeof SECTION];

export const BASE_KIND = { previous: "prev", month: "month", first: "first", day: "day" } as const;

/** What a snapshot is compared with: "Porównaj z" (`CONTEXT.md`, **Comparison**). */
export type Base =
  | { readonly kind: typeof BASE_KIND.previous | typeof BASE_KIND.month | typeof BASE_KIND.first }
  | { readonly kind: typeof BASE_KIND.day; readonly day: string };

/** Both ends counted, `from` ≤ `to`. */
export type LevelRange = { readonly from: number; readonly to: number };

export type ViewState = {
  readonly tab: Tab;
  /** The world "Świat" shows, kept while "Wszystkie światy" is open. `null` before one is chosen. */
  readonly world: string | null;
  readonly section: Section;
  /** `null`: every level, to the data's top. */
  readonly range: LevelRange | null;
  /** "Ostatnio online", in days. `null`: "wszyscy", every character. */
  readonly days: number | null;
  /** "Stan z dnia", a UTC day. `null`: the newest, which moves with every round. */
  readonly day: string | null;
  readonly base: Base;
  readonly threshold: Threshold;
  /** Ascending, none twice, never empty. */
  readonly professions: readonly ProfessionId[];
};

/**
 * Seen within 30 days is a counted player unless the bar says otherwise (design §3.2, decided
 * 2026-12-13; docs/2026-09-16-activity-default.md).
 */
export const DAYS_DEFAULT = 30;

export const VIEW_STATE_DEFAULT: ViewState = {
  tab: TAB.allWorlds,
  world: null,
  section: SECTION.professions,
  range: null,
  days: DAYS_DEFAULT,
  day: null,
  base: { kind: BASE_KIND.previous },
  threshold: THRESHOLD_DEFAULT,
  professions: PROFESSIONS.map(({ id }) => id),
};
