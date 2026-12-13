/**
 * The base of every failure the scraper and the tools return (AGENTS.md E3). They run in a
 * terminal, so the brand goes in `name`, where a console shows it first, and every subclass
 * carries a `code`, so a report can group failures without matching on message text.
 * Deliberately disjoint from the page's `MargoStatError`: a branch on one side cannot take the
 * other's failure for its own.
 */

export const TOOL_FAILURE_CODE = {
  ladderMarkupUnreadable: "LadderMarkupUnreadable",
  ladderPageOverBound: "LadderPageOverBound",
  ladderRowsRejected: "LadderRowsRejected",
  ladderRefused: "LadderRefused",
  ladderUnreachable: "LadderUnreachable",
  ladderRedirectLostPage: "LadderRedirectLostPage",
  storeFailed: "StoreFailed",
  snapshotUnreadable: "SnapshotUnreadable",
  directoryOverBound: "DirectoryOverBound",
  publishedFileUnreadable: "PublishedFileUnreadable",
  walkAbandoned: "WalkAbandoned",
  commandUnreadable: "CommandUnreadable",
  pageBundleFailed: "PageBundleFailed",
} as const;

export type ToolFailureCode = (typeof TOOL_FAILURE_CODE)[keyof typeof TOOL_FAILURE_CODE];

export abstract class MargoStatToolError extends Error {
  readonly code: ToolFailureCode;

  protected constructor(code: ToolFailureCode, message: string, options: ErrorOptions) {
    super(message, options);
    this.code = code;
    this.name = `MargoStatTool/${code}`;
  }
}
