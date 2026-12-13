/**
 * The ranking, the only thing that reaches Margonem (design §7). One call is exactly one request
 * for one page: the pause between pages and the retry of one page are the walk's, so the walk
 * sees every failure. It says who is knocking and never poses as a browser (AGENTS.md R10).
 */

import { assert } from "@/libs/assert.ts";
import { Caught } from "@/libs/errors.ts";
import { formatInteger, parseInteger } from "@/libs/number-text.ts";
import { MargoStatToolError, TOOL_FAILURE_CODE } from "@/src/core/margostat-tool-error.ts";
import { PAGES_MAXIMUM } from "@/src/core/parse-ladder-page.ts";
import { parseRetryAfter } from "@/src/core/parse-retry-after.ts";
import { isWorldName } from "@/src/core/world-name.ts";
import type { Clock } from "@/src/ports/clock.ts";
import { settle } from "@/src/ports/settle.ts";

export interface LadderPort {
  readPage(world: string, page: number): Promise<string | LadderFailure>;
}

export type LadderFailure = LadderRefused | LadderUnreachable | LadderRedirectLostPage;

/** The ranking answered, and the answer was not a page. */
export class LadderRefused extends MargoStatToolError {
  readonly status: number;
  /** What `Retry-After` asked for, or `null` where it was absent or unreadable. */
  readonly retryAfterMilliseconds: number | null;

  constructor(url: string, status: number, retryAfterMilliseconds: number | null) {
    super(TOOL_FAILURE_CODE.ladderRefused, `the ranking answered ${formatInteger(status)}: ${url}`, {});
    this.status = status;
    this.retryAfterMilliseconds = retryAfterMilliseconds;
  }
}

/** No answer arrived whole: a refused connection, a timeout, a body cut off. */
export class LadderUnreachable extends MargoStatToolError {
  constructor(url: string, cause: Caught) {
    super(TOOL_FAILURE_CODE.ladderUnreachable, `the ranking did not answer: ${url}`, { cause });
  }
}

/**
 * A redirect that dropped `?page=`. The old address `/ladder/players,<world>?page=N` was answered
 * with a 301 to `/ladder/<World>/players` without the page (read 2026-08), so a walk followed it
 * to page 1 over and over.
 */
export class LadderRedirectLostPage extends MargoStatToolError {
  constructor(url: string, landedUrl: string) {
    super(TOOL_FAILURE_CODE.ladderRedirectLostPage, `a redirect lost the page: ${url} landed on ${landedUrl}`, {});
  }
}

export const MARGONEM_ORIGIN = "https://www.margonem.pl";

// AGENTS.md R10: the scraper says what it is.
export const USER_AGENT = "Mozilla/5.0 (margostat scraper)";

// The reference tree's timeout, kept; no request on record has come near it.
const REQUEST_MILLISECONDS_MAXIMUM = 30_000;

export function initMargonemLadder(origin: string, clock: Clock): LadderPort {
  return {
    readPage: async (world, page) => {
      assert(isWorldName(world), "a world is checked before it reaches an address");
      assert(Number.isSafeInteger(page), "a page is a whole number");
      assert(page >= 1, "pages count from 1");
      assert(page <= PAGES_MAXIMUM, "a walk reads no page past PAGES_MAXIMUM");

      const url = `${origin}/ladder/${world}?page=${formatInteger(page)}`;
      const response = await settle(() =>
        fetch(url, {
          headers: { "user-agent": USER_AGENT, accept: "text/html,application/xhtml+xml" },
          signal: AbortSignal.timeout(REQUEST_MILLISECONDS_MAXIMUM),
        }),
      );
      if (response instanceof Caught) {
        return new LadderUnreachable(url, response);
      }
      if (!response.ok) {
        const retryAfterMilliseconds = parseRetryAfter(response.headers.get("retry-after"), clock.readNowMilliseconds());
        return new LadderRefused(url, response.status, retryAfterMilliseconds);
      }

      // Where the answer came from, after any redirect, must still name the page asked for.
      // Page 1 is what a lost page lands on, so only a later page can tell.
      if (page > 1) {
        const landedPage = parseInteger(URL.parse(response.url)?.searchParams.get("page") ?? "");
        if (landedPage !== page) {
          return new LadderRedirectLostPage(url, response.url);
        }
      }

      const text = await settle(() => response.text());
      if (text instanceof Caught) {
        return new LadderUnreachable(url, text);
      }
      return text;
    },
  };
}
