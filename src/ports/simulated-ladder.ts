/**
 * The ranking, replayed (design §7). Each request is answered by a script the test writes, from
 * the world, the page and how many times that page was asked for, so a 429, a `Retry-After: 0`, a
 * page that shifted or a markup change is one line. Pages are built from the captured page in
 * `test/fixtures/`, so what the parser reads is the ranking's own markup, Polish and all.
 */

import { load } from "cheerio";
import { assert } from "@/libs/assert.ts";
import { formatInteger } from "@/libs/number-text.ts";
import { ROWS_PER_PAGE } from "@/src/core/parse-ladder-page.ts";
import type { LadderFailure, LadderPort } from "@/src/ports/ladder.ts";

export type LadderRequest = { readonly world: string; readonly page: number };

/** `asked` counts from 1: the second request for the same page is 2. */
export type LadderScript = (world: string, page: number, asked: number) => string | LadderFailure;

export type SimulatedLadder = LadderPort & {
  /** Every request, in order. A copy. */
  readRequests(): readonly LadderRequest[];
};

export function initSimulatedLadder(script: LadderScript): SimulatedLadder {
  const state = { requests: [] as LadderRequest[] };
  return {
    readPage: async (world, page) => {
      state.requests.push({ world, page });
      const asked = state.requests.filter((request) => request.world === world && request.page === page).length;
      return script(world, page, asked);
    },
    readRequests: () => [...state.requests],
  };
}

/**
 * One page of the ranking holding the given characters, built from the captured page: row i
 * keeps the captured row i's level, profession, honor and last online, and takes the `charId` and
 * a nickname made from it. The page count is the one given.
 */
export function encodeLadderPageText(capturedText: string, charIds: readonly number[], totalPages: number): string {
  assert(charIds.length <= ROWS_PER_PAGE, "a page holds at most ROWS_PER_PAGE rows");
  assert(totalPages >= 1, "a ranking has at least one page");

  const $ = load(capturedText);
  const rowElements = $("tbody tr").toArray();
  assert(rowElements.length === ROWS_PER_PAGE, "the captured page is a full page");
  for (const [index, rowElement] of rowElements.entries()) {
    const charId = charIds[index];
    if (charId === undefined) {
      $(rowElement).remove();
      continue;
    }
    const link = $(rowElement).find("td.long-clan a").first();
    link.attr("href", `/profile/view,1#char_${formatInteger(charId)},aether`);
    link.text(`character${formatInteger(charId)}`);
  }
  $(".pagination .total-pages").first().text(formatInteger(totalPages));
  return $.html();
}
