import { describe, expect, test } from "bun:test";
import { ACTIVITY_BUCKET_COUNT, isNeverOnline, NEVER_ONLINE_BUCKET, pickActivityBucket } from "@/libs/vocabulary.ts";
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
