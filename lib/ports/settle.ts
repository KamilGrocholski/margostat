/**
 * The asynchronous twin of `attempt` (AGENTS.md E4): a promise answers its value or a `Caught`
 * holding what it was rejected with, and a start that throws before it hands one back answers the
 * same. It stands here rather than in `lib/errors.ts` because `lib/` outside `lib/ports/` is synchronous (S9).
 * Each call sits at one of E5's boundaries.
 */

import { attempt, Caught, type Known } from "@/lib/errors.ts";

export function settle<Value>(start: () => Promise<Value>): Promise<Known<Value> | Caught>;
export function settle<Value>(start: () => Promise<Value>): Promise<Value | Caught> {
  const started = attempt(start);
  if (started instanceof Caught) {
    return Promise.resolve(started);
  }
  return started.then(
    (value) => value,
    (cause: unknown) => new Caught(cause),
  );
}
