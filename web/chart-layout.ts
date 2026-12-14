/**
 * The geometry the boards' SVG charts share: a value axis of round steps around what is drawn, and
 * the names standing right of a plot, each beside its line's end and pushed apart so no two
 * overlap. Both work in a chart's viewBox units and know nothing of what the values mean.
 */

import { assert, assertDefined } from "@/lib/assert.ts";

export type ValueAxis = { readonly floor: number; readonly ceiling: number; readonly step: number; readonly lineCount: number };

// The step is the first of these, times a power of ten, that leaves this many lines or fewer.
const GRID_STEPS = [1, 2, 2.5, 5, 10] as const;
const GRID_LINES_WANTED = 6;

/** From below the lowest value to above the highest, in a round step; 0 to 100 with nothing drawn, where an index and a share both start. */
export function calculateValueAxis(values: readonly number[]): ValueAxis {
  const lowest = values.length === 0 ? 0 : Math.min(...values);
  const highest = values.length === 0 ? 100 : Math.max(...values);
  const rough = Math.max(highest - lowest, 1) / GRID_LINES_WANTED;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const step = assertDefined(
    GRID_STEPS.map((factor) => factor * magnitude).find((candidate) => candidate >= rough),
    "the last step is ten times the magnitude, past any rough step",
  );
  const floor = Math.floor(lowest / step) * step;
  const ceiling = Math.max(Math.ceil(highest / step) * step, floor + step);
  const lineCount = Math.round((ceiling - floor) / step) + 1;
  assert(lineCount <= GRID_LINES_WANTED * GRID_STEPS.length, "a round step leaves a handful of lines");
  return { floor, ceiling, step, lineCount };
}

/**
 * Where each name stands, in the order of `ends`: at its line's end, pushed down past the one
 * above by `spacing`, and the whole column pushed back up where it runs past `bottom`.
 */
export function calculateLabelHeights(ends: readonly number[], spacing: number, top: number, bottom: number): readonly number[] {
  const order = ends.map((_, index) => index).sort((left, right) => assertDefined(ends[left], "an end") - assertDefined(ends[right], "an end"));
  const heights = [...ends];
  let previous = -Infinity;
  for (const index of order) {
    const height = Math.max(assertDefined(heights[index], "an end"), previous + spacing);
    heights[index] = height;
    previous = height;
  }
  const overflow = (order.length === 0 ? 0 : assertDefined(heights[assertDefined(order.at(-1), "a last end")], "an end")) - bottom;
  if (overflow > 0) {
    let next = Infinity;
    for (const index of order.toReversed()) {
      const height = Math.min(assertDefined(heights[index], "an end") - overflow, next - spacing);
      heights[index] = height;
      next = height;
    }
  } else {
    // Every name already stands above the bottom
  }
  return heights.map((height) => Math.max(top, height));
}

/** The items with the height each one's name stands at, placed as `calculateLabelHeights` places their ends. */
export function calculateLabelPlaces<Item extends { readonly endY: number }>(
  items: readonly Item[],
  spacing: number,
  top: number,
  bottom: number,
): readonly (Item & { readonly labelY: number })[] {
  const heights = calculateLabelHeights(
    items.map(({ endY }) => endY),
    spacing,
    top,
    bottom,
  );
  assert(heights.length === items.length, "a height per item");
  return items.map((item, index) => ({ ...item, labelY: assertDefined(heights[index], "a height per item") }));
}
