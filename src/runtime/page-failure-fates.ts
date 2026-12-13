/**
 * What happens next after each failure the page can meet (AGENTS.md E7). Keyed by every code, so
 * a new failure class with no fate here fails `bun run typecheck`. Design §5.3 says which boards
 * read which file; the fate says what becomes of them.
 */

import type { PageFailureCode } from "@/src/core/margostat-error.ts";

export const PAGE_FATE = {
  /** The boards that read the file are undrawn in place, with a marker; the rest of the page draws. */
  undrawBoards: "undrawBoards",
  /** Nothing starts: the markup and the code went out of step, and no board has a place to stand. */
  stopPage: "stopPage",
} as const;

export type PageFate = (typeof PAGE_FATE)[keyof typeof PAGE_FATE];

export const PAGE_FAILURE_FATES: Readonly<Record<PageFailureCode, PageFate>> = {
  PublishedFileUnreachable: PAGE_FATE.undrawBoards,
  PublishedFileRefused: PAGE_FATE.undrawBoards,
  PublishedFileMalformed: PAGE_FATE.undrawBoards,
  PageMarkupIncomplete: PAGE_FATE.stopPage,
};
