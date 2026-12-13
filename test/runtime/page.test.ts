import { afterEach, beforeAll, describe, expect, test } from "bun:test";
import { Window } from "happy-dom";
import { encodeLevels, encodeWorldLevels, foldLevelClasses } from "@/src/core/fold-levels.ts";
import { STREAM } from "@/src/ports/console.ts";
import { PublishedFileRefused, type PublishedFileFailure } from "@/src/ports/published-file.ts";
import { initSimulatedPublishedFile, type SimulatedPublishedFile } from "@/src/ports/simulated-published-file.ts";
import { initPage, PageMarkupIncomplete, startPage, type Page } from "@/src/runtime/page.ts";
import { readPublishedWorld } from "@/test/core/published-world.ts";

const BUILT_AT = "2026-12-13T12:00:00.000Z";
const markup = await Bun.file("src/ui/index.html").text();
let published: Map<string, string>;

beforeAll(async () => {
  const brutal = await readPublishedWorld("brutal");
  const perkun = await readPublishedWorld("perkun");
  published = new Map([
    ["manifest.json", await Bun.file("public/manifest.json").text()],
    ["trends.json", await Bun.file("public/trends.json").text()],
    ["levels.json", encodeLevels(BUILT_AT, new Map([["brutal", foldLevelClasses(brutal.levels)], ["perkun", foldLevelClasses(perkun.levels)]]))],
    ["levels/brutal.json", encodeWorldLevels("brutal", BUILT_AT, brutal.levels)],
    ["levels/perkun.json", encodeWorldLevels("perkun", BUILT_AT, perkun.levels)],
  ]);
});

type Harness = {
  window: Window;
  page: Page;
  files: SimulatedPublishedFile;
  frames: (() => void)[];
  address: { hash: string; search: string };
  writes: string[];
  errors: string[];
  flushFrames(): void;
  settle(): Promise<void>;
  changeAddress(hash: string): void;
};

const windows: Window[] = [];
afterEach(async () => {
  for (const window of windows.splice(0)) await window.happyDOM.close();
});

function openPage(hash: string, search = "", overrides: [string, string | PublishedFileFailure][] = [], html = markup): Harness {
  const window = new Window({ url: `http://localhost/${search}${hash}` });
  windows.push(window);
  window.document.write(html.replace(/<script\b[\s\S]*?<\/script>/g, ""));
  const files = initSimulatedPublishedFile(new Map<string, string | PublishedFileFailure>([...published, ...overrides]));
  const frames: (() => void)[] = [];
  const address = { hash, search };
  const writes: string[] = [];
  const errors: string[] = [];
  let onAddressChange = () => {};
  const page = initPage({
    document: window.document as unknown as Document,
    publishedFile: files,
    console: { write: (stream, text) => (stream === STREAM.error ? errors.push(text) : undefined) },
    requestFrame: (onFrame) => frames.push(onFrame),
    readAddress: () => ({ ...address }),
    writeAddress: (written) => {
      writes.push(written);
      address.hash = written;
      address.search = "";
    },
    listenAddress: (listener) => (onAddressChange = listener),
  });
  const harness: Harness = {
    window,
    page,
    files,
    frames,
    address,
    writes,
    errors,
    flushFrames: () => {
      for (const frame of frames.splice(0)) frame();
    },
    settle: async () => {
      await files.release();
      harness.flushFrames();
    },
    changeAddress: (changed) => {
      address.hash = changed;
      onAddressChange();
    },
  };
  return harness;
}

const boardText = (harness: Harness) => harness.window.document.getElementById("board")!.textContent!.trim();
const element = (harness: Harness, selector: string) => harness.window.document.querySelector(selector)!;

describe("a first visit", () => {
  test("waits, then reads the manifest, the trends and levels.json once each, and draws every world", async () => {
    const harness = openPage("");
    expect(startPage(harness.page)).toBeNull();
    harness.flushFrames();
    expect(boardText(harness)).toBe("Ładowanie…");
    await harness.settle();
    expect(boardText(harness)).toBe("Wszystkie światy");
    expect([...harness.files.readsByPath]).toEqual([
      ["manifest.json", 1],
      ["trends.json", 1],
      ["levels.json", 1],
    ]);
    expect(harness.writes).toEqual(["#wszystkie"]);
    expect(harness.errors).toEqual([]);
    expect((element(harness, "#sections") as unknown as HTMLElement).hidden).toBe(true);
    expect([...(element(harness, "#worldSelect") as unknown as HTMLSelectElement).options].map(({ value }) => value)).toEqual(["", ...JSON.parse(published.get("manifest.json")!).worlds.map(({ name }: { name: string }) => name)]);
  });

  test("a query nobody reads is dropped from the address, even when the hash already says it all", async () => {
    const harness = openPage("#wszystkie", "?fbclid=abc");
    startPage(harness.page);
    await harness.settle();
    expect(harness.writes).toEqual(["#wszystkie"]);
  });

  test("a gesture before the manifest is dropped: the address decides, and nothing more is read", async () => {
    const harness = openPage("#swiat/brutal/profesje");
    startPage(harness.page);
    (element(harness, "#tabAllWorlds") as unknown as HTMLElement).click();
    await harness.settle();
    expect(boardText(harness)).toBe("brutal · Profesje");
    expect(harness.files.readsByPath.has("levels.json")).toBe(false);
  });

  test("the world list is written once, so a frame never replaces the option under a hand", async () => {
    const harness = openPage("");
    startPage(harness.page);
    await harness.settle();
    const select = element(harness, "#worldSelect") as unknown as HTMLSelectElement;
    const first = select.options[1];
    (element(harness, '#tabAllWorlds') as unknown as HTMLElement).click();
    harness.flushFrames();
    expect(select.options[1] === first).toBe(true);
  });

  test("however often the view goes stale before a frame, one frame comes", async () => {
    const harness = openPage("");
    startPage(harness.page);
    await harness.files.release();
    expect(harness.frames.length).toBe(1);
  });
});

describe("an address and an old link", () => {
  test("an old link opens its world, and the address is rewritten in the new form", async () => {
    const harness = openPage("", "?world=brutal&maxDays=all");
    startPage(harness.page);
    await harness.settle();
    expect(harness.writes).toEqual(["#swiat/brutal/profesje?dni=wszyscy"]);
    expect(boardText(harness)).toBe("brutal · Profesje");
    expect(harness.files.readsByPath.has("levels.json")).toBe(false);
    expect(harness.files.readsByPath.get("levels/brutal.json")).toBe(1);
    expect((element(harness, "#worldSelect") as unknown as HTMLSelectElement).value).toBe("brutal");
    expect((element(harness, "#sections") as unknown as HTMLElement).hidden).toBe(false);
    expect(element(harness, '[data-section="profesje"]').getAttribute("aria-pressed")).toBe("true");
  });

  test("an address already in the new form with nothing to drop is not written again", async () => {
    const harness = openPage("#swiat/brutal/poziomy");
    startPage(harness.page);
    await harness.settle();
    expect(harness.writes).toEqual([]);
    expect(boardText(harness)).toBe("brutal · Poziomy");
  });
});

describe("an address changed by hand", () => {
  test("is read again, and its world's file read once", async () => {
    const harness = openPage("");
    startPage(harness.page);
    await harness.settle();
    harness.changeAddress("#swiat/perkun/poziomy?dni=7");
    await harness.settle();
    expect(boardText(harness)).toBe("perkun · Poziomy");
    expect(harness.page.view.days).toBe(7);
    expect(harness.files.readsByPath.get("levels/perkun.json")).toBe(1);
    expect(harness.writes).toEqual(["#wszystkie"]);
  });

  test("an old link's retired words are kept to be said", async () => {
    const harness = openPage("", "?world=brutal&udzial=1");
    startPage(harness.page);
    await harness.settle();
    expect(harness.page.dropped).toEqual([{ parameter: "udzial", reason: "retired" }]);
    expect(harness.writes).toEqual(["#swiat/brutal/historia"]);
  });
});

describe("gestures", () => {
  test("a section, another world and back: each world file read once, the address following", async () => {
    const harness = openPage("#swiat/brutal/profesje");
    startPage(harness.page);
    await harness.settle();

    (element(harness, '[data-section="historia"]') as unknown as HTMLElement).click();
    harness.flushFrames();
    expect(boardText(harness)).toBe("brutal · Historia");
    expect(harness.address.hash).toBe("#swiat/brutal/historia");

    const select = element(harness, "#worldSelect") as unknown as HTMLSelectElement;
    select.value = "perkun";
    select.dispatchEvent(new harness.window.Event("change", { bubbles: true }) as unknown as Event);
    harness.flushFrames();
    expect(boardText(harness)).toBe("Ładowanie…");
    await harness.settle();
    expect(boardText(harness)).toBe("perkun · Historia");

    select.value = "brutal";
    select.dispatchEvent(new harness.window.Event("change", { bubbles: true }) as unknown as Event);
    (element(harness, "#tabAllWorlds") as unknown as HTMLElement).click();
    await harness.settle();
    expect(boardText(harness)).toBe("Wszystkie światy");
    expect(harness.address.hash).toBe("#wszystkie");
    expect(harness.files.readsByPath.get("levels/brutal.json")).toBe(1);
    expect(harness.files.readsByPath.get("levels/perkun.json")).toBe(1);
    expect(harness.files.readsByPath.get("levels.json")).toBe(1);
    expect(harness.errors).toEqual([]);
  });
});

describe("what the tabs read and show", () => {
  const choose = (harness: Harness, select: HTMLSelectElement, value: string) => {
    select.value = value;
    select.dispatchEvent(new harness.window.Event("change", { bubbles: true }) as unknown as Event);
  };

  test("the empty choice is every world, and no section stays pressed behind it", async () => {
    const harness = openPage("#swiat/brutal/historia");
    startPage(harness.page);
    await harness.settle();
    choose(harness, element(harness, "#worldSelect") as unknown as HTMLSelectElement, "");
    await harness.settle();
    expect(boardText(harness)).toBe("Wszystkie światy");
    expect([...harness.window.document.querySelectorAll("[aria-pressed=true]")].map((button) => button.id)).toEqual(["tabAllWorlds"]);
  });

  test("a change on another select is not a world chosen", async () => {
    const harness = openPage("");
    startPage(harness.page);
    await harness.settle();
    const other = harness.window.document.createElement("select");
    const option = harness.window.document.createElement("option");
    option.value = "brutal";
    other.appendChild(option);
    harness.window.document.body.appendChild(other);
    choose(harness, other as unknown as HTMLSelectElement, "brutal");
    await harness.settle();
    expect(harness.page.view.tab).toBe("wszystkie");
  });
});

describe("what fails is replaced in place, and said once", () => {
  test("no manifest: the board is undrawn, saying which file and what to do", async () => {
    const harness = openPage("", "", [["manifest.json", new PublishedFileRefused("manifest.json", 503)]]);
    startPage(harness.page);
    await harness.settle();
    expect(boardText(harness)).toBe("Nie udało się wczytać spisu migawek: serwer go nie wydał; spróbuj odświeżyć stronę za chwilę.");
    expect(harness.writes).toEqual([]);
    expect(harness.errors).toEqual(["MargoStat/PublishedFileRefused: HTTP 503 for manifest.json\n"]);
  });

  test("levels.json cut off: every world is undrawn, and a world still opens", async () => {
    const harness = openPage("", "", [["levels.json", published.get("levels.json")!.slice(0, 1000)]]);
    startPage(harness.page);
    await harness.settle();
    expect(boardText(harness)).toBe("Nie udało się wczytać poziomów wszystkich światów: plik jest niepełny albo starszy niż strona; odśwież stronę za chwilę.");
    const select = element(harness, "#worldSelect") as unknown as HTMLSelectElement;
    select.value = "brutal";
    select.dispatchEvent(new harness.window.Event("change", { bubbles: true }) as unknown as Event);
    await harness.settle();
    expect(boardText(harness)).toBe("brutal · Profesje");
    // Back to every world: the failure is drawn again from state, and said once.
    (element(harness, "#tabAllWorlds") as unknown as HTMLElement).click();
    harness.flushFrames();
    expect(boardText(harness)).toStartWith("Nie udało się wczytać poziomów wszystkich światów");
    expect(harness.errors).toEqual(["MargoStat/PublishedFileMalformed: levels.json does not read as its schema\n"]);
    expect(harness.files.readsByPath.get("levels.json")).toBe(1);
  });

  test("a world file holding another world is as wrong as one cut off", async () => {
    const harness = openPage("#swiat/brutal/profesje", "", [["levels/brutal.json", published.get("levels/perkun.json")!]]);
    startPage(harness.page);
    await harness.settle();
    expect(boardText(harness)).toStartWith("Nie udało się wczytać poziomów tego świata");
  });

  test("a gesture that throws is dropped whole and said once, and the page goes on", async () => {
    const harness = openPage("");
    startPage(harness.page);
    await harness.settle();
    const select = element(harness, "#worldSelect") as unknown as HTMLSelectElement;
    const option = harness.window.document.createElement("option");
    option.value = "Not A World";
    select.appendChild(option as unknown as Node);
    for (let attempt = 0; attempt < 2; attempt += 1) {
      select.value = "Not A World";
      select.dispatchEvent(new harness.window.Event("change", { bubbles: true }) as unknown as Event);
      harness.flushFrames();
    }
    expect(harness.page.view.world).toBeNull();
    expect(harness.errors).toEqual(["MargoStat/Caught in the gesture: MargoStat/Assertion: a world's name is safe in a path\n"]);
    select.value = "brutal";
    select.dispatchEvent(new harness.window.Event("change", { bubbles: true }) as unknown as Event);
    await harness.settle();
    expect(boardText(harness)).toBe("brutal · Profesje");
  });

  test("markup without the board stops the page before it reads anything", () => {
    const harness = openPage("", "", [], markup.replace('id="board"', 'id="elsewhere"'));
    const failure = startPage(harness.page);
    expect(failure).toBeInstanceOf(PageMarkupIncomplete);
    expect(harness.files.readsByPath.size).toBe(0);
    expect(harness.errors).toEqual(["MargoStat/PageMarkupIncomplete: the markup has no #board\n"]);
  });
});
