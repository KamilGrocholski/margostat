/**
 * `site:serve`: a local preview of the new page as Pages will serve it, `dist/site/` (what
 * `site:build` wrote) laid over `public/` (the data). A path that leaves either directory is not
 * served. Reads only; writes nothing.
 */

import path from "node:path";
import { parseInteger } from "@/libs/number-text.ts";
import { CommandUnreadable } from "@/src/core/parse-scrape-command.ts";
import { STREAM, type Console } from "@/src/ports/console.ts";
import { SITE_DIRECTORY } from "@/src/ports/page-bundle.ts";
import { settle } from "@/src/ports/settle.ts";
import { Caught } from "@/libs/errors.ts";

export type SiteServeIo = {
  readonly console: Console;
  /** Starts serving and answers the port it listens on. */
  serve(port: number, onRequest: (request: Request) => Promise<Response>): number;
};

export const EXIT_CODE = { done: 0, failed: 1, unreadable: 2 } as const;

export const SITE_SERVE_USAGE = `usage: bun tools/site-serve.ts [--port N] [--help]
  serves dist/site/ over public/ at http://localhost:N (3001 by default)`;

export const PORT_DEFAULT = 3001;

const PORT_MAXIMUM = 65_535;

/** Where each path is looked for, in order: the page first, then the data. */
export const SERVED_DIRECTORIES = [SITE_DIRECTORY, "public"] as const;

export async function runSiteServe(argumentTexts: readonly string[], io: SiteServeIo): Promise<number> {
  // The command line: nothing, --port N, or --help
  let port = PORT_DEFAULT;
  if (argumentTexts.length === 1) {
    if (argumentTexts[0] === "--help") {
      io.console.write(STREAM.out, `${SITE_SERVE_USAGE}\n`);
      return EXIT_CODE.done;
    }
  }
  if (argumentTexts.length > 0) {
    const asked = argumentTexts.length === 2 ? (argumentTexts[0] === "--port" ? parseInteger(argumentTexts[1] ?? "") : null) : null;
    if (asked === null) {
      return refuse(io, argumentTexts);
    }
    if (asked > PORT_MAXIMUM) {
      return refuse(io, argumentTexts);
    }
    port = asked;
  }

  const listening = io.serve(port, (request) => readServedFile(new URL(request.url).pathname, SERVED_DIRECTORIES));
  io.console.write(STREAM.out, `http://localhost:${listening}/\n`);
  return EXIT_CODE.done;
}

function refuse(io: SiteServeIo, argumentTexts: readonly string[]): number {
  const refusal = new CommandUnreadable(`${argumentTexts.join(" ")}\n${SITE_SERVE_USAGE}`);
  io.console.write(STREAM.error, `${refusal.name}: ${refusal.message}\n`);
  return EXIT_CODE.unreadable;
}

/** The first directory that holds the path; 404 where none does, or where the path leaves them. */
export async function readServedFile(pathname: string, directories: readonly string[]): Promise<Response> {
  const decoded = pathname.endsWith("/") ? `${pathname}index.html` : pathname;
  for (const directory of directories) {
    const root = path.resolve(directory);
    // Normalised first: `/../src/x.ts` would otherwise leave the directory.
    const resolved = path.resolve(root, `.${path.posix.normalize(decoded)}`);
    if (!resolved.startsWith(`${root}${path.sep}`)) {
      continue;
    }
    const file = Bun.file(resolved);
    const exists = await settle(() => file.exists());
    if (exists instanceof Caught) {
      return new Response("The file system refused the read", { status: 500 });
    }
    if (exists) {
      return new Response(file);
    }
  }
  return new Response("Not found", { status: 404 });
}

if (import.meta.main) {
  process.exitCode = await runSiteServe(process.argv.slice(2), {
    console: {
      write: (stream, text) => {
        if (stream === STREAM.out) {
          process.stdout.write(text);
        } else {
          process.stderr.write(text);
        }
      },
    },
    serve: (port, onRequest) => Bun.serve({ port, fetch: onRequest }).port ?? port,
  });
}
