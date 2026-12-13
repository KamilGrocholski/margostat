import { describe, expect, test } from "bun:test";
import {
  ACTIVITY_BUCKET_COUNT,
  ACTIVITY_CLASS_BY_BUCKET,
  ACTIVITY_CLASS_COUNT,
  isNeverOnline,
  NEVER_ONLINE_BUCKET,
  pickActivityBucket,
  pickActivityClass,
} from "@/libs/vocabulary.ts";
import * as reference from "@/src/shared.ts";

describe("pickActivityBucket against the reference", () => {
  const days = [null, -1, -35, 0, 1, 6, 7, 8, 29, 30, 31, 32, 365, 9999];

  test.each(days)("%p days", (value) => {
    expect(pickActivityBucket(value)).toBe(reference.getActivityBucket(value));
    expect(isNeverOnline(value)).toBe(reference.isNeverOnline(value));
  });

  test("the bounds and the counts are the reference's", () => {
    expect(ACTIVITY_BUCKET_COUNT).toBe(reference.ACTIVITY_BUCKET_COUNT);
    expect(NEVER_ONLINE_BUCKET).toBe(reference.NEVER_ONLINE_BUCKET);
  });
});

describe("the edges of each band, from both sides", () => {
  test.each([
    [0, 0],
    [1, 1],
    [7, 1],
    [8, 2],
    [30, 2],
    [31, 3],
    [-1, NEVER_ONLINE_BUCKET],
    [null, NEVER_ONLINE_BUCKET],
  ])("%p days is bucket %p", (value, bucket) => {
    expect(pickActivityBucket(value)).toBe(bucket);
  });
});

describe("pickActivityClass: the buckets with the two inactive ones folded", () => {
  test.each([
    [0, 0],
    [1, 1],
    [7, 1],
    [8, 2],
    [30, 2],
    [31, 3],
    [9999, 3],
    [-1, 3],
    [null, 3],
  ])("%p days is class %p", (value, activityClass) => {
    expect(pickActivityClass(value)).toBe(activityClass);
  });

  test("four classes, and every bucket lands in one", () => {
    expect(ACTIVITY_CLASS_COUNT).toBe(4);
    expect(ACTIVITY_CLASS_BY_BUCKET).toHaveLength(ACTIVITY_BUCKET_COUNT);
  });
});
