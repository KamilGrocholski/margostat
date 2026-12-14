/**
 * Assertions: what must never happen, live in the shipped bundle (AGENTS.md A5, A6).
 *
 * `AssertionFailure` stands outside both error hierarchies and carries no `code`, because
 * nobody handles a broken invariant: the program is fixed instead (A8). The message names the
 * invariant and the stack names the line.
 */

export class AssertionFailure extends Error {
  constructor(invariant: string) {
    super(invariant);
    this.name = "MargoStat/Assertion";
  }
}

export function assert(condition: unknown, invariant: string): asserts condition {
  if (condition) {
    return;
  }
  throw new AssertionFailure(invariant);
}

// Narrows away `null` and `undefined` and nothing else. `days: 0` is "online today" and an
// honor of 0 is a measurement, so a truthiness check would throw away real readings.
export function assertDefined<Value>(value: Value | null | undefined, invariant: string): Value {
  if (value === null) {
    throw new AssertionFailure(invariant);
  }
  if (value === undefined) {
    throw new AssertionFailure(invariant);
  }
  return value;
}
