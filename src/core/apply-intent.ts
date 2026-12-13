/**
 * What a gesture asks for, and the state it leaves (design §5.2). An intent is built by the page
 * from a gesture it has already read, so a value out of its bounds here is a bug of ours and an
 * assertion, not a failure. What a player types is clamped to the board before it becomes an
 * intent, as the mockups' picker does (`design/2026-12-13-redesign/gen/picker.py`).
 */

import { assert } from "@/libs/assert.ts";
import { parseIsoDay } from "@/libs/timestamp.ts";
import { PROFESSIONS, type ProfessionId, type Threshold } from "@/libs/vocabulary.ts";
import { DAYS_MAXIMUM } from "@/src/core/page-address.ts";
import { LEVEL_MAXIMUM } from "@/src/core/parse-level-files.ts";
import { BASE_KIND, TAB, type Base, type Section, type ViewState } from "@/src/core/view-state.ts";

export const INTENT = {
  setRange: "setRange",
  setDays: "setDays",
  setDay: "setDay",
  setBase: "setBase",
  setThreshold: "setThreshold",
  setProfessions: "setProfessions",
  openAllWorlds: "openAllWorlds",
  openWorld: "openWorld",
  openSection: "openSection",
} as const;

export type Intent =
  /** `top` is the board's highest level: a range reaching from 1 to it is every level. */
  | { readonly kind: typeof INTENT.setRange; readonly from: number; readonly to: number; readonly top: number }
  | { readonly kind: typeof INTENT.setDays; readonly days: number | null }
  /** `newestDay` is the data's: standing on it is standing on whatever is newest, which moves. */
  | { readonly kind: typeof INTENT.setDay; readonly day: string; readonly newestDay: string }
  | { readonly kind: typeof INTENT.setBase; readonly base: Base }
  | { readonly kind: typeof INTENT.setThreshold; readonly threshold: Threshold }
  | { readonly kind: typeof INTENT.setProfessions; readonly professions: readonly ProfessionId[] }
  | { readonly kind: typeof INTENT.openAllWorlds }
  | { readonly kind: typeof INTENT.openWorld; readonly world: string }
  | { readonly kind: typeof INTENT.openSection; readonly section: Section };

export function applyIntent(state: Readonly<ViewState>, intent: Readonly<Intent>): ViewState {
  switch (intent.kind) {
    case INTENT.setRange: {
      assert(Number.isSafeInteger(intent.top), "a board's top is a level");
      assert(intent.top >= 1, "a board holds level 1");
      assert(intent.top <= LEVEL_MAXIMUM, "and no level past the game's cap");
      assert(Number.isSafeInteger(intent.from), "a range starts at a level");
      assert(Number.isSafeInteger(intent.to), "a range ends at a level");
      const from = Math.min(intent.top, Math.max(1, Math.min(intent.from, intent.to)));
      const to = Math.min(intent.top, Math.max(1, Math.max(intent.from, intent.to)));
      if (from === 1) {
        if (to === intent.top) {
          return { ...state, range: null };
        }
      }
      return { ...state, range: { from, to } };
    }
    case INTENT.setDays: {
      if (intent.days !== null) {
        assert(Number.isSafeInteger(intent.days), "days are whole");
        assert(intent.days >= 0, "none or more");
        assert(intent.days <= DAYS_MAXIMUM, "and no more than the ranking prints");
      }
      return { ...state, days: intent.days };
    }
    case INTENT.setDay: {
      assert(parseIsoDay(intent.day) !== null, "a day the page stands on is a UTC day");
      assert(parseIsoDay(intent.newestDay) !== null, "the newest day is a UTC day");
      assert(intent.day <= intent.newestDay, "the page stands on a day the data has reached");
      return { ...state, day: intent.day === intent.newestDay ? null : intent.day };
    }
    case INTENT.setBase: {
      if (intent.base.kind === BASE_KIND.day) {
        assert(parseIsoDay(intent.base.day) !== null, "a day compared with is a UTC day");
      }
      return { ...state, base: intent.base };
    }
    case INTENT.setThreshold: {
      return { ...state, threshold: intent.threshold };
    }
    case INTENT.setProfessions: {
      assert(intent.professions.length > 0, "the bar keeps one profession at least");
      const professions = PROFESSIONS.map(({ id }) => id).filter((id) => intent.professions.includes(id));
      assert(professions.length === new Set(intent.professions).size, "every profession asked for is one of the six");
      return { ...state, professions };
    }
    case INTENT.openAllWorlds: {
      return { ...state, tab: TAB.allWorlds };
    }
    case INTENT.openWorld: {
      return { ...state, tab: TAB.world, world: intent.world };
    }
    case INTENT.openSection: {
      assert(state.world !== null, "a section is opened on a world");
      return { ...state, tab: TAB.world, section: intent.section };
    }
  }
}
