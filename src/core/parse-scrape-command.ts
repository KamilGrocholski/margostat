/**
 * The scraper's command line, read into what a round does (design §6.1). A mistake here is the
 * most expensive one in the program: a typo in a flag once fell through into the worlds and
 * started a full round, over an hour, and `scrape ,` once ran no world and exited 0. So every
 * accepted spelling is listed here, an unknown flag or a third positional argument is refused,
 * and the refusal says what is accepted (AGENTS.md E12: exit code 2).
 */

import { parseDecimal, parseInteger, formatInteger } from "@/libs/number-text.ts";
import { MargoStatToolError, TOOL_FAILURE_CODE } from "@/src/core/margostat-tool-error.ts";
import { TRACKED_WORLDS, WORLDS_MAXIMUM } from "@/src/core/tracked-worlds.ts";
import { isWorldName } from "@/src/core/world-name.ts";

export type ScrapeCommand = {
  readonly worlds: readonly string[];
  readonly intervalMilliseconds: number;
  /** A share in 0–1: 0 flags any drop of the population, 1 flags none (AGENTS.md R8). */
  readonly dropThreshold: number;
  /** `--check`: the first two pages of each world, read and parsed, and nothing written (R9). */
  readonly isCheck: boolean;
  readonly isHelp: boolean;
};

export class CommandUnreadable extends MargoStatToolError {
  constructor(message: string) {
    super(TOOL_FAILURE_CODE.commandUnreadable, message, {});
  }
}

// AGENTS.md R1: at 400 ms the ranking answers 429, and 250 ms is the floor.
export const INTERVAL_MILLISECONDS_MINIMUM = 250;

export const INTERVAL_MILLISECONDS_DEFAULT = 1000;

// More than 5% of a world lost between rounds is suspect, as the reference tree has it.
export const DROP_THRESHOLD_DEFAULT = 0.05;

const CHECK_FLAG = "--check";
const HELP_FLAG = "--help";
const DROP_THRESHOLD_FLAG = "--drop-threshold=";

// The worlds and the interval; a third is a mistake, never ignored.
const POSITIONAL_ARGUMENTS_MAXIMUM = 2;

// Every flag once, plus the positional ones.
const ARGUMENTS_MAXIMUM = POSITIONAL_ARGUMENTS_MAXIMUM + 3;

export const SCRAPE_USAGE = `usage: bun tools/scrape.ts [worlds] [interval] [${CHECK_FLAG}] [${DROP_THRESHOLD_FLAG}<0-1>] [${HELP_FLAG}]
  worlds     comma-separated, [a-z0-9-] each; every tracked world when left out
  interval   milliseconds between requests, at least ${formatInteger(INTERVAL_MILLISECONDS_MINIMUM)}; ${formatInteger(INTERVAL_MILLISECONDS_DEFAULT)} when left out
  ${CHECK_FLAG}    read and parse the first two pages of each world, and write nothing
  ${DROP_THRESHOLD_FLAG}  the share of a world's population whose loss marks a snapshot suspect; 0.05 when left out`;

export function parseScrapeCommand(argumentTexts: readonly string[]): ScrapeCommand | CommandUnreadable {
  if (argumentTexts.length > ARGUMENTS_MAXIMUM) {
    return new CommandUnreadable(`more arguments than the command takes\n${SCRAPE_USAGE}`);
  }

  let isCheck = false;
  let isHelp = false;
  let dropThresholdText: string | null = null;
  const positional: string[] = [];
  for (const argument of argumentTexts) {
    if (argument === CHECK_FLAG) {
      isCheck = true;
    } else if (argument === HELP_FLAG) {
      isHelp = true;
    } else if (argument.startsWith(DROP_THRESHOLD_FLAG)) {
      dropThresholdText = argument.slice(DROP_THRESHOLD_FLAG.length);
    } else if (argument.startsWith("--")) {
      return new CommandUnreadable(`unknown option: ${argument}\n${SCRAPE_USAGE}`);
    } else {
      positional.push(argument);
    }
  }
  if (positional.length > POSITIONAL_ARGUMENTS_MAXIMUM) {
    return new CommandUnreadable(`an argument too many: ${positional.slice(POSITIONAL_ARGUMENTS_MAXIMUM).join(" ")}\n${SCRAPE_USAGE}`);
  }

  // The drop threshold, a share and not a percentage
  let dropThreshold = DROP_THRESHOLD_DEFAULT;
  if (dropThresholdText !== null) {
    const share = parseDecimal(dropThresholdText);
    if (share === null) {
      return new CommandUnreadable(`${DROP_THRESHOLD_FLAG} takes a number in 0-1 (a share, not a percentage)`);
    }
    if (share > 1) {
      return new CommandUnreadable(`${DROP_THRESHOLD_FLAG} takes a number in 0-1 (a share, not a percentage)`);
    }
    dropThreshold = share;
  }

  // The interval, never below the floor the ranking imposes
  let intervalMilliseconds = INTERVAL_MILLISECONDS_DEFAULT;
  const intervalText = positional[1];
  if (intervalText !== undefined) {
    const interval = parseInteger(intervalText.trim());
    if (interval === null) {
      return new CommandUnreadable(`the interval is a whole number of milliseconds, at least ${formatInteger(INTERVAL_MILLISECONDS_MINIMUM)}`);
    }
    if (interval < INTERVAL_MILLISECONDS_MINIMUM) {
      return new CommandUnreadable(`the interval is a whole number of milliseconds, at least ${formatInteger(INTERVAL_MILLISECONDS_MINIMUM)}`);
    }
    intervalMilliseconds = interval;
  }

  // The worlds, each checked before it reaches an address or a path
  let worlds: readonly string[] = TRACKED_WORLDS;
  const worldsText = positional[0];
  if (worldsText !== undefined) {
    worlds = worldsText
      .split(",")
      .map((world) => world.trim().toLowerCase())
      .filter((world) => world !== "");
  }
  if (worlds.length === 0) {
    return new CommandUnreadable(`no world named\n${SCRAPE_USAGE}`);
  }
  if (worlds.length > WORLDS_MAXIMUM) {
    return new CommandUnreadable(`more worlds than WORLDS_MAXIMUM (${formatInteger(WORLDS_MAXIMUM)})`);
  }
  const strangeWorlds = worlds.filter((world) => !isWorldName(world));
  if (strangeWorlds.length > 0) {
    return new CommandUnreadable(`a world name may hold only [a-z0-9-]: ${strangeWorlds.join(", ")}`);
  }

  return { worlds, intervalMilliseconds, dropThreshold, isCheck, isHelp };
}
