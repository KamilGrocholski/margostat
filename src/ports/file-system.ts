/**
 * What the ports that touch the disk share (design §7): the failures the file system answers, and
 * a text written atomically (AGENTS.md D4). `Bun.write` truncates first, so a Ctrl-C mid-write
 * once left a truncated snapshot that took down both the end of a round and the rebuild meant to
 * repair it; a temp file and a rename in one directory leave the old text or the new, never half.
 */

import { rename, unlink } from "node:fs/promises";
import { Caught } from "@/libs/errors.ts";
import { MargoStatToolError, TOOL_FAILURE_CODE } from "@/src/core/margostat-tool-error.ts";
import { settle } from "@/src/ports/settle.ts";

/** The file system refused a read, a listing, a write or a rename. */
export class StoreFailed extends MargoStatToolError {
  constructor(message: string, cause: Caught) {
    super(TOOL_FAILURE_CODE.storeFailed, message, { cause });
  }
}

/** A directory holding more than this program ever puts there (S7). */
export class DirectoryOverBound extends MargoStatToolError {
  readonly maximum: number;

  constructor(directory: string, maximum: number) {
    super(TOOL_FAILURE_CODE.directoryOverBound, `more entries than this program puts there: ${directory}`, {});
    this.maximum = maximum;
  }
}

const TEMPORARY_SUFFIX = ".tmp";

export async function writeTextAtomically(filePath: string, text: string): Promise<null | StoreFailed> {
  const temporaryPath = `${filePath}${TEMPORARY_SUFFIX}`;
  const written = await settle(() => Bun.write(temporaryPath, text));
  const renamed = written instanceof Caught ? written : await settle(() => rename(temporaryPath, filePath));
  if (renamed instanceof Caught) {
    // A temp file left in public/ would ship to Pages, so its removal is reported too. A write
    // that failed before it made the temp file leaves none to remove.
    const removed = await settle(() => unlink(temporaryPath));
    let leftBehind = "";
    if (removed instanceof Caught) {
      if (!isMissingFile(removed.cause)) {
        leftBehind = `, and ${temporaryPath} could not be removed`;
      }
    }
    return new StoreFailed(`${filePath} could not be written${leftBehind}`, renamed);
  }
  return null;
}

export function isMissingFile(cause: unknown): boolean {
  if (!(cause instanceof Error)) {
    return false;
  }
  if (!("code" in cause)) {
    return false;
  }
  return cause.code === "ENOENT";
}
