/**
 * Times read out of text (AGENTS.md C12). It owns `Date.parse` and `new Date(text)`.
 * `Date.parse("nope")` is `NaN`, and `NaN` compares `false` against everything, so a time nobody
 * could read sorts as neither earlier nor later and lands nowhere with no failure reported. A
 * reader here answers `null` instead (E6). A snapshot's id is not a date (`CONTEXT.md`), so
 * nothing here parses one.
 */

/** Milliseconds since the epoch, from an ISO 8601 time or an HTTP-date, or `null`. */
export function parseTimestamp(text: string): number | null {
  if (text === "") {
    return null;
  }
  const milliseconds = Date.parse(text);
  if (Number.isNaN(milliseconds)) {
    return null;
  }
  return milliseconds;
}
