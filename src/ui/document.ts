/**
 * The document, and the only module that touches it (design §10). It writes what the boards
 * compose and reads a gesture back as an intent; it decides nothing about what is counted. A
 * listener it hands the browser is guarded at the handover (AGENTS.md E10), so a throw out of one
 * reaches the page's console as a mark instead of vanishing into the browser's dispatch loop.
 */

import { attempt, Caught } from "@/libs/errors.ts";
import { INTENT, type Intent } from "@/src/core/apply-intent.ts";
import { SECTION, TAB, type ViewState } from "@/src/core/view-state.ts";
import type { Markup } from "@/src/ui/markup.ts";

/** Every element the page writes into or listens on; the markup must hold each one. */
export const ELEMENT_ID = {
  tabAllWorlds: "tabAllWorlds",
  worldSelect: "worldSelect",
  sections: "sections",
  board: "board",
} as const;

/** The ids of `ELEMENT_ID` the document does not hold: the markup and the code out of step. */
export function readMissingElementIds(document: Document): readonly string[] {
  return Object.values(ELEMENT_ID).filter((id) => document.getElementById(id) === null);
}

export function renderBoard(document: Document, markup: Markup): void {
  const board = document.getElementById(ELEMENT_ID.board);
  if (board !== null) {
    board.innerHTML = markup.html;
  }
}

/** The tabs as the view stands: which is pressed, the worlds to choose from, the sections of a world. */
export function renderTabs(document: Document, view: Readonly<ViewState>, worlds: readonly string[]): void {
  const isWorld = view.tab === TAB.world;
  document.getElementById(ELEMENT_ID.tabAllWorlds)?.setAttribute("aria-pressed", isWorld ? "false" : "true");

  const sections = document.getElementById(ELEMENT_ID.sections);
  if (sections !== null) {
    sections.hidden = !isWorld;
    for (const button of sections.querySelectorAll("[data-section]")) {
      const isOpen = isWorld ? button.getAttribute("data-section") === view.section : false;
      button.setAttribute("aria-pressed", isOpen ? "true" : "false");
    }
  }

  // The options are replaced only when the worlds change, and the value is set after them: a
  // browser picks the first option when its list is replaced (AGENTS.md U13). The select is
  // checked against its own window's constructor, because a test hands in a document of its own.
  const window = document.defaultView;
  const select = document.getElementById(ELEMENT_ID.worldSelect);
  if (window === null) {
    return;
  }
  if (select instanceof window.HTMLSelectElement) {
    const values = [...select.options].map(({ value }) => value);
    const wanted = ["", ...worlds];
    if (values.join("\n") !== wanted.join("\n")) {
      select.replaceChildren(
        ...wanted.map((world) => {
          const option = document.createElement("option");
          option.value = world;
          option.textContent = world === "" ? "—" : world;
          return option;
        }),
      );
    }
    select.value = isWorld ? (view.world ?? "") : "";
  }
}

/** A click or a choice on the tabs, read as the intent it asks for. */
export function listenGestures(document: Document, onIntent: (intent: Intent) => void, onCaught: (caught: Caught) => void): void {
  const onGesture = (event: Event) => {
    // A callback handed to the browser is guarded at the handover (AGENTS.md E10).
    const outcome = attempt(() => {
      const window = document.defaultView;
      const target = event.target;
      if (window === null) {
        return;
      }
      if (!(target instanceof window.Element)) {
        return;
      }
      if (event.type === "change") {
        if (target instanceof window.HTMLSelectElement) {
          if (target.id === ELEMENT_ID.worldSelect) {
            onIntent(target.value === "" ? { kind: INTENT.openAllWorlds } : { kind: INTENT.openWorld, world: target.value });
          }
        }
        return;
      }
      if (target.closest(`#${ELEMENT_ID.tabAllWorlds}`) !== null) {
        onIntent({ kind: INTENT.openAllWorlds });
        return;
      }
      const sectionText = target.closest("[data-section]")?.getAttribute("data-section");
      const section = Object.values(SECTION).find((value) => value === sectionText);
      if (section !== undefined) {
        onIntent({ kind: INTENT.openSection, section });
      }
    });
    if (outcome instanceof Caught) {
      onCaught(outcome);
    }
  };
  document.addEventListener("click", onGesture);
  document.addEventListener("change", onGesture);
}
