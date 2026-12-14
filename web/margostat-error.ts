/**
 * The base of every failure the page returns (AGENTS.md E3). The page runs in a player's browser
 * and writes into a console it shares with nothing of ours, so the brand goes in `name`, where a
 * console shows it first. Deliberately disjoint from the scraper's `MargoStatToolError`: a branch
 * on one side cannot take the other's failure for its own.
 */

export const PAGE_FAILURE_CODE = {
  publishedFileUnreachable: "PublishedFileUnreachable",
  publishedFileRefused: "PublishedFileRefused",
  publishedFileMalformed: "PublishedFileMalformed",
  pageMarkupIncomplete: "PageMarkupIncomplete",
} as const;

export type PageFailureCode = (typeof PAGE_FAILURE_CODE)[keyof typeof PAGE_FAILURE_CODE];

export abstract class MargoStatError extends Error {
  readonly code: PageFailureCode;

  protected constructor(code: PageFailureCode, message: string, options: ErrorOptions) {
    super(message, options);
    this.code = code;
    this.name = `MargoStat/${code}`;
  }
}
