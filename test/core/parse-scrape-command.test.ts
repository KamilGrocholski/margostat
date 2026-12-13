import { describe, expect, test } from "bun:test";
import {
  CommandUnreadable,
  DROP_THRESHOLD_DEFAULT,
  INTERVAL_MILLISECONDS_DEFAULT,
  INTERVAL_MILLISECONDS_MINIMUM,
  parseScrapeCommand,
  type ScrapeCommand,
} from "@/src/core/parse-scrape-command.ts";
import { TRACKED_WORLDS, WORLDS_MAXIMUM } from "@/src/core/tracked-worlds.ts";
import { DEFAULT_INTERVAL_MS, MIN_INTERVAL_MS, readScraperCommand } from "@/src/scraper-cli.ts";
import { DEFAULT_DROP_THRESHOLD } from "@/src/snapshot.ts";
import { WORLDS } from "@/src/worlds.ts";

function expectCommand(argumentTexts: readonly string[]): ScrapeCommand {
  const command = parseScrapeCommand(argumentTexts);
  if (command instanceof CommandUnreadable) {
    throw new Error(`expected a command, got: ${command.message}`);
  }
  return command;
}

function expectRefusal(argumentTexts: readonly string[]): string {
  const command = parseScrapeCommand(argumentTexts);
  expect(command).toBeInstanceOf(CommandUnreadable);
  return (command as CommandUnreadable).message;
}

describe("against the reference", () => {
  test("the tracked worlds, the defaults and the floor are the reference's", () => {
    expect<readonly string[]>(TRACKED_WORLDS).toEqual(WORLDS);
    expect(INTERVAL_MILLISECONDS_DEFAULT).toBe(DEFAULT_INTERVAL_MS);
    expect(INTERVAL_MILLISECONDS_MINIMUM).toBe(MIN_INTERVAL_MS);
    expect(DROP_THRESHOLD_DEFAULT).toBe(DEFAULT_DROP_THRESHOLD);
  });

  // `--check` is the reference's `--dry-run` (design §6.1, AGENTS.md N13).
  test.each([
    [[]],
    [["aether"]],
    [[" Aether , tempest "]],
    [["aether,tempest", "2000"]],
    [["aether", "250"]],
    [["aether", "249"]],
    [["aether", "1000abc"]],
    [["aether", "1e3"]],
    [["aether", "-1"]],
    [["aether", "1.5"]],
    [["aether", ""]],
    [[","]],
    [[" "]],
    [["../../tmp/x"]],
    [["aether,../x,tempest"]],
    [["Aether!"]],
    [["--drop-threshold=0.1"]],
    [["--drop-threshold=0"]],
    [["--drop-threshold=1"]],
    [["--drop-threshold=1.1"]],
    [["--drop-threshold=-0.1"]],
    [["--drop-threshold=0x1"]],
    [["--drop-threshold="]],
    [["--check"]],
    [["--check", "aether"]],
    [["--nope"]],
    [["--check-it"]],
  ])("%p reads as the reference reads it", (argumentTexts) => {
    const reference = readScraperCommand(
      argumentTexts.map((argument) => (argument === "--check" ? "--dry-run" : argument)),
      WORLDS,
    );
    const command = parseScrapeCommand(argumentTexts);
    if (!reference.ok) {
      expect(command).toBeInstanceOf(CommandUnreadable);
      return;
    }
    expect(command).toEqual({
      worlds: reference.command.worlds,
      intervalMilliseconds: reference.command.intervalMs,
      dropThreshold: reference.command.dropThreshold,
      isCheck: reference.command.isDryRun,
      isHelp: false,
    });
  });
});

describe("where it is stricter than the reference", () => {
  // The reference dropped a third positional argument; a mistake is never ignored.
  test("a third positional argument is refused", () => {
    expect(expectRefusal(["aether", "1000", "tempest"])).toContain("an argument too many");
  });

  test("--dry-run is the reference's spelling and not this one", () => {
    expect(expectRefusal(["--dry-run"])).toContain("unknown option: --dry-run");
  });

  test("more worlds than WORLDS_MAXIMUM are refused, and exactly that many are read", () => {
    const worlds = Array.from({ length: WORLDS_MAXIMUM }, (_, index) => `w${index}`);
    expect(expectCommand([worlds.join(",")]).worlds).toHaveLength(WORLDS_MAXIMUM);
    expect(expectRefusal([[...worlds, "one-more"].join(",")])).toContain("WORLDS_MAXIMUM");
  });

  test("more arguments than the command takes are refused", () => {
    expect(expectRefusal(["aether", "1000", "--check", "--help", "--drop-threshold=0.1", "extra"])).toContain(
      "more arguments",
    );
  });
});

describe("help", () => {
  test("--help is a command of its own, and the refusal says what is accepted", () => {
    expect(expectCommand(["--help"]).isHelp).toBe(true);
    expect(expectRefusal(["--nope"])).toContain("--check");
  });
});
