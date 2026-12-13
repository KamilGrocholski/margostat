/**
 * What happens next after each failure the scraper can meet (AGENTS.md E7). Keyed by every code,
 * so a new failure class with no fate here fails `bun run typecheck`. The walk and the round
 * branch on this table rather than on the class. The fates are the round's: the rebuild meets
 * only the store's failures and its own, and stops on every one (design §6.3), so it needs no
 * table, and `PublishedFileUnreadable`, which only it meets, is the one row that says so.
 */

import type { ToolFailureCode } from "@/src/core/margostat-tool-error.ts";

export const FATE = {
  /** The same page is asked for again after a backoff, and the world is given up past the last attempt. */
  retryPage: "retryPage",
  /** The walk goes on with no previous count, so the population guard is off for this world, and says so. */
  disarmGuard: "disarmGuard",
  /** This world is over and nothing of it is written; the round goes on and exits 1. */
  abandonWorld: "abandonWorld",
  /** The rebuild writes nothing and exits 1, naming the file; nothing is substituted. */
  stopRebuild: "stopRebuild",
  /** The site is not written and the build exits 1, saying what the bundler said. */
  stopSiteBuild: "stopSiteBuild",
  /** Nothing is run; the round exits 2 after saying what it did not understand. */
  refuseCommand: "refuseCommand",
} as const;

export type Fate = (typeof FATE)[keyof typeof FATE];

export const FAILURE_FATES: Readonly<Record<ToolFailureCode, Fate>> = {
  // A maintenance page answers 200 with no table, so a page that does not parse is asked for again.
  LadderMarkupUnreadable: FATE.retryPage,
  LadderPageOverBound: FATE.retryPage,
  LadderRowsRejected: FATE.retryPage,
  LadderRefused: FATE.retryPage,
  LadderUnreachable: FATE.retryPage,
  LadderRedirectLostPage: FATE.retryPage,
  StoreFailed: FATE.abandonWorld,
  // A latest snapshot cut off mid-write must not stop the next round, and must not pass for a world with no history.
  SnapshotUnreadable: FATE.disarmGuard,
  DirectoryOverBound: FATE.abandonWorld,
  PublishedFileUnreadable: FATE.stopRebuild,
  WalkAbandoned: FATE.abandonWorld,
  CommandUnreadable: FATE.refuseCommand,
  PageBundleFailed: FATE.stopSiteBuild,
};
