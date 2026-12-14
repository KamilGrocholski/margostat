/**
 * Markup composed as text, with every value escaped on the way in. A world's name is held to
 * `[a-z0-9-]` and a snapshot's `suspect.reason` is ours, but the boards put both into the
 * document, and a value nobody escaped is one somebody else will one day write.
 */

export type Markup = { readonly html: string };

type MarkupValue = string | Markup | readonly Markup[];

// `&` first, so the entities written for the others are not escaped twice.
const ENTITY_BY_CHARACTER: Readonly<Record<string, string>> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

/** A template literal tag: `composeMarkup\`<td>${count}</td>\``, with `count` already text. */
export function composeMarkup(strings: TemplateStringsArray, ...values: readonly MarkupValue[]): Markup {
  return {
    html: strings.reduce((html, text, index) => {
      const value = values[index - 1];
      return html + encodeMarkupValue(value) + text;
    }),
  };
}

function encodeMarkupValue(value: MarkupValue | undefined): string {
  if (value === undefined) {
    return "";
  }
  if (typeof value === "string") {
    return value.replace(/[&<>"']/g, (character) => ENTITY_BY_CHARACTER[character] ?? character);
  }
  if ("html" in value) {
    return value.html;
  }
  return value.map(({ html }) => html).join("");
}
