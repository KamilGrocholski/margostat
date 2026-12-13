/**
 * Two pieces of text in order, by code unit (AGENTS.md C12). It owns `localeCompare`, which
 * answers by the locale it runs under, and this program sorts what decides what is published:
 * which snapshot is the newest of a world, which world heads the manifest. A sort that depends on
 * the machine disagrees between a laptop and the deploy runner.
 */

/** Negative, zero or positive, for `Array.prototype.sort`. */
export function compareText(left: string, right: string): number {
  if (left === right) {
    return 0;
  }
  return left < right ? -1 : 1;
}
