import { EventEmitter } from "node:events";
import fs from "node:fs/promises";
import path from "node:path";
import { listFiles } from "./files.js";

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
    for (const filePath of await listFiles(resolvedDirectory)) {
      const stat = await fs.stat(filePath);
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
    }

    const deletedFiles = [];
    if (confirm) {
      for (const file of oldFiles) {
        await fs.unlink(file.path);
        deletedFiles.push(file);
        this.emit("file-deleted", {
          ...file,
          deleted: deletedFiles.length,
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
