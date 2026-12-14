import { describe, expect, test } from "bun:test";
import { Glob } from "bun";
import { stripComments } from "@/test/tools/source-text.ts";

// The guard for AGENTS.md S9, A9 and C6 over the tree as `docs/structure.md` lays it out. The
// domains are directories, but the layers are not, since the tree was split by domain on
// 2026-12-14 (da7e242): a file's layer is its row's Layer column, and this guard reads it there,
// so a file moved between layers moves in the map and nowhere else.
//
// It reads imports and words with regular expressions, not a parser: a `from "@/…"` inside a
// string literal would be read as an import. No source holds one, and a false import can only
// make the guard stricter.

const LAYER = { core: "core", port: "port", runtime: "runtime", ui: "ui" } as const;

type Layer = (typeof LAYER)[keyof typeof LAYER];

const DOMAIN = { lib: "lib", shared: "shared", scraper: "scraper", web: "web", tools: "tools" } as const;

type Domain = (typeof DOMAIN)[keyof typeof DOMAIN];

/** C6: what each domain may import. `web/` and `scraper/` never each other, and nothing imports `tools/`. */
const IMPORTABLE_BY_DOMAIN: Readonly<Record<Domain, readonly Domain[]>> = {
  [DOMAIN.lib]: [DOMAIN.lib],
  [DOMAIN.shared]: [DOMAIN.lib, DOMAIN.shared],
  [DOMAIN.scraper]: [DOMAIN.lib, DOMAIN.shared, DOMAIN.scraper],
  [DOMAIN.web]: [DOMAIN.lib, DOMAIN.shared, DOMAIN.web],
  [DOMAIN.tools]: [DOMAIN.lib, DOMAIN.shared, DOMAIN.scraper, DOMAIN.web, DOMAIN.tools],
};

/** C6 within the domains: core imports core, port and ui import core, runtime imports all three. */
const IMPORTABLE_BY_LAYER: Readonly<Record<Layer, readonly Layer[]>> = {
  [LAYER.core]: [LAYER.core],
  [LAYER.port]: [LAYER.core, LAYER.port],
  [LAYER.ui]: [LAYER.core, LAYER.ui],
  [LAYER.runtime]: [LAYER.core, LAYER.port, LAYER.runtime, LAYER.ui],
};

// `tools/` has no layer column: every tool is a runtime of its own (design T7).
const LAYERED_DOMAINS: readonly Domain[] = [DOMAIN.lib, DOMAIN.shared, DOMAIN.scraper, DOMAIN.web];

const ROW = /^\| `([^`]+\.ts)` \| (\w+) \|/gm;
const IMPORT = /(?:\bfrom|\bimport)\s*\(?\s*"@\/([^"]+)"/g;
const ASYNCHRONOUS = /\basync\b|\bawait\b|\bPromise\b|\.then\(/;
const ASSERT_MODULE = "lib/assert.ts";

/** Each path the map gives a layer, and the layer, as the map spells it. */
function parseLayerMap(map: string): ReadonlyMap<string, string> {
  return new Map([...map.matchAll(ROW)].map((match) => [match[1]!, match[2]!]));
}

function pickDomain(path: string): Domain | null {
  return Object.values(DOMAIN).find((domain) => path.startsWith(`${domain}/`)) ?? null;
}

function isLayer(word: string): word is Layer {
  return (Object.values(LAYER) as string[]).includes(word);
}

/** What one source file breaks of S9, A9 and C6, each breach one line naming the rule. */
function foldBreaches(path: string, source: string, layerByPath: ReadonlyMap<string, Layer>): readonly string[] {
  const breaches: string[] = [];
  const domain = pickDomain(path);
  if (domain === null) {
    return [`${path}: in no domain`];
  }
  const layer = layerByPath.get(path) ?? null;
  const code = stripComments(source);
  const imports = [...code.matchAll(IMPORT)].map((match) => match[1]!);
  for (const imported of imports) {
    const importedDomain = pickDomain(imported);
    if (importedDomain === null) {
      breaches.push(`C6 ${path}: imports ${imported}, in no domain`);
      continue;
    }
    if (!IMPORTABLE_BY_DOMAIN[domain].includes(importedDomain)) {
      breaches.push(`C6 ${path}: ${domain}/ imports ${imported}`);
    }
    const importedLayer = layerByPath.get(imported) ?? null;
    if (layer !== null && importedLayer !== null && !IMPORTABLE_BY_LAYER[layer].includes(importedLayer)) {
      breaches.push(`C6 ${path}: ${layer} imports ${importedLayer} ${imported}`);
    }
  }
  if (layer === LAYER.core || layer === LAYER.ui) {
    const word = code.match(ASYNCHRONOUS);
    if (word !== null) {
      breaches.push(`S9 ${path}: ${layer} says ${word[0]}`);
    }
  }
  if (layer === LAYER.ui && imports.includes(ASSERT_MODULE)) {
    breaches.push(`A9 ${path}: ui imports ${ASSERT_MODULE}`);
  }
  return breaches;
}

describe("the layers of docs/structure.md over the tree", () => {
  test("every source file of a layered domain has a row with a layer, and every row a file", async () => {
    const written = parseLayerMap(await Bun.file("docs/structure.md").text());
    const sources = LAYERED_DOMAINS.flatMap((domain) => [...new Glob(`${domain}/**/*.ts`).scanSync(".")]).toSorted();
    const rows = [...written.keys()].filter((path) => LAYERED_DOMAINS.includes(pickDomain(path) ?? DOMAIN.tools)).toSorted();
    expect(rows).toEqual(sources);
    expect([...written.entries()].filter(([, layer]) => !isLayer(layer))).toEqual([]);
  });

  test("no source file imports against the domains or the layers, says async in core or ui, or asserts in ui", async () => {
    const written = parseLayerMap(await Bun.file("docs/structure.md").text());
    const layerByPath = new Map([...written].flatMap(([path, layer]) => (isLayer(layer) ? [[path, layer] as const] : [])));
    const sources = Object.values(DOMAIN).flatMap((domain) => [...new Glob(`${domain}/**/*.ts`).scanSync(".")]);
    // A glob that finds nothing passes every rule: the scan must reach at least every file the map gives a layer
    expect(layerByPath.size).toBeGreaterThan(0);
    expect(sources.filter((path) => layerByPath.has(path))).toHaveLength(layerByPath.size);
    const breaches = [];
    for (const path of sources) {
      breaches.push(...foldBreaches(path, await Bun.file(path).text(), layerByPath));
    }
    expect(breaches).toEqual([]);
  });
});

describe("the guard flags what it must and nothing else", () => {
  const layerByPath = new Map<string, Layer>([
    ["lib/assert.ts", LAYER.core],
    ["lib/ports/clock.ts", LAYER.port],
    ["shared/vocabulary.ts", LAYER.core],
    ["scraper/walk.ts", LAYER.core],
    ["scraper/ladder.ts", LAYER.port],
    ["web/fold.ts", LAYER.core],
    ["web/board.ts", LAYER.ui],
    ["web/other-board.ts", LAYER.ui],
    ["web/page.ts", LAYER.runtime],
  ]);
  const breachesOf = (path: string, source: string) => foldBreaches(path, source, layerByPath);

  test("an import across the domains, against the layers, or into tools/ is flagged", () => {
    expect(breachesOf("web/fold.ts", `import { walk } from "@/scraper/walk.ts";`)).toEqual(["C6 web/fold.ts: web/ imports scraper/walk.ts"]);
    expect(breachesOf("scraper/walk.ts", `import type { Fold } from "@/web/fold.ts";`)).toEqual(["C6 scraper/walk.ts: scraper/ imports web/fold.ts"]);
    expect(breachesOf("lib/assert.ts", `import { PROFESSIONS } from "@/shared/vocabulary.ts";`)).toEqual(["C6 lib/assert.ts: lib/ imports shared/vocabulary.ts"]);
    expect(breachesOf("shared/vocabulary.ts", `import { run } from "@/tools/scrape.ts";`)).toEqual(["C6 shared/vocabulary.ts: shared/ imports tools/scrape.ts"]);
    expect(breachesOf("scraper/walk.ts", `import { readPage } from "@/scraper/ladder.ts";`)).toEqual(["C6 scraper/walk.ts: core imports port scraper/ladder.ts"]);
    expect(breachesOf("web/board.ts", `import { renderOther } from "@/web/page.ts";`)).toEqual(["C6 web/board.ts: ui imports runtime web/page.ts"]);
    expect(breachesOf("web/fold.ts", `import { readNow } from "@/lib/ports/clock.ts";`)).toEqual(["C6 web/fold.ts: core imports port lib/ports/clock.ts"]);
    expect(breachesOf("web/fold.ts", `const module = await import("@/web/board.ts");`)).toEqual([
      "C6 web/fold.ts: core imports ui web/board.ts",
      "S9 web/fold.ts: core says await",
    ]);
  });

  test("async in core or ui, and an assert in ui, are flagged", () => {
    expect(breachesOf("web/fold.ts", "export async function foldBoard() {}")).toEqual(["S9 web/fold.ts: core says async"]);
    expect(breachesOf("web/board.ts", "const rows: Promise<number> = start();")).toEqual(["S9 web/board.ts: ui says Promise"]);
    expect(breachesOf("scraper/walk.ts", "read().then(onRead);")).toEqual(["S9 scraper/walk.ts: core says .then("]);
    expect(breachesOf("web/board.ts", `import { assert } from "@/lib/assert.ts";`)).toEqual(["A9 web/board.ts: ui imports lib/assert.ts"]);
    expect(breachesOf("lib/stray.ts", "")).toEqual([]);
    expect(breachesOf("stray.ts", "")).toEqual(["stray.ts: in no domain"]);
  });

  test("what the rules allow is not flagged", () => {
    expect(breachesOf("web/board.ts", `import { foldBoard } from "@/web/fold.ts";\nimport { renderOther } from "@/web/other-board.ts";\nimport { PROFESSIONS } from "@/shared/vocabulary.ts";`)).toEqual([]);
    expect(breachesOf("web/page.ts", `import { renderBoard } from "@/web/board.ts";\nimport { readNow } from "@/lib/ports/clock.ts";\nexport async function runPage() { await readNow(); }`)).toEqual([]);
    expect(breachesOf("scraper/ladder.ts", `import { assert } from "@/lib/assert.ts";\nexport async function readPage(): Promise<string> { return ""; }`)).toEqual([]);
    expect(breachesOf("tools/scrape.ts", `import { walk } from "@/scraper/walk.ts";\nimport { page } from "@/web/page.ts";`)).toEqual([]);
    // The four words in a comment say nothing, and a word that only contains one is no word of S9's
    expect(breachesOf("web/fold.ts", "// a fold never awaits: no async, no Promise, no .then(\nconst asynchronous = 1;")).toEqual([]);
    expect(breachesOf("web/fold.ts", `import { assert } from "@/lib/assert.ts";`)).toEqual([]);
  });
});
