import { beforeAll, describe, expect, test } from "bun:test";
import { AssertionFailure } from "@/libs/assert.ts";
import { encodeIsoDay, parseTimestamp } from "@/libs/timestamp.ts";
import { parseTrends } from "@/src/core/parse-trends.ts";
import { pickBase, pickCommonDay, pickSnapshot } from "@/src/core/pick-snapshot.ts";
import { BASE_KIND, type Base } from "@/src/core/view-state.ts";

// A transcript of the mockups' picker (`design/2026-12-13-redesign/gen/picker.py`, PICKER_JS), the
// reference for behaviour (design §8). `readPeriod`'s stand-in for a chosen day not before the
// page's day is written out as it stands there.
const mockup = {
  pickAt(dates: string[], at: string) { let found = -1; for (let i = 0; i < dates.length; i++) if (dates[i]! <= at) found = i; return found; },
  pickBase(dates: string[], ai: number, base: string) {
    if (ai < 1) return null;
    if (base === 'prev') return ai - 1;
    if (base === 'first') return 0;
    const ms = (d: string) => Date.parse(d + 'T00:00:00Z');
    if (base === 'month') {
      let best: number | null = null;
      for (let i = 0; i < ai; i++) if (best === null || Math.abs((ms(dates[ai]!) - ms(dates[i]!)) / 864e5 - 30) < Math.abs((ms(dates[ai]!) - ms(dates[best]!)) / 864e5 - 30)) best = i;
      return best;
    }
    let found: number | null = null;
    for (let i = 0; i < ai; i++) if (dates[i]! <= base) found = i;
    return found;
  },
  readBase(base: string, at: string) { return /^\d{4}-/.test(base) && base >= at ? 'prev' : base; },
};

const encodeBase = (base: Base) => (base.kind === BASE_KIND.day ? base.day : base.kind);

let daysByWorld: Map<string, string[]>;

beforeAll(async () => {
  const trends = parseTrends(await Bun.file("public/trends.json").text())!;
  daysByWorld = new Map([...trends.worlds].map(([world, trend]) => [world, trend.startedAt.map((time) => encodeIsoDay(parseTimestamp(time)!))]));
});

describe("the snapshot for a day and its comparison, against the mockups' picker", () => {
  test("every world, every day from before its first snapshot to after its last, every comparison", () => {
    const allDays = [...new Set([...daysByWorld.values()].flat())].sort();
    const atDays = ["2026-01-01", ...allDays, "2027-01-01"];
    const bases: Base[] = [
      { kind: BASE_KIND.previous },
      { kind: BASE_KIND.first },
      { kind: BASE_KIND.month },
      ...["2026-01-01", ...allDays.filter((_, index) => index % 7 === 0)].map((day) => ({ kind: BASE_KIND.day, day }) as const),
    ];
    let compared = 0;
    for (const [world, days] of daysByWorld) {
      for (const at of atDays) {
        const atIndex = pickSnapshot(days, at);
        const reference = mockup.pickAt(days, at);
        expect([world, at, atIndex]).toEqual([world, at, reference < 0 ? null : reference]);
        if (atIndex === null) {
          continue;
        }
        for (const base of bases) {
          const picked = pickBase(days, atIndex, base);
          expect([world, at, encodeBase(base), picked]).toEqual([world, at, encodeBase(base), mockup.pickBase(days, atIndex, mockup.readBase(encodeBase(base), at))]);
          compared += 1;
        }
      }
    }
    expect(compared).toBeGreaterThan(1000);
  });
});

describe("the edges", () => {
  const days = ["2026-11-02", "2026-11-20", "2026-12-02", "2026-12-13"];

  test("a day before the first snapshot has none, and the day of one is its own", () => {
    expect(pickSnapshot(days, "2026-11-01")).toBeNull();
    expect(pickSnapshot(days, "2026-11-02")).toBe(0);
    expect(pickSnapshot(days, "2026-12-12")).toBe(2);
    expect(pickSnapshot([], "2026-12-13")).toBeNull();
  });

  test("the first snapshot compares with nothing", () => {
    expect(pickBase(days, 0, { kind: BASE_KIND.first })).toBeNull();
    expect(pickBase(days, 1, { kind: BASE_KIND.first })).toBe(0);
  });

  test("about a month back is the snapshot nearest 30 days, and of two as near, the earlier", () => {
    // From 12-13: 11-02 is 41 days back, 11-20 is 23, 12-02 is 11.
    expect(pickBase(days, 3, { kind: BASE_KIND.month })).toBe(1);
    // From 12-02: 11-02 is 30 days back.
    expect(pickBase(days, 2, { kind: BASE_KIND.month })).toBe(0);
    // From 12-01: 10-31 is 31 days back and 11-02 is 29, both one day off; the earlier is kept.
    expect(pickBase(["2026-10-31", "2026-11-02", "2026-12-01"], 2, { kind: BASE_KIND.month })).toBe(0);
  });

  test("a chosen day takes its snapshot or the last before it, and one not before the page's day stands for the previous", () => {
    expect(pickBase(days, 3, { kind: BASE_KIND.day, day: "2026-11-20" })).toBe(1);
    expect(pickBase(days, 3, { kind: BASE_KIND.day, day: "2026-11-19" })).toBe(0);
    expect(pickBase(days, 3, { kind: BASE_KIND.day, day: "2026-11-01" })).toBeNull();
    expect(pickBase(days, 3, { kind: BASE_KIND.day, day: "2026-12-13" })).toBe(2);
    expect(pickBase(days, 2, { kind: BASE_KIND.day, day: "2026-12-12" })).toBe(1);
  });

  test("days out of order, and a snapshot past the world's, are bugs of ours", () => {
    expect(() => pickSnapshot(["2026-12-13", "2026-12-02"], "2026-12-13")).toThrow(AssertionFailure);
    expect(() => pickBase(days, 4, { kind: BASE_KIND.previous })).toThrow(AssertionFailure);
  });
});

describe("the common day", () => {
  test.each([
    [[], null],
    [["2026-12-13"], "2026-12-13"],
    [["2026-12-13", "2026-12-02", "2026-12-13"], "2026-12-13"],
    [["2026-12-02", "2026-12-13", "2026-12-02"], "2026-12-02"],
    [["2026-12-02", "2026-12-13"], "2026-12-13"],
    [["2026-12-13", "2026-12-02"], "2026-12-13"],
  ])("%p → %p", (days, common) => {
    expect(pickCommonDay(days)).toBe(common);
  });
});
