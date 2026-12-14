/**
 * Now, as a port (design §7): the one reading of the system's clock, so a test can fix "now".
 * `main` read the clock directly in three modules, and no test could (design §1).
 */

export interface Clock {
  readNowMilliseconds(): number;
}

export function initSystemClock(): Clock {
  return {
    readNowMilliseconds: () => Date.now(),
  };
}
