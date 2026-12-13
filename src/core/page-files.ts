/**
 * The published files the page reads, where each one stands, and which of them a view needs
 * (design §5.1). The manifest and the trends are read at start, whatever the view; the level
 * files follow the tab, so a visitor who never opens a world never pays for one, unless every
 * world is split by profession (design §4.2).
 */

import { assert } from "@/libs/assert.ts";
import { PROFESSIONS } from "@/libs/vocabulary.ts";
import { isWorldName } from "@/src/core/world-name.ts";
import { SECTION, TAB, type ViewState } from "@/src/core/view-state.ts";
import { isSnapshotId, SNAPSHOT_FILE_SUFFIX } from "@/src/core/encode-snapshot-files.ts";
import { pickClassCount } from "@/src/core/tally-levels.ts";

export const PAGE_FILE = {
  manifest: "manifest",
  trends: "trends",
  levels: "levels",
  worldLevels: "worldLevels",
  filter: "filter",
} as const;

export type PageFile = (typeof PAGE_FILE)[keyof typeof PAGE_FILE];

/** A file and, for a world's file, its world. */
export type PageFileName =
  | { readonly file: typeof PAGE_FILE.worldLevels; readonly world: string }
  /** One snapshot's filter file, which Historia reads for a `dni` between the presets. */
  | { readonly file: typeof PAGE_FILE.filter; readonly world: string; readonly id: string }
  | { readonly file: Exclude<PageFile, typeof PAGE_FILE.worldLevels | typeof PAGE_FILE.filter>; readonly world: null };

export function encodePageFilePath(name: Readonly<PageFileName>): string {
  if (name.file === PAGE_FILE.filter) {
    assert(isWorldName(name.world), "a world's name is safe in a path");
    assert(isSnapshotId(name.id), "a snapshot's id is safe in a path");
    return `worlds/${name.world}/${name.id}${SNAPSHOT_FILE_SUFFIX.filter}`;
  }
  if (name.file === PAGE_FILE.worldLevels) {
    assert(isWorldName(name.world), "a world's name is safe in a path");
    return `levels/${name.world}.json`;
  }
  return `${name.file}.json`;
}

/** Read at start, before the address is: the address can name a world only the manifest confirms. */
export const START_FILES: readonly PageFileName[] = [
  { file: PAGE_FILE.manifest, world: null },
  { file: PAGE_FILE.trends, world: null },
];

/**
 * `levelsWorlds`: the worlds `levels.json` holds once it is read, whose files a split needs.
 * `historyIds`: the shown world's snapshots in `trends.json` once it is read, whose filter files
 * Historia reads for a `dni` between the presets.
 */
export function composeNeededFiles(view: Readonly<ViewState>, levelsWorlds: readonly string[], historyIds: readonly string[]): readonly PageFileName[] {
  const isSplit = view.tab === TAB.allWorlds ? isProfessionSplitNeeded(view) : false;
  const worldFiles = isSplit ? levelsWorlds.map((world) => ({ file: PAGE_FILE.worldLevels, world })) : [];
  const world = view.world;
  const filterFiles =
    world !== null ? (isFilterFilesNeeded(view) ? historyIds.map((id) => ({ file: PAGE_FILE.filter, world, id }) as const) : []) : [];
  return [...START_FILES, composeBoardFile(view), ...worldFiles, ...filterFiles];
}

/**
 * Whether Historia stands on the filter files: a `dni` between the presets cannot be read off the
 * world file's classes (`CONTEXT.md`, **Filtered path**).
 */
export function isFilterFilesNeeded(view: Readonly<ViewState>): boolean {
  if (view.tab !== TAB.world) {
    return false;
  }
  if (view.section !== SECTION.history) {
    return false;
  }
  return pickClassCount(view.days) === null;
}

/**
 * Whether every world's counts must be split by profession: `levels.json` sums the professions by
 * level, so it can answer neither a narrowed profession filter nor the professions of a narrowed
 * range (design §4.2).
 */
export function isProfessionSplitNeeded(view: Readonly<ViewState>): boolean {
  if (view.range !== null) {
    return true;
  }
  return view.professions.length < PROFESSIONS.length;
}

/** The file the visible board stands on: a world's level file on "Świat", `levels.json` on every world. */
export function composeBoardFile(view: Readonly<ViewState>): PageFileName {
  if (view.tab === TAB.world) {
    if (view.world !== null) {
      return { file: PAGE_FILE.worldLevels, world: view.world };
    }
  }
  return { file: PAGE_FILE.levels, world: null };
}
