/**
 * The words a board's heading uses to say who it counts, as the sticky bar decides it (design
 * §3.2): "Gracze online ≤ 30 dni", the professions where the bar narrowed them, and the level
 * range. Every board says it the same way, so a player reads one phrase for one choice.
 */

import { formatInteger } from "@/libs/number-text.ts";
import { PROFESSIONS, type ProfessionId } from "@/libs/vocabulary.ts";
import type { ViewState } from "@/src/core/view-state.ts";
import { formatDaysWords } from "@/src/ui/sticky-bar.ts";

/** The letter of a profession's token, `--profession-w`, and of the classes that draw in it. */
export const PROFESSION_LETTER: Readonly<Record<ProfessionId, string>> = {
  1: "w",
  2: "m",
  3: "p",
  4: "t",
  5: "b",
  6: "h",
};

/** Who is counted: "Gracze online ≤ 30 dni", and the professions where the bar narrowed them. */
export function composeCountedWords(view: Readonly<ViewState>): string {
  const who = view.days === null ? "Wszystkie postaci" : `Gracze ${formatDaysWords(view.days)}`;
  if (view.professions.length === PROFESSIONS.length) {
    return who;
  }
  return `${who}, ${composeProfessionNames(view.professions)}`;
}

export function composeProfessionNames(professions: readonly ProfessionId[]): string {
  return PROFESSIONS.filter(({ id }) => professions.includes(id))
    .map(({ name }) => name)
    .join(", ");
}

export function composeRangeWords(view: Readonly<ViewState>): string {
  const range = view.range;
  if (range === null) {
    return "wszystkie poziomy";
  }
  if (range.from === range.to) {
    return `poziom ${formatInteger(range.from)}`;
  }
  return `poziomy ${formatInteger(range.from)}–${formatInteger(range.to)}`;
}
