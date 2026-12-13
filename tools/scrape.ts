/**
 * A round (design §6.1): every world named, or every tracked one, walked in turn. One world that
 * fails does not stop the round; it is reported, and the round exits 1 at the end (AGENTS.md E12).
 * A command line it does not understand exits 2 after saying so, and `--check` reads the first two
 * pages of each world and writes nothing (R9). The manifest and the trends are rebuilt by their
 * own task, never inside a round (design §6.3).
 */

import { formatInteger } from "@/libs/number-text.ts";
import { CommandUnreadable, parseScrapeCommand, SCRAPE_USAGE } from "@/src/core/parse-scrape-command.ts";
import { initSystemClock } from "@/src/ports/clock.ts";
import { STREAM } from "@/src/ports/console.ts";
import { initMargonemLadder, MARGONEM_ORIGIN } from "@/src/ports/ladder.ts";
import { initDiskSnapshotStore } from "@/src/ports/snapshot-store.ts";
import { initSystemTimer } from "@/src/ports/timer.ts";
import { walkWorld, WalkAbandoned, type WalkPorts, type WorldWalk } from "@/src/runtime/walk.ts";

export const EXIT_CODE = { done: 0, failed: 1, unreadable: 2 } as const;

export const WORLDS_DIRECTORY = "public/worlds";

export async function runScrape(argumentTexts: readonly string[], io: WalkPorts): Promise<number> {
  const command = parseScrapeCommand(argumentTexts);
  if (command instanceof CommandUnreadable) {
    io.console.write(STREAM.error, `${command.name}: ${command.message}\n`);
    return EXIT_CODE.unreadable;
  }
  if (command.isHelp) {
    io.console.write(STREAM.out, `${SCRAPE_USAGE}\n`);
    return EXIT_CODE.done;
  }

  if (command.isCheck) {
    io.console.write(
      STREAM.out,
      `Check: the first pages of ${formatInteger(command.worlds.length)} worlds, read and parsed; nothing is written.\n\n`,
    );
  }

  const walks: WorldWalk[] = [];
  const abandoned: WalkAbandoned[] = [];
  for (const [index, world] of command.worlds.entries()) {
    // The pause holds between worlds as it does between pages: the next world's page 1 is a request too.
    if (index > 0) {
      await io.timer.wait(command.intervalMilliseconds);
    }
    const walk = await walkWorld(world, io, {
      intervalMilliseconds: command.intervalMilliseconds,
      dropThreshold: command.dropThreshold,
      isCheck: command.isCheck,
    });
    if (walk instanceof WalkAbandoned) {
      abandoned.push(walk);
      io.console.write(STREAM.out, `\r✗ ${world}: ${walk.name}: ${walk.message}\n`);
      continue;
    }
    walks.push(walk);

    // One line per world
    const rejectedText = walk.rejectedRows > 0 ? `, ${formatInteger(walk.rejectedRows)} rows rejected` : "";
    if (walk.snapshotId === null) {
      const first = walk.firstRow;
      const firstText =
        first === null
          ? ""
          : ` — first: ${first.name} (level ${formatInteger(first.level)}, profession ${formatInteger(first.profession)}, honor ${formatInteger(first.honor)})`;
      io.console.write(
        STREAM.out,
        `\r✓ ${world}: ${formatInteger(walk.count)} characters on ${formatInteger(walk.pagesRead)} of ${formatInteger(walk.totalPages)} pages${rejectedText}${firstText}\n`,
      );
    } else {
      const mark = walk.suspect === null ? "✓" : "⚠";
      io.console.write(
        STREAM.out,
        `\r${mark} ${world}: ${formatInteger(walk.count)} characters, ${formatInteger(walk.totalPages)} pages${rejectedText}, written as ${walk.snapshotId}\n`,
      );
    }
  }

  // What the round saw, beyond each world's line
  const moved = walks.filter((walk) => walk.overlapRows > 0);
  if (moved.length > 0) {
    // The repeats are gone from what was written. The same movement the other way stepped over
    // characters no page shows, so each of these counts is a floor (AGENTS.md R6).
    io.console.write(STREAM.out, `\n${formatInteger(moved.length)} worlds were read off a moving ranking:\n`);
    for (const walk of moved) {
      io.console.write(
        STREAM.out,
        `  ${walk.world}: ${formatInteger(walk.overlapRows)} repeated rows dropped at ${formatInteger(walk.shiftedBoundaries)} page seams\n`,
      );
    }
  }
  const disarmed = walks.filter((walk) => walk.guardDisarmed !== null);
  if (disarmed.length > 0) {
    io.console.write(STREAM.out, `\n${formatInteger(disarmed.length)} worlds were written with no population guard:\n`);
    for (const walk of disarmed) {
      io.console.write(STREAM.out, `  ${walk.world}: ${walk.guardDisarmed?.name}: ${walk.guardDisarmed?.message}\n`);
    }
  }
  const suspects = walks.filter((walk) => walk.suspect !== null);
  if (suspects.length > 0) {
    // Written and flagged, not failed: losing a round hurts more than a snapshot with a warning (R8).
    io.console.write(STREAM.out, `\n⚠ ${formatInteger(suspects.length)} snapshots need checking:\n`);
    for (const walk of suspects) {
      io.console.write(STREAM.out, `  ⚠ ${walk.world}: ${walk.suspect?.reason}\n`);
    }
  }
  if (abandoned.length > 0) {
    io.console.write(
      STREAM.out,
      `\n${formatInteger(abandoned.length)}/${formatInteger(command.worlds.length)} worlds were not walked:\n`,
    );
    for (const failure of abandoned) {
      io.console.write(STREAM.out, `  ✗ ${failure.world}: ${failure.name}: ${failure.message}\n`);
    }
    return EXIT_CODE.failed;
  }
  return EXIT_CODE.done;
}

if (import.meta.main) {
  const clock = initSystemClock();
  process.exitCode = await runScrape(process.argv.slice(2), {
    ladder: initMargonemLadder(MARGONEM_ORIGIN, clock),
    store: initDiskSnapshotStore(WORLDS_DIRECTORY),
    clock,
    timer: initSystemTimer(),
    console: {
      write: (stream, text) => {
        if (stream === STREAM.out) {
          process.stdout.write(text);
        } else {
          process.stderr.write(text);
        }
      },
    },
  });
}
