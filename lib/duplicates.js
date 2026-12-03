import { EventEmitter } from "node:events";
import { createReadStream } from "node:fs";
import fs from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { listFiles } from "./files.js";

async function hashFile(filePath) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(filePath)) {
    hash.update(chunk);
  }
  return hash.digest("hex");
}

export class DuplicateFinder extends EventEmitter {
  async findDuplicates(directory) {
    const resolvedDirectory = path.resolve(directory);
    this.emit("duplicates-start", { directory: resolvedDirectory });
    const filePaths = await listFiles(resolvedDirectory);
    const hashes = new Map();

    let processed = 0;
    for (const filePath of filePaths) {
      const stat = await fs.stat(filePath);
      const hash = await hashFile(filePath);
      const group = hashes.get(hash) ?? [];
      group.push({ path: filePath, size: stat.size });
      hashes.set(hash, group);
      processed++;
      this.emit("file-processed", {
        path: filePath,
        processed,
        total: filePaths.length,
      });
    }

    const duplicateGroups = [...hashes.entries()]
      .filter(([, files]) => files.length > 1)
      .map(([hash, files]) => ({
        hash,
        files,
        wastedSize: files.slice(1).reduce((total, file) => total + file.size, 0),
      }));
    const wastedSize = duplicateGroups.reduce(
      (total, group) => total + group.wastedSize,
      0,
    );
    const result = { directory: resolvedDirectory, duplicateGroups, wastedSize };
    this.emit("duplicates-found", result);
    return result;
  }
}
