import { EventEmitter } from "node:events";
import fs from "node:fs/promises";
import path from "node:path";
import { listFiles, withFileSystemError } from "./files.js";

const DAY_MS = 24 * 60 * 60 * 1000;

export class Scanner extends EventEmitter {
  async scan(directory) {
    const resolvedDirectory = path.resolve(directory);
    this.emit("scan-start", { directory: resolvedDirectory });

    const filePaths = await listFiles(resolvedDirectory);
    this.emit("progress", {
      phase: "Scanning",
      current: 0,
      total: filePaths.length,
    });
    const statistics = {
      directory: resolvedDirectory,
      totalFiles: 0,
      totalSize: 0,
      byExtension: new Map(),
      last7Days: 0,
      last30Days: 0,
      olderThan90Days: 0,
      largestFiles: [],
      oldestFile: null,
    };

    for (const filePath of filePaths) {
      const stat = await withFileSystemError(filePath, () => fs.stat(filePath));
      const extension = path.extname(filePath).toLowerCase() || "(other)";
      const fileData = {
        path: filePath,
        name: path.basename(filePath),
        size: stat.size,
        mtime: stat.mtime,
        extension,
      };

      statistics.totalFiles++;
      statistics.totalSize += stat.size;
      const typeStats = statistics.byExtension.get(extension) ?? {
        count: 0,
        totalSize: 0,
      };
      typeStats.count++;
      typeStats.totalSize += stat.size;
      statistics.byExtension.set(extension, typeStats);

      const age = Date.now() - stat.mtime.getTime();
      if (age <= 7 * DAY_MS) statistics.last7Days++;
      if (age <= 30 * DAY_MS) statistics.last30Days++;
      if (age > 90 * DAY_MS) statistics.olderThan90Days++;

      statistics.largestFiles.push(fileData);
      if (!statistics.oldestFile || stat.mtime < statistics.oldestFile.mtime) {
        statistics.oldestFile = fileData;
      }
      this.emit("file-found", fileData);
      this.emit("progress", {
        phase: "Scanning",
        current: statistics.totalFiles,
        total: filePaths.length,
      });
    }

    statistics.largestFiles.sort((a, b) => b.size - a.size);
    statistics.largestFiles = statistics.largestFiles.slice(0, 3);
    this.emit("scan-complete", statistics);
    return statistics;
  }
}
