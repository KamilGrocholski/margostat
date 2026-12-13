/**
 * The published files the page reads, where each one stands, and which of them a view needs
 * (design §5.1). The manifest and the trends are read at start, whatever the view; the level
 * files follow the tab, so a visitor who never opens a world never pays for one.
 */

import { assert } from "@/libs/assert.ts";
import { isWorldName } from "@/src/core/world-name.ts";
import { TAB, type ViewState } from "@/src/core/view-state.ts";

export const PAGE_FILE = {
  manifest: "manifest",
  trends: "trends",
  levels: "levels",
  worldLevels: "worldLevels",
} as const;

export type PageFile = (typeof PAGE_FILE)[keyof typeof PAGE_FILE];

/** A file and, for a world's file, its world. */
export type PageFileName =
  | { readonly file: typeof PAGE_FILE.worldLevels; readonly world: string }
  | { readonly file: Exclude<PageFile, typeof PAGE_FILE.worldLevels>; readonly world: null };

export function encodePageFilePath(name: Readonly<PageFileName>): string {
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

export function composeNeededFiles(view: Readonly<ViewState>): readonly PageFileName[] {
  return [...START_FILES, composeBoardFile(view)];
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
