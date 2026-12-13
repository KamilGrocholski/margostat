import { readdirSync } from "node:fs";
import path from "node:path";
import { parseTimestamp } from "@/libs/timestamp.ts";
import { foldWorldLevels, type WorldLevels } from "@/src/core/fold-levels.ts";
import { parseFilterFile, type FilterFile } from "@/src/core/parse-filter-file.ts";
import { parseNamesFile } from "@/src/core/parse-names-file.ts";

/** One world's published snapshots, folded as `data:rebuild` folds them, and each snapshot as read, in the fold's order. */
export type PublishedWorld = {
  levels: WorldLevels;
  filters: FilterFile[];
  charIds: (readonly number[] | null)[];
  startedAt: number[];
};

export async function readPublishedWorld(world: string): Promise<PublishedWorld> {
  const directory = path.join("public/worlds", world);
  const snapshots = [];
  for (const fileName of readdirSync(directory).filter((name) => name.endsWith(".f.json"))) {
    const id = fileName.slice(0, -".f.json".length);
    const names = Bun.file(path.join(directory, `${id}.n.json`));
    snapshots.push({
      id,
      filters: parseFilterFile(await Bun.file(path.join(directory, fileName)).text())!,
      charIds: (await names.exists()) ? parseNamesFile(await names.text())!.charIds : null,
    });
  }
  const levels = foldWorldLevels(snapshots);
  const byId = new Map(snapshots.map((snapshot) => [snapshot.id, snapshot]));
  const ordered = levels.id.map((id) => byId.get(id)!);
  return {
    levels,
    filters: ordered.map(({ filters }) => filters),
    charIds: ordered.map(({ charIds }) => charIds),
    startedAt: ordered.map(({ filters }) => parseTimestamp(filters.startedAt!)!),
  };
}
