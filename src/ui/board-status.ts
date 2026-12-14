/**
 * What stands in a board's place before it can be drawn: the wait for its file, or a short
 * marker saying it could not be drawn and why, in the player's words (AGENTS.md U2, U4). The
 * reason names what the player can do about it, never our reader (L3).
 */

import { PAGE_FAILURE_CODE, type PageFailureCode } from "@/src/core/margostat-error.ts";
import { PAGE_FILE, type PageFile } from "@/src/core/page-files.ts";
import { SECTION, TAB, type Section, type ViewState } from "@/src/core/view-state.ts";
import { formatWorldName } from "@/src/core/world-name.ts";
import { composeMarkup, type Markup } from "@/src/ui/markup.ts";

/**
 * A board as the document writes it: the title and the line under it stand above the sticky bar,
 * as the mockups place them, and the body under the bar.
 */
export type BoardMarkup = { readonly title: string; readonly line: string; readonly body: Markup };

/** Why a file did not arrive, as the runtime read it. */
export type FileFailureReading = { readonly file: PageFile; readonly code: PageFailureCode };

const FILE_WORDS: Readonly<Record<PageFile, string>> = {
  [PAGE_FILE.manifest]: "spisu migawek",
  [PAGE_FILE.trends]: "historii światów",
  [PAGE_FILE.levels]: "poziomów wszystkich światów",
  [PAGE_FILE.worldLevels]: "poziomów tego świata",
  [PAGE_FILE.filter]: "migawki tego świata",
};

const REASON_WORDS: Readonly<Record<PageFailureCode, string>> = {
  [PAGE_FAILURE_CODE.publishedFileUnreachable]: "brak połączenia; spróbuj odświeżyć stronę",
  [PAGE_FAILURE_CODE.publishedFileRefused]: "serwer go nie wydał; spróbuj odświeżyć stronę za chwilę",
  [PAGE_FAILURE_CODE.publishedFileMalformed]: "plik jest niepełny albo starszy niż strona; odśwież stronę za chwilę",
  [PAGE_FAILURE_CODE.pageMarkupIncomplete]: "strona jest niekompletna",
};

const SECTION_WORDS: Readonly<Record<Section, string>> = {
  [SECTION.professions]: "Profesje",
  [SECTION.levels]: "Poziomy",
  [SECTION.history]: "Historia",
};

export function composeLoadingMarkup(): Markup {
  return composeMarkup`<p class="quiet">Ładowanie…</p>`;
}

/** Whether a board is only the wait for its file, which the document draws holding the board's height. */
export function isLoadingMarkup(markup: Readonly<Markup>): boolean {
  return markup.html === composeLoadingMarkup().html;
}

export function composeUndrawnMarkup(failure: Readonly<FileFailureReading>): Markup {
  return composeMarkup`<p class="undrawn">Nie udało się wczytać ${FILE_WORDS[failure.file]}: ${REASON_WORDS[failure.code]}.</p>`;
}

/** A frame that failed while drawing: the board is left undrawn, and the next frame tries again. */
export function composeFrameFailedMarkup(): Markup {
  return composeMarkup`<p class="undrawn">Nie udało się narysować tej części strony. Reszta działa.</p>`;
}

/** A chart Chart.js could not draw: undrawn in its place, the board's other charts drawn (design §5.3). */
export function composeChartFailedMarkup(): Markup {
  return composeMarkup`<p class="undrawn">Nie udało się narysować tego wykresu. Reszta działa.</p>`;
}

/** A board's title, which stands above the sticky bar, and its line under the title. */
export function composeBoardTitle(view: Readonly<ViewState>): string {
  if (view.tab === TAB.allWorlds) {
    return "Wszystkie światy";
  }
  return `${formatWorldName(view.world ?? "")} · ${SECTION_WORDS[view.section]}`;
}

/** The view's title over what stands in a board's place, with no line under it yet. */
export function composeStandInBoard(view: Readonly<ViewState>, body: Markup): BoardMarkup {
  return { title: composeBoardTitle(view), line: "", body };
}
