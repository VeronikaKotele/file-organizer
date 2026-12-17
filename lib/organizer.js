import { EventEmitter } from "node:events";
import { createReadStream, createWriteStream } from "node:fs";
import { constants } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import {
  isSameOrChild,
  listFiles,
  withFileSystemError,
} from "./files.js";

const STREAM_COPY_LIMIT = 10 * 1024 * 1024;

export const categories = {
  Documents: [".pdf", ".docx", ".doc", ".txt", ".md", ".xlsx", ".pptx"],
  Images: [".png", ".jpg", ".jpeg", ".gif", ".svg", ".webp", ".bmp"],
  Archives: [".zip", ".rar", ".tar", ".gz", ".7z"],
  Code: [".js", ".py", ".java", ".cpp", ".html", ".css", ".json"],
  Videos: [".mp4", ".avi", ".mkv", ".mov", ".webm"],
  Other: [],
};

function categoryFor(filePath) {
  const extension = path.extname(filePath).toLowerCase();
  return (
    Object.entries(categories).find(([, extensions]) =>
      extensions.includes(extension),
    )?.[0] ?? "Other"
  );
}

async function uniqueTarget(directory, fileName) {
  const extension = path.extname(fileName);
  const baseName = path.basename(fileName, extension);

  for (let suffix = 0; ; suffix++) {
    const candidateName =
      suffix === 0 ? fileName : `${baseName}(${suffix})${extension}`;
    const candidatePath = path.join(directory, candidateName);
    try {
      await withFileSystemError(candidatePath, () => fs.access(candidatePath));
    } catch (error) {
      if (error.code === "ENOENT") return candidatePath;
      throw error;
    }
  }
}

async function copyFile(sourcePath, targetPath, size) {
  await withFileSystemError(targetPath, async () => {
    if (size < STREAM_COPY_LIMIT) {
      await fs.copyFile(sourcePath, targetPath, constants.COPYFILE_EXCL);
      return;
    }

    await pipeline(
      createReadStream(sourcePath),
      createWriteStream(targetPath, { flags: "wx" }),
    );
  });
}

export class Organizer extends EventEmitter {
  async organize(sourceDirectory, outputDirectory) {
    const source = path.resolve(sourceDirectory);
    const output = path.resolve(outputDirectory);
    if (source === output) {
      throw new Error("Source and output directories must be different.");
    }

    this.emit("organize-start", { source, output });
    const filePaths = await listFiles(source, {
      excludeDirectory: isSameOrChild(output, source) ? output : undefined,
    });
    this.emit("progress", {
      phase: "Copying",
      current: 0,
      total: filePaths.length,
    });

    for (const category of Object.keys(categories)) {
      const categoryDirectory = path.join(output, category);
      await withFileSystemError(categoryDirectory, () =>
        fs.mkdir(categoryDirectory, { recursive: true }),
      );
    }

    const counts = Object.fromEntries(
      Object.keys(categories).map((category) => [category, 0]),
    );
    const copiedFiles = [];

    for (const sourcePath of filePaths) {
      const category = categoryFor(sourcePath);
      const targetDirectory = path.join(output, category);
      const stat = await withFileSystemError(sourcePath, () =>
        fs.stat(sourcePath),
      );
      const copyData = {
        sourcePath,
        category,
        size: stat.size,
        processed: copiedFiles.length + 1,
        total: filePaths.length,
      };

      this.emit("copy-start", copyData);
      while (true) {
        const targetPath = await uniqueTarget(
          targetDirectory,
          path.basename(sourcePath),
        );
        copyData.targetPath = targetPath;
        try {
          await copyFile(sourcePath, targetPath, stat.size);
          break;
        } catch (error) {
          if (error.code === "EEXIST") continue;
          try {
            await withFileSystemError(targetPath, () => fs.unlink(targetPath));
          } catch (cleanupError) {
            if (cleanupError.code !== "ENOENT") error.cleanupError = cleanupError;
          }
          this.emit("copy-error", { ...copyData, error });
          throw error;
        }
      }

      counts[category]++;
      copiedFiles.push(copyData);
      this.emit("copy-complete", copyData);
      this.emit("progress", {
        phase: "Copying",
        current: copiedFiles.length,
        total: filePaths.length,
      });
    }

    const result = {
      source,
      output,
      counts,
      totalFiles: copiedFiles.length,
      totalSize: copiedFiles.reduce((total, file) => total + file.size, 0),
    };
    this.emit("organize-complete", result);
    return result;
  }
}
