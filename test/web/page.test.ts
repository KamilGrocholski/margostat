import { readdirSync } from "node:fs";
import { afterEach, beforeAll, describe, expect, test } from "bun:test";
import { Window } from "happy-dom";
import { encodeLevels, encodeWorldLevels, foldLevelClasses, type WorldLevels } from "@/shared/fold-levels.ts";
import { STREAM } from "@/lib/ports/console.ts";
import { PublishedFileRefused, type PublishedFileFailure } from "@/web/published-file.ts";
import { initSimulatedPublishedFile, type SimulatedPublishedFile } from "@/web/simulated-published-file.ts";
import { initPage, markStale, PageMarkupIncomplete, startPage, type Page } from "@/web/page.ts";
import { readPublishedWorld } from "@/test/web/published-world.ts";

const BUILT_AT = "2026-12-13T12:00:00.000Z";
// A world's classes and the gzip of its own file, as data:rebuild writes them into levels.json.
const priced = (world: string, levels: WorldLevels) => ({
  ...foldLevelClasses(levels),
  bytes: Bun.gzipSync(new TextEncoder().encode(encodeWorldLevels(world, BUILT_AT, levels))).length,
});
const markup = await Bun.file("web/index.html").text();
let published: Map<string, string>;

beforeAll(async () => {
  const brutal = await readPublishedWorld("brutal");
  const perkun = await readPublishedWorld("perkun");
  published = new Map([
    ["manifest.json", await Bun.file("public/manifest.json").text()],
    ["trends.json", await Bun.file("public/trends.json").text()],
    ["levels.json", encodeLevels(BUILT_AT, new Map([["brutal", priced("brutal", brutal.levels)], ["perkun", priced("perkun", perkun.levels)]]))],
    ["levels/brutal.json", encodeWorldLevels("brutal", BUILT_AT, brutal.levels)],
    ["levels/perkun.json", encodeWorldLevels("perkun", BUILT_AT, perkun.levels)],
  ]);
  // brutal's filter files, which Historia reads for a dni between the presets.
  for (const name of readdirSync("public/worlds/brutal").filter((file) => file.endsWith(".f.json"))) {
    published.set(`worlds/brutal/${name}`, await Bun.file(`public/worlds/brutal/${name}`).text());
  }
});

type Harness = {
  window: Window;
  page: Page;
  files: SimulatedPublishedFile;
  frames: (() => void)[];
  timers: Map<number, { milliseconds: number; onTimer: () => void }>;
  address: { hash: string; search: string };
  writes: string[];
  errors: string[];
  /** Every chart handed to Chart.js, in order, and every one destroyed. */
  charts: { key: string; config: Readonly<Record<string, unknown>> }[];
  destroyed: string[];
  flushFrames(): void;
  /** Fires every timer started, in the order started. */
  fireTimers(): void;
  settle(): Promise<void>;
  changeAddress(hash: string): void;
};

const windows: Window[] = [];
afterEach(async () => {
  for (const window of windows.splice(0)) await window.happyDOM.close();
});

function openPage(
  hash: string,
  search = "",
  overrides: [string, string | PublishedFileFailure][] = [],
  html = markup,
  failingCharts: ReadonlySet<string> = new Set(),
): Harness {
  const window = new Window({ url: `http://localhost/${search}${hash}` });
  windows.push(window);
  window.document.write(html.replace(/<script\b[\s\S]*?<\/script>/g, ""));
  const files = initSimulatedPublishedFile(new Map<string, string | PublishedFileFailure>([...published, ...overrides]));
  const frames: (() => void)[] = [];
  const timers = new Map<number, { milliseconds: number; onTimer: () => void }>();
  let nextTimer = 1;
  const address = { hash, search };
  const writes: string[] = [];
  const errors: string[] = [];
  const charts: { key: string; config: Readonly<Record<string, unknown>> }[] = [];
  const destroyed: string[] = [];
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
    startTimer: (milliseconds, onTimer) => {
      timers.set(nextTimer, { milliseconds, onTimer });
      return nextTimer++;
    },
    stopTimer: (timer) => void timers.delete(timer),
    chart: {
      draw: (canvas, config) => {
        const key = canvas.getAttribute("data-chart")!;
        if (failingCharts.has(key)) throw new Error(`Chart.js refused ${key}`);
        charts.push({ key, config });
        return { destroy: () => void destroyed.push(key) };
      },
    },
  });
  const harness: Harness = {
    window,
    page,
    files,
    frames,
    timers,
    address,
    writes,
    errors,
    charts,
    destroyed,
    flushFrames: () => {
      for (const frame of frames.splice(0)) frame();
    },
    fireTimers: () => {
      for (const [timer, { onTimer }] of [...timers]) {
        timers.delete(timer);
        onTimer();
      }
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
const boardHeading = (harness: Harness) => harness.window.document.querySelector("#boardTitle")?.textContent ?? null;
const element = (harness: Harness, selector: string) => harness.window.document.querySelector(selector)!;

describe("a first visit", () => {
  test("waits, then reads the manifest, the trends and levels.json once each, and draws every world", async () => {
    const harness = openPage("");
    expect(startPage(harness.page)).toBeNull();
    harness.flushFrames();
    expect(boardText(harness)).toBe("Ładowanie…");
    await harness.settle();
    expect(boardHeading(harness)).toBe("Wszystkie światy");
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
    expect(boardHeading(harness)).toBe("Brutal · Profesje");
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

  test("\"Świat\" opens the first world before any was open, and the world last open after", async () => {
    const harness = openPage("");
    startPage(harness.page);
    await harness.settle();
    const worldTab = element(harness, "#tabWorld") as unknown as HTMLElement;
    const first = JSON.parse(published.get("manifest.json")!).worlds[0].name;
    expect(worldTab.getAttribute("aria-pressed")).toBe("false");
    worldTab.click();
    await harness.settle();
    expect(boardHeading(harness)).toBe(`${first.charAt(0).toUpperCase()}${first.slice(1)} · Profesje`);
    expect(worldTab.getAttribute("aria-pressed")).toBe("true");
    expect(element(harness, "#tabAllWorlds").getAttribute("aria-pressed")).toBe("false");
    const select = element(harness, "#worldSelect") as unknown as HTMLSelectElement;
    select.value = "perkun";
    select.dispatchEvent(new harness.window.Event("change", { bubbles: true }) as unknown as Event);
    await harness.settle();
    (element(harness, "#tabAllWorlds") as unknown as HTMLElement).click();
    await harness.settle();
    expect(boardHeading(harness)).toBe("Wszystkie światy");
    expect(select.value).toBe("");
    worldTab.click();
    await harness.settle();
    expect(boardHeading(harness)).toBe("Perkun · Profesje");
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
    expect(boardHeading(harness)).toBe("Brutal · Profesje");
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
    expect(boardHeading(harness)).toBe("Brutal · Poziomy");
  });
});

describe("an address changed by hand", () => {
  test("is read again, and its world's file read once", async () => {
    const harness = openPage("");
    startPage(harness.page);
    await harness.settle();
    harness.changeAddress("#swiat/perkun/poziomy?dni=7");
    await harness.settle();
    expect(boardHeading(harness)).toBe("Perkun · Poziomy");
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
  test("a click is listened for on the body, where WebKit sends one for a tap on a level bar or a world's line", async () => {
    // happy-dom sends a click wherever it is asked to, so this holds the place, not the browser's rule
    const harness = openPage("#swiat/brutal/poziomy?od=60&do=70");
    const heard = (target: { addEventListener: (type: string, ...rest: never[]) => void }) => {
      const types: string[] = [];
      const listen = target.addEventListener.bind(target);
      target.addEventListener = (type: string, ...rest: never[]) => {
        types.push(type);
        listen(type, ...rest);
      };
      return types;
    };
    const onDocument = heard(harness.window.document as never);
    const onBody = heard(harness.window.document.body as never);
    startPage(harness.page);
    await harness.settle();
    expect(onDocument).not.toContain("click");
    expect(onBody).toEqual(["click"]);
    (element(harness, '#board .level-bar[data-level-focus="64"]') as unknown as HTMLElement).click();
    harness.flushFrames();
    expect(element(harness, '#board .level-bar[aria-pressed="true"]').getAttribute("data-level-focus")).toBe("64");
  });

  test("while the next board's file is on the way the board keeps its height and the histogram its place, so nothing jumps", async () => {
    const harness = openPage("#swiat/brutal/profesje");
    startPage(harness.page);
    await harness.settle();
    const board = element(harness, "#board") as unknown as HTMLElement;
    (board as unknown as { getBoundingClientRect: () => DOMRect }).getBoundingClientRect = () => ({ height: 707.4 }) as DOMRect;
    expect(board.style.minHeight).toBe("");

    (element(harness, "#tabAllWorlds") as unknown as HTMLElement).click();
    harness.flushFrames();
    expect(boardText(harness)).toBe("Ładowanie…");
    expect(board.style.minHeight).toBe("707px");
    // The histogram stands empty rather than going, and the note says nothing the board already says
    expect(element(harness, "#levelHistogram").hasAttribute("hidden")).toBe(false);
    expect(element(harness, '#levelHistogram [data-part="bars"]').getAttribute("d")).toBe("");
    expect(element(harness, '#levelHistogram [data-part="selection"]').getAttribute("width")).toBe("0");
    expect((element(harness, "#histogramNote") as unknown as HTMLElement).hidden).toBe(true);

    await harness.settle();
    expect(boardHeading(harness)).toBe("Wszystkie światy");
    expect(board.style.minHeight).toBe("");
    expect(element(harness, '#levelHistogram [data-part="bars"]').getAttribute("d")).toStartWith("M");
    expect(harness.errors).toEqual([]);
  });

  test("a section, another world and back: each world file read once, the address following", async () => {
    const harness = openPage("#swiat/brutal/profesje");
    startPage(harness.page);
    await harness.settle();

    (element(harness, '[data-section="historia"]') as unknown as HTMLElement).click();
    harness.flushFrames();
    expect(boardHeading(harness)).toBe("Brutal · Historia");
    expect(harness.address.hash).toBe("#swiat/brutal/historia");

    const select = element(harness, "#worldSelect") as unknown as HTMLSelectElement;
    select.value = "perkun";
    select.dispatchEvent(new harness.window.Event("change", { bubbles: true }) as unknown as Event);
    harness.flushFrames();
    expect(boardText(harness)).toBe("Ładowanie…");
    await harness.settle();
    expect(boardHeading(harness)).toBe("Perkun · Historia");

    select.value = "brutal";
    select.dispatchEvent(new harness.window.Event("change", { bubbles: true }) as unknown as Event);
    (element(harness, "#tabAllWorlds") as unknown as HTMLElement).click();
    await harness.settle();
    expect(boardHeading(harness)).toBe("Wszystkie światy");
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
    expect(boardHeading(harness)).toBe("Wszystkie światy");
    // The board's own switches stand pressed inside it; the tabs and sections are what this asks of
    const pressed = [...harness.window.document.querySelectorAll("[aria-pressed=true]")].filter((button) => button.closest("#board") === null);
    expect(pressed.map((button) => button.id)).toEqual(["tabAllWorlds"]);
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
    expect(boardHeading(harness)).toBe("Brutal · Profesje");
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
    expect(boardHeading(harness)).toBe("Brutal · Profesje");
  });

  test("markup without the board stops the page before it reads anything", () => {
    const harness = openPage("", "", [], markup.replace('id="board"', 'id="elsewhere"'));
    const failure = startPage(harness.page);
    expect(failure).toBeInstanceOf(PageMarkupIncomplete);
    expect(harness.files.readsByPath.size).toBe(0);
    expect(harness.errors).toEqual(["MargoStat/PageMarkupIncomplete: the markup has no #board\n"]);
  });
});

describe("the sticky bar", () => {
  const input = (harness: Harness, id: string) => element(harness, `#${id}`) as unknown as HTMLInputElement;
  const select = (harness: Harness, id: string) => element(harness, `#${id}`) as unknown as HTMLSelectElement;
  const fire = (harness: Harness, target: Element, type: string) =>
    target.dispatchEvent(new harness.window.Event(type, { bubbles: true }) as unknown as Event);
  const type = (harness: Harness, id: string, text: string) => {
    const field = input(harness, id);
    field.focus();
    field.value = text;
    fire(harness, field, "input");
  };
  const choose = (harness: Harness, id: string, value: string) => {
    select(harness, id).value = value;
    fire(harness, select(harness, id), "change");
  };
  const brutalTop = () => JSON.parse(published.get("levels/brutal.json")!).level.at(-1) as number;
  const openBrutal = async (hash = "#swiat/brutal/poziomy", search = "") => {
    const harness = openPage(hash, search);
    startPage(harness.page);
    await harness.settle();
    return harness;
  };

  test("waits for its board's file, then carries the board's top, its histogram and its days", async () => {
    const harness = openPage("#swiat/brutal/poziomy");
    startPage(harness.page);
    harness.flushFrames();
    expect((element(harness, "#levelPicker") as unknown as HTMLFieldSetElement).disabled).toBe(true);
    await harness.settle();
    const top = brutalTop();
    expect((element(harness, "#levelPicker") as unknown as HTMLFieldSetElement).disabled).toBe(false);
    expect(element(harness, "#levelPicker").getAttribute("data-top")).toBe(`${top}`);
    expect(element(harness, "#rangeTitle").textContent).toBe(`Wszystkie (1–${top})`);
    expect(element(harness, "#levelHistogram").hasAttribute("hidden")).toBe(false);
    expect(element(harness, '#levelHistogram [data-part="bars"]').getAttribute("d")).toStartWith("M");
    expect((element(harness, "#histogramNote") as unknown as HTMLElement).hidden).toBe(true);
    const brutalDays = new Set(JSON.parse(published.get("manifest.json")!).worlds.find(({ name }: { name: string }) => name === "brutal").files.map(({ startedAt }: { startedAt: string }) => startedAt.slice(0, 10)));
    expect(select(harness, "daySelect").options.length).toBe(brutalDays.size);
    expect(select(harness, "daySelect").value).toBe("2026-12-13");
    expect([...harness.window.document.querySelectorAll("#professions [data-profession]")].every((box) => (box as unknown as HTMLInputElement).checked)).toBe(true);
    expect((element(harness, "#droppedLine") as unknown as HTMLElement).hidden).toBe(true);
  });

  test("typing waits for the hand to pause, a frame meanwhile leaves the field alone, and a value that makes no range yet asks nothing", async () => {
    const harness = await openBrutal("#swiat/brutal/poziomy?od=22&do=61");
    type(harness, "levelTo", "8");
    expect(harness.timers.size).toBe(0);
    type(harness, "levelTo", "85");
    expect([...harness.timers.values()].map(({ milliseconds }) => milliseconds)).toEqual([350]);
    markStale(harness.page);
    harness.flushFrames();
    expect(input(harness, "levelTo").value).toBe("85");
    expect(harness.page.view.range).toEqual({ from: 22, to: 61 });
    harness.fireTimers();
    harness.flushFrames();
    expect(harness.page.view.range).toEqual({ from: 22, to: 85 });
    expect(harness.address.hash).toBe("#swiat/brutal/poziomy?od=22&do=85");
    expect(element(harness, "#rangeTitle").textContent).toBe("22–85");
  });

  test("leaving a field takes what it holds, cut to the board; what reads as nothing is drawn back from the view", async () => {
    const harness = await openBrutal("#swiat/brutal/poziomy?od=22&do=61");
    type(harness, "levelTo", "9999");
    fire(harness, input(harness, "levelTo"), "change");
    harness.flushFrames();
    expect(harness.page.view.range).toEqual({ from: 22, to: brutalTop() });
    expect(harness.timers.size).toBe(0);
    type(harness, "levelFrom", "abc");
    fire(harness, input(harness, "levelFrom"), "change");
    harness.flushFrames();
    expect(input(harness, "levelFrom").value).toBe("22");
  });

  test("↑ steps a field by one, and by ten with Shift", async () => {
    const harness = await openBrutal("#swiat/brutal/poziomy?od=22&do=61");
    const key = (shiftKey: boolean) =>
      input(harness, "levelFrom").dispatchEvent(new harness.window.KeyboardEvent("keydown", { key: "ArrowUp", shiftKey, bubbles: true, cancelable: true }) as unknown as Event);
    key(false);
    key(true);
    expect(harness.page.view.range).toEqual({ from: 33, to: 61 });
  });

  test("a named range is chosen by its levels and titled by its name", async () => {
    const harness = await openBrutal();
    // "Wszystkie poziomy" keeps its place with nothing to undo, so it takes none when there is
    expect((element(harness, "#allLevels") as unknown as HTMLButtonElement).disabled).toBe(true);
    expect((element(harness, "#allLevels") as unknown as HTMLElement).hidden).toBe(false);
    choose(harness, "namedRange", "22-61");
    harness.flushFrames();
    expect(harness.page.view.range).toEqual({ from: 22, to: 61 });
    expect(element(harness, "#rangeTitle").textContent).toBe("Mamlambo · 22–61");
    expect(select(harness, "namedRange").value).toBe("22-61");
    expect((element(harness, "#allLevels") as unknown as HTMLButtonElement).disabled).toBe(false);
    (element(harness, "#allLevels") as unknown as HTMLElement).click();
    expect(harness.page.view.range).toBeNull();
  });

  test("a drag paints the range and draws nothing until the hand rests, then asks once, and once more on release", async () => {
    const harness = await openBrutal();
    const top = brutalTop();
    const histogram = element(harness, "#levelHistogram");
    (histogram as unknown as { getBoundingClientRect: () => DOMRect }).getBoundingClientRect = () => ({ left: 0, width: top }) as DOMRect;
    // One unit of width per level: a pointer at x stands on level x + 1.
    const point = (target: Element, kind: string, level: number) =>
      target.dispatchEvent(new harness.window.PointerEvent(kind, { clientX: level - 1, bubbles: true, cancelable: true }) as unknown as Event);
    point(histogram as unknown as Element, "pointerdown", 100);
    point(harness.window.document.body as unknown as Element, "pointermove", 150);
    point(harness.window.document.body as unknown as Element, "pointermove", 200);
    expect(harness.frames.length).toBe(0);
    expect(harness.page.view.range).toBeNull();
    expect([input(harness, "levelFrom").value, input(harness, "levelTo").value, element(harness, "#rangeTitle").textContent]).toEqual(["100", "200", "100–200"]);
    expect(element(harness, '#levelHistogram [data-part="selection"]').getAttribute("x")).not.toBe("0");
    expect([...harness.timers.values()].map(({ milliseconds }) => milliseconds)).toEqual([150]);
    harness.fireTimers();
    expect(harness.page.view.range).toEqual({ from: 100, to: 200 });
    point(harness.window.document.body as unknown as Element, "pointermove", 250);
    point(harness.window.document.body as unknown as Element, "pointerup", 250);
    expect(harness.page.view.range).toEqual({ from: 100, to: 250 });
    expect(harness.timers.size).toBe(0);
    point(harness.window.document.body as unknown as Element, "pointermove", 300);
    expect(harness.page.view.range).toEqual({ from: 100, to: 250 });
  });

  test("a release where the hand rested asks for nothing new, so the board is not drawn twice", async () => {
    const harness = await openBrutal();
    const histogram = element(harness, "#levelHistogram");
    (histogram as unknown as { getBoundingClientRect: () => DOMRect }).getBoundingClientRect = () => ({ left: 0, width: brutalTop() }) as DOMRect;
    const point = (kind: string, level: number) =>
      histogram.dispatchEvent(new harness.window.PointerEvent(kind, { clientX: level - 0.5, bubbles: true }));
    point("pointerdown", 100);
    point("pointermove", 200);
    harness.fireTimers();
    harness.flushFrames();
    point("pointerup", 200);
    expect(harness.frames.length).toBe(0);
    expect(harness.page.view.range).toEqual({ from: 100, to: 200 });
  });

  test("a drag the browser takes for a scroll ends where it was painted, and a release after it asks nothing", async () => {
    const harness = await openBrutal();
    const histogram = element(harness, "#levelHistogram");
    (histogram as unknown as { getBoundingClientRect: () => DOMRect }).getBoundingClientRect = () => ({ left: 0, width: brutalTop() }) as DOMRect;
    const point = (target: Element, kind: string, clientX: number) =>
      target.dispatchEvent(new harness.window.PointerEvent(kind, { clientX, pointerType: "touch", bubbles: true, cancelable: true }) as unknown as Event);
    point(histogram as unknown as Element, "pointerdown", 99.5);
    point(harness.window.document.body as unknown as Element, "pointermove", 199.5);
    // A cancel carries no hand: Chrome sends it at 0, which is level 1
    point(harness.window.document.body as unknown as Element, "pointercancel", 0);
    expect(harness.page.view.range).toEqual({ from: 100, to: 200 });
    expect(harness.timers.size).toBe(0);
    // Before, the drag outlived its cancel, and the next tap anywhere ended it at that tap
    point(harness.window.document.body as unknown as Element, "pointerup", 29.5);
    expect(harness.page.view.range).toEqual({ from: 100, to: 200 });
  });

  test("a second finger neither moves nor ends the first one's drag", async () => {
    const harness = await openBrutal();
    const histogram = element(harness, "#levelHistogram");
    (histogram as unknown as { getBoundingClientRect: () => DOMRect }).getBoundingClientRect = () => ({ left: 0, width: brutalTop() }) as DOMRect;
    const point = (target: Element, kind: string, clientX: number, pointerId: number) =>
      target.dispatchEvent(new harness.window.PointerEvent(kind, { clientX, pointerId, pointerType: "touch", bubbles: true, cancelable: true }) as unknown as Event);
    const body = harness.window.document.body as unknown as Element;
    point(histogram as unknown as Element, "pointerdown", 99.5, 1);
    point(body, "pointermove", 299.5, 2);
    point(body, "pointerup", 299.5, 2);
    expect(harness.page.view.range).toBeNull();
    expect(input(harness, "levelTo").value).toBe("100");
    point(body, "pointermove", 149.5, 1);
    point(body, "pointerup", 149.5, 1);
    expect(harness.page.view.range).toEqual({ from: 100, to: 150 });
  });

  test("a press without a move picks one level", async () => {
    const harness = await openBrutal();
    const histogram = element(harness, "#levelHistogram");
    (histogram as unknown as { getBoundingClientRect: () => DOMRect }).getBoundingClientRect = () => ({ left: 0, width: brutalTop() }) as DOMRect;
    histogram.dispatchEvent(new harness.window.PointerEvent("pointerdown", { clientX: 63, bubbles: true }));
    histogram.dispatchEvent(new harness.window.PointerEvent("pointerup", { clientX: 63, bubbles: true }));
    harness.flushFrames();
    expect(harness.page.view.range).toEqual({ from: 64, to: 64 });
    expect(element(harness, "#rangeTitle").textContent).toBe("Tylko poziom 64");
    expect(input(harness, "levelSingle").value).toBe("64");
  });

  test("the day, the comparison and \"Ostatnio online\" go into the view and the address", async () => {
    const harness = await openBrutal();
    choose(harness, "daySelect", "2026-12-02");
    choose(harness, "baseSelect", "first");
    choose(harness, "daysSelect", "7");
    harness.flushFrames();
    expect(harness.address.hash).toBe("#swiat/brutal/poziomy?dni=7&na=2026-12-02&wobec=first");
    expect(element(harness, "#periodLine").textContent).toBe("Migawka z 2 grudnia 2026 wobec 17 kwietnia 2026.");
    choose(harness, "daySelect", "2026-12-13");
    choose(harness, "daysSelect", "wszyscy");
    harness.flushFrames();
    expect(harness.address.hash).toBe("#swiat/brutal/poziomy?dni=wszyscy&wobec=first");
  });

  test("a typed number of days becomes an option of its own, and the histogram says it cannot count it", async () => {
    const harness = await openBrutal();
    type(harness, "daysTyped", "14");
    fire(harness, input(harness, "daysTyped"), "change");
    harness.flushFrames();
    expect(harness.page.view.days).toBe(14);
    expect(select(harness, "daysSelect").value).toBe("14");
    expect(input(harness, "daysTyped").value).toBe("");
    expect(element(harness, "#levelHistogram").hasAttribute("hidden")).toBe(true);
    expect(element(harness, "#histogramNote").textContent).toStartWith("Wykres poziomów liczy tylko");
  });

  test("the professions: one unticked leaves the address, and the last one cannot be", async () => {
    const harness = await openBrutal();
    const box = (id: number) => element(harness, `[data-profession="${id}"]`) as unknown as HTMLInputElement;
    for (const id of [1, 2, 3, 4, 5]) {
      box(id).checked = false;
      fire(harness, box(id), "change");
    }
    harness.flushFrames();
    expect(harness.address.hash).toBe("#swiat/brutal/poziomy?prof=6");
    box(6).checked = false;
    fire(harness, box(6), "change");
    harness.flushFrames();
    expect(harness.page.view.professions).toEqual([6]);
    expect(box(6).checked).toBe(true);
  });

  test("what an old link asked for and the page dropped is said under the bar", async () => {
    const harness = await openBrutal("", "?world=brutal&udzial=1&minHonor=5");
    expect((element(harness, "#droppedLine") as unknown as HTMLElement).hidden).toBe(false);
    expect(element(harness, "#droppedLine").textContent).toBe("Ten link zawierał coś, czego strona już nie ma: udział procentowy, filtr honoru.");
  });

  test("levels.json that does not arrive leaves every world's level picker waiting, and says why", async () => {
    const harness = openPage("", "", [["levels.json", new PublishedFileRefused("levels.json", 503)]]);
    startPage(harness.page);
    await harness.settle();
    expect((element(harness, "#levelPicker") as unknown as HTMLFieldSetElement).disabled).toBe(true);
    expect(element(harness, "#histogramNote").textContent).toBe("Nie udało się wczytać poziomów.");
    expect(harness.errors).toEqual(["MargoStat/PublishedFileRefused: HTTP 503 for levels.json\n"]);
  });
});

describe("every world's board", () => {
  // The worlds of the test's levels.json, as trends.json counts them: seen within 30 days is the first three buckets.
  const trendCount = (world: string, fromEnd: number) => {
    const trend = JSON.parse(published.get("trends.json")!).worlds[world];
    const snapshot = trend.id.length - fromEnd;
    return [0, 1, 2].reduce((sum: number, bucket: number) => sum + trend.act[bucket][snapshot], 0);
  };
  const rowCells = (harness: Harness) =>
    [...harness.window.document.querySelectorAll("#board table.ranking tbody tr")].map((row) =>
      [...row.querySelectorAll("td:not(.growth)")].map((cell) => cell.textContent!.replace(/\u00a0/g, " ")),
    );
  // The price of both world files, measured over the files the page is handed.
  const bothFilesPrice = () =>
    `~${Math.ceil(["levels/brutal.json", "levels/perkun.json"].reduce((sum, path) => sum + Bun.gzipSync(new TextEncoder().encode(published.get(path)!)).length, 0) / 1024)} KB`;
  const professionNames = (harness: Harness) => [...harness.window.document.querySelectorAll('#board [data-profession-ranking="size"] .profession-bar > span:first-child')].map((name) => name.textContent!.trim());

  test("ranks each world by its change per week, with counts trends.json agrees with, and reads no world's file", async () => {
    const harness = openPage("#wszystkie");
    startPage(harness.page);
    await harness.settle();
    const rows = rowCells(harness);
    expect(rows.map(([world]) => world)).toEqual(["Brutal", "Perkun"]);
    expect(rows.map(([, count]) => Number(count))).toEqual([trendCount("brutal", 1), trendCount("perkun", 1)]);
    const change = trendCount("perkun", 1) - trendCount("perkun", 2);
    expect(rows[1]![2]).toBe(`${change < 0 ? "▼ −" : "▲ +"}${Math.abs(change)}`);
    expect(rows[1]![4]).toBe("02.12 → 13.12");
    expect(professionNames(harness)).toHaveLength(6);
    expect(harness.window.document.querySelectorAll("#board .index-chart .index-visible")).toHaveLength(2);
    expect([...harness.files.readsByPath.keys()].filter((path) => path.startsWith("levels/"))).toEqual([]);
  });

  test("a click on a row or a line puts its world on the chart, a second takes it off, and the address stays", async () => {
    const harness = openPage("#wszystkie");
    startPage(harness.page);
    await harness.settle();
    const document = harness.window.document;
    // An SVG element has no click(): the event is sent as the browser sends it
    const click = (selector: string) => element(harness, selector).dispatchEvent(new harness.window.MouseEvent("click", { bubbles: true }));
    const lineClasses = () => [...document.querySelectorAll("#board .index-line")].map((line) => `${line.getAttribute("data-world-pick")}|${line.getAttribute("class")!.split(/\s+/).filter(Boolean).join(" ")}`);
    expect(lineClasses().sort()).toEqual(["brutal|index-line world-brutal", "perkun|index-line world-perkun"]);
    click('#board tr[data-world-pick="perkun"] .world-name');
    await harness.settle();
    expect(lineClasses()).toEqual(["brutal|index-line index-line-off", "perkun|index-line index-line-picked world-perkun"]);
    expect(element(harness, '#board tr[data-world-pick="perkun"]').getAttribute("aria-selected")).toBe("true");
    expect(harness.address.hash).toBe("#wszystkie");
    // A line's text at its end is the line too
    click('#board .index-line[data-world-pick="brutal"] text');
    await harness.settle();
    expect(lineClasses().filter((line) => line.includes("index-line-picked"))).toHaveLength(2);
    click('#board .index-line[data-world-pick="perkun"] .index-hit');
    await harness.settle();
    expect(lineClasses()).toEqual(["perkun|index-line index-line-off", "brutal|index-line index-line-picked world-brutal"]);
    click("#board [data-world-clear]");
    await harness.settle();
    expect(lineClasses().sort()).toEqual(["brutal|index-line world-brutal", "perkun|index-line world-perkun"]);
    expect(document.querySelector("#board [data-world-clear]")).toBeNull();
    expect(harness.errors).toEqual([]);
  });

  test("a switch orders the worlds by size, by growth per week or in players, the professions stand in all three at once, and the address stays", async () => {
    const harness = openPage("#wszystkie");
    startPage(harness.page);
    await harness.settle();
    const document = harness.window.document;
    const worlds = () => rowCells(harness).map(([world]) => world);
    const counts = () => rowCells(harness).map(([, count]) => Number(count));
    const pressed = () => [...document.querySelectorAll('#board [data-ranking-order][aria-pressed="true"]')].map((button) => button.getAttribute("data-ranking-order"));
    const rankings = () => [...document.querySelectorAll("#board [data-profession-ranking]")].map((ranking) => `${ranking.getAttribute("data-profession-ranking")}|${ranking.querySelectorAll(".profession-bar").length}`);
    expect(pressed()).toEqual(["percent"]);
    expect(rankings()).toEqual(["size|6", "percent|6", "count|6"]);
    (element(harness, '#board [data-ranking-order="size"]') as unknown as HTMLElement).click();
    await harness.settle();
    expect(pressed()).toEqual(["size"]);
    expect(counts()).toEqual(counts().toSorted((left, right) => right - left));
    expect(worlds()).toEqual(trendCount("brutal", 1) > trendCount("perkun", 1) ? ["Brutal", "Perkun"] : ["Perkun", "Brutal"]);
    expect(rankings()).toEqual(["size|6", "percent|6", "count|6"]);
    expect(harness.address.hash).toBe("#wszystkie");
    expect(harness.errors).toEqual([]);
  });

  test("a narrowed range keeps levels.json's table, and its professions wait for every world's file, read once each", async () => {
    const harness = openPage("#wszystkie?od=20&do=60");
    startPage(harness.page);
    await harness.files.releaseRound();
    await harness.files.releaseRound();
    harness.flushFrames();
    // The world files were asked for once levels.json named its worlds, and have not answered yet.
    expect(rowCells(harness).map(([world]) => world).sort()).toEqual(["Brutal", "Perkun"]);
    expect(boardText(harness)).toContain(`Wczytywanie poziomów każdego świata, żeby podzielić je na profesje: 0 z 2, zostało ${bothFilesPrice()}.`);
    await harness.settle();
    expect(boardText(harness)).not.toContain("Wczytywanie");
    expect(professionNames(harness)).toHaveLength(6);
    expect(harness.files.readsByPath.get("levels/brutal.json")).toBe(1);
    expect(harness.files.readsByPath.get("levels/perkun.json")).toBe(1);
    expect(harness.errors).toEqual([]);
  });

  test("narrowed professions count nothing until every world's file is in, then count only those kept", async () => {
    const harness = openPage("#wszystkie?prof=2");
    startPage(harness.page);
    await harness.files.releaseRound();
    await harness.files.releaseRound();
    harness.flushFrames();
    expect(harness.window.document.querySelectorAll("#board table")).toHaveLength(0);
    expect(boardText(harness)).toContain(`0 z 2, zostało ${bothFilesPrice()}.`);
    await harness.settle();
    const brutal = JSON.parse(published.get("levels/brutal.json")!);
    const last = brutal.id.length - 1;
    // Mag is the second profession; seen within 30 days is the first three classes, summed over every level.
    const mages = [0, 1, 2].reduce((sum: number, activity: number) => sum + brutal.byProfessionClass[1][activity].reduce((levels: number, series: number[]) => levels + series[last]!, 0), 0);
    expect(rowCells(harness).find(([world]) => world === "Brutal")![1]).toBe(`${mages}`);
    expect(professionNames(harness)).toEqual(["Mag"]);
    expect(boardHeading(harness)).toBe("Wszystkie światy");
    expect(boardText(harness)).toContain("Gracze online ≤ 30 dni, Mag");
  });

  test("a world file that fails under narrowed professions leaves that world out, named", async () => {
    const harness = openPage("#wszystkie?prof=2", "", [["levels/perkun.json", new PublishedFileRefused("levels/perkun.json", 404)]]);
    startPage(harness.page);
    await harness.settle();
    expect(rowCells(harness)).toEqual([[...rowCells(harness)[0]!], ["Perkun", "nie udało się wczytać jego poziomów"]]);
    expect(rowCells(harness)[0]![0]).toBe("Brutal");
    expect(harness.errors).toEqual(["MargoStat/PublishedFileRefused: HTTP 404 for levels/perkun.json\n"]);
  });

  test("a number of days between the presets is said, not counted", async () => {
    const harness = openPage("#wszystkie?dni=14");
    startPage(harness.page);
    await harness.settle();
    expect(boardText(harness)).toContain("„Wszystkie światy” liczą tylko graczy online dziś, ≤ 7 dni, ≤ 30 dni albo wszystkich");
    expect(harness.window.document.querySelectorAll("#board table")).toHaveLength(0);
  });
});

describe("a world's professions", () => {
  // A profession's name and its count, read off its bar.
  const rowCells = (harness: Harness) =>
    [...harness.window.document.querySelectorAll('#board [data-profession-ranking="size"] .profession-bar')].map((row) => [
      row.firstElementChild!.textContent!.trim(),
      row.querySelector(".number")!.textContent!.replace(/ /g, " ").split(" · ")[0]!,
    ]);

  test("are counted from the world's own file alone, and trends.json agrees with their sum", async () => {
    const harness = openPage("#swiat/brutal/profesje");
    startPage(harness.page);
    await harness.settle();
    const rows = rowCells(harness);
    expect(rows.map(([name]) => name).sort()).toEqual(["Łowca", "Mag", "Paladyn", "Tancerz ostrzy", "Tropiciel", "Wojownik"].sort());
    // Seen within 30 days is the first three buckets; trends.json's newest snapshot of brutal.
    const trend = JSON.parse(published.get("trends.json")!).worlds.brutal;
    const last = trend.id.length - 1;
    const counted = [0, 1, 2].reduce((sum: number, bucket: number) => sum + trend.act[bucket][last], 0);
    expect(rows.reduce((sum, [, count]) => sum + Number(count!.replace(/ /g, "")), 0)).toBe(counted);
    expect(boardText(harness)).toContain(`razem ${counted >= 10_000 ? String(counted).replace(/\B(?=(\d{3})+$)/g, " ") : counted}`);
    expect(harness.window.document.querySelectorAll("#board .share-chart polyline")).toHaveLength(6);
    expect([...harness.files.readsByPath.keys()]).toEqual(["manifest.json", "trends.json", "levels/brutal.json"]);
    expect(harness.errors).toEqual([]);
  });

  test("narrowed professions draw only those kept, and the heading names them", async () => {
    const harness = openPage("#swiat/brutal/profesje?prof=2,5");
    startPage(harness.page);
    await harness.settle();
    expect(rowCells(harness).map(([name]) => name).sort()).toEqual(["Mag", "Tancerz ostrzy"]);
    expect(harness.window.document.querySelectorAll("#board .share-chart polyline")).toHaveLength(2);
    expect(element(harness, "#boardLine").textContent).toContain("Gracze online ≤ 30 dni, Mag, Tancerz ostrzy");
  });

  test("a number of days between the presets is said, not counted", async () => {
    const harness = openPage("#swiat/brutal/profesje?dni=14");
    startPage(harness.page);
    await harness.settle();
    expect(boardHeading(harness)).toBe("Brutal · Profesje");
    expect(boardText(harness)).toContain("Profesje świata liczą tylko graczy online dziś, ≤ 7 dni, ≤ 30 dni albo wszystkich");
    expect(harness.window.document.querySelectorAll("#board table")).toHaveLength(0);
  });
});

describe("a world's levels", () => {
  const click = (harness: Harness, selector: string) => (element(harness, selector) as unknown as HTMLElement).click();

  test("are counted from the world's own file alone, and trends.json agrees with the range", async () => {
    const harness = openPage("#swiat/brutal/poziomy");
    startPage(harness.page);
    await harness.settle();
    expect(boardHeading(harness)).toBe("Brutal · Poziomy");
    const trend = JSON.parse(published.get("trends.json")!).worlds.brutal;
    const last = trend.id.length - 1;
    const counted = [0, 1, 2].reduce((sum: number, bucket: number) => sum + trend.act[bucket][last], 0);
    const inRange = Number(element(harness, "#board .summary strong").textContent!.replace(/ /g, ""));
    expect(inRange).toBe(counted);
    expect(harness.window.document.querySelectorAll("#board .level-bar").length).toBeGreaterThan(100);
    expect([...harness.files.readsByPath.keys()]).toEqual(["manifest.json", "trends.json", "levels/brutal.json"]);
    expect(harness.errors).toEqual([]);
  });

  test("a named range pressed sets the range of the whole page, and the address says it", async () => {
    const harness = openPage("#swiat/brutal/poziomy");
    startPage(harness.page);
    await harness.settle();
    click(harness, '#board .chip[data-range-from="22"][data-range-to="61"]');
    await harness.settle();
    expect(harness.address.hash).toBe("#swiat/brutal/poziomy?od=22&do=61");
    expect(element(harness, '#board .chip[data-range-from="22"]').getAttribute("aria-pressed")).toBe("true");
    expect(harness.window.document.querySelectorAll("#board .level-bar")).toHaveLength(40);
    expect((element(harness, "#levelFrom") as unknown as HTMLInputElement).value).toBe("22");
  });

  test("an open range runs to the board's top", async () => {
    const harness = openPage("#swiat/brutal/poziomy");
    startPage(harness.page);
    await harness.settle();
    const top = element(harness, "#levelPicker").getAttribute("data-top")!;
    click(harness, '#board .chip[data-range-from="287"]');
    await harness.settle();
    expect(harness.address.hash).toBe(`#swiat/brutal/poziomy?od=287&do=${top}`);
  });

  test("a level pressed shows its professions, and pressed again lets go", async () => {
    const harness = openPage("#swiat/brutal/poziomy?od=60&do=70");
    startPage(harness.page);
    await harness.settle();
    click(harness, '#board .level-bar[data-level-focus="64"]');
    await harness.settle();
    expect(boardText(harness)).toContain("Profesje: poziom 64");
    expect(harness.address.hash).toBe("#swiat/brutal/poziomy?od=60&do=70");
    click(harness, '#board .level-bar[data-level-focus="64"]');
    await harness.settle();
    expect(boardText(harness)).toContain("Profesje: przedział 60–70");
  });

  test("Otchłań's level, typed and left, is cut to its minimum, and its chip sets the range", async () => {
    const harness = openPage("#swiat/brutal/poziomy");
    startPage(harness.page);
    await harness.settle();
    const field = element(harness, "#board input[data-abyss]") as unknown as HTMLInputElement;
    field.value = "12";
    field.dispatchEvent(new harness.window.Event("input", { bubbles: true }) as unknown as Event);
    expect(harness.timers.size).toBe(0);
    field.dispatchEvent(new harness.window.Event("change", { bubbles: true }) as unknown as Event);
    await harness.settle();
    expect((element(harness, "#board input[data-abyss]") as unknown as HTMLInputElement).value).toBe("40");
    click(harness, "#board [data-abyss-range]");
    await harness.settle();
    expect(harness.address.hash).toBe("#swiat/brutal/poziomy?od=40&do=45");
    expect(harness.errors).toEqual([]);
  });
});

describe("a world's history", () => {
  const brutalTrend = () => JSON.parse(published.get("trends.json")!).worlds.brutal as { id: string[]; total: number[]; bytes: number };
  const filterPaths = () => brutalTrend().id.map((id) => `worlds/brutal/${id}.f.json`);
  const chartKeys = (harness: Harness) => harness.charts.map(({ key }) => key);
  const populationData = (harness: Harness) => {
    const config = harness.charts.findLast(({ key }) => key === "population")!.config as { data: { datasets: { data: { y: number }[] }[] } };
    return config.data.datasets[0]!.data.map(({ y }) => y);
  };

  test("everyone unfiltered is trends.json as it stands, drawn in three charts, and no filter file is read", async () => {
    const harness = openPage("#swiat/brutal/historia?dni=wszyscy");
    startPage(harness.page);
    await harness.settle();
    expect(boardHeading(harness)).toBe("Brutal · Historia");
    expect(chartKeys(harness)).toEqual(["population", "active", "professions"]);
    expect(populationData(harness)).toEqual(brutalTrend().total);
    expect(harness.window.document.querySelectorAll("#board tbody tr")).toHaveLength(brutalTrend().id.length);
    expect([...harness.files.readsByPath.keys()].some((path) => path.endsWith(".f.json"))).toBe(false);
    expect(harness.errors).toEqual([]);
  });

  test("a preset is read out of the world file, and the charts drawn before are destroyed before the next frame draws", async () => {
    const harness = openPage("#swiat/brutal/historia");
    startPage(harness.page);
    await harness.settle();
    expect(chartKeys(harness)).toEqual(["population", "active", "professions"]);
    const title = (harness.charts[0]!.config as { options: { plugins: { title: { text: string } } } }).options.plugins.title.text;
    expect(title).toBe("Pasujących filtrowi w czasie");
    markStale(harness.page);
    harness.flushFrames();
    expect(harness.destroyed).toEqual(["population", "active", "professions"]);
    expect(harness.charts).toHaveLength(6);
    expect([...harness.files.readsByPath.keys()].some((path) => path.endsWith(".f.json"))).toBe(false);
  });

  test("a dni between the presets reads every filter file once, its price said while they are on their way", async () => {
    const harness = openPage("#swiat/brutal/historia?dni=14");
    startPage(harness.page);
    // The manifest and trends.json in: the filter files they name are asked for and still on their way.
    await harness.files.releaseRound();
    harness.flushFrames();
    const paths = filterPaths();
    expect(paths.every((path) => harness.files.readsByPath.get(path) === 1)).toBe(true);
    const waiting = element(harness, "#board [data-history-status]").textContent!.replace(/ /g, " ");
    expect(waiting).toContain(`wczytano 0 z ${paths.length}, w drodze ${paths.length} za ~`);
    await harness.settle();
    expect(element(harness, "#board [data-history-status]").textContent).toBe(`Ta liczba dni czyta każdą migawkę świata osobno: wczytano ${paths.length} z ${paths.length}.`);
    expect(populationData(harness)).toHaveLength(paths.length);
    // Another dni between the presets reads nothing again (U12).
    harness.changeAddress("#swiat/brutal/historia?dni=13");
    await harness.settle();
    expect(paths.every((path) => harness.files.readsByPath.get(path) === 1)).toBe(true);
    expect(harness.errors).toEqual([]);
  });

  test("a filter file that failed is a hole in the history, said once", async () => {
    const failed = filterPaths()[2]!;
    const harness = openPage("#swiat/brutal/historia?dni=14", "", [[failed, new PublishedFileRefused(failed, 500)]]);
    startPage(harness.page);
    await harness.settle();
    expect(populationData(harness)).toHaveLength(filterPaths().length - 1);
    expect(boardText(harness)).toContain("1 nie udało się wczytać: w tych miejscach wykres ma dziurę.");
    markStale(harness.page);
    harness.flushFrames();
    expect(harness.errors).toHaveLength(1);
    expect(harness.errors[0]).toContain(failed);
  });

  test("a threshold pressed is the address's, and one the filter makes say nothing is not offered", async () => {
    const harness = openPage("#swiat/brutal/historia");
    startPage(harness.page);
    await harness.settle();
    (element(harness, '#board [data-threshold="24h"]') as unknown as HTMLElement).click();
    await harness.settle();
    expect(harness.address.hash).toBe("#swiat/brutal/historia?prog=24h");
    expect(element(harness, '#board [data-threshold="24h"]').getAttribute("aria-pressed")).toBe("true");
    harness.changeAddress("#swiat/brutal/historia?dni=7&prog=30d");
    await harness.settle();
    expect([...harness.window.document.querySelectorAll("#board [data-threshold]")].map((button) => button.getAttribute("data-threshold"))).toEqual(["24h"]);
  });

  test("a chart Chart.js refuses is undrawn in its place, and the others drawn", async () => {
    const harness = openPage("#swiat/brutal/historia", "", [], markup, new Set(["active"]));
    startPage(harness.page);
    await harness.settle();
    expect(chartKeys(harness)).toEqual(["population", "professions"]);
    expect(harness.window.document.querySelectorAll("#board canvas")).toHaveLength(2);
    expect(boardText(harness)).toContain("Nie udało się narysować tego wykresu. Reszta działa.");
    expect(harness.errors).toHaveLength(1);
    expect(harness.errors[0]).toContain("Chart.js refused active");
  });

  test("trends.json failed undraws Historia, and Profesje, which reads the world file, is drawn", async () => {
    const harness = openPage("#swiat/brutal/historia", "", [["trends.json", new PublishedFileRefused("trends.json", 500)]]);
    startPage(harness.page);
    await harness.settle();
    expect(boardText(harness)).toContain("Nie udało się wczytać historii światów");
    expect(harness.charts).toEqual([]);
    (element(harness, '[data-section="profesje"]') as unknown as HTMLElement).click();
    await harness.settle();
    expect(harness.window.document.querySelectorAll('#board [data-profession-ranking="size"] .profession-bar')).toHaveLength(6);
  });
});

describe("tooltips, marks and the author's links", () => {
  const hover = (harness: Harness, target: { dispatchEvent(event: never): unknown }, clientX = 0, clientY = 10) =>
    target.dispatchEvent(new harness.window.PointerEvent("pointermove", { clientX, clientY, bubbles: true }) as never);
  const tooltip = (harness: Harness) => element(harness, "#tooltip") as unknown as HTMLElement;

  test("a bar of Poziomy hovered writes its tooltip, and nothing else hovered hides it, with no frame asked for", async () => {
    const harness = openPage("#swiat/brutal/poziomy?od=60&do=70");
    startPage(harness.page);
    await harness.settle();
    const bar = element(harness, '#board .level-bar[data-level-focus="64"]');
    hover(harness, bar);
    expect(tooltip(harness).hidden).toBe(false);
    expect(tooltip(harness).querySelector("strong")!.textContent).toBe("Poziom 64");
    expect(tooltip(harness).textContent).toContain("Razem:");
    expect(harness.frames).toHaveLength(0);
    hover(harness, element(harness, "#boardTitle"));
    expect(tooltip(harness).hidden).toBe(true);
    expect(harness.frames).toHaveLength(0);
  });

  test("a touch sends no hover: a bar of Poziomy pressed pins its tooltip past the lift, and a press elsewhere takes it away", async () => {
    const harness = openPage("#swiat/brutal/poziomy?od=60&do=70");
    startPage(harness.page);
    await harness.settle();
    const touch = (target: { dispatchEvent(event: never): unknown }, kind: string) =>
      target.dispatchEvent(new harness.window.PointerEvent(kind, { clientX: 0, clientY: 10, pointerId: 1, pointerType: "touch", bubbles: true }) as never);
    const bar = element(harness, '#board .level-bar[data-level-focus="64"]');
    // A browser captures a touch to what it pressed before the press is sent (Pointer Events, implicit capture)
    bar.setPointerCapture(1);
    touch(bar, "pointerdown");
    expect(tooltip(harness).hidden).toBe(false);
    expect(tooltip(harness).querySelector("strong")!.textContent).toBe("Poziom 64");
    // Let go, so a finger dragged along the bars names each one it crosses
    expect(bar.hasPointerCapture(1)).toBe(false);
    touch(element(harness, '#board .level-bar[data-level-focus="66"]'), "pointermove");
    expect(tooltip(harness).querySelector("strong")!.textContent).toBe("Poziom 66");
    touch(bar, "pointerup");
    expect(tooltip(harness).hidden).toBe(false);
    touch(element(harness, "#boardTitle"), "pointerdown");
    expect(tooltip(harness).hidden).toBe(true);
    expect(harness.frames).toHaveLength(0);
  });

  test("a touch the browser takes for a scroll takes the tooltip, the guide and the lit world with it", async () => {
    const harness = openPage("#wszystkie");
    startPage(harness.page);
    await harness.settle();
    const document = harness.window.document;
    const chart = element(harness, "#board .index-chart");
    (chart as unknown as { getBoundingClientRect: () => DOMRect }).getBoundingClientRect = () => ({ left: 0, width: 1000 }) as DOMRect;
    const xs = chart.getAttribute("data-round-xs")!.split(",").map(Number);
    const touch = (target: { dispatchEvent(event: never): unknown }, kind: string, clientX: number) =>
      target.dispatchEvent(new harness.window.PointerEvent(kind, { clientX, clientY: 10, pointerType: "touch", bubbles: true }) as never);
    touch(element(harness, '#board .index-line[data-world-pick="perkun"] .index-hit'), "pointerdown", xs.at(-1)! - 3);
    expect(tooltip(harness).hidden).toBe(false);
    expect(chart.getAttribute("data-hovered")).toBe("perkun");
    expect(element(harness, "#board [data-index-guide]").getAttribute("visibility")).toBe("visible");
    // A cancel is sent at the element the touch began on, and its x is not the hand's
    touch(element(harness, '#board .index-line[data-world-pick="perkun"] .index-hit'), "pointercancel", 0);
    expect(tooltip(harness).hidden).toBe(true);
    expect(chart.getAttribute("data-hovered")).toBe("");
    expect(document.querySelectorAll("#board .is-hovered")).toHaveLength(0);
    expect(element(harness, "#board [data-index-guide]").getAttribute("visibility")).toBe("hidden");
    expect(harness.frames).toHaveLength(0);
  });

  test("the histogram hovered tells the level under the hand and its count", async () => {
    const harness = openPage("#swiat/brutal/poziomy");
    startPage(harness.page);
    await harness.settle();
    const histogram = element(harness, "#levelHistogram");
    const counts = histogram.getAttribute("data-counts")!.split(",").map(Number);
    (histogram as unknown as { getBoundingClientRect: () => DOMRect }).getBoundingClientRect = () => ({ left: 0, width: counts.length }) as DOMRect;
    hover(harness, histogram, 63.5);
    expect(tooltip(harness).querySelector("strong")!.textContent).toBe("Poziom 64");
    expect(tooltip(harness).textContent!.replace(/ /g, " ")).toContain(`${counts[63]!.toLocaleString("pl-PL").replace(/ /g, " ")}`);
    expect(harness.frames).toHaveLength(0);
  });

  test("over the bar's histogram the tooltip stays beside the hand, and over the board below the bar", async () => {
    const harness = openPage("#swiat/brutal/poziomy");
    startPage(harness.page);
    await harness.settle();
    // The bar ends at 300 px and the histogram stands inside it. A tooltip 500 px tall in a window
    // 768 px high would rise to 260 px to stay inside it.
    expect(harness.window.innerHeight).toBe(768);
    (element(harness, "#bar") as unknown as { getBoundingClientRect: () => DOMRect }).getBoundingClientRect = () => ({ bottom: 300 }) as DOMRect;
    (tooltip(harness) as unknown as { getBoundingClientRect: () => DOMRect }).getBoundingClientRect = () => ({ width: 200, height: 500 }) as DOMRect;
    const histogram = element(harness, "#levelHistogram");
    (histogram as unknown as { getBoundingClientRect: () => DOMRect }).getBoundingClientRect = () => ({ left: 0, width: 100 }) as DOMRect;
    hover(harness, histogram, 50, 100);
    expect(tooltip(harness).hidden).toBe(false);
    // 12 px under the hand, not 8 px under the bar
    expect(tooltip(harness).style.top).toBe("112px");
    // Over the board, at 310 px, it would rise to 260 px: the bar stops it at 308 px
    hover(harness, element(harness, '#board .level-bar[data-level-focus="64"]'), 50, 310);
    expect(tooltip(harness).style.top).toBe("308px");
  });

  test("a world's row hovered lights its line and name on the chart and steps the rest back; anything else puts them back, with no frame", async () => {
    const harness = openPage("#wszystkie");
    startPage(harness.page);
    await harness.settle();
    const document = harness.window.document;
    const lit = () => [...document.querySelectorAll("#board .is-hovered")].map((node) => `${node.tagName.toLowerCase()}|${node.getAttribute("data-world-pick")}`);
    hover(harness, element(harness, '#board tr[data-world-pick="perkun"] td.number'));
    expect(element(harness, "#board .index-chart").getAttribute("data-hovered")).toBe("perkun");
    expect(lit()).toEqual(["tr|perkun", "g|perkun"]);
    // A line hovered lights its own row the same way
    hover(harness, element(harness, '#board .index-line[data-world-pick="brutal"] .index-leader'));
    expect(lit()).toEqual(["tr|brutal", "g|brutal"]);
    hover(harness, element(harness, "#boardTitle"));
    expect(element(harness, "#board .index-chart").getAttribute("data-hovered")).toBe("");
    expect(lit()).toEqual([]);
    expect(harness.frames).toHaveLength(0);
  });

  test("the index chart hovered tells the round nearest the hand with the world under it marked, and a dashed guide stands at it", async () => {
    const harness = openPage("#wszystkie");
    startPage(harness.page);
    await harness.settle();
    const chart = element(harness, "#board .index-chart");
    // One pixel per unit of the viewBox, so the hand's x is the chart's
    (chart as unknown as { getBoundingClientRect: () => DOMRect }).getBoundingClientRect = () => ({ left: 0, width: 1000 }) as DOMRect;
    const xs = chart.getAttribute("data-round-xs")!.split(",").map(Number);
    expect(xs.length).toBeGreaterThan(1);
    const guide = element(harness, "#board [data-index-guide]");
    expect(guide.getAttribute("visibility")).toBe("hidden");

    hover(harness, element(harness, '#board .index-line[data-world-pick="perkun"] .index-hit'), xs.at(-1)! - 3);
    expect(tooltip(harness).hidden).toBe(false);
    expect(tooltip(harness).querySelector("strong")!.textContent).toBe(element(harness, `#board [data-index-round="${xs.length - 1}"] strong`).textContent);
    expect([...tooltip(harness).querySelectorAll("[data-tip-world]")].map((tipRow) => `${tipRow.getAttribute("data-tip-world")}|${tipRow.classList.contains("is-hovered")}`).sort()).toEqual(["brutal|false", "perkun|true"]);
    expect([guide.getAttribute("x1"), guide.getAttribute("x2"), guide.getAttribute("visibility")]).toEqual([String(xs.at(-1)), String(xs.at(-1)), "visible"]);

    // The first round, nearer the hand than the second
    hover(harness, chart, xs[0]! + 1);
    expect(tooltip(harness).querySelector("strong")!.textContent).toBe(element(harness, '#board [data-index-round="0"] strong').textContent);
    expect(tooltip(harness).querySelector(".is-hovered")).toBeNull();

    // Over the names right of the plot there is no round, and off the chart no guide
    hover(harness, chart, 900);
    expect(tooltip(harness).hidden).toBe(true);
    expect(guide.getAttribute("visibility")).toBe("hidden");
    hover(harness, chart, xs[0]! + 1);
    hover(harness, element(harness, "#boardTitle"));
    expect(guide.getAttribute("visibility")).toBe("hidden");
    expect(harness.frames).toHaveLength(0);
  });

  test("the Elity II are marked under the histogram's axis", async () => {
    const harness = openPage("#swiat/brutal/poziomy");
    startPage(harness.page);
    await harness.settle();
    const marks = [...harness.window.document.querySelectorAll('#levelHistogram [data-part="marks"] rect')];
    expect(marks.length).toBeGreaterThan(0);
    expect(marks[0]!.querySelector("title")!.textContent).toBe("Elity II: Agar, 38–64");
  });

  test("Historia's charts title each point with its day and UTC hour, and a callback that throws says nothing rather than breaking", async () => {
    const harness = openPage("#swiat/brutal/historia");
    startPage(harness.page);
    await harness.settle();
    type Callbacks = { title: (items: { dataIndex: number }[]) => string; label: (item: unknown) => string; footer: (items: { dataIndex: number }[]) => string };
    const callbacks = (harness.charts[0]!.config as { options: { plugins: { tooltip: { callbacks: Callbacks } } } }).options.plugins.tooltip.callbacks;
    expect(callbacks.title([{ dataIndex: 0 }])).toMatch(/^17 kwietnia 2026 \(\d\d:\d\d UTC\)$/);
    expect(callbacks.label({ dataset: { label: "Pasujących" }, parsed: { y: 2169 } })).toBe("Pasujących: 2169");
    expect(callbacks.label(null)).toBe("");
    expect(harness.errors).toHaveLength(1);
    expect(harness.errors[0]).toContain("MargoStat/Caught in the chart");
  });

  test("the source and the coffee stand in the top bar, and the footer adds MargoMeter", () => {
    const harness = openPage("");
    const hrefs = (selector: string) => [...harness.window.document.querySelectorAll(`${selector} a`)].map((link) => link.getAttribute("href"));
    const source = "https://github.com/KamilGrocholski/margostat";
    const coffee = "https://buycoffee.to/kamil-grocholski";
    expect(hrefs(".top .author")).toEqual([source, coffee]);
    expect(hrefs(".footer .author")).toEqual([source, coffee, "https://kamilgrocholski.github.io/margometer/"]);
    expect(element(harness, ".top .source").textContent).toBe("Kod źródłowy");
    expect(element(harness, ".top .source svg")).not.toBeNull();
    expect([...harness.window.document.querySelectorAll(".author img")].map((image) => image.getAttribute("src"))).toEqual(["vendor/buycoffee-button.png", "vendor/buycoffee-button.png"]);
  });

  test("every link off the page opens in a new tab, and the page it leaves stays out of its reach", () => {
    const harness = openPage("");
    const leaving = [...harness.window.document.querySelectorAll("a[href^='http']")];
    expect(leaving).toHaveLength(5);
    expect(leaving.map((link) => `${link.getAttribute("target")}|${link.getAttribute("rel")}`)).toEqual(Array(5).fill("_blank|noopener"));
  });
});
