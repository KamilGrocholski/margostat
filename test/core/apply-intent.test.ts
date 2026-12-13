import { describe, expect, test } from "bun:test";
import { AssertionFailure } from "@/libs/assert.ts";
import { THRESHOLD } from "@/libs/vocabulary.ts";
import { INTENT, applyIntent, type Intent } from "@/src/core/apply-intent.ts";
import { BASE_KIND, SECTION, TAB, VIEW_STATE_DEFAULT } from "@/src/core/view-state.ts";

const apply = (intent: Intent, state = VIEW_STATE_DEFAULT) => applyIntent(state, intent);

describe("a range is clamped to the board, and every level of it is no range", () => {
  test.each([
    [49, 88, 312, { from: 49, to: 88 }],
    [88, 49, 312, { from: 49, to: 88 }],
    [0, 400, 312, null],
    [1, 312, 312, null],
    [2, 312, 312, { from: 2, to: 312 }],
    [1, 311, 312, { from: 1, to: 311 }],
    [300, 999, 312, { from: 300, to: 312 }],
    [-5, -1, 312, { from: 1, to: 1 }],
    [1, 1, 1, null],
  ])("%p–%p on a board up to %p", (from, to, top, range) => {
    expect(apply({ kind: INTENT.setRange, from, to, top })).toEqual({ ...VIEW_STATE_DEFAULT, range });
  });

  test.each([
    [{ from: 1, to: 2, top: 0 }],
    [{ from: 1, to: 2, top: 501 }],
    [{ from: 1.5, to: 2, top: 312 }],
    [{ from: 1, to: Number.NaN, top: 312 }],
  ])("%p is a bug of ours", (fields) => {
    expect(() => apply({ kind: INTENT.setRange, ...fields })).toThrow(AssertionFailure);
  });
});

describe("the bar's other choices", () => {
  test.each([null, 0, 1, 9999])("%p days", (days) => {
    expect(apply({ kind: INTENT.setDays, days }).days).toBe(days);
  });

  test.each([-1, 10_000, 7.5])("%p days is a bug of ours", (days) => {
    expect(() => apply({ kind: INTENT.setDays, days })).toThrow(AssertionFailure);
  });

  test("the newest day is standing on whatever is newest, and any other day is kept", () => {
    const older = apply({ kind: INTENT.setDay, day: "2026-12-02", newestDay: "2026-12-13" });
    expect(older.day).toBe("2026-12-02");
    expect(apply({ kind: INTENT.setDay, day: "2026-12-13", newestDay: "2026-12-13" }, older).day).toBeNull();
    expect(() => apply({ kind: INTENT.setDay, day: "2026-12-14", newestDay: "2026-12-13" })).toThrow(AssertionFailure);
    expect(() => apply({ kind: INTENT.setDay, day: "2026-02-30", newestDay: "2026-12-13" })).toThrow(AssertionFailure);
  });

  test("a comparison and a threshold are taken as they come", () => {
    const base = { kind: BASE_KIND.day, day: "2026-08-16" } as const;
    expect(apply({ kind: INTENT.setBase, base }).base).toEqual(base);
    expect(() => apply({ kind: INTENT.setBase, base: { kind: BASE_KIND.day, day: "16.08.2026" } })).toThrow(AssertionFailure);
    expect(apply({ kind: INTENT.setThreshold, threshold: THRESHOLD.lastDay }).threshold).toBe(THRESHOLD.lastDay);
  });

  test("professions are kept in the order of the six, once each, and never none", () => {
    expect(apply({ kind: INTENT.setProfessions, professions: [4, 1, 4] }).professions).toEqual([1, 4]);
    expect(() => apply({ kind: INTENT.setProfessions, professions: [] })).toThrow(AssertionFailure);
  });
});

describe("the tabs", () => {
  test("a world opens on the section it had, and leaving it keeps it", () => {
    const world = apply({ kind: INTENT.openWorld, world: "aether" });
    expect(world).toEqual({ ...VIEW_STATE_DEFAULT, tab: TAB.world, world: "aether" });
    const history = apply({ kind: INTENT.openSection, section: SECTION.history }, world);
    const away = apply({ kind: INTENT.openAllWorlds }, history);
    expect(away).toEqual({ ...history, tab: TAB.allWorlds });
    expect(apply({ kind: INTENT.openWorld, world: "aether" }, away)).toEqual(history);
  });

  test("a section is opened on a world", () => {
    expect(() => apply({ kind: INTENT.openSection, section: SECTION.levels })).toThrow(AssertionFailure);
  });
});
