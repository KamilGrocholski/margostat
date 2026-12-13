import { expect, test } from "bun:test";
import { composeManifestWorld, encodeManifest } from "@/src/core/encode-manifest.ts";

test("an entry without startedAt or names leaves the key out, and the indent is two spaces", () => {
  const world = composeManifestWorld("aether", ["2026-12-13T08-29-29"], new Set(), new Map([["2026-12-13T08-29-29", null]]));
  expect(encodeManifest([world])).toBe(
    '{\n  "worlds": [\n    {\n      "name": "aether",\n      "files": [\n        {\n          "id": "2026-12-13T08-29-29",\n          "filters": "worlds/aether/2026-12-13T08-29-29.f.json"\n        }\n      ]\n    }\n  ]\n}',
  );
});

test("ordered by startedAt where there is one, by id where there is none, and never by locale", () => {
  const world = composeManifestWorld(
    "aether",
    // The seam: an id in local time (UTC+2) that sorts after a UTC id whose walk began later.
    ["2026-07-09T23-30-00", "2026-07-10T01-00-00", "2026-04-01T00-00-00"],
    new Set(["2026-07-10T01-00-00"]),
    new Map([
      ["2026-07-09T23-30-00", "2026-07-09T23:30:00.000Z"],
      ["2026-07-10T01-00-00", "2026-07-09T23:00:00.000Z"],
      ["2026-04-01T00-00-00", null],
    ]),
  );
  expect(world.entries.map((entry) => entry.id)).toEqual(["2026-04-01T00-00-00", "2026-07-10T01-00-00", "2026-07-09T23-30-00"]);
  expect(world.entries.map((entry) => entry.names)).toEqual([null, "worlds/aether/2026-07-10T01-00-00.n.json", null]);
});
