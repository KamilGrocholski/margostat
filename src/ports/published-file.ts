/**
 * The files this repository publishes, read from the browser (design §7). Same origin only: a
 * path is relative and spelled as the rebuild writes one, so no address a manifest or a link
 * carries can point the page at another host (AGENTS.md _Never_). The port answers the text; core
 * reads it, and a text core cannot read becomes `PublishedFileMalformed` in the runtime.
 */

import { assert } from "@/libs/assert.ts";
import { Caught } from "@/libs/errors.ts";
import { MargoStatError, PAGE_FAILURE_CODE } from "@/src/core/margostat-error.ts";
import { settle } from "@/src/ports/settle.ts";

export interface PublishedFile {
  readText(path: string): Promise<string | PublishedFileFailure>;
}

/** No answer: the network, a refused connection, a body cut off. */
export class PublishedFileUnreachable extends MargoStatError {
  readonly path: string;

  constructor(path: string, cause: Caught) {
    super(PAGE_FAILURE_CODE.publishedFileUnreachable, `no answer for ${path}`, { cause });
    this.path = path;
  }
}

/** An answer that is not the file: a 404 after a round removed it, a 5xx from Pages. */
export class PublishedFileRefused extends MargoStatError {
  readonly path: string;
  readonly status: number;

  constructor(path: string, status: number) {
    super(PAGE_FAILURE_CODE.publishedFileRefused, `HTTP ${status} for ${path}`, {});
    this.path = path;
    this.status = status;
  }
}

/** The file arrived and is not what its schema says: cut off, or from an older build than the page. */
export class PublishedFileMalformed extends MargoStatError {
  readonly path: string;

  constructor(path: string) {
    super(PAGE_FAILURE_CODE.publishedFileMalformed, `${path} does not read as its schema`, {});
    this.path = path;
  }
}

export type PublishedFileFailure = PublishedFileUnreachable | PublishedFileRefused | PublishedFileMalformed;

// `manifest.json`, `levels/aether.json`, `worlds/aether/2026-12-13T08-29-29.f.json`: what the
// rebuild writes and the manifest names, and nothing that leaves the origin.
const PUBLISHED_PATH_TEXT = /^[a-z0-9-]+(\/[a-z0-9-]+)*(\/[A-Za-z0-9-]+\.[fn])?\.json$/;

export function isPublishedPath(path: string): boolean {
  return PUBLISHED_PATH_TEXT.test(path);
}

/** The real one: `fetch` against the page's own origin. */
export function initPublishedFile(fetchFromOrigin: (path: string) => Promise<Response>): PublishedFile {
  return {
    async readText(path: string): Promise<string | PublishedFileFailure> {
      assert(isPublishedPath(path), "the page reads only what the rebuild publishes, from its own origin");
      const response = await settle(() => fetchFromOrigin(path));
      if (response instanceof Caught) {
        return new PublishedFileUnreachable(path, response);
      }
      if (!response.ok) {
        return new PublishedFileRefused(path, response.status);
      }
      const text = await settle(() => response.text());
      if (text instanceof Caught) {
        return new PublishedFileUnreachable(path, text);
      }
      return text;
    },
  };
}
