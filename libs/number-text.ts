/**
 * Numbers read out of text (AGENTS.md C12). It owns `Number()`, `parseInt`, `parseFloat` and unary
 * `+`, because each is a conversion rather than a parser and invents numbers nobody wrote:
 *
 *   Number("")        === 0          an empty cell becomes a measurement
 *   Number(" 5 ")     === 5          whitespace is discarded
 *   Number("0x10")    === 16         a different base is accepted silently
 *   Number("1e3")     === 1000       so is scientific notation
 *   parseInt("12abc") === 12         the tail is dropped
 */

const INTEGER_TEXT = /^-?\d+$/;

/**
 * Null unless the text is a plain decimal integer that survives the round trip (E6).
 *
 * From 2^53 on the digits stop mapping one-to-one onto values, so a longer number would come
 * back as a neighbour of itself. A `charId` is nowhere near that today; the ranking is not
 * ours to make promises about.
 */
export function parseInteger(text: string): number | null {
  if (!INTEGER_TEXT.test(text)) {
    return null;
  }
  const integer = Number(text);
  if (!Number.isSafeInteger(integer)) {
    return null;
  }
  return integer;
}
