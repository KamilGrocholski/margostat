/**
 * The page's address (design §3.3): the view in the hash, `#swiat/<world>/<section>?od=…`, read
 * into a `ViewState` and written back with every default left out. A link shared before the
 * rewrite is read once, in its old form, and translated; what it asked for that the page no
 * longer has, or what could not be read, is returned beside the state so the page can say so,
 * never dropped in silence. Every word of an address is a contract with a link already shared
 * (AGENTS.md L4).
 */

import { assertDefined } from "@/libs/assert.ts";
import { parseInteger, parseSignedDecimal } from "@/libs/number-text.ts";
import { encodeIsoDay, parseIsoDay, parseTimestamp } from "@/libs/timestamp.ts";
import { ACTIVITY_THRESHOLDS, PROFESSIONS, THRESHOLD_DEFAULT, type ProfessionId, type Threshold } from "@/libs/vocabulary.ts";
import { NEVER_ONLINE_DAYS } from "@/src/core/ladder-bounds.ts";
import { LEVEL_MAXIMUM } from "@/src/core/parse-level-files.ts";
import type { Manifest } from "@/src/core/parse-manifest.ts";
import {
  BASE_KIND,
  DAYS_DEFAULT,
  SECTION,
  TAB,
  VIEW_STATE_DEFAULT,
  type Base,
  type LevelRange,
  type Section,
  type ViewState,
} from "@/src/core/view-state.ts";

export const ADDRESS_KEY = { from: "od", to: "do", days: "dni", day: "na", base: "wobec", threshold: "prog", professions: "prof" } as const;

/** The old page's query: `index.html`'s filters, and the view `trends.html` forwards to it. */
export const OLD_KEY = {
  world: "world",
  date: "date",
  minLevel: "minLevel",
  maxLevel: "maxLevel",
  maxDays: "maxDays",
  threshold: "prog",
  share: "udzial",
  minHonor: "minHonor",
  maxHonor: "maxHonor",
  professions: "prof",
} as const;

export const DROP_REASON = {
  /** The page no longer has it: the share mode, the honor filter. */
  retired: "retired",
  unknownWorld: "unknownWorld",
  /** An old `date` naming no snapshot of its world with a `startedAt`. */
  unknownSnapshot: "unknownSnapshot",
  unreadable: "unreadable",
} as const;

export type DropReason = (typeof DROP_REASON)[keyof typeof DROP_REASON];

/** `parameter` is the address's own word for what was dropped, as the link spelled it. */
export type Dropped = { readonly parameter: string; readonly reason: DropReason };

export type AddressReading = { readonly state: ViewState; readonly dropped: readonly Dropped[] };

/** "N dni temu" runs to 9999 in the ranking; 10 000 and past is its spelling of never online. */
export const DAYS_MAXIMUM = NEVER_ONLINE_DAYS - 1;

/** "Ostatnio online" counting every character, as the address spells it. */
export const DAYS_EVERYONE = "wszyscy";

// The old page wrote `maxDays=all` for no limit (`main:web/filters.ts`, NO_LIMIT_PARAM).
const OLD_DAYS_EVERYONE = "all";

// The old page's anchor of its history section (`public/index.html`).
const OLD_HISTORY_ANCHOR = "history";

// Only the old `index.html` wrote these, and it always wrote `maxDays`; `trends.html` wrote none
// of them. Their presence is what tells the two kinds of old link apart once trends.html has
// forwarded its query (`public/trends.html`).
const OLD_FILTER_KEYS: readonly string[] = [
  OLD_KEY.minLevel,
  OLD_KEY.maxLevel,
  OLD_KEY.maxDays,
  OLD_KEY.minHonor,
  OLD_KEY.maxHonor,
  OLD_KEY.professions,
];

const OLD_KEYS: readonly string[] = Object.values(OLD_KEY);

// `#swiat/<world>/<section>` is the longest route.
const ROUTE_PARTS_MAXIMUM = 3;

// The old page's anchors (`public/index.html`): a link may end in one, and it names no view.
const OLD_ANCHORS: readonly string[] = ["", "content", "snapshot", OLD_HISTORY_ANCHOR];

/** A value read from an address, and what of the address it could not take. */
type Reading<Value> = { readonly value: Value; readonly dropped: readonly Dropped[] };

type Route = Pick<ViewState, "tab" | "world" | "section">;

export function parseAddress(hash: string, search: string, manifest: Manifest): AddressReading {
  const fragment = hash.startsWith("#") ? hash.slice(1) : hash;
  const queryStart = fragment.indexOf("?");
  const routeText = queryStart < 0 ? fragment : fragment.slice(0, queryStart);
  const routeParts = routeText.split("/");
  if (Object.values(TAB).some((tab) => tab === routeParts[0])) {
    return parseCurrentAddress(routeParts, new URLSearchParams(fragment.slice(routeText.length + 1)), manifest);
  }
  const oldParameters = new URLSearchParams(search);
  if ([...oldParameters.keys()].some((key) => OLD_KEYS.includes(key))) {
    return parseOldLink(oldParameters, routeText === OLD_HISTORY_ANCHOR, manifest);
  }
  if (OLD_ANCHORS.includes(routeText)) {
    return { state: VIEW_STATE_DEFAULT, dropped: [] };
  }
  return { state: VIEW_STATE_DEFAULT, dropped: [{ parameter: routeText, reason: DROP_REASON.unreadable }] };
}

/** Each value is read on its own: one that cannot be read keeps its default and is named. */
function parseCurrentAddress(routeParts: readonly string[], parameters: URLSearchParams, manifest: Manifest): AddressReading {
  const route = parseRoute(routeParts, manifest);
  const from = parseParameter(parameters, ADDRESS_KEY.from, parseLevel);
  const to = parseParameter(parameters, ADDRESS_KEY.to, parseLevel);
  const days = parseParameter(parameters, ADDRESS_KEY.days, parseDays);
  const day = parseParameter(parameters, ADDRESS_KEY.day, parseIsoDay);
  const base = parseParameter(parameters, ADDRESS_KEY.base, parseBase);
  const threshold = parseParameter(parameters, ADDRESS_KEY.threshold, parseThreshold);
  const professions = parseParameter(parameters, ADDRESS_KEY.professions, (text) => {
    // The bar keeps one profession at least, so `prof=` is no address it wrote.
    if (text === "") {
      return null;
    }
    const parsed = parseProfessions(text);
    return parsed.isWhole ? parsed.professions : null;
  });
  const isRangeStated = parameters.has(ADDRESS_KEY.from) || parameters.has(ADDRESS_KEY.to);
  return {
    state: {
      ...route.value,
      range: isRangeStated ? composeRange(from.value ?? 1, to.value ?? LEVEL_MAXIMUM) : null,
      days: days.value === null ? DAYS_DEFAULT : days.value.days,
      day: day.value,
      base: base.value ?? VIEW_STATE_DEFAULT.base,
      threshold: threshold.value ?? THRESHOLD_DEFAULT,
      professions: professions.value ?? VIEW_STATE_DEFAULT.professions,
    },
    dropped: [route, from, to, days, day, base, threshold, professions].flatMap((reading) => reading.dropped),
  };
}

/** `#wszystkie`, or `#swiat/<world>` with a section or none; Profesje where none is read. */
function parseRoute(routeParts: readonly string[], manifest: Manifest): Reading<Route> {
  const allWorlds: Route = { tab: TAB.allWorlds, world: null, section: SECTION.professions };
  const [tab, world, sectionText] = routeParts;
  if (routeParts.length > ROUTE_PARTS_MAXIMUM) {
    return { value: allWorlds, dropped: [{ parameter: routeParts.join("/"), reason: DROP_REASON.unreadable }] };
  }
  if (tab === TAB.allWorlds) {
    if (routeParts.length > 1) {
      return { value: allWorlds, dropped: [{ parameter: routeParts.join("/"), reason: DROP_REASON.unreadable }] };
    }
    return { value: allWorlds, dropped: [] };
  }
  if (!manifest.worlds.some(({ name }) => name === world)) {
    return { value: allWorlds, dropped: [{ parameter: world ?? "", reason: DROP_REASON.unknownWorld }] };
  }
  const known = { tab: TAB.world, world: world ?? null, section: SECTION.professions };
  if (sectionText === undefined) {
    return { value: known, dropped: [] };
  }
  const section = Object.values(SECTION).find((value) => value === sectionText);
  if (section === undefined) {
    return { value: known, dropped: [{ parameter: sectionText, reason: DROP_REASON.unreadable }] };
  }
  return { value: { ...known, section }, dropped: [] };
}

/** `null` where the address does not state it, and where it states what cannot be read, which is named. */
function parseParameter<Value>(
  parameters: URLSearchParams,
  key: string,
  parse: (text: string) => Value | null,
): Reading<Value | null> {
  const text = parameters.get(key);
  if (text === null) {
    return { value: null, dropped: [] };
  }
  const value = parse(text);
  if (value === null) {
    return { value: null, dropped: [{ parameter: key, reason: DROP_REASON.unreadable }] };
  }
  return { value, dropped: [] };
}

/**
 * A link of the old page, as its readers read it (`main:web/filters.ts` `readFiltersFromParams`,
 * `main:web/history.ts` `readViewFromParams`), translated by design §3.3's table. The old readers fell
 * back to a default in silence; here the same fallback is named.
 */
function parseOldLink(parameters: URLSearchParams, isHistoryAnchor: boolean, manifest: Manifest): AddressReading {
  // The world, and the section: a trends.html link and the history anchor open Historia
  const worldText = parameters.get(OLD_KEY.world) ?? "";
  const manifestWorld = manifest.worlds.find(({ name }) => name === worldText);
  const isWorldUnknown = worldText !== "" && manifestWorld === undefined;
  const isIndexLink = OLD_FILTER_KEYS.some((key) => parameters.has(key));
  const section: Section = isHistoryAnchor || !isIndexLink ? SECTION.history : SECTION.professions;

  // `date` named a snapshot by its id; the page stands on that snapshot's day, read off its startedAt
  const dateText = parameters.get(OLD_KEY.date) ?? "";
  const startedAt = manifestWorld?.entries.find(({ id }) => id === dateText)?.startedAt ?? null;
  const startedAtMilliseconds = startedAt === null ? null : parseTimestamp(startedAt);
  const day = startedAtMilliseconds === null ? null : encodeIsoDay(startedAtMilliseconds);
  const isDateUnknown = dateText !== "" && day === null;

  // The levels: the old bounds were any number, and a level matched where it lay between them
  const minimum = parseOldNumber(parameters, OLD_KEY.minLevel, -Infinity);
  const maximum = parseOldNumber(parameters, OLD_KEY.maxLevel, Infinity);
  const from = Math.max(1, Math.ceil(minimum.value));
  const to = Math.min(LEVEL_MAXIMUM, Math.floor(maximum.value));
  // The old page matched nobody when they crossed; a range cannot say that, so both are named.
  const isRangeEmpty = from > to;

  // The days: `all` and any negative number were no limit; past the ranking's last day the old
  // limit still left out accounts never used, as 9999 does
  const isEveryone = parameters.get(OLD_KEY.maxDays) === OLD_DAYS_EVERYONE;
  const maximumDays = isEveryone ? { value: -1, isUnreadable: false } : parseOldNumber(parameters, OLD_KEY.maxDays, DAYS_DEFAULT);
  const days = maximumDays.value < 0 ? null : Math.min(DAYS_MAXIMUM, Math.floor(maximumDays.value));

  const threshold = parseParameter(parameters, OLD_KEY.threshold, parseThreshold);

  // The professions: the old reader kept every entry it could read, and all six when none was left
  const professionsText = parameters.get(OLD_KEY.professions);
  const professions = professionsText === null ? null : parseProfessions(professionsText);

  const world = manifestWorld === undefined ? null : manifestWorld.name;
  const named = (isNamed: boolean, parameter: string, reason: DropReason): readonly Dropped[] =>
    isNamed ? [{ parameter, reason }] : [];
  return {
    state: {
      tab: world === null ? TAB.allWorlds : TAB.world,
      world,
      section,
      range: isRangeEmpty ? null : composeRange(from, to),
      days,
      day,
      base: VIEW_STATE_DEFAULT.base,
      threshold: threshold.value ?? THRESHOLD_DEFAULT,
      professions: professions === null ? VIEW_STATE_DEFAULT.professions : professions.professions,
    },
    dropped: [
      ...named(isWorldUnknown, OLD_KEY.world, DROP_REASON.unknownWorld),
      ...named(isDateUnknown, OLD_KEY.date, DROP_REASON.unknownSnapshot),
      ...named(minimum.isUnreadable || isRangeEmpty, OLD_KEY.minLevel, DROP_REASON.unreadable),
      ...named(maximum.isUnreadable || isRangeEmpty, OLD_KEY.maxLevel, DROP_REASON.unreadable),
      ...named(maximumDays.isUnreadable, OLD_KEY.maxDays, DROP_REASON.unreadable),
      ...threshold.dropped,
      // What the page no longer has; an empty bound and a share mode left off asked for nothing
      ...named(parameters.get(OLD_KEY.share) === "1", OLD_KEY.share, DROP_REASON.retired),
      ...named((parameters.get(OLD_KEY.minHonor) ?? "") !== "", OLD_KEY.minHonor, DROP_REASON.retired),
      ...named((parameters.get(OLD_KEY.maxHonor) ?? "") !== "", OLD_KEY.maxHonor, DROP_REASON.retired),
      ...named(professions !== null && !professions.isWhole, OLD_KEY.professions, DROP_REASON.unreadable),
    ],
  };
}

export function encodeAddress(state: Readonly<ViewState>): string {
  const route =
    state.tab === TAB.world ? `${TAB.world}/${assertDefined(state.world, "the world tab names its world")}/${state.section}` : TAB.allWorlds;
  const parts = [
    state.range === null ? null : `${ADDRESS_KEY.from}=${state.range.from}&${ADDRESS_KEY.to}=${state.range.to}`,
    state.days === DAYS_DEFAULT ? null : `${ADDRESS_KEY.days}=${state.days === null ? DAYS_EVERYONE : state.days}`,
    state.day === null ? null : `${ADDRESS_KEY.day}=${state.day}`,
    state.base.kind === BASE_KIND.previous
      ? null
      : `${ADDRESS_KEY.base}=${state.base.kind === BASE_KIND.day ? state.base.day : state.base.kind}`,
    state.threshold === THRESHOLD_DEFAULT ? null : `${ADDRESS_KEY.threshold}=${state.threshold}`,
    state.professions.length === PROFESSIONS.length ? null : `${ADDRESS_KEY.professions}=${state.professions.join(",")}`,
  ].filter((part): part is string => part !== null);
  return `#${route}${parts.length === 0 ? "" : `?${parts.join("&")}`}`;
}

/** Both ends in order, and `null` where they reach every level a file can hold. */
function composeRange(from: number, to: number): LevelRange | null {
  const low = Math.min(from, to);
  const high = Math.max(from, to);
  if (low === 1) {
    if (high === LEVEL_MAXIMUM) {
      return null;
    }
  }
  return { from: low, to: high };
}

function parseLevel(text: string): number | null {
  const level = parseInteger(text);
  if (level === null) {
    return null;
  }
  if (level < 1) {
    return null;
  }
  if (level > LEVEL_MAXIMUM) {
    return null;
  }
  return level;
}

/** `wszyscy`, or whole days the ranking can print. Wrapped, because `null` days is a value: everyone. */
function parseDays(text: string): { days: number | null } | null {
  if (text === DAYS_EVERYONE) {
    return { days: null };
  }
  const days = parseInteger(text);
  if (days === null) {
    return null;
  }
  if (days < 0) {
    return null;
  }
  if (days > DAYS_MAXIMUM) {
    return null;
  }
  return { days };
}

function parseThreshold(text: string): Threshold | null {
  const threshold = ACTIVITY_THRESHOLDS.find(({ key }) => key === text);
  return threshold === undefined ? null : threshold.key;
}

/** `prev`, `month`, `first` or a day, as the address and the bar's list spell a comparison. */
export function parseBase(text: string): Base | null {
  if (text === BASE_KIND.previous) {
    return { kind: BASE_KIND.previous };
  }
  if (text === BASE_KIND.month) {
    return { kind: BASE_KIND.month };
  }
  if (text === BASE_KIND.first) {
    return { kind: BASE_KIND.first };
  }
  const day = parseIsoDay(text);
  if (day === null) {
    return null;
  }
  return { kind: BASE_KIND.day, day };
}

/** A comma list of profession ids, ascending and none twice; all six where none is left. */
function parseProfessions(text: string): { professions: readonly ProfessionId[]; isWhole: boolean } {
  const parts = text.split(",");
  const professions = PROFESSIONS.map(({ id }) => id).filter((id) => parts.some((part) => parseInteger(part.trim()) === id));
  const isWhole = text === "" || parts.every((part) => PROFESSIONS.some(({ id }) => parseInteger(part.trim()) === id));
  return { professions: professions.length === 0 ? VIEW_STATE_DEFAULT.professions : professions, isWhole };
}

/**
 * The old reader's number: trimmed, signed, decimal. Absent or empty is the fallback, as it was;
 * text that is no number is the fallback too, and `isUnreadable` says so.
 */
function parseOldNumber(parameters: URLSearchParams, key: string, fallback: number): { value: number; isUnreadable: boolean } {
  const text = parameters.get(key);
  if (text === null) {
    return { value: fallback, isUnreadable: false };
  }
  if (text === "") {
    return { value: fallback, isUnreadable: false };
  }
  const value = parseSignedDecimal(text.trim());
  if (value === null) {
    return { value: fallback, isUnreadable: true };
  }
  return { value, isUnreadable: false };
}
