import { describe, expect, test } from "bun:test";
import { AssertionFailure } from "@/lib/assert.ts";
import { WORLDS_MAXIMUM } from "@/shared/tracked-worlds.ts";
import { ALL_WORLDS_BOARD_INTENT, ALL_WORLDS_BOARD_STATE_DEFAULT, applyAllWorldsBoardIntent, RANKING_ORDER } from "@/web/all-worlds-board-state.ts";

describe("the worlds a click puts on the chart", () => {
  test("a click adds a world, a second takes it off, and clearing shows every world", () => {
    const one = applyAllWorldsBoardIntent(ALL_WORLDS_BOARD_STATE_DEFAULT, { kind: ALL_WORLDS_BOARD_INTENT.toggle, world: "aether" });
    const two = applyAllWorldsBoardIntent(one, { kind: ALL_WORLDS_BOARD_INTENT.toggle, world: "brutal" });
    expect(two.picked).toEqual(["aether", "brutal"]);
    expect(applyAllWorldsBoardIntent(two, { kind: ALL_WORLDS_BOARD_INTENT.toggle, world: "aether" }).picked).toEqual(["brutal"]);
    expect(applyAllWorldsBoardIntent(two, { kind: ALL_WORLDS_BOARD_INTENT.clear }).picked).toEqual([]);
  });

  test("as many worlds as are tracked can be picked, and one more is a bug of ours", () => {
    const toggle = (state: typeof ALL_WORLDS_BOARD_STATE_DEFAULT, world: string) => applyAllWorldsBoardIntent(state, { kind: ALL_WORLDS_BOARD_INTENT.toggle, world });
    const full = Array.from({ length: WORLDS_MAXIMUM }, (_, index) => `w${index}`).reduce(toggle, ALL_WORLDS_BOARD_STATE_DEFAULT);
    expect(full.picked).toHaveLength(WORLDS_MAXIMUM);
    expect(() => toggle(full, "one-more")).toThrow(AssertionFailure);
    // Taking one off a full chart is still allowed
    expect(toggle(full, "w0").picked).toHaveLength(WORLDS_MAXIMUM - 1);
  });
});

describe("the order of the table of worlds", () => {
  test("the order switch orders the worlds, and clearing the picked worlds keeps it", () => {
    const ordered = applyAllWorldsBoardIntent(ALL_WORLDS_BOARD_STATE_DEFAULT, { kind: ALL_WORLDS_BOARD_INTENT.order, order: RANKING_ORDER.count });
    expect(ordered.worldOrder).toBe(RANKING_ORDER.count);
    const picked = applyAllWorldsBoardIntent(ordered, { kind: ALL_WORLDS_BOARD_INTENT.toggle, world: "aether" });
    expect(applyAllWorldsBoardIntent(picked, { kind: ALL_WORLDS_BOARD_INTENT.clear })).toEqual({ ...ordered, picked: [] });
  });
});
