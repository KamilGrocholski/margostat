/**
 * The page's bundle, as a port (design §7): `bun build` over the browser entry, answered as the
 * files it writes, by name, or the failure the bundler reported. `throw: false` makes the bundler
 * answer its errors in `logs` rather than reject, so a build that fails is a returned failure and
 * needs no catch of its own (AGENTS.md E1).
 */

import path from "node:path";
import { Caught } from "@/libs/errors.ts";
import { MargoStatToolError, TOOL_FAILURE_CODE } from "@/src/core/margostat-tool-error.ts";
import { settle } from "@/src/ports/settle.ts";

/** The bundler refused the page, with what it said. */
export class PageBundleFailed extends MargoStatToolError {
  constructor(message: string, options: ErrorOptions) {
    super(TOOL_FAILURE_CODE.pageBundleFailed, message, options);
  }
}

export type PageBundleFile = { readonly name: string; readonly text: string };

/** Where `site:build` puts the page and `site:serve` finds it: outside `public/` until the switch. */
export const SITE_DIRECTORY = "dist/site";

/** The bundle's entry: it exports `runBrowserPage`, which `index.html` calls. */
export const PAGE_ENTRY = "src/runtime/browser-page.ts";

/** One module and its map: the entry imports nothing it would split off. */
const BUNDLE_FILES_MAXIMUM = 2;

export async function buildPageBundle(): Promise<readonly PageBundleFile[] | PageBundleFailed> {
  const built = await settle(() =>
    Bun.build({
      entrypoints: [PAGE_ENTRY],
      target: "browser",
      format: "esm",
      naming: "page.[ext]",
      sourcemap: "linked",
      minify: true,
      throw: false,
    }),
  );
  if (built instanceof Caught) {
    return new PageBundleFailed(`bun build could not start over ${PAGE_ENTRY}`, { cause: built });
  }
  if (!built.success) {
    return new PageBundleFailed(built.logs.map((log) => log.message).join("\n"), {});
  }
  if (built.outputs.length > BUNDLE_FILES_MAXIMUM) {
    return new PageBundleFailed(`bun build wrote ${built.outputs.length} files where the page takes ${BUNDLE_FILES_MAXIMUM}`, {});
  }
  const files: PageBundleFile[] = [];
  for (const output of built.outputs) {
    const text = await settle(() => output.text());
    if (text instanceof Caught) {
      return new PageBundleFailed(`${output.path} could not be read back`, { cause: text });
    }
    files.push({ name: path.basename(output.path), text });
  }
  return files;
}
