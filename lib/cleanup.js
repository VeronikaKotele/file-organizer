import { EventEmitter } from "node:events";
import fs from "node:fs/promises";
import path from "node:path";
import { listFiles, withFileSystemError } from "./files.js";

const DAY_MS = 24 * 60 * 60 * 1000;

export class Cleanup extends EventEmitter {
  async cleanup(directory, olderThanDays, { confirm = false } = {}) {
    const resolvedDirectory = path.resolve(directory);
    this.emit("cleanup-start", {
      directory: resolvedDirectory,
      olderThanDays,
      confirm,
    });

    const oldFiles = [];
    const filePaths = await listFiles(resolvedDirectory);
    this.emit("progress", {
      phase: "Finding old files",
      current: 0,
      total: filePaths.length,
    });
    let scanned = 0;
    for (const filePath of filePaths) {
      const stat = await withFileSystemError(filePath, () => fs.stat(filePath));
      const ageInDays = (Date.now() - stat.mtime.getTime()) / DAY_MS;
      if (ageInDays > olderThanDays) {
        const fileData = {
          path: filePath,
          name: path.basename(filePath),
          size: stat.size,
          mtime: stat.mtime,
          ageInDays,
        };
        oldFiles.push(fileData);
        this.emit("file-found", fileData);
      }
      scanned++;
      this.emit("progress", {
        phase: "Finding old files",
        current: scanned,
        total: filePaths.length,
      });
    }

    const deletedFiles = [];
    if (confirm) {
      this.emit("progress", {
        phase: "Deleting",
        current: 0,
        total: oldFiles.length,
      });
      for (const [index, file] of oldFiles.entries()) {
        await withFileSystemError(file.path, () => fs.unlink(file.path));
        deletedFiles.push(file);
        this.emit("file-deleted", {
          ...file,
          deleted: deletedFiles.length,
          current: deletedFiles.length,
          total: oldFiles.length,
        });
        this.emit("progress", {
          phase: "Deleting",
          current: index + 1,
          total: oldFiles.length,
        });
      }
    }

    const result = {
      directory: resolvedDirectory,
      olderThanDays,
      confirm,
      oldFiles,
      deletedFiles,
      totalSize: oldFiles.reduce((total, file) => total + file.size, 0),
    };
    this.emit("cleanup-complete", result);
    return result;
  }
}
