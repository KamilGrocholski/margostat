import { describe, expect, test } from "bun:test";
import {
  ACTIVITY_BUCKET_COUNT,
  ACTIVITY_THRESHOLDS,
  THRESHOLD_DEFAULT,
  ACTIVITY_CLASS_BY_BUCKET,
  ACTIVITY_CLASS_COUNT,
  isNeverOnline,
  NEVER_ONLINE_BUCKET,
  pickActivityBucket,
  pickActivityClass,
} from "@/shared/vocabulary.ts";
import transcript from "@/test/transcripts/activity.json";

// What main:src/shared.ts and main:web/history.ts answered, transcribed on 2026-12-14 before the reference tree was deleted (W8).
describe("pickActivityBucket as the reference answered", () => {
  test.each(transcript.days.map(([days, bucket, isNever]) => [days as number | null, bucket as number, isNever as boolean] as const))("%p days: bucket %p, never online %p", (value, bucket, isNever) => {
    expect(pickActivityBucket(value)).toBe(bucket);
    expect(isNeverOnline(value)).toBe(isNever);
  });

  test("the bounds and the counts are the reference's", () => {
    expect(ACTIVITY_BUCKET_COUNT).toBe(transcript.bucketCount);
    expect(NEVER_ONLINE_BUCKET).toBe(transcript.neverOnlineBucket);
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

describe("Historia's thresholds, against the reference's", () => {
  test("each covers the same buckets under the same word of the address", () => {
    expect<{ key: string; buckets: number[] }[]>(ACTIVITY_THRESHOLDS.map(({ key, buckets }) => ({ key, buckets: [...buckets] }))).toEqual(
      transcript.thresholds,
    );
    expect(THRESHOLD_DEFAULT).toBe(transcript.thresholdDefault as typeof THRESHOLD_DEFAULT);
  });
});
