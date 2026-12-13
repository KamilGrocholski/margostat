/**
 * The published files without a network: a table from path to the text a read answers, or the
 * failure it meets. It counts every read, so a test can hold the page to one fetch per file
 * (AGENTS.md U12), and it holds each answer until the test lets it go, so a test can stand in the
 * moment between a fetch starting and its answer.
 */

import { assert } from "@/libs/assert.ts";
import { isPublishedPath, PublishedFileRefused, type PublishedFile, type PublishedFileFailure } from "@/src/ports/published-file.ts";

// The page reads at most the manifest, then the aggregates, then a world's files: a handful of rounds.
const RELEASE_ROUNDS_MAXIMUM = 16;

export type SimulatedPublishedFile = PublishedFile & {
  /** How many times each path was read. */
  readonly readsByPath: ReadonlyMap<string, number>;
  /** Answers every read still waiting, in the order they were made. */
  release(): Promise<void>;
  /** Answers the reads waiting now, and none they start: the moment one file is in and those it named are not. */
  releaseRound(): Promise<void>;
};

export function initSimulatedPublishedFile(files: ReadonlyMap<string, string | PublishedFileFailure>): SimulatedPublishedFile {
  const readsByPath = new Map<string, number>();
  const waiting: (() => void)[] = [];
  return {
    readsByPath,
    readText(path: string): Promise<string | PublishedFileFailure> {
      assert(isPublishedPath(path), "the page reads only what the rebuild publishes, from its own origin");
      readsByPath.set(path, (readsByPath.get(path) ?? 0) + 1);
      return new Promise((resolve) => {
        waiting.push(() => resolve(files.get(path) ?? new PublishedFileRefused(path, 404)));
      });
    },
    async release(): Promise<void> {
      // An answer may start further reads (the manifest names the files that follow), so the
      // waiting reads are answered in rounds until none is left.
      for (let round = 0; round < RELEASE_ROUNDS_MAXIMUM; round += 1) {
        if (waiting.length === 0) {
          return;
        }
        await this.releaseRound();
      }
      assert(waiting.length === 0, "a page's reads come to an end");
    },
    async releaseRound(): Promise<void> {
      for (const answer of waiting.splice(0, waiting.length)) {
        answer();
      }
      await new Promise((resolve) => setTimeout(resolve, 0));
    },
  };
}
