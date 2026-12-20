/**
 * The sticky bar's words and shapes (design §3.2): the level picker's title, fields, named ranges
 * and square-root histogram; "Stan z dnia" and "Porównaj z"; "Ostatnio online"; and the line saying
 * what an old link asked for that the page dropped (design §3.3). Everything here is composed from
 * the view and the data's readings; `document.ts` writes it. The behaviour is the mockups'
 * `rangePicker` (`design/2026-12-13-redesign/gen/picker.py`).
 */

import { parseInteger, formatDecimal, formatInteger } from "@/lib/number-text.ts";
import type { ProfessionId } from "@/shared/vocabulary.ts";
import { LEVEL_BAR_GAP, type LevelBar, type LevelBarGap } from "@/web/fold-level-bar.ts";
import { ADDRESS_KEY, DAYS_EVERYONE, DROP_REASON, OLD_KEY, type DropReason, type Dropped } from "@/web/page-address.ts";
import { BASE_KIND, DAYS_DEFAULT, TAB, type ViewState } from "@/web/view-state.ts";
import { formatCount } from "@/web/count-text.ts";
import { NAMED_RANGE_GROUPS } from "@/web/named-ranges.ts";

export type BarOption = { readonly value: string; readonly text: string };

export type BarOptionGroup = { readonly label: string; readonly options: readonly BarOption[] };

/** The histogram as drawn: a viewBox `HISTOGRAM_WIDTH` wide, levels 1 to `top` across it. */
export type Histogram = {
  readonly top: number;
  readonly from: number;
  readonly to: number;
  readonly path: string;
  readonly barWidth: string;
  readonly ticks: readonly { readonly left: string; readonly label: string }[];
  readonly label: string;
  /** Each level's count, 1 to `top`, for the tooltip a hover writes. */
  readonly counts: readonly number[];
  /** Each level's six professions for the same tooltip; `null` where the file does not split them. */
  readonly professionCounts: readonly (readonly number[])[] | null;
  /** Who the counts are beyond "postaci": "online ≤ 30 dni", or nothing for everyone. */
  readonly who: string;
  /** The Elity II that let in only their own range, marked under the axis. */
  readonly marks: readonly HistogramMark[];
};

export type HistogramMark = { readonly x: string; readonly width: string; readonly title: string };

// The marks under the histogram's axis, in its viewBox: below the axis at 56.5, above the bottom at 64.
export const MARK_TOP = 58;
export const MARK_HEIGHT = 6;

/** The group of named ranges whose levels the histogram marks. */
const MARKED_GROUP_LABEL = "Elity II";

export type Bar = {
  /** The board's top level; `null` until its file is read, and the level fields wait for it. */
  readonly top: number | null;
  /** The range shown, cut to the top. */
  readonly from: number;
  readonly to: number;
  readonly title: string;
  readonly summary: string;
  readonly fromText: string;
  readonly toText: string;
  readonly singleText: string;
  readonly isNarrowed: boolean;
  /** A group with no label stands as bare options: the first is the list's prompt. */
  readonly presetGroups: readonly BarOptionGroup[];
  /** The named range the range is, or `""`. */
  readonly presetValue: string;
  /** `null` while there is nothing to draw, with `histogramNote` saying why. */
  readonly histogram: Histogram | null;
  /** Its file is on the way: it stands empty and says nothing, since the board says "Ładowanie…". */
  readonly isHistogramWaiting: boolean;
  readonly histogramNote: string;
  readonly dayOptions: readonly BarOption[];
  readonly dayValue: string;
  /** The newest day offered: choosing it is standing on whatever is newest. */
  readonly newestDay: string;
  readonly baseOptions: readonly BarOption[];
  readonly baseValue: string;
  readonly daysOptions: readonly BarOption[];
  readonly daysValue: string;
  readonly periodLine: string;
  readonly droppedLine: string;
  readonly professions: readonly ProfessionId[];
};

/** Why the histogram is not drawn yet: its file is on the way, or it could not be read. */
export const LEVEL_FILE_STATE = { reading: "reading", failed: "failed" } as const;

export type LevelFileState = (typeof LEVEL_FILE_STATE)[keyof typeof LEVEL_FILE_STATE];

export const HISTOGRAM_WIDTH = 1000;

/** The bars' floor in the viewBox; below it run the axis and the ticks. */
export const HISTOGRAM_FLOOR = 56;

const DAYS_PRESETS: readonly number[] = [0, 7, DAYS_DEFAULT];

// Past this many bars the gap between them goes: 395 bars with a 1 px gap each scrolled a 390 px
// screen sideways by 42 px (DESIGN.md, the level picker).
const BARS_WITH_GAP_MAXIMUM = 120;

// The ticks under the histogram besides level 1 and the top, and how near the top one may stand
// before the top's own label crowds it out.
const TICK_LEVELS: readonly number[] = [100, 200, 300, 400];
const TICK_CLEARANCE_LEVELS = 30;

const MONTH_GENITIVES = [
  "stycznia",
  "lutego",
  "marca",
  "kwietnia",
  "maja",
  "czerwca",
  "lipca",
  "sierpnia",
  "września",
  "października",
  "listopada",
  "grudnia",
] as const;

const GAP_WORDS: Readonly<Record<LevelBarGap, string>> = {
  [LEVEL_BAR_GAP.daysBetweenPresets]: "Wykres poziomów liczy tylko „dziś”, „≤ 7 dni”, „≤ 30 dni” albo wszystkich.",
  [LEVEL_BAR_GAP.notTrackedYet]: "Z tego dnia nie ma jeszcze migawki.",
  [LEVEL_BAR_GAP.filesOutOfStep]: "Pliki strony są właśnie aktualizowane; odśwież stronę za chwilę.",
};

const FILE_STATE_WORDS: Readonly<Record<LevelFileState, string>> = {
  [LEVEL_FILE_STATE.reading]: "",
  [LEVEL_FILE_STATE.failed]: "Nie udało się wczytać poziomów.",
};

// What a player called each word of a link, old or new (design §3.3).
const PARAMETER_WORDS: Readonly<Record<string, string>> = {
  [ADDRESS_KEY.from]: "poziom od",
  [ADDRESS_KEY.to]: "poziom do",
  [ADDRESS_KEY.days]: "ostatnio online",
  [ADDRESS_KEY.day]: "stan z dnia",
  [ADDRESS_KEY.base]: "porównanie",
  [ADDRESS_KEY.threshold]: "próg aktywności",
  [ADDRESS_KEY.professions]: "profesje",
  [OLD_KEY.world]: "świat",
  [OLD_KEY.date]: "migawkę",
  [OLD_KEY.minLevel]: "poziom od",
  [OLD_KEY.maxLevel]: "poziom do",
  [OLD_KEY.maxDays]: "ostatnio online",
  [OLD_KEY.share]: "udział procentowy",
  [OLD_KEY.minHonor]: "filtr honoru",
  [OLD_KEY.maxHonor]: "filtr honoru",
};

// A reason whose words are listed after it, and the sentence of a reason that names nothing more.
const DROP_SENTENCE_STARTS: Readonly<Record<DropReason, string>> = {
  [DROP_REASON.retired]: "Ten link zawierał coś, czego strona już nie ma",
  [DROP_REASON.unknownWorld]: "Świata z tego linku nie ma na liście.",
  [DROP_REASON.unknownSnapshot]: "Migawki z tego linku nie ma na liście; strona stoi na najnowszej.",
  [DROP_REASON.unreadable]: "Części linku nie udało się odczytać, więc strona przyjęła domyślne",
};

const REASONS_LISTING_WORDS: readonly DropReason[] = [DROP_REASON.retired, DROP_REASON.unreadable];

export function composeBar(
  view: Readonly<ViewState>,
  levelBar: Readonly<LevelBar> | LevelFileState,
  days: readonly string[],
  dropped: readonly Dropped[],
): Bar {
  const top = typeof levelBar === "string" ? null : levelBar.top;
  const from = Math.min(view.range?.from ?? 1, top ?? Infinity);
  const to = Math.min(view.range?.to ?? top ?? Infinity, top ?? Infinity);
  const preset = top === null ? null : pickPreset(from, to, top);
  const newestDay = days.at(-1) ?? "";
  // A day past the newest is the newest, and one before the first is a day of its own
  const dayValue = view.day === null ? newestDay : view.day > newestDay ? newestDay : view.day;
  const baseValue = view.base.kind === BASE_KIND.day ? view.base.day : view.base.kind;
  const isDaysPreset = view.days === null ? true : DAYS_PRESETS.includes(view.days);

  return {
    top,
    from,
    to,
    title: composeRangeTitle(from, to, top),
    summary: composeSummary(view, levelBar),
    fromText: top === null && view.range === null ? "" : formatInteger(from),
    toText: Number.isFinite(to) ? formatInteger(to) : "",
    singleText: from === to ? formatInteger(from) : "",
    isNarrowed: view.range !== null,
    presetGroups: [
      { label: "", options: [{ value: "", text: "Kolos, tytan, łaźnia, kopalnia…" }] },
      ...(top === null ? [] : composePresetGroups(top)),
    ],
    presetValue: preset === null ? "" : preset.value,
    histogram: typeof levelBar === "string" ? null : composeHistogram(levelBar, from, to, view.days === null ? "" : formatDaysWords(view.days)),
    isHistogramWaiting: levelBar === LEVEL_FILE_STATE.reading,
    histogramNote:
      typeof levelBar === "string" ? FILE_STATE_WORDS[levelBar] : levelBar.gap === null ? "" : GAP_WORDS[levelBar.gap],
    dayOptions: [...new Set([...days, dayValue])]
      .filter((day) => day !== "")
      .sort()
      .reverse()
      .map((day) => ({ value: day, text: day === newestDay ? `${formatLongDay(day)} (najnowsza)` : formatLongDay(day) })),
    dayValue,
    newestDay,
    baseOptions: [
      { value: BASE_KIND.previous, text: "poprzednią migawką" },
      { value: BASE_KIND.month, text: "sprzed ok. 30 dni" },
      { value: BASE_KIND.first, text: days.length === 0 ? "pierwszą migawką" : `pierwszą migawką (${formatLongDay(days[0] ?? "")})` },
      ...[...new Set([...days.filter((day) => day < dayValue), ...(view.base.kind === BASE_KIND.day ? [view.base.day] : [])])]
        .sort()
        .reverse()
        .map((day) => ({ value: day, text: formatLongDay(day) })),
    ],
    baseValue,
    daysOptions: [
      ...DAYS_PRESETS.map((preset) => ({ value: formatInteger(preset), text: formatDaysWords(preset) })),
      { value: DAYS_EVERYONE, text: "wszyscy" },
      ...(isDaysPreset ? [] : [{ value: formatInteger(view.days ?? 0), text: formatDaysWords(view.days ?? 0) }]),
    ],
    daysValue: view.days === null ? DAYS_EVERYONE : formatInteger(view.days),
    periodLine: composePeriodLine(view, levelBar),
    droppedLine: composeDroppedLine(dropped),
    professions: view.professions,
  };
}

/** The title over the fields, also painted while a drag is under way. */
export function composeRangeTitle(from: number, to: number, top: number | null): string {
  if (top === null) {
    return "Wszystkie poziomy";
  }
  if (from === 1) {
    if (to === top) {
      return `Wszystkie (1–${formatInteger(top)})`;
    }
  }
  const preset = pickPreset(from, to, top);
  if (preset !== null) {
    return preset.text;
  }
  return from === to ? `Tylko poziom ${formatInteger(from)}` : `${formatInteger(from)}–${formatInteger(to)}`;
}

/** Where the shades and the selection stand for a range, in the histogram's viewBox. */
export function composeSelection(from: number, to: number, top: number): { leftWidth: string; rightX: string; rightWidth: string; x: string; width: string } {
  const unit = HISTOGRAM_WIDTH / top;
  return {
    leftWidth: formatDecimal((from - 1) * unit, 1),
    rightX: formatDecimal(to * unit, 1),
    rightWidth: formatDecimal((top - to) * unit, 1),
    x: formatDecimal((from - 1) * unit, 1),
    width: formatDecimal((to - from + 1) * unit, 1),
  };
}

/** "13 grudnia 2026", from a UTC day. */
export function formatLongDay(day: string): string {
  const month = MONTH_GENITIVES[(parseInteger(day.slice(5, 7)) ?? 1) - 1] ?? "";
  return `${formatInteger(parseInteger(day.slice(8, 10)) ?? 0)} ${month} ${day.slice(0, 4)}`;
}

/** The named range a range is: its value in the list, and its title, cut to the board's top where it reaches past it. */
function pickPreset(from: number, to: number, top: number): { value: string; text: string } | null {
  for (const group of composePresetGroups(top)) {
    for (const option of group.options) {
      if (option.value === `${formatInteger(from)}-${formatInteger(to)}`) {
        return option;
      }
    }
  }
  return null;
}

/**
 * A range that reaches past the board's top is cut to it, and says so: Krwawa Pycha is 300–500,
 * aether's data stops at 395, and a title reading 300–500 over 300–395 would claim levels nobody
 * holds (the redesign README, 2026-12-13). An open range runs to the top, whatever it is.
 */
function composePresetGroups(top: number): readonly BarOptionGroup[] {
  return NAMED_RANGE_GROUPS.map(({ label, ranges }) => ({
    label,
    options: ranges.flatMap(({ name, from, to, hasMapLimit }) => {
      if (from > top) {
        return [];
      }
      const shownTo = Math.min(to ?? top, top);
      const value = `${formatInteger(from)}-${formatInteger(shownTo)}`;
      if (to === null) {
        return [{ value, text: `${name} · ${formatInteger(from)}+` }];
      }
      const mapText = `${formatInteger(from)}–${formatInteger(to)}`;
      const rangeText = to > top ? `${formatInteger(from)}–${formatInteger(shownTo)} (${hasMapLimit ? "mapa" : "przedział"} ${mapText})` : mapText;
      return [{ value, text: `${name} · ${rangeText}` }];
    }),
  }));
}

function composeHistogram(levelBar: Readonly<LevelBar>, from: number, to: number, who: string): Histogram | null {
  const counts = levelBar.counts;
  if (counts === null) {
    return null;
  }
  const top = levelBar.top;
  const unit = HISTOGRAM_WIDTH / top;
  // Square-root heights: a single level can hold ten times its neighbours (64 does on aether), and
  // on a linear axis the spikes are all a reader would see.
  const highest = Math.max(1, ...counts);
  const path = counts
    .map((count, index) => {
      if (count === 0) {
        return "";
      }
      const height = Math.max(1, Math.sqrt(count / highest) * HISTOGRAM_FLOOR);
      return `M${formatDecimal((index + 0.5) * unit, 2)} ${formatInteger(HISTOGRAM_FLOOR)}v-${formatDecimal(height, 1)}`;
    })
    .join("");
  const tickLevels = new Set([1, ...TICK_LEVELS.filter((level) => level < top - TICK_CLEARANCE_LEVELS), top]);
  const ticks = [...tickLevels].map((level) => ({
    left: `${formatDecimal(((level - (level === 1 ? 1 : 0.5)) / top) * 100, 2)}%`,
    label: formatInteger(level),
  }));
  return {
    top,
    from,
    to,
    path,
    barWidth: formatDecimal(top > BARS_WITH_GAP_MAXIMUM ? unit : unit * 0.8, 2),
    ticks,
    label: `Postaci na każdym poziomie od 1 do ${formatInteger(top)}, wybrany przedział ${formatInteger(from)}–${formatInteger(to)}`,
    counts,
    professionCounts: levelBar.professionCounts,
    who,
    marks: (NAMED_RANGE_GROUPS.find(({ label }) => label === MARKED_GROUP_LABEL)?.ranges ?? []).flatMap(({ name, from: low, to: high, hasMapLimit }) => {
      // Only the elites whose map is limited: all 109 ranges side by side cover 10–313 as one band
      if (!hasMapLimit) {
        return [];
      }
      const cut = Math.min(high ?? top, top);
      if (low > cut) {
        return [];
      }
      return [
        {
          x: formatDecimal((low - 1) * unit, 1),
          width: formatDecimal((cut - low + 1) * unit, 1),
          title: `${MARKED_GROUP_LABEL}: ${name}, ${formatInteger(low)}–${high === null ? `${formatInteger(top)}` : formatInteger(high)}`,
        },
      ];
    }),
  };
}

function composeSummary(view: Readonly<ViewState>, levelBar: Readonly<LevelBar> | LevelFileState): string {
  if (typeof levelBar === "string") {
    return "";
  }
  const counts = levelBar.counts;
  if (counts === null) {
    return "";
  }
  const count = counts.reduce((sum, levelCount, index) => {
    const level = index + 1;
    if (view.range === null) {
      return sum + levelCount;
    }
    if (level < view.range.from) {
      return sum;
    }
    return level <= view.range.to ? sum + levelCount : sum;
  }, 0);
  const who = view.days === null ? `${formatCount(count)} postaci` : `${formatCount(count)} postaci ${formatDaysWords(view.days)}`;
  // levels.json sums the professions by level, so on every world a narrowed bar is not what this counts.
  return levelBar.isProfessionSplit ? who : `${who}, wszystkie profesje`;
}

function composePeriodLine(view: Readonly<ViewState>, levelBar: Readonly<LevelBar> | LevelFileState): string {
  if (typeof levelBar === "string") {
    return "";
  }
  const atDay = levelBar.atDay;
  if (atDay === null) {
    return "";
  }
  if (view.tab === TAB.allWorlds) {
    return `Suma ${formatInteger(levelBar.worldCount)} światów z migawką z ${formatLongDay(atDay)}.`;
  }
  if (levelBar.baseDay === null) {
    return `Migawka z ${formatLongDay(atDay)} jest pierwsza: nie ma z czym porównać.`;
  }
  return `Migawka z ${formatLongDay(atDay)} wobec ${formatLongDay(levelBar.baseDay)}.`;
}

/** "online dziś", "online ≤ 7 dni": who "Ostatnio online" counts. */
export function formatDaysWords(days: number): string {
  return days === 0 ? "online dziś" : `online ≤ ${formatInteger(days)} dni`;
}

/** One sentence per reason, naming what the link asked for in a player's words. */
function composeDroppedLine(dropped: readonly Dropped[]): string {
  return Object.values(DROP_REASON)
    .flatMap((reason) => {
      const parameters = dropped.filter((entry) => entry.reason === reason).map(({ parameter }) => PARAMETER_WORDS[parameter] ?? "adres");
      if (parameters.length === 0) {
        return [];
      }
      if (!REASONS_LISTING_WORDS.includes(reason)) {
        return [DROP_SENTENCE_STARTS[reason]];
      }
      return [`${DROP_SENTENCE_STARTS[reason]}: ${[...new Set(parameters)].join(", ")}.`];
    })
    .join(" ");
}
