/**
 * What a returned failure is built from (AGENTS.md E1–E5): `Caught`, what a `catch` held, and
 * `attempt`, the one broad catch there is. Each call to `attempt` sits at one of E5's boundaries;
 * a broad catch anywhere else cannot be told from a swallowed bug. Shaped like MargoMeter's
 * `libs/errors.ts`.
 */

export class Caught extends Error {
  override readonly name = "Caught";

  constructor(cause: unknown) {
    super(undefined, { cause });
  }
}

/**
 * `unknown | Caught` is `unknown`, and nothing then asks the caller to check: a call answering
 * `unknown` or `any` narrows inside the call, where it still knows what it read.
 */
export type Known<Value> = unknown extends Value ? never : Value;

/** What `call` may hold is E4's, and what a throw out of it becomes is A7's. */
export function attempt<Value>(call: () => Value): Known<Value> | Caught;
export function attempt<Value>(call: () => Value): Value | Caught {
  try {
    return call();
  } catch (cause) {
    return new Caught(cause);
  }
}
