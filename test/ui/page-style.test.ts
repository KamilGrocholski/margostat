import { describe, expect, test } from "bun:test";
import { Glob } from "bun";
import { TRACKED_WORLDS } from "@/src/core/tracked-worlds.ts";

// The Token Rule and the contrast figures of DESIGN.md, held over the stylesheet itself.
const design = await Bun.file("DESIGN.md").text();
const css = await Bun.file("src/ui/page.css").text();
const html = await Bun.file("src/ui/index.html").text();

function readDesignTokens(text: string): Map<string, string> {
  const rows = [...text.matchAll(/^\| `(--[a-z-]+)` \| `([^`]+)` \|/gm)];
  return new Map(rows.map(([, name, value]) => [name!, value!]));
}

function readRootTokens(text: string): Map<string, string> {
  const root = /:root\s*\{([^}]*)\}/.exec(text)?.[1] ?? "";
  const declarations = [...root.matchAll(/(--[a-z-]+):\s*([^;]+);/g)];
  return new Map(declarations.map(([, name, value]) => [name!, value!.trim()]));
}

function stripComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, "");
}

// WCAG 2.2's relative luminance and contrast ratio.
function calculateLuminance(hex: string): number {
  const [red, green, blue] = [1, 3, 5]
    .map((start) => parseInt(hex.slice(start, start + 2), 16) / 255)
    .map((channel) => (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4));
  return 0.2126 * red! + 0.7152 * green! + 0.0722 * blue!;
}

function calculateContrast(first: string, second: string): number {
  const [lighter, darker] = [calculateLuminance(first), calculateLuminance(second)].sort((a, b) => b - a);
  return (lighter! + 0.05) / (darker! + 0.05);
}

const tokens = readRootTokens(css);
const token = (name: string) => tokens.get(name)!;
const SURFACES = ["--surface", "--surface-raised", "--track"];

describe("the stylesheet's tokens", () => {
  test("`:root` holds exactly DESIGN.md's token tables, value for value", () => {
    const designTokens = readDesignTokens(design);
    expect(designTokens.size).toBeGreaterThan(20);
    expect(Object.fromEntries(tokens)).toEqual(Object.fromEntries(designTokens));
  });

  test("no hex, pixel size or radius stands outside `:root` (the Token Rule)", () => {
    const outside = stripComments(css).replace(/:root\s*\{[^}]*\}/, "");
    expect(outside.match(/#[0-9a-fA-F]{3,8}\b|\b\d+(\.\d+)?px\b|\brgba?\(|\bhsla?\(/g)).toBeNull();
    // The guard finds what it looks for: the same scan over `:root` finds the colours.
    expect(stripComments(css).match(/#[0-9a-fA-F]{6}\b/g)?.length).toBeGreaterThan(10);
  });

  test("every `var()` names a token `:root` declares", () => {
    const used = [...css.matchAll(/var\((--[a-z-]+)\)/g)].map(([, name]) => name!);
    expect(used.length).toBeGreaterThan(10);
    expect(used.filter((name) => !tokens.has(name))).toEqual([]);
  });

  test("no TypeScript under src/ui/ spells a colour", async () => {
    const offenders: string[] = [];
    for await (const path of new Glob("src/ui/**/*.ts").scan()) {
      const text = await Bun.file(path).text();
      for (const match of text.matchAll(/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b(?![-\w])/g)) offenders.push(`${path}: ${match[0]}`);
    }
    expect(offenders).toEqual([]);
  });

  test("the one hex the markup may hold, `theme-color`, is `--surface`", () => {
    expect(/<meta name="theme-color" content="([^"]+)"/.exec(html)?.[1]).toBe(token("--surface"));
  });
});

describe("contrast, measured again", () => {
  test.each(SURFACES)("text clears 4.5:1 on %s", (surface) => {
    for (const name of ["--text", "--text-quiet", "--rise", "--fall", "--suspect", "--accent"]) {
      expect(calculateContrast(token(name), token(surface))).toBeGreaterThanOrEqual(4.5);
    }
  });

  test.each(SURFACES)("a control's edge and every profession clear 3:1 on %s", (surface) => {
    for (const name of ["--border-control", "--profession-w", "--profession-m", "--profession-p", "--profession-t", "--profession-b", "--profession-h"]) {
      expect(calculateContrast(token(name), token(surface))).toBeGreaterThanOrEqual(3);
    }
  });

  test.each(SURFACES)("every world's hue clears 3:1 as a line on %s", (surface) => {
    for (const world of TRACKED_WORLDS) {
      expect(calculateContrast(token(`--world-${world}`), token(surface))).toBeGreaterThanOrEqual(3);
    }
  });

  test("the figures DESIGN.md quotes are the ones measured", () => {
    expect(calculateContrast(token("--border"), token("--surface-raised")).toFixed(2)).toBe("1.17");
    expect(calculateContrast(token("--border-control"), token("--track")).toFixed(2)).toBe("3.06");
    expect(calculateContrast(token("--profession-h"), token("--surface-raised")).toFixed(1)).toBe("4.1");
    const lines = ["w", "m", "p", "t", "b", "h"].flatMap((letter) => SURFACES.map((surface) => calculateContrast(token(`--profession-${letter}`), token(surface))));
    expect(Math.min(...lines).toFixed(1)).toBe("3.3");
    const worlds = TRACKED_WORLDS.flatMap((world) => SURFACES.map((surface) => calculateContrast(token(`--world-${world}`), token(surface))));
    expect(Math.min(...worlds).toFixed(2)).toBe("3.55");
    expect(calculateContrast(token("--world-nomada"), token("--track")).toFixed(2)).toBe("3.55");
    // A world's name in its hue on the chart's card, and knocked out of its hue in --surface.
    const names = TRACKED_WORLDS.filter((world) => calculateContrast(token(`--world-${world}`), token("--surface-raised")) < 4.5);
    expect(names).toEqual(["nomada"]);
    expect(calculateContrast(token("--world-nomada"), token("--surface-raised")).toFixed(2)).toBe("3.76");
    const knockedOut = TRACKED_WORLDS.map((world) => calculateContrast(token("--surface"), token(`--world-${world}`)));
    expect(Math.min(...knockedOut).toFixed(2)).toBe("4.07");
  });
});

// A world joins the tracked list with its hue, and a hue never outlives its world.
function readWorldHues(text: string): { tokens: string[]; classes: string[] } {
  return {
    tokens: [...readRootTokens(text).keys()].filter((name) => name.startsWith("--world-")).map((name) => name.slice("--world-".length)),
    classes: [...text.matchAll(/^\.world-([a-z0-9-]+) \{\s*color: var\(--world-([a-z0-9-]+)\);/gm)].filter(([, name, hue]) => name === hue).map(([, name]) => name!),
  };
}

describe("the worlds' hues", () => {
  test("every tracked world has a token and a class giving it, and nothing else does", () => {
    const { tokens, classes } = readWorldHues(css);
    expect(tokens).toEqual([...TRACKED_WORLDS]);
    expect(classes).toEqual([...TRACKED_WORLDS]);
  });

  test("the guard finds a world without its hue, and one hue too many", () => {
    const without = readWorldHues(css.replace(/^  --world-luvia: [^;]+;\n/m, "").replace(/^\.world-luvia \{[^}]*\}\n/m, ""));
    expect(without.tokens).not.toContain("luvia");
    expect(without.classes).not.toContain("luvia");
    const extra = readWorldHues(css.replace(":root {", ":root {\n  --world-stara: #ffffff;"));
    expect(extra.tokens).toContain("stara");
  });
});
