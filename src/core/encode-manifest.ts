/**
 * `manifest.json` (design §4.1): every world and, for each of its snapshots, the id, when its walk
 * began, and where its files are. The page reads it first, to know what there is to fetch. A
 * snapshot is listed by its filter file; a names file alone is no snapshot. The bytes are the
 * reference tree's: two-space indentation, and `startedAt` and `names` left out where absent.
 */

import { encodeJson } from "@/libs/json-text.ts";
import { compareText } from "@/libs/text-order.ts";
import { SNAPSHOT_FILE_SUFFIX } from "@/src/core/encode-snapshot-files.ts";

export type ManifestEntry = {
  readonly id: string;
  readonly startedAt: string | null;
  /** Relative to `public/`, as the page fetches it. */
  readonly filters: string;
  readonly names: string | null;
};

export type ManifestWorld = { readonly name: string; readonly entries: readonly ManifestEntry[] };

// The manifest is read by people as well as by the page, so it is indented as it always was.
const MANIFEST_INDENT_SPACES = 2;

/**
 * Ordered by when each walk began, never by id: ids from before July 2026 carry local time
 * (`CONTEXT.md`), so the seam would put two snapshots two hours apart in the wrong order.
 */
export function composeManifestWorld(
  world: string,
  filterIds: readonly string[],
  namesIds: ReadonlySet<string>,
  startedAtById: ReadonlyMap<string, string | null>,
): ManifestWorld {
  const entries = filterIds
    .map((id) => ({
      id,
      startedAt: startedAtById.get(id) ?? null,
      filters: `worlds/${world}/${id}${SNAPSHOT_FILE_SUFFIX.filter}`,
      names: namesIds.has(id) ? `worlds/${world}/${id}${SNAPSHOT_FILE_SUFFIX.names}` : null,
    }))
    .sort((left, right) => compareText(left.startedAt ?? left.id, right.startedAt ?? right.id));
  return { name: world, entries };
}

export function encodeManifest(worlds: readonly ManifestWorld[]): string {
  return encodeJson(
    {
      worlds: worlds.map(({ name, entries }) => ({
        name,
        files: entries.map(({ id, startedAt, filters, names }) => ({
          id,
          ...(startedAt === null ? {} : { startedAt }),
          filters,
          ...(names === null ? {} : { names }),
        })),
      })),
    },
    MANIFEST_INDENT_SPACES,
  );
}
