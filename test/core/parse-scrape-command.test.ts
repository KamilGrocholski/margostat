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
import transcript from "@/test/transcripts/scrape-command.json";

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

// What the reference answered, transcribed on 2026-12-14 before the reference tree was deleted (W8).
describe("as the reference answered", () => {
  test("the tracked worlds, the defaults and the floor are the reference's", () => {
    expect<readonly string[]>(TRACKED_WORLDS).toEqual(transcript.trackedWorlds);
    expect(INTERVAL_MILLISECONDS_DEFAULT).toBe(transcript.intervalMillisecondsDefault);
    expect(INTERVAL_MILLISECONDS_MINIMUM).toBe(transcript.intervalMillisecondsMinimum);
    expect(DROP_THRESHOLD_DEFAULT).toBe(transcript.dropThresholdDefault);
  });

  // `--check` is the reference's `--dry-run` (design §6.1, AGENTS.md N13).
  test.each(transcript.commands.map(([argumentTexts, expected]) => [argumentTexts as string[], expected] as const))("%p reads as the reference read it", (argumentTexts, expected) => {
    const command = parseScrapeCommand(argumentTexts);
    if (expected === null) {
      expect(command).toBeInstanceOf(CommandUnreadable);
      return;
    }
    expect(command).toEqual({ ...(expected as object), isHelp: false } as ScrapeCommand);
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
