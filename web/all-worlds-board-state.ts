/**
 * What "Wszystkie światy" keeps of its own between frames, and the gestures that change it: the
 * worlds a click put on the chart, and what the table of worlds is ordered by. Neither is in the
 * address. What a ranking can be ordered by is here too, since the state is typed by it and the
 * professions' rankings draw all three.
 */

import { assert } from "@/lib/assert.ts";
import { WORLDS_MAXIMUM } from "@/shared/tracked-worlds.ts";

export const RANKING_ORDER = { size: "size", percent: "percent", count: "count" } as const;

export type RankingOrder = (typeof RANKING_ORDER)[keyof typeof RANKING_ORDER];

export type AllWorldsBoardState = {
  /** The worlds a click put on the chart, in the order they were picked; none means every world. */
  readonly picked: readonly string[];
  /** What the table of worlds is ordered by: a growth per week, as the table always ranked. */
  readonly worldOrder: RankingOrder;
};

export const ALL_WORLDS_BOARD_STATE_DEFAULT: AllWorldsBoardState = { picked: [], worldOrder: RANKING_ORDER.percent };

export const ALL_WORLDS_BOARD_INTENT = { toggle: "toggle", clear: "clear", order: "order" } as const;

export type AllWorldsBoardIntent =
  | { readonly kind: typeof ALL_WORLDS_BOARD_INTENT.toggle; readonly world: string }
  | { readonly kind: typeof ALL_WORLDS_BOARD_INTENT.clear }
  | { readonly kind: typeof ALL_WORLDS_BOARD_INTENT.order; readonly order: RankingOrder };

export function applyAllWorldsBoardIntent(state: Readonly<AllWorldsBoardState>, intent: Readonly<AllWorldsBoardIntent>): AllWorldsBoardState {
  switch (intent.kind) {
    case ALL_WORLDS_BOARD_INTENT.toggle: {
      // A second click on a picked world takes it off again, as the mockup's `toggle` does.
      const picked = state.picked.includes(intent.world) ? state.picked.filter((world) => world !== intent.world) : [...state.picked, intent.world];
      assert(picked.length <= WORLDS_MAXIMUM, "no more worlds picked than are tracked");
      return { ...state, picked };
    }
    case ALL_WORLDS_BOARD_INTENT.clear: {
      return { ...state, picked: [] };
    }
    case ALL_WORLDS_BOARD_INTENT.order: {
      return { ...state, worldOrder: intent.order };
    }
  }
}
