import path from "node:path";
import { Cleanup } from "./lib/cleanup.js";
import { DuplicateFinder } from "./lib/duplicates.js";
import { describeFileError, formatSize } from "./lib/files.js";
import { Organizer } from "./lib/organizer.js";
import { Scanner } from "./lib/scanner.js";

function printUsage() {
  console.log(`Usage:
  node file-organizer.js scan <directory>
  node file-organizer.js duplicates <directory>
  node file-organizer.js organize <source> --output <directory>
  node file-organizer.js cleanup <directory> --older-than <days> [--confirm]`);
}

function optionValue(args, option) {
  const index = args.indexOf(option);
  if (index === -1) return undefined;
  const value = args[index + 1];
  if (!value || value.startsWith("--")) {
    throw new Error(`Missing value for ${option}.`);
  }
  return value;
}

function printScanResults(stats) {
  console.log("\nScan Results");
  console.log(`Total files: ${stats.totalFiles}`);
  console.log(`Total size: ${formatSize(stats.totalSize)}`);
  console.log("\nBy file type:");
  for (const [extension, typeStats] of [...stats.byExtension].sort(
    ([, a], [, b]) => b.count - a.count,
  )) {
    console.log(
      `  ${extension.padEnd(8)} ${typeStats.count} files  ${formatSize(typeStats.totalSize)}`,
    );
  }
  console.log("\nFile age:");
  console.log(`  Last 7 days: ${stats.last7Days} files`);
  console.log(`  Last 30 days: ${stats.last30Days} files`);
  console.log(`  Older than 90 days: ${stats.olderThan90Days} files`);
  console.log("\nLargest files:");
  if (stats.largestFiles.length === 0) console.log("  None");
  stats.largestFiles.forEach((file, index) => {
    console.log(`  ${index + 1}. ${file.name} - ${formatSize(file.size)}`);
  });
  if (stats.oldestFile) {
    const ageDays = Math.floor(
      (Date.now() - stats.oldestFile.mtime.getTime()) / (24 * 60 * 60 * 1000),
    );
    console.log(
      `\nOldest file: ${stats.oldestFile.name} (modified ${ageDays} days ago)`,
    );
  }
}

function attachProgress(emitter) {
  let lastPrinted = 0;
  emitter.on("progress", ({ phase, current, total }) => {
    const interval = Math.max(1, Math.ceil(total / 20));
    if (
      !process.stdout.isTTY &&
      current !== 0 &&
      current !== total &&
      current - lastPrinted < interval
    ) {
      return;
    }

    const width = 24;
    const ratio = total === 0 ? 1 : Math.min(current / total, 1);
    const filled = Math.round(ratio * width);
    const percent = Math.floor(ratio * 100);
    const line = `${phase.padEnd(18)} [${"=".repeat(filled)}${" ".repeat(width - filled)}] ${current}/${total} (${percent}%)`;
    process.stdout.write(`\r${line}`);
    if (current === total) process.stdout.write("\n");
    lastPrinted = current;
  });
}

async function runScan(directory) {
  const scanner = new Scanner();
  attachProgress(scanner);
  scanner.on("scan-start", ({ directory: target }) =>
    console.log(`Scanning: ${target}`),
  );
  const stats = await scanner.scan(directory);
  printScanResults(stats);
}

async function runDuplicates(directory) {
  const finder = new DuplicateFinder();
  attachProgress(finder);
  finder.on("duplicates-start", ({ directory: target }) =>
    console.log(`Checking for duplicates: ${target}`),
  );
  const { duplicateGroups, wastedSize } =
    await finder.findDuplicates(directory);

  if (duplicateGroups.length === 0) {
    console.log("No duplicate files found.");
  } else {
    console.log(`Found ${duplicateGroups.length} duplicate groups:\n`);
    duplicateGroups.forEach((group, index) => {
      console.log(`Group ${index + 1} (SHA-256: ${group.hash})`);
      group.files.forEach((file) => console.log(`  ${file.path}`));
      console.log(`  Wasted space: ${formatSize(group.wastedSize)}\n`);
    });
  }
  console.log(`Total wasted space: ${formatSize(wastedSize)}`);
}

async function runOrganize(source, output) {
  const organizer = new Organizer();
  attachProgress(organizer);
  organizer.on("organize-start", ({ source: from, output: to }) => {
    console.log(`Organizing ${from} into ${to}`);
  });
  const result = await organizer.organize(source, output);
  console.log("\nOrganization complete:");
  for (const [category, count] of Object.entries(result.counts)) {
    console.log(`  ${category}: ${count} files`);
  }
  console.log(
    `Total copied: ${result.totalFiles} files (${formatSize(result.totalSize)})`,
  );
}

async function runCleanup(directory, olderThan, confirm) {
  const cleanup = new Cleanup();
  attachProgress(cleanup);
  cleanup.on("cleanup-start", ({ directory: target, olderThanDays }) => {
    console.log(`Cleanup: ${target}`);
    console.log(`Looking for files older than ${olderThanDays} days...`);
  });
  const result = await cleanup.cleanup(directory, olderThan, { confirm });

  console.log(`\nFound ${result.oldFiles.length} files.`);
  for (const file of result.oldFiles) {
    const modifiedDate = file.mtime.toISOString().slice(0, 10);
    console.log(
      `${file.path}\n  Size: ${formatSize(file.size)}\n  Modified: ${Math.floor(file.ageInDays)} days ago (${modifiedDate})`,
    );
  }
  console.log(
    `\nTotal: ${result.oldFiles.length} files (${formatSize(result.totalSize)})`,
  );
  if (confirm) {
    console.log(
      `Cleanup complete. Deleted ${result.deletedFiles.length} files (${formatSize(result.totalSize)} freed).`,
    );
  } else {
    console.log(
      "DRY RUN MODE: No files were deleted. Use --confirm to delete them.",
    );
  }
}

async function main() {
  const [command, directory, ...args] = process.argv.slice(2);
  if (!command || command === "--help" || command === "-h") {
    printUsage();
    return;
  }

  if (!directory || directory.startsWith("--")) {
    throw new Error(`A directory argument is required for "${command}".`);
  }

  switch (command) {
    case "scan":
      await runScan(directory);
      break;
    case "duplicates":
      await runDuplicates(directory);
      break;
    case "organize": {
      const output = optionValue(args, "--output");
      if (!output) throw new Error('The organize command requires "--output".');
      await runOrganize(directory, output);
      break;
    }
    case "cleanup": {
      const rawThreshold = optionValue(args, "--older-than");
      const olderThan = Number(rawThreshold);
      if (
        rawThreshold === undefined ||
        !Number.isFinite(olderThan) ||
        olderThan < 0
      ) {
        throw new Error('"--older-than" must be a non-negative number of days.');
      }
      await runCleanup(directory, olderThan, args.includes("--confirm"));
      break;
    }
    default:
      throw new Error(`Unknown command: ${command}`);
  }
}

main().catch((error) => {
  const targetPath = error.path ?? error.dest ?? path.resolve(process.argv[3] ?? ".");
  console.error(`Error: ${describeFileError(error, targetPath)}`);
  if (error.cleanupError) {
    const cleanupPath = error.cleanupError.path ?? error.dest ?? targetPath;
    console.error(
      `Cleanup error: ${describeFileError(error.cleanupError, cleanupPath)}`,
    );
  }
  process.exitCode = 1;
});
