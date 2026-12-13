import { describe, expect, test } from "bun:test";
import { Caught } from "@/libs/errors.ts";
import { STREAM, type Stream } from "@/src/ports/console.ts";
import { LadderUnreachable } from "@/src/ports/ladder.ts";
import { encodeLadderPageText, initSimulatedLadder, type LadderScript } from "@/src/ports/simulated-ladder.ts";
import { initSimulatedSnapshotStore } from "@/src/ports/simulated-snapshot-store.ts";
import { initSimulatedTime } from "@/src/ports/simulated-time.ts";
import { EXIT_CODE, runScrape } from "@/tools/scrape.ts";

const captured = await Bun.file("test/fixtures/ladder-aether-p1.html").text();
const PAGE = encodeLadderPageText(
  captured,
  Array.from({ length: 40 }, (_, index) => index + 1),
  1,
);

function composeRound(script: LadderScript, files: ReadonlyMap<string, string> = new Map()) {
  const ladder = initSimulatedLadder(script);
  const store = initSimulatedSnapshotStore(files, null);
  const time = initSimulatedTime(Date.UTC(2026, 11, 13, 8, 29, 29));
  const written: { stream: Stream; text: string }[] = [];
  const io = { ladder, store, clock: time, timer: time, console: { write: (stream: Stream, text: string) => void written.push({ stream, text }) } };
  const readOut = () => written.filter((entry) => entry.stream === STREAM.out).map((entry) => entry.text).join("");
  const readError = () => written.filter((entry) => entry.stream === STREAM.error).map((entry) => entry.text).join("");
  return { ladder, store, time, io, readOut, readError };
}

describe("a round", () => {
  test("walks each world named, waits between worlds as between pages, and exits 0", async () => {
    const { ladder, store, time, io, readOut } = composeRound(() => PAGE);
    expect(await runScrape(["aether,tempest", "2000"], io)).toBe(EXIT_CODE.done);

    expect(ladder.readRequests()).toEqual([
      { world: "aether", page: 1 },
      { world: "tempest", page: 1 },
    ]);
    expect(time.readWaits()).toEqual([2000]);
    expect([...store.readFiles().keys()].sort()).toEqual([
      "aether/2026-12-13T08-29-29.f.json",
      "aether/2026-12-13T08-29-29.n.json",
      "tempest/2026-12-13T08-29-31.f.json",
      "tempest/2026-12-13T08-29-31.n.json",
    ]);
    expect(readOut()).toContain("✓ aether: 40 characters, 1 pages, written as 2026-12-13T08-29-29");
  });

  test("one world that fails does not stop the others; it is reported, and the round exits 1", async () => {
    const unreachable = new LadderUnreachable("https://www.margonem.pl/ladder/aether?page=1", new Caught("reset"));
    const { store, io, readOut } = composeRound((world) => (world === "aether" ? unreachable : PAGE));
    expect(await runScrape(["aether,tempest"], io)).toBe(EXIT_CODE.failed);

    expect([...store.readFiles().keys()].every((key) => key.startsWith("tempest/"))).toBe(true);
    expect(readOut()).toContain("1/2 worlds were not walked");
    expect(readOut()).toContain("✗ aether: MargoStatTool/WalkAbandoned: aether page 1: MargoStatTool/LadderUnreachable");
  });

  test("a suspect snapshot is written, reported with its sentence, and the round still exits 0", async () => {
    const files = new Map([["aether/2026-12-02T06-37-19.f.json", '{"count":400}']]);
    const { io, readOut } = composeRound(() => PAGE, files);
    expect(await runScrape(["aether"], io)).toBe(EXIT_CODE.done);
    expect(readOut()).toContain("⚠ 1 snapshots need checking");
    expect(readOut()).toContain("populacja spadła o 90.0%");
  });

  test("a check reads and writes nothing, and names the first row", async () => {
    const { store, io, readOut } = composeRound(() => PAGE);
    expect(await runScrape(["aether", "--check"], io)).toBe(EXIT_CODE.done);
    expect(store.readFiles().size).toBe(0);
    expect(readOut()).toContain("✓ aether: 40 characters on 1 of 1 pages — first: character1 (level 378");
  });
});

describe("a command line it does not understand", () => {
  test.each([[["--nope"]], [["aether,../x"]], [["aether", "100"]], [[","]]])(
    "%p exits 2, says why on the error stream, and asks the ranking nothing",
    async (argumentTexts) => {
      const { ladder, io, readError } = composeRound(() => PAGE);
      expect(await runScrape(argumentTexts, io)).toBe(EXIT_CODE.unreadable);
      expect(readError()).toStartWith("MargoStatTool/CommandUnreadable: ");
      expect(ladder.readRequests()).toEqual([]);
    },
  );

  test("--help exits 0 with the usage, and asks the ranking nothing", async () => {
    const { ladder, io, readOut } = composeRound(() => PAGE);
    expect(await runScrape(["--help"], io)).toBe(EXIT_CODE.done);
    expect(readOut()).toStartWith("usage: bun tools/scrape.ts");
    expect(ladder.readRequests()).toEqual([]);
  });
});
