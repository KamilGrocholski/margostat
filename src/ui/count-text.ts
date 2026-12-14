/**
 * Counts, changes and percentages as a Polish reader writes them: a no-break space between
 * thousands from five digits on, a decimal comma, and a sign on every change, so colour never says
 * it alone (DESIGN.md, the Colour Never Alone Rule). Built on `libs/number-text.ts` rather than
 * `toLocaleString("pl-PL")`, whose output is whatever locale data the browser ships (AGENTS.md C12).
 */

import { BYTES_IN_KILOBYTE, BYTES_IN_MEGABYTE } from "@/libs/byte-size.ts";
import { formatDecimal, formatInteger } from "@/libs/number-text.ts";

// Polish groups thousands from 10 000 on: "8291" but "180 009", as `toLocaleString("pl-PL")` writes them.
const GROUPED_DIGITS_MINIMUM = 5;
const GROUP_SEPARATOR = " ";
const MINUS = "−";

export function formatCount(count: number): string {
  const digits = formatInteger(Math.abs(count));
  const sign = count < 0 ? MINUS : "";
  if (digits.length < GROUPED_DIGITS_MINIMUM) {
    return `${sign}${digits}`;
  }
  return `${sign}${digits.replace(/\B(?=(\d{3})+$)/g, GROUP_SEPARATOR)}`;
}

/** "+1 234", "−308", and "±0" for no change, which is a measurement and not a gap. */
export function formatSignedCount(change: number): string {
  if (change === 0) {
    return "±0";
  }
  return change > 0 ? `+${formatCount(change)}` : formatCount(change);
}

/** "26,6", a share or an index to `places` decimals. */
export function formatFraction(value: number, places: number): string {
  const text = formatDecimal(Math.abs(value), places).replace(".", ",");
  return value < 0 ? `${MINUS}${text}` : text;
}

/** "+1,2", "−0,4", and "±0,0" for what rounds to no change at this many places. */
export function formatSignedFraction(value: number, places: number): string {
  const text = formatDecimal(Math.abs(value), places).replace(".", ",");
  if (/^[0,]+$/.test(text)) {
    return `±${text}`;
  }
  return value > 0 ? `+${text}` : `${MINUS}${text}`;
}

/** The class a change is toned in: `rise`, `fall`, or `quiet` for none, beside the sign that says it too. */
export function pickToneClass(change: number): string {
  if (change > 0) {
    return "rise";
  }
  return change < 0 ? "fall" : "quiet";
}

/**
 * A transfer as the person paying for it reads it: under a megabyte in whole kilobytes, rounded
 * up, since "0,4 MB" says less than "360 KB" to somebody watching it arrive (`main:web/format.ts`).
 */
export function formatBytes(bytes: number): string {
  if (bytes >= BYTES_IN_MEGABYTE) {
    return `${formatFraction(bytes / BYTES_IN_MEGABYTE, 1)} MB`;
  }
  return `${formatCount(Math.ceil(bytes / BYTES_IN_KILOBYTE))} KB`;
}

/** "13.12", a UTC day as a column of dates abbreviates it. */
export function formatShortDay(day: string): string {
  return `${day.slice(8, 10)}.${day.slice(5, 7)}`;
}

/** A count of worlds with the noun in its Polish plural: one, two to four but not twelve to fourteen, and the rest. */
export function formatWorldCount(count: number): string {
  const lastDigit = count % 10;
  const lastTwoDigits = count % 100;
  if (count === 1) {
    return "1 świat";
  }
  if (lastDigit >= 2) {
    if (lastDigit <= 4) {
      if (lastTwoDigits < 12) {
        return `${formatCount(count)} światy`;
      }
      if (lastTwoDigits > 14) {
        return `${formatCount(count)} światy`;
      }
    }
  }
  return `${formatCount(count)} światów`;
}
