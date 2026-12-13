/**
 * `site:build` (design §11 step 9): the new page, put together in `dist/site/`: the markup and the
 * stylesheet of `src/ui/`, and `page.js`, the bundle of the browser entry. The data stays in
 * `public/`, and `site:serve` lays the one over the other. Until the switch, `public/index.html`
 * is the reference tree's and nothing here writes into `public/`.
 */

import { mkdir } from "node:fs/promises";
import path from "node:path";
import { Caught } from "@/libs/errors.ts";
import { CommandUnreadable } from "@/src/core/parse-scrape-command.ts";
import { MargoStatToolError } from "@/src/core/margostat-tool-error.ts";
import { STREAM, type Console } from "@/src/ports/console.ts";
import { StoreFailed, writeTextAtomically } from "@/src/ports/file-system.ts";
import { buildPageBundle, SITE_DIRECTORY, type PageBundleFailed, type PageBundleFile } from "@/src/ports/page-bundle.ts";
import { settle } from "@/src/ports/settle.ts";

export type SiteBuildIo = {
  readonly console: Console;
  bundle(): Promise<readonly PageBundleFile[] | PageBundleFailed>;
  readPageFile(name: string): Promise<string | StoreFailed>;
  writeSiteFile(name: string, text: string): Promise<null | StoreFailed>;
};

export const EXIT_CODE = { done: 0, failed: 1, unreadable: 2 } as const;

export const SITE_BUILD_USAGE = `usage: bun tools/site-build.ts [--help]
  builds the page into dist/site/: index.html, page.css and page.js`;

/** Copied from `src/ui/` as they stand. */
export const PAGE_SOURCE_FILES = ["index.html", "page.css"] as const;

const PAGE_SOURCE_DIRECTORY = "src/ui";

export async function runSiteBuild(argumentTexts: readonly string[], io: SiteBuildIo): Promise<number> {
  // The command line: nothing, or --help
  if (argumentTexts.length > 0) {
    if (argumentTexts.length === 1) {
      if (argumentTexts[0] === "--help") {
        io.console.write(STREAM.out, `${SITE_BUILD_USAGE}\n`);
        return EXIT_CODE.done;
      }
    }
    const refusal = new CommandUnreadable(`it takes no arguments but --help: ${argumentTexts.join(" ")}\n${SITE_BUILD_USAGE}`);
    io.console.write(STREAM.error, `${refusal.name}: ${refusal.message}\n`);
    return EXIT_CODE.unreadable;
  }

  // Everything read and built before anything is written, so a failure leaves the last site whole
  const bundle = await io.bundle();
  if (bundle instanceof MargoStatToolError) {
    return reportStop(io, bundle);
  }
  const files: PageBundleFile[] = [...bundle];
  for (const name of PAGE_SOURCE_FILES) {
    const text = await io.readPageFile(name);
    if (text instanceof MargoStatToolError) {
      return reportStop(io, text);
    }
    files.push({ name, text });
  }

  for (const { name, text } of files) {
    const written = await io.writeSiteFile(name, text);
    if (written instanceof MargoStatToolError) {
      return reportStop(io, written);
    }
  }
  io.console.write(STREAM.out, `${SITE_DIRECTORY}/: ${files.map(({ name }) => name).join(", ")}\n`);
  return EXIT_CODE.done;
}

function reportStop(io: SiteBuildIo, failure: MargoStatToolError): number {
  io.console.write(STREAM.error, `${failure.name}: ${failure.message}\nNothing was written.\n`);
  return EXIT_CODE.failed;
}

/** The real io, over a site directory of the caller's choice. */
export function initSiteBuildIo(siteDirectory: string, console: Console): SiteBuildIo {
  return {
    console,
    bundle: buildPageBundle,
    readPageFile: async (name) => {
      const filePath = path.join(PAGE_SOURCE_DIRECTORY, name);
      const text = await settle(() => Bun.file(filePath).text());
      return text instanceof Caught ? new StoreFailed(`${filePath} could not be read`, text) : text;
    },
    writeSiteFile: async (name, text) => {
      const made = await settle(() => mkdir(siteDirectory, { recursive: true }));
      if (made instanceof Caught) {
        return new StoreFailed(`${siteDirectory} could not be made`, made);
      }
      return writeTextAtomically(path.join(siteDirectory, name), text);
    },
  };
}

if (import.meta.main) {
  process.exitCode = await runSiteBuild(
    process.argv.slice(2),
    initSiteBuildIo(SITE_DIRECTORY, {
      write: (stream, text) => {
        if (stream === STREAM.out) {
          process.stdout.write(text);
        } else {
          process.stderr.write(text);
        }
      },
    }),
  );
}
